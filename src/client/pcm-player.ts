/**
 * Continuous streamed PCM playback.
 *
 * Preferred path: an AudioContext opened at the TTS sample rate (24 kHz) feeds
 * an AudioWorklet ring consumer. The audio thread pulls whole PCM frames from
 * one continuous queue, so there are no per-frame buffer boundaries, no
 * per-buffer resampling resets, and no scheduling gaps inside a reply.
 *
 * Fallback path: when AudioWorklet is unavailable (or the browser refuses the
 * requested sample rate) the same frames are scheduled as tightly contiguous
 * AudioBuffers with a slightly larger jitter lead.
 */
import { pcm16Base64ToFloat32, resampleLinear, rms } from './audio-dsp.ts'

const WORKLET_NAME = 'dsh-live-pcm-tap'

const WORKLET_SOURCE = `
class DshLivePcmTap extends AudioWorkletProcessor {
  constructor() {
    super()
    this.chunks = []
    this.current = null
    this.offset = 0
    this.idle = true
    this.port.onmessage = (event) => {
      const data = event.data
      if (!data || typeof data !== 'object') return
      if (data.type === 'reset') {
        this.chunks = []
        this.current = null
        this.offset = 0
        this.idle = true
        this.port.postMessage({ type: 'idle' })
        return
      }
      if (data.type === 'push' && data.samples && data.samples.length > 0) {
        this.chunks.push(data.samples)
        this.idle = false
      }
    }
  }
  process(_inputs, outputs) {
    const output = outputs[0] && outputs[0][0]
    if (!output) return true
    let index = 0
    while (index < output.length) {
      if (this.current === null) {
        if (this.chunks.length === 0) {
          output.fill(0, index)
          if (!this.idle) {
            this.idle = true
            this.port.postMessage({ type: 'idle' })
          }
          break
        }
        this.current = this.chunks.shift()
        this.offset = 0
      }
      const available = this.current.length - this.offset
      const take = Math.min(available, output.length - index)
      output.set(this.current.subarray(this.offset, this.offset + take), index)
      this.offset += take
      index += take
      if (this.offset >= this.current.length) {
        this.current = null
        this.offset = 0
      }
    }
    return true
  }
}
registerProcessor('${WORKLET_NAME}', DshLivePcmTap)
`

export class PcmPlayer {
  private context: AudioContext | null = null
  private gain: GainNode | null = null
  private analyser: AnalyserNode | null = null
  private worklet: AudioWorkletNode | null = null
  private workletIdle = true
  private workletUnavailable = false
  private sampleRate = 24000
  private nextStart = 0
  private readonly sources = new Set<AudioBufferSourceNode>()
  private meter = new Float32Array(512)
  private referenceListener: ((samples: Float32Array, startWallMs: number) => void) | null = null
  private workletClockArmed = false
  private workletEndWallMs = 0

  setReferenceListener(listener: ((samples: Float32Array, startWallMs: number) => void) | null): void {
    this.referenceListener = listener
  }

  async ensure(sampleRate?: number): Promise<void> {
    if (sampleRate !== undefined && sampleRate > 0) this.sampleRate = sampleRate
    if (this.context !== null) {
      if (this.context.state === 'suspended') await this.context.resume().catch(() => undefined)
      return
    }
    const Ctor = (window as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext }).AudioContext
      ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (Ctor === undefined) throw new Error('audio-context-unavailable')
    let context: AudioContext | null = null
    try {
      context = new Ctor({ sampleRate: this.sampleRate })
    } catch {
      context = null
    }
    if (context === null) {
      try {
        context = new Ctor()
      } catch (error) {
        throw error instanceof Error ? error : new Error(String(error))
      }
    }
    const gain = context.createGain()
    const analyser = context.createAnalyser()
    analyser.fftSize = 512
    gain.connect(analyser)
    analyser.connect(context.destination)
    this.context = context
    this.gain = gain
    this.analyser = analyser
    this.worklet = await this.createWorklet(context, gain)
    await context.resume().catch(() => undefined)
  }

  setSampleRate(sampleRate: number): void {
    if (sampleRate > 0) this.sampleRate = sampleRate
  }

  pushBase64(base64Pcm: string): void {
    const context = this.context
    const gain = this.gain
    if (context === null || gain === null) return
    const floats = pcm16Base64ToFloat32(base64Pcm)
    if (floats.length === 0) return

    if (this.worklet !== null && context.sampleRate === this.sampleRate) {
      const reference = resampleLinear(floats, this.sampleRate, 16000)
      const startWallMs = this.reserveWorkletStart(context, floats.length)
      try {
        this.workletIdle = false
        this.worklet.port.postMessage({ type: 'push', samples: floats }, [floats.buffer as ArrayBuffer])
        this.emitReference(reference, startWallMs)
        return
      } catch {
        this.workletClockArmed = false
        this.workletEndWallMs = 0
        // The transfer list may have detached `floats`; re-decode before the fallback.
        const again = pcm16Base64ToFloat32(base64Pcm)
        if (again.length > 0) this.scheduleBuffer(context, gain, again)
        return
      }
    }
    this.scheduleBuffer(context, gain, floats)
  }

  private scheduleBuffer(context: AudioContext, gain: GainNode, samples: Float32Array): void {
    const buffer = context.createBuffer(1, samples.length, this.sampleRate)
    buffer.getChannelData(0).set(samples)
    const source = context.createBufferSource()
    source.buffer = buffer
    source.connect(gain)
    const when = Math.max(context.currentTime + 0.10, this.nextStart)
    source.start(when)
    this.nextStart = when + buffer.duration
    const outputLatencyMs = Math.max(0, (context.outputLatency ?? context.baseLatency ?? 0) * 1000)
    const startWallMs = performance.now() + Math.max(0, when - context.currentTime) * 1000 + outputLatencyMs
    this.emitReference(resampleLinear(samples, this.sampleRate, 16000), startWallMs)
    this.sources.add(source)
    source.onended = () => {
      this.sources.delete(source)
    }
  }

  /** True once every scheduled sample has finished playing. */
  isIdle(): boolean {
    const context = this.context
    if (context === null) return true
    if (this.worklet !== null && context.sampleRate === this.sampleRate) return this.workletIdle
    if (this.sources.size > 0) return false
    return context.currentTime >= this.nextStart - 0.02
  }

  level(): number {
    const analyser = this.analyser
    if (analyser === null) return 0
    analyser.getFloatTimeDomainData(this.meter)
    const value = rms(this.meter)
    return Math.max(0, Math.min(1, (Math.sqrt(value) - 0.02) * 3.6))
  }

  stopAll(): void {
    if (this.worklet !== null) {
      try {
        this.worklet.port.postMessage({ type: 'reset' })
      } catch {
        // ignore
      }
    }
    this.workletIdle = true
    for (const source of this.sources) {
      try {
        source.onended = null
        source.stop()
      } catch {
        // ignore already ended sources
      }
      try {
        source.disconnect()
      } catch {
        // ignore
      }
    }
    this.sources.clear()
    this.nextStart = 0
    this.workletClockArmed = false
    this.workletEndWallMs = 0
    if (this.meter.length > 0) this.meter.fill(0)
  }

  async close(): Promise<void> {
    this.stopAll()
    const context = this.context
    const worklet = this.worklet
    this.context = null
    this.gain = null
    this.analyser = null
    this.worklet = null
    this.workletUnavailable = false
    try {
      worklet?.disconnect()
    } catch {
      // ignore
    }
    if (context !== null) {
      try {
        await context.close()
      } catch {
        // ignore
      }
    }
  }

  private async createWorklet(context: AudioContext, gain: GainNode): Promise<AudioWorkletNode | null> {
    if (this.workletUnavailable) return null
    if (
      typeof Blob === 'undefined'
      || typeof URL === 'undefined'
      || typeof AudioWorkletNode === 'undefined'
      || context.audioWorklet === undefined
      || typeof context.audioWorklet.addModule !== 'function'
    ) {
      this.workletUnavailable = true
      return null
    }
    let url: string | null = null
    try {
      url = URL.createObjectURL(new Blob([WORKLET_SOURCE], { type: 'application/javascript' }))
      await context.audioWorklet.addModule(url)
      const node = new AudioWorkletNode(context, WORKLET_NAME, {
        numberOfInputs: 0,
        numberOfOutputs: 1,
        outputChannelCount: [1],
      })
      node.port.onmessage = (event: MessageEvent) => {
        const data = event.data as { type?: string } | null
        if (data?.type === 'idle') {
          this.workletIdle = true
          this.workletClockArmed = false
          this.workletEndWallMs = 0
        }
      }
      node.connect(gain)
      this.workletIdle = true
      return node
    } catch {
      this.workletUnavailable = true
      return null
    } finally {
      if (url !== null) {
        try {
          URL.revokeObjectURL(url)
        } catch {
          // ignore
        }
      }
    }
  }

  private reserveWorkletStart(context: AudioContext, sampleCount: number): number {
    const now = performance.now()
    const latencyMs = Math.min(
      300,
      Math.max(12, ((context.baseLatency ?? 0) + (context.outputLatency ?? 0)) * 1000),
    )
    let startWallMs: number
    if (!this.workletClockArmed || this.workletEndWallMs <= now + 4) {
      startWallMs = now + latencyMs
      this.workletClockArmed = true
    } else {
      startWallMs = this.workletEndWallMs
    }
    this.workletEndWallMs = startWallMs + (sampleCount / this.sampleRate) * 1000
    return startWallMs
  }

  private emitReference(samples: Float32Array, startWallMs: number): void {
    const listener = this.referenceListener
    if (listener === null || samples.length === 0) return
    try {
      listener(samples, startWallMs)
    } catch {
      // Echo reference bookkeeping must never interrupt playback.
    }
  }
}


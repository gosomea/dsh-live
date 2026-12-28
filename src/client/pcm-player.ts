/** Gapless scheduled playback for streamed 16-bit mono PCM, plus an output level meter. */
import { pcm16Base64ToFloat32, rms } from './audio-dsp.ts'

export class PcmPlayer {
  private context: AudioContext | null = null
  private gain: GainNode | null = null
  private analyser: AnalyserNode | null = null
  private sampleRate = 24000
  private nextStart = 0
  private readonly sources = new Set<AudioBufferSourceNode>()
  private meter = new Float32Array(512)

  async ensure(sampleRate?: number): Promise<void> {
    if (sampleRate !== undefined && sampleRate > 0) this.sampleRate = sampleRate
    if (this.context !== null) {
      if (this.context.state === 'suspended') await this.context.resume().catch(() => undefined)
      return
    }
    const Ctor = (window as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext }).AudioContext
      ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (Ctor === undefined) throw new Error('audio-context-unavailable')
    const context = new Ctor()
    const gain = context.createGain()
    const analyser = context.createAnalyser()
    analyser.fftSize = 512
    gain.connect(analyser)
    analyser.connect(context.destination)
    this.context = context
    this.gain = gain
    this.analyser = analyser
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
    const buffer = context.createBuffer(1, floats.length, this.sampleRate)
    buffer.getChannelData(0).set(floats)
    const source = context.createBufferSource()
    source.buffer = buffer
    source.connect(gain)
    const when = Math.max(context.currentTime + 0.035, this.nextStart)
    source.start(when)
    this.nextStart = when + buffer.duration
    this.sources.add(source)
    source.onended = () => {
      this.sources.delete(source)
    }
  }

  /** True once every scheduled frame has finished playing. */
  isIdle(): boolean {
    const context = this.context
    if (context === null) return true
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
    if (this.meter.length > 0) this.meter.fill(0)
  }

  async close(): Promise<void> {
    this.stopAll()
    const context = this.context
    this.context = null
    this.gain = null
    this.analyser = null
    if (context !== null) {
      try {
        await context.close()
      } catch {
        // ignore
      }
    }
  }
}


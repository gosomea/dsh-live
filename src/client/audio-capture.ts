/**
 * Continuous microphone capture with an energy VAD. Frames are collected at
 * the browser's native AudioContext rate and resampled to 16 kHz only when an
 * utterance finishes, so normal capture never copies or resamples twice.
 */
import { rms, resampleLinear } from './audio-dsp.ts'

export interface MicEvents {
  onLevel(level: number): void
  onSpeechStart(): void
  onSpeechEnd(samples: Float32Array): void
  onError(error: Error): void
}

const TARGET_RATE = 16000
const PREROLL_MS = 450
// A full second of quiet ends a turn: long enough for a natural pause after a
// question mark or a clause, short enough to feel responsive in conversation.
const END_SILENCE_MS = 1000
const MIN_UTTERANCE_MS = 320
const MAX_UTTERANCE_MS = 18000
const START_FRAMES = 3
const CALIBRATION_MS = 600

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

function concatFrames(frames: readonly Float32Array[]): Float32Array {
  let length = 0
  for (const frame of frames) length += frame.length
  const out = new Float32Array(length)
  let offset = 0
  for (const frame of frames) {
    out.set(frame, offset)
    offset += frame.length
  }
  return out
}

export class MicCapture {
  private stream: MediaStream | null = null
  private context: AudioContext | null = null
  private source: MediaStreamAudioSourceNode | null = null
  private processor: ScriptProcessorNode | null = null
  private inputRate = 48000
  private frameMs = 42
  private running = false
  private muted = false
  private noiseFloor = 0.006
  private calibrationMs = 0
  private preRoll: Float32Array[] = []
  private preRollSamples = 0
  private utterance: Float32Array[] = []
  private utteranceSamples = 0
  private speaking = false
  private voicedFrames = 0
  private silentFrames = 0
  private smoothedLevel = 0
  private lastLevelAt = 0
  private deviceEnded: (() => void) | null = null

  constructor(private readonly events: MicEvents) {}

  get level(): number {
    return this.smoothedLevel
  }

  get active(): boolean {
    return this.running
  }

  async start(): Promise<void> {
    if (this.running) return
    if (typeof navigator === 'undefined' || navigator.mediaDevices?.getUserMedia === undefined) {
      throw new Error('microphone-unavailable')
    }
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
      video: false,
    })
    const Ctor = (window as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext }).AudioContext
      ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (Ctor === undefined) {
      stopTracks(stream)
      throw new Error('audio-context-unavailable')
    }
    let context: AudioContext
    try {
      context = new Ctor()
    } catch (error) {
      stopTracks(stream)
      throw error
    }
    try {
      await context.resume().catch(() => undefined)
      const source = context.createMediaStreamSource(stream)
      const processor = context.createScriptProcessor(2048, 1, 1)
      this.inputRate = context.sampleRate
      this.frameMs = (2048 / context.sampleRate) * 1000
      processor.onaudioprocess = (event: AudioProcessingEvent): void => {
        const input = event.inputBuffer.getChannelData(0)
        this.processFrame(new Float32Array(input))
      }
      source.connect(processor)
      processor.connect(context.destination)
      this.stream = stream
      this.context = context
      this.source = source
      this.processor = processor
      this.running = true
    } catch (error) {
      stopTracks(stream)
      try {
        await context.close()
      } catch {
        // ignore cleanup failure
      }
      throw error
    }
    const track = stream.getAudioTracks()[0]
    if (track !== undefined) {
      this.deviceEnded = () => {
        if (this.running) this.events.onError(new Error('microphone-interrupted'))
      }
      track.addEventListener('ended', this.deviceEnded, { once: true })
    }
  }

  setMuted(muted: boolean): void {
    this.muted = muted
    if (muted) this.resetSpeech()
  }

  async stop(): Promise<void> {
    if (!this.running && this.context === null) return
    this.running = false
    const track = this.stream?.getAudioTracks()[0]
    if (track !== undefined && this.deviceEnded !== null) track.removeEventListener('ended', this.deviceEnded)
    this.deviceEnded = null
    try {
      this.processor?.disconnect()
    } catch {
      // ignore
    }
    try {
      this.source?.disconnect()
    } catch {
      // ignore
    }
    if (this.processor !== null) this.processor.onaudioprocess = null
    if (this.stream !== null) stopTracks(this.stream)
    this.stream = null
    this.source = null
    this.processor = null
    const context = this.context
    this.context = null
    this.resetSpeech()
    this.preRoll = []
    this.preRollSamples = 0
    this.smoothedLevel = 0
    if (context !== null) {
      try {
        await context.close()
      } catch {
        // ignore
      }
    }
  }

  private processFrame(frame: Float32Array): void {
    if (!this.running) return
    const level = rms(frame)
    const target = clamp((Math.sqrt(level) - 0.045) * 4.4, 0, 1)
    this.smoothedLevel = this.smoothedLevel * 0.7 + target * 0.3
    const now = performance.now()
    if (now - this.lastLevelAt >= 50) {
      this.lastLevelAt = now
      this.events.onLevel(this.smoothedLevel)
    }
    if (this.muted) {
      this.resetSpeech()
      return
    }

    const threshold = clamp(this.noiseFloor * 2.6 + 0.006, 0.013, 0.08)
    if (!this.speaking) {
      if (this.calibrationMs < CALIBRATION_MS) {
        this.calibrationMs += this.frameMs
        if (level < threshold * 1.8) this.noiseFloor = this.noiseFloor * 0.9 + level * 0.1
      } else if (level < threshold * 0.9) {
        this.noiseFloor = this.noiseFloor * 0.985 + level * 0.015
      }
      this.appendPreRoll(frame)
      if (level > threshold) this.voicedFrames += 1
      else this.voicedFrames = 0
      if (this.voicedFrames >= START_FRAMES) {
        this.speaking = true
        this.voicedFrames = 0
        this.silentFrames = 0
        this.utterance = this.preRoll.slice()
        this.utteranceSamples = this.preRollSamples
        this.preRoll = []
        this.preRollSamples = 0
        try {
          this.events.onSpeechStart()
        } catch {
          // listeners must not break capture
        }
      }
      return
    }

    this.utterance.push(frame)
    this.utteranceSamples += frame.length
    if (level < threshold * 0.72) this.silentFrames += 1
    else this.silentFrames = 0
    const durationMs = (this.utteranceSamples / this.inputRate) * 1000
    const silentMs = this.silentFrames * this.frameMs
    if (silentMs >= END_SILENCE_MS || durationMs >= MAX_UTTERANCE_MS) {
      this.finishUtterance(silentMs)
    }
  }

  private appendPreRoll(frame: Float32Array): void {
    this.preRoll.push(frame)
    this.preRollSamples += frame.length
    const limit = Math.round((PREROLL_MS / 1000) * this.inputRate)
    while (this.preRollSamples > limit && this.preRoll.length > 1) {
      const removed = this.preRoll.shift() as Float32Array
      this.preRollSamples -= removed.length
    }
  }

  private finishUtterance(silentMs: number): void {
    const keepTrailingFrames = Math.max(0, Math.round((silentMs - 120) / this.frameMs))
    const frames = keepTrailingFrames > 0
      ? this.utterance.slice(0, Math.max(1, this.utterance.length - keepTrailingFrames))
      : this.utterance.slice()
    const raw = concatFrames(frames)
    const durationMs = (raw.length / this.inputRate) * 1000
    this.resetSpeech()
    if (durationMs < MIN_UTTERANCE_MS) return
    const samples = resampleLinear(raw, this.inputRate, TARGET_RATE)
    try {
      this.events.onSpeechEnd(samples)
    } catch {
      // listener failure does not affect capture state
    }
  }

  private resetSpeech(): void {
    this.speaking = false
    this.voicedFrames = 0
    this.silentFrames = 0
    this.utterance = []
    this.utteranceSamples = 0
  }
}

function stopTracks(stream: MediaStream): void {
  for (const track of stream.getTracks()) track.stop()
}


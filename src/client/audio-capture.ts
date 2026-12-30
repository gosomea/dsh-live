/**
 * Continuous 16 kHz microphone capture with an energy VAD and EchoGuard.
 *
 * The microphone stays live while the assistant speaks. EchoGuard subtracts
 * this page's playback from the microphone and exposes only real double-talk
 * as a barge-in candidate.
 */
import { rms, resampleLinear } from './audio-dsp.ts'
import { EchoGuard } from './echo-guard.ts'
import type { EchoGuardTraceFrame } from './echo-guard.ts'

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
const START_MS = 140
const BARGE_CONFIRM_MS = 110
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
  private frameMs = 64
  private running = false
  private muted = false
  private noiseFloor = 0.006
  private calibrationMs = 0
  private preRoll: Float32Array[] = []
  private preRollSamples = 0
  private utterance: Float32Array[] = []
  private utteranceSamples = 0
  private speaking = false
  private voicedMs = 0
  private silentFrames = 0
  private bargeFrames: Float32Array[] = []
  private bargeSamples = 0
  private bargeMs = 0
  private smoothedLevel = 0
  private lastLevelAt = 0
  private deviceEnded: (() => void) | null = null

  constructor(
    private readonly events: MicEvents,
    private readonly echoGuard: EchoGuard = new EchoGuard(),
  ) {}

  get level(): number {
    return this.smoothedLevel
  }

  get active(): boolean {
    return this.running
  }

  get echoSnapshot(): Record<string, number | boolean> {
    return this.echoGuard.snapshot()
  }

  get echoTrace(): readonly EchoGuardTraceFrame[] {
    return this.echoGuard.recentFrames(500)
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
      context = new Ctor({ sampleRate: TARGET_RATE })
    } catch (primaryError) {
      try {
        context = new Ctor()
      } catch {
        stopTracks(stream)
        throw primaryError instanceof Error ? primaryError : new Error(String(primaryError))
      }
    }
    try {
      await context.resume().catch(() => undefined)
      const source = context.createMediaStreamSource(stream)
      const processor = context.createScriptProcessor(1024, 1, 1)
      const contextRate = context.sampleRate
      processor.onaudioprocess = (event: AudioProcessingEvent): void => {
        const input = event.inputBuffer.getChannelData(0)
        const raw = new Float32Array(input)
        const frame = contextRate === TARGET_RATE ? raw : resampleLinear(raw, contextRate, TARGET_RATE)
        this.processFrame(frame)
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
    if (muted) {
      this.resetSpeech()
      this.clearBarge()
    }
  }

  /**
   * Inform EchoGuard whether assistant audio (official PCM or system speech)
   * is currently playing. Capture keeps running in both states.
   */
  setPlaybackActive(active: boolean): void {
    this.echoGuard.setPlaybackActive(active, performance.now())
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
    this.clearBarge()
    this.preRoll = []
    this.preRollSamples = 0
    this.smoothedLevel = 0
    this.echoGuard.reset()
    if (context !== null) {
      try {
        await context.close()
      } catch {
        // ignore
      }
    }
  }

  private processFrame(frame: Float32Array): void {
    if (!this.running || frame.length === 0) return
    const now = performance.now()
    const durationMs = (frame.length / TARGET_RATE) * 1000
    this.frameMs = durationMs
    const echo = this.echoGuard.process(frame, now - durationMs)
    const cleaned = echo.samples
    const cleanedRms = rms(cleaned)
    const level = echo.active && !echo.doubleTalk ? Math.min(cleanedRms, 0.008) : cleanedRms
    const target = clamp((Math.sqrt(level) - 0.045) * 4.4, 0, 1)
    this.smoothedLevel = this.smoothedLevel * 0.7 + target * 0.3
    if (now - this.lastLevelAt >= 50) {
      this.lastLevelAt = now
      this.events.onLevel(this.smoothedLevel)
    }
    if (this.muted) {
      this.resetSpeech()
      this.clearBarge()
      return
    }

    const threshold = clamp(this.noiseFloor * 2.6 + 0.006, 0.013, 0.08)
    if (!this.speaking && echo.active) {
      if (echo.doubleTalk) {
        this.bargeFrames.push(cleaned)
        this.bargeSamples += cleaned.length
        this.bargeMs += durationMs
        this.trimBarge()
        if (this.bargeMs >= BARGE_CONFIRM_MS) {
          this.speaking = true
          this.voicedMs = 0
          this.silentFrames = 0
          this.utterance = this.bargeFrames.slice()
          this.utteranceSamples = this.bargeSamples
          this.preRoll = []
          this.preRollSamples = 0
          this.clearBarge()
          try {
            this.events.onSpeechStart()
          } catch {
            // listeners must not break capture
          }
        }
      } else {
        this.clearBarge()
      }
      return
    }

    if (!this.speaking) {
      if (this.calibrationMs < CALIBRATION_MS) {
        this.calibrationMs += durationMs
        if (level < threshold * 1.8) this.noiseFloor = this.noiseFloor * 0.9 + level * 0.1
      } else if (level < threshold * 0.9) {
        this.noiseFloor = this.noiseFloor * 0.985 + level * 0.015
      }
      this.appendPreRoll(cleaned)
      if (level > threshold) this.voicedMs += durationMs
      else this.voicedMs = 0
      if (this.voicedMs >= START_MS) {
        this.speaking = true
        this.voicedMs = 0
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

    this.utterance.push(cleaned)
    this.utteranceSamples += cleaned.length
    if (level < threshold * 0.72) this.silentFrames += 1
    else this.silentFrames = 0
    const utteranceDurationMs = (this.utteranceSamples / TARGET_RATE) * 1000
    const silentMs = this.silentFrames * this.frameMs
    if (silentMs >= END_SILENCE_MS || utteranceDurationMs >= MAX_UTTERANCE_MS) {
      this.finishUtterance(silentMs)
    }
  }

  private appendPreRoll(frame: Float32Array): void {
    this.preRoll.push(frame)
    this.preRollSamples += frame.length
    const limit = Math.round((PREROLL_MS / 1000) * TARGET_RATE)
    while (this.preRollSamples > limit && this.preRoll.length > 1) {
      const removed = this.preRoll.shift() as Float32Array
      this.preRollSamples -= removed.length
    }
  }

  private trimBarge(): void {
    const limit = Math.round((PREROLL_MS / 1000) * TARGET_RATE)
    while (this.bargeSamples > limit && this.bargeFrames.length > 1) {
      const removed = this.bargeFrames.shift() as Float32Array
      this.bargeSamples -= removed.length
    }
  }

  private clearBarge(): void {
    this.bargeFrames = []
    this.bargeSamples = 0
    this.bargeMs = 0
  }

  private finishUtterance(silentMs: number): void {
    const keepTrailingFrames = Math.max(0, Math.round((silentMs - 120) / this.frameMs))
    const frames = keepTrailingFrames > 0
      ? this.utterance.slice(0, Math.max(1, this.utterance.length - keepTrailingFrames))
      : this.utterance.slice()
    const raw = concatFrames(frames)
    const durationMs = (raw.length / TARGET_RATE) * 1000
    this.resetSpeech()
    if (durationMs < MIN_UTTERANCE_MS) return
    try {
      this.events.onSpeechEnd(raw)
    } catch {
      // listener failure does not affect capture state
    }
  }

  private resetSpeech(): void {
    this.speaking = false
    this.voicedMs = 0
    this.silentFrames = 0
    this.utterance = []
    this.utteranceSamples = 0
  }
}

function stopTracks(stream: MediaStream): void {
  for (const track of stream.getTracks()) track.stop()
}

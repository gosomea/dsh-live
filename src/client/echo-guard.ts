/**
 * Full-duplex echo guard.
 *
 * Keeps the microphone live while the assistant speaks, subtracts the page's
 * own playback from the microphone with NLMS, and only labels strong residual
 * energy as double-talk when it is not explained by the speaker reference.
 */
import { rms } from './audio-dsp.ts'
import { NlmsAec, estimateBulkDelay } from './aec.ts'

const SAMPLE_RATE = 16000
const HISTORY_MS = 42000
const ESTIMATE_WINDOW_SAMPLES = 8000
const FIRST_ESTIMATE_SAMPLES = 7200
const ESTIMATE_INTERVAL_MS = 1200
const HISTORY_FOR_CORRELATION = 2048
const LOCK_TRAIN_MS = 900

export interface EchoGuardOptions {
  sampleRate?: number
  tailMs?: number
  gateDb?: number
  warmupMs?: number
  calibrationMs?: number
  minAbsoluteRms?: number
}

export interface EchoGuardFrame {
  readonly samples: Float32Array
  readonly active: boolean
  readonly tails: boolean
  readonly doubleTalk: boolean
  readonly residualRms: number
  readonly rawRms: number
  readonly echoFloorRms: number
  readonly peakRms: number
  readonly delayMs: number
  readonly referenceRms: number
  readonly correlation: number
  readonly echoReductionDb: number
}

interface ReferenceSegment {
  readonly startWallMs: number
  readonly samples: Float32Array
}

interface WorkingReference {
  readonly samples: Float32Array
  readonly rms: number
}

export interface EchoGuardTraceFrame {
  readonly wallMs: number
  readonly referenceRms: number
  readonly rawRms: number
  readonly residualRms: number
  readonly echoFloorRms: number
  readonly peakRms: number
  readonly correlation: number
  readonly echoReductionDb: number
  readonly delayMs: number
  readonly doubleTalk: boolean
  readonly candidate: boolean
  readonly streak: number
  readonly frozen: boolean
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

function normalizedCorrelation(left: Float32Array, right: Float32Array): number {
  const length = Math.min(left.length, right.length)
  if (length === 0) return 0
  let leftMean = 0
  let rightMean = 0
  for (let index = 0; index < length; index++) {
    leftMean += left[index] as number
    rightMean += right[index] as number
  }
  leftMean /= length
  rightMean /= length
  let product = 0
  let leftEnergy = 0
  let rightEnergy = 0
  for (let index = 0; index < length; index++) {
    const leftValue = (left[index] as number) - leftMean
    const rightValue = (right[index] as number) - rightMean
    product += leftValue * rightValue
    leftEnergy += leftValue * leftValue
    rightEnergy += rightValue * rightValue
  }
  if (leftEnergy < 1e-10 || rightEnergy < 1e-10) return 0
  return clamp(product / Math.sqrt(leftEnergy * rightEnergy), -1, 1)
}

export class EchoGuard {
  private readonly sampleRate: number
  private readonly tailMs: number
  private readonly gateRatio: number
  private readonly warmupMs: number
  private readonly calibrationMs: number
  private readonly minAbsoluteRms: number
  private readonly aec: NlmsAec
  private segments: ReferenceSegment[] = []
  private referenceSamples = 0
  private playing = false
  private playbackBeganAt = 0
  private playbackEndedAt = 0
  private suppressUntilMs = 0
  private lastActiveAt = 0
  private delaySamples = 0
  private delayLocked = false
  private lastEstimateAt = 0
  private floorFastUntilMs = 0
  private lockTrainMs = 0
  private estimateMic: number[] = []
  private estimateRef: number[] = []
  private echoFloorRms = 0
  private peakRms = 0
  private noiseFloorRms = 0.004
  private residualHistory: number[] = []
  private referenceHistory: number[] = []
  private lastDelayPeak = 0
  private lastReferenceRms = 0
  private lastCorrelation = 0
  private lastResidualRms = 0
  private lastRawRms = 0
  private lastDoubleTalk = false
  private candidateStreak = 0
  private doubleTalkHoldUntilMs = 0
  private lastActive = false
  private lastTails = false
  private echoReductionDb = 0
  private trace: EchoGuardTraceFrame[] = []

  constructor(options: EchoGuardOptions = {}) {
    this.sampleRate = Math.max(8000, options.sampleRate ?? SAMPLE_RATE)
    this.tailMs = Math.max(0, options.tailMs ?? 420)
    this.gateRatio = Math.pow(10, (options.gateDb ?? 6) / 20)
    this.warmupMs = Math.max(0, options.warmupMs ?? 620)
    this.calibrationMs = Math.max(0, options.calibrationMs ?? 900)
    this.minAbsoluteRms = Math.max(0.002, options.minAbsoluteRms ?? 0.04)
    this.aec = new NlmsAec({ filterLength: 1280, delay: 0, step: 0.1 })
  }

  reset(): void {
    this.segments = []
    this.referenceSamples = 0
    this.playing = false
    this.playbackBeganAt = 0
    this.playbackEndedAt = 0
    this.suppressUntilMs = 0
    this.lastActiveAt = 0
    this.delaySamples = 0
    this.delayLocked = false
    this.lastEstimateAt = 0
    this.floorFastUntilMs = 0
    this.lockTrainMs = 0
    this.estimateMic = []
    this.estimateRef = []
    this.echoFloorRms = 0
    this.peakRms = 0
    this.noiseFloorRms = 0.004
    this.residualHistory = []
    this.referenceHistory = []
    this.lastDelayPeak = 0
    this.lastReferenceRms = 0
    this.lastCorrelation = 0
    this.lastResidualRms = 0
    this.lastRawRms = 0
    this.lastDoubleTalk = false
    this.candidateStreak = 0
    this.doubleTalkHoldUntilMs = 0
    this.lastActive = false
    this.lastTails = false
    this.echoReductionDb = 0
    this.trace = []
    this.aec.reset()
  }

  /**
   * Add PCM that is scheduled to leave the speakers at `startWallMs`.
   * Times use the same clock as `performance.now()`.
   */
  addReference(samples: Float32Array, startWallMs: number): void {
    if (samples.length === 0 || !Number.isFinite(startWallMs)) return
    const copy = new Float32Array(samples)
    const previous = this.segments.at(-1)
    let alignedStart = startWallMs
    if (previous !== undefined) {
      const previousEnd = previous.startWallMs + (previous.samples.length / this.sampleRate) * 1000
      const gapMs = alignedStart - previousEnd
      if (gapMs <= 0) {
        // Small overlaps from a worklet clock restart are clamped so segments
        // never double-count the same wall time. Positive gaps are always kept
        // verbatim: even a few ms per chunk would otherwise accumulate into a
        // large phase drift against the real speaker output.
        alignedStart = previousEnd
      }
    }
    this.segments.push({ startWallMs: alignedStart, samples: copy })
    this.referenceSamples += copy.length
    const historySamples = Math.round((HISTORY_MS / 1000) * this.sampleRate)
    while (this.referenceSamples - (this.segments[0]?.samples.length ?? 0) > historySamples && this.segments.length > 1) {
      const removed = this.segments.shift() as ReferenceSegment
      this.referenceSamples -= removed.samples.length
    }
  }

  setPlaybackActive(active: boolean, nowMs = performance.now()): void {
    if (active) {
      if (!this.playing) {
        this.playing = true
        this.playbackBeganAt = nowMs
        if (this.delayLocked && nowMs - this.lastActiveAt > 1200) {
          // A new answer after a real pause: retrain the FIR from a clean state
          // while suppressing barge-in for the brief convergence window.
          this.lockTrainMs = 0
          this.aec.reset()
          this.peakRms = 0
          this.candidateStreak = 0
          this.lastDoubleTalk = false
        }
      }
      this.lastActiveAt = nowMs
    } else if (this.playing) {
      this.playing = false
      this.playbackEndedAt = nowMs
      this.lastActiveAt = nowMs
    }
  }

  /** True while playback or its residual echo tail is still active. */
  isActive(nowMs = performance.now()): boolean {
    if (this.playing) return true
    return this.playbackEndedAt > 0 && nowMs < this.playbackEndedAt + this.tailMs
  }

  /** Diagnostics for tests and the optional browser debug surface. */
  snapshot(): Record<string, number | boolean> {
    return {
      active: this.lastActive,
      tails: this.lastTails,
      doubleTalk: this.lastDoubleTalk,
      residualRms: this.lastResidualRms,
      rawRms: this.lastRawRms,
      echoFloorRms: this.echoFloorRms,
      peakRms: this.peakRms,
      delayMs: (this.delaySamples / this.sampleRate) * 1000,
      delayLocked: this.delayLocked,
      delayPeak: this.lastDelayPeak,
      referenceRms: this.lastReferenceRms,
      correlation: this.lastCorrelation,
      echoReductionDb: this.echoReductionDb,
    }
  }

  recentFrames(limit = 500): readonly EchoGuardTraceFrame[] {
    return this.trace.slice(-limit)
  }

  getReferenceTimeline(): readonly { startWallMs: number; length: number }[] {
    return this.segments.map(segment => ({ startWallMs: segment.startWallMs, length: segment.samples.length }))
  }

  /**
   * Consume one microphone frame. `frameStartWallMs` is the wall-clock time of
   * the first sample in the frame, not the callback completion time.
   */
  process(microphone: Float32Array, frameStartWallMs = performance.now()): EchoGuardFrame {
    const length = microphone.length
    if (length === 0) {
      return {
        samples: new Float32Array(0),
        active: false,
        tails: false,
        doubleTalk: false,
        residualRms: 0,
        rawRms: 0,
        echoFloorRms: this.echoFloorRms,
        peakRms: 0,
        delayMs: (this.delaySamples / this.sampleRate) * 1000,
        referenceRms: 0,
        correlation: 0,
        echoReductionDb: 0,
      }
    }
    const raw = new Float32Array(length)
    let invalid = false
    for (let index = 0; index < length; index++) {
      const value = microphone[index] as number
      if (Number.isFinite(value)) raw[index] = value
      else invalid = true
    }
    const rawRms = rms(raw)
    const durationMs = (length / this.sampleRate) * 1000
    const active = this.isActive(frameStartWallMs)
    const tails = !this.playing && active
    const activeForMs = this.playing
      ? Math.max(0, frameStartWallMs + durationMs - this.playbackBeganAt)
      : 0

    if (!active) {
      if (!invalid && rawRms < Math.max(0.025, this.noiseFloorRms * 2.5)) {
        this.noiseFloorRms = this.noiseFloorRms * 0.975 + rawRms * 0.025
      }
      this.peakRms = 0
      this.residualHistory = []
      this.referenceHistory = []
      this.aec.setFrozen(false)
      this.candidateStreak = 0
      const samples = raw
      this.lastActive = false
      this.lastTails = false
      this.lastDoubleTalk = false
      this.lastResidualRms = rawRms
      this.lastRawRms = rawRms
      this.lastReferenceRms = 0
      this.lastCorrelation = 0
      this.echoReductionDb = 0
      return {
        samples,
        active: false,
        tails: false,
        doubleTalk: false,
        residualRms: rawRms,
        rawRms,
        echoFloorRms: this.echoFloorRms,
        peakRms: 0,
        delayMs: (this.delaySamples / this.sampleRate) * 1000,
        referenceRms: 0,
        correlation: 0,
        echoReductionDb: 0,
      }
    }

    const rawReference = this.referenceWindowAt(frameStartWallMs, length)
    if (this.playing && rawRms > 0.0005) {
      this.collectDelayEstimate(raw, rawReference, frameStartWallMs)
    }
    const alignedReference = this.delaySamples > 0
      ? this.referenceWindowAt(frameStartWallMs - (this.delaySamples / this.sampleRate) * 1000, length)
      : rawReference
    const referenceEnergy = rms(alignedReference)
    this.lastReferenceRms = referenceEnergy
    if (this.delayLocked && referenceEnergy > 0.002) {
      this.lockTrainMs = Math.min(LOCK_TRAIN_MS + 1, this.lockTrainMs + durationMs)
    }
    // Never let NLMS walk weights while the echo path is unaligned: an
    // unmodelled bulk delay makes an adaptive FIR drift and produce huge
    // phantom residuals. Before lock, pass the microphone through and let the
    // floor gate plus warm-up protect barge-in.
    const useAec = this.delayLocked && referenceEnergy > 0.0005
    let cleaned = useAec ? this.aec.process(raw, alignedReference) : raw
    let residualRms = rms(cleaned)
    // A misaligned/transient filter update must never inject phantom energy
    // into the VAD; when the FIR makes the signal worse, fall back to raw mic
    // for this frame and let the echo floor gate handle it.
    if (useAec && residualRms > rawRms * 1.18) {
      cleaned = raw
      residualRms = rawRms
    }
    const echoReductionDb = useAec && referenceEnergy > 0.0005
      ? 20 * Math.log10(Math.max(1e-5, rawRms) / Math.max(1e-5, residualRms))
      : 0
    this.echoReductionDb = Number.isFinite(echoReductionDb) ? clamp(echoReductionDb, -30, 40) : 0

    // Keep a short history of residual and aligned reference so a quiet echo
    // tail can still be recognized as self-audio after NLMS.
    this.residualHistory.push(...cleaned)
    this.referenceHistory.push(...alignedReference)
    while (this.residualHistory.length > HISTORY_FOR_CORRELATION) {
      this.residualHistory.shift()
      this.referenceHistory.shift()
    }
    const correlation = normalizedCorrelation(
      Float32Array.from(this.residualHistory),
      Float32Array.from(this.referenceHistory),
    )
    this.lastCorrelation = correlation

    const peakDecay = Math.pow(0.82, durationMs / 64)
    const floorAlpha = 1 - Math.pow(0.965, durationMs / 64)
    const calibrationAlpha = Math.pow(0.72, durationMs / 64)
    this.peakRms = Math.max(this.peakRms * peakDecay, residualRms)

    const delayRelock = frameStartWallMs + durationMs < this.suppressUntilMs
    const lockTraining = this.delayLocked && this.lockTrainMs < LOCK_TRAIN_MS
    const inWarmup = activeForMs < this.warmupMs || delayRelock || lockTraining
    const isCalibrating = activeForMs < this.calibrationMs
    const echoFloor = Math.max(this.echoFloorRms, this.noiseFloorRms * 1.8)
    const threshold = Math.max(
      echoFloor * this.gateRatio,
      this.noiseFloorRms * 2.8,
      this.minAbsoluteRms,
    )
    // A residual that still correlates with the playback reference is residual
    // echo (or an NLMS transient), not the user. User speech is independent of
    // the TTS waveform, so its correlation sits close to zero.
    const echoCorrelated = referenceEnergy > 0.004 && Math.abs(correlation) > 0.22
    // A healthy canceller removing >7 dB of correlation is still explaining
    // the sound; a small residual bump is echo leakage, not double-talk.
    // Real speech over playback pushes raw-vs-residual energy below that.
    const aecExplainsSignal = useAec
      && referenceEnergy > 0.012
      && this.echoReductionDb > 2.5
    const candidateRaw = !inWarmup
      && !invalid
      && this.peakRms > threshold
      && residualRms > threshold * 0.58
      && !echoCorrelated
      && !aecExplainsSignal
    this.candidateStreak = candidateRaw ? this.candidateStreak + 1 : 0
    const heldDoubleTalk = frameStartWallMs < this.doubleTalkHoldUntilMs
    const doubleTalk = heldDoubleTalk
      || (candidateRaw && (this.lastDoubleTalk || this.candidateStreak >= 3))
    if (candidateRaw && doubleTalk) {
      this.doubleTalkHoldUntilMs = Math.max(this.doubleTalkHoldUntilMs, frameStartWallMs + 420)
    }

    if (!invalid) {
      const baseNoise = this.noiseFloorRms * 1.6
      const fastFloor = isCalibrating || lockTraining || frameStartWallMs < this.floorFastUntilMs
      const hasReference = referenceEnergy > 0.0008
      if (this.echoFloorRms === 0) {
        this.echoFloorRms = Math.max(residualRms, baseNoise)
      } else if (!candidateRaw && !doubleTalk) {
        if (this.delayLocked && hasReference) {
          // With an aligned reference the residual should be close to the
          // true echo floor. Track it in both directions so a converged AEC
          // is not held hostage by its first few large warm-up frames.
          const alpha = fastFloor ? 0.12 : floorAlpha
          if (residualRms > this.echoFloorRms) {
            // Above the floor, adapt slowly: a human speaking over TTS is a
            // rising residual too, and a fast tracker would swallow the very
            // onset that should trigger barge-in.
            const rise = fastFloor ? alpha : Math.min(0.018, alpha * 0.45)
            this.echoFloorRms += (residualRms - this.echoFloorRms) * rise
          } else {
            const quietReference = referenceEnergy < 0.005
            const fall = fastFloor
              ? alpha
              : Math.min(0.06, alpha * 1.25) * (quietReference ? 0.12 : 1)
            this.echoFloorRms += (residualRms - this.echoFloorRms) * fall
          }
          if (this.echoFloorRms < baseNoise) this.echoFloorRms = baseNoise
        } else if (inWarmup) {
          // System speech (or the first unaligned frames) has no reference to
          // calibrate against: follow loud syllables up, keep short gaps.
          this.echoFloorRms = Math.max(
            this.echoFloorRms * Math.pow(0.992, durationMs / 64),
            residualRms * 0.92,
            this.echoFloorRms * (1 - calibrationAlpha) + residualRms * calibrationAlpha,
          )
        } else {
          const slowDecay = Math.pow(0.995, durationMs / 64)
          const next = this.echoFloorRms + (residualRms - this.echoFloorRms) * floorAlpha
          this.echoFloorRms = Math.max(
            this.echoFloorRms * slowDecay,
            residualRms > this.echoFloorRms ? this.echoFloorRms + (residualRms - this.echoFloorRms) * 0.35 : next,
            residualRms > this.echoFloorRms ? residualRms * 0.86 : 0,
            baseNoise,
          )
        }
      }
    }
    this.aec.setFrozen(doubleTalk || !this.delayLocked)
    if (doubleTalk) {
      // A confirmed candidate must survive the next onset check without the
      // decaying peak falling under the gate in a syllable gap.
      this.peakRms = Math.max(this.peakRms, residualRms)
    }

    this.lastActive = true
    this.lastTails = tails
    this.lastDoubleTalk = doubleTalk
    this.lastResidualRms = residualRms
    this.lastRawRms = rawRms
    this.trace.push({
      wallMs: frameStartWallMs,
      referenceRms: referenceEnergy,
      rawRms,
      residualRms,
      echoFloorRms: this.echoFloorRms,
      peakRms: this.peakRms,
      correlation,
      echoReductionDb: this.echoReductionDb,
      delayMs: (this.delaySamples / this.sampleRate) * 1000,
      doubleTalk,
      candidate: candidateRaw,
      streak: this.candidateStreak,
      frozen: doubleTalk || !this.delayLocked,
    })
    if (this.trace.length > 700) this.trace.splice(0, this.trace.length - 700)
    return {
      samples: cleaned,
      active: true,
      tails,
      doubleTalk,
      residualRms,
      rawRms,
      echoFloorRms: this.echoFloorRms,
      peakRms: this.peakRms,
      delayMs: (this.delaySamples / this.sampleRate) * 1000,
      referenceRms: referenceEnergy,
      correlation,
      echoReductionDb: this.echoReductionDb,
    }
  }

  private collectDelayEstimate(microphone: Float32Array, reference: Float32Array, nowMs: number): void {
    // The speaker -> microphone path is a property of the session/device, not
    // of individual sentences. Re-estimating during speech lets a human who
    // barges in pull the correlation peak, reset the canceller, and swallow
    // their own interruption. Lock once, keep it for the whole Live session.
    if (this.delayLocked) return
    for (let index = 0; index < microphone.length; index++) {
      this.estimateMic.push(microphone[index] as number)
      this.estimateRef.push(reference[index] as number)
    }
    if (this.estimateMic.length > ESTIMATE_WINDOW_SAMPLES) {
      const drop = this.estimateMic.length - ESTIMATE_WINDOW_SAMPLES
      this.estimateMic.splice(0, drop)
      this.estimateRef.splice(0, drop)
    }
    const firstWindow = this.lastEstimateAt === 0 && this.estimateMic.length >= FIRST_ESTIMATE_SAMPLES
    const due = this.lastEstimateAt !== 0 && nowMs - this.lastEstimateAt >= 500
    if ((!firstWindow && !due) || this.estimateMic.length < FIRST_ESTIMATE_SAMPLES * 0.75) return
    const estimate = estimateBulkDelay(
      Float32Array.from(this.estimateMic),
      Float32Array.from(this.estimateRef),
      {
        sampleRate: this.sampleRate,
        maxLag: Math.round(this.sampleRate * 0.3),
        downsample: 4,
        preferEarly: true,
      },
    )
    this.lastEstimateAt = nowMs
    this.lastDelayPeak = estimate.peak
    if (estimate.peak > 0.38) {
      // A few ms of causal headroom lets the causal FIR model any residual
      // arrival instead of chasing a non-causal reference by a pitch period.
      this.delaySamples = Math.max(0, estimate.lag - 384)
      this.delayLocked = true
      this.aec.reset()
      this.echoFloorRms = 0
      this.peakRms = 0
      this.suppressUntilMs = nowMs + 760
      this.floorFastUntilMs = nowMs + 680
      this.lockTrainMs = 0
    }
    this.estimateMic = []
    this.estimateRef = []
  }

  private referenceWindowAt(wallMs: number, length: number): Float32Array {
    const output = new Float32Array(length)
    if (this.segments.length === 0) return output
    const requestedStart = (wallMs / 1000) * this.sampleRate
    const requestedEnd = requestedStart + length
    for (let index = 0; index < this.segments.length; index++) {
      const segment = this.segments[index] as ReferenceSegment
      const segmentStart = (segment.startWallMs / 1000) * this.sampleRate
      const segmentEnd = segmentStart + segment.samples.length
      if (segmentEnd <= requestedStart || segmentStart >= requestedEnd) continue
      const copyStart = Math.max(requestedStart, segmentStart)
      const copyEnd = Math.min(requestedEnd, segmentEnd)
      const sourceOffset = Math.floor(copyStart - segmentStart)
      const destinationOffset = Math.round(copyStart - requestedStart)
      const count = Math.min(
        Math.floor(copyEnd - copyStart),
        segment.samples.length - sourceOffset,
        length - destinationOffset,
      )
      if (count > 0) output.set(segment.samples.subarray(sourceOffset, sourceOffset + count), destinationOffset)
    }
    return output
  }
}

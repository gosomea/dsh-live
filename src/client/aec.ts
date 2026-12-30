/**
 * Small NLMS acoustic echo canceller and delay estimator used by EchoGuard.
 *
 * The approach follows haoku123/dsh-voice's MIT-licensed AEC module, with the
 * interface kept local to dsh-live.  The speaker reference is the PCM this page
 * is currently playing, so echo subtraction does not guess what left the host.
 */

export interface AecOptions {
  filterLength?: number
  delay?: number
  step?: number
  epsilon?: number
}

const DEFAULT_FILTER_LENGTH = 1024
const DEFAULT_DELAY = 0
const DEFAULT_STEP = 0.1
const DEFAULT_EPSILON = 1e-6
const MIN_REF_NORM = 1e-7

export class NlmsAec {
  private readonly weights: Float32Array
  private readonly reference: Float32Array
  private readonly filterLength: number
  private readonly delay: number
  private readonly step: number
  private readonly epsilon: number
  private cursor = 0
  private filled = 0
  private frozen = false

  constructor(options: AecOptions = {}) {
    this.filterLength = Math.max(16, Math.floor(options.filterLength ?? DEFAULT_FILTER_LENGTH))
    this.delay = Math.max(0, Math.floor(options.delay ?? DEFAULT_DELAY))
    this.step = Math.min(1.5, Math.max(0.01, options.step ?? DEFAULT_STEP))
    this.epsilon = Math.max(1e-12, options.epsilon ?? DEFAULT_EPSILON)
    this.weights = new Float32Array(this.filterLength)
    this.reference = new Float32Array(this.delay + this.filterLength)
  }

  setFrozen(frozen: boolean): void {
    this.frozen = frozen
  }

  reset(): void {
    this.weights.fill(0)
    this.reference.fill(0)
    this.cursor = 0
    this.filled = 0
    this.frozen = false
  }

  process(microphone: Float32Array, speakerReference: Float32Array): Float32Array {
    const length = microphone.length
    const output = new Float32Array(length)
    if (length === 0) return output
    const bufferLength = this.reference.length
    let cursor = this.cursor
    for (let index = 0; index < length; index++) {
      let value = index < speakerReference.length ? speakerReference[index] as number : 0
      if (!Number.isFinite(value) && !Number.isNaN(value)) value = 0
      this.reference[cursor] = value
      cursor = (cursor + 1) % bufferLength
      this.filled = Math.min(this.filled + 1, bufferLength)
      const desired = microphone[index] as number
      if (this.filled < this.delay + this.filterLength) {
        output[index] = Number.isFinite(desired) ? desired : 0
        continue
      }
      let estimate = 0
      let norm = 0
      let tap = (cursor - 1 - this.delay + bufferLength) % bufferLength
      for (let filter = 0; filter < this.filterLength; filter++) {
        const sample = this.reference[tap] as number
        estimate += (this.weights[filter] as number) * sample
        norm += sample * sample
        tap = (tap - 1 + bufferLength) % bufferLength
      }
      const error = desired - estimate
      const safeError = Number.isFinite(error) ? error : 0
      output[index] = safeError
      if (norm > MIN_REF_NORM && !this.frozen) {
        const gain = (this.step * safeError) / (norm + this.epsilon)
        tap = (cursor - 1 - this.delay + bufferLength) % bufferLength
        for (let filter = 0; filter < this.filterLength; filter++) {
          this.weights[filter] = (this.weights[filter] as number) + gain * (this.reference[tap] as number)
          tap = (tap - 1 + bufferLength) % bufferLength
        }
      }
    }
    this.cursor = cursor
    for (let filter = 0; filter < this.filterLength; filter++) {
      if (!Number.isFinite(this.weights[filter])) {
        this.weights.fill(0)
        break
      }
    }
    return output
  }
}

export interface DelayEstimateOptions {
  sampleRate?: number
  minLag?: number
  maxLag?: number
  downsample?: number
  /** Pick the earliest lag close to the global peak; safer for causal AEC on periodic speech. */
  preferEarly?: boolean
}

export interface DelayEstimate {
  readonly lag: number
  readonly peak: number
}

/**
 * Estimate how many samples later the speaker echo appears in the microphone.
 * The returned peak is normalized to 0..1 and callers should reject weak peaks.
 */
export function estimateBulkDelay(
  microphone: Float32Array,
  reference: Float32Array,
  options: DelayEstimateOptions = {},
): DelayEstimate {
  const sampleRate = options.sampleRate ?? 16000
  const factor = Math.max(1, Math.floor(options.downsample ?? 4))
  const minLag = Math.max(0, Math.floor(options.minLag ?? 0))
  const maxLag = Math.max(minLag, Math.floor(options.maxLag ?? Math.round(sampleRate * 0.32)))
  const length = Math.min(microphone.length, reference.length)
  if (length < factor * 64) return { lag: 0, peak: 0 }
  const reducedLength = Math.floor(length / factor)
  const maxLagReduced = Math.floor(maxLag / factor)
  const minLagReduced = Math.floor(minLag / factor)
  if (maxLagReduced >= reducedLength) return { lag: 0, peak: 0 }

  const mic = new Float32Array(reducedLength)
  const ref = new Float32Array(reducedLength)
  let micSum = 0
  let refSum = 0
  for (let index = 0; index < reducedLength; index++) {
    let micValue = 0
    let refValue = 0
    for (let offset = 0; offset < factor; offset++) {
      micValue += microphone[index * factor + offset] as number
      refValue += reference[index * factor + offset] as number
    }
    micValue /= factor
    refValue /= factor
    mic[index] = micValue
    ref[index] = refValue
    micSum += micValue
    refSum += refValue
  }
  const micMean = micSum / reducedLength
  const refMean = refSum / reducedLength
  let micEnergy = 0
  let refEnergy = 0
  for (let index = 0; index < reducedLength; index++) {
    const micValue = (mic[index] as number) - micMean
    const refValue = (ref[index] as number) - refMean
    mic[index] = micValue
    ref[index] = refValue
    micEnergy += micValue * micValue
    refEnergy += refValue * refValue
  }
  if (micEnergy < 1e-9 || refEnergy < 1e-9) return { lag: 0, peak: 0 }

  const micPrefix = new Float32Array(reducedLength + 1)
  const refPrefix = new Float32Array(reducedLength + 1)
  for (let index = 0; index < reducedLength; index++) {
    const micValue = mic[index] as number
    const refValue = ref[index] as number
    micPrefix[index + 1] = (micPrefix[index] as number) + micValue * micValue
    refPrefix[index + 1] = (refPrefix[index] as number) + refValue * refValue
  }
  let bestLag = 0
  let bestPeak = -Infinity
  const peaks = options.preferEarly ? new Float32Array(maxLagReduced - minLagReduced + 1) : undefined
  for (let lag = minLagReduced; lag <= maxLagReduced; lag++) {
    let correlation = 0
    for (let index = lag; index < reducedLength; index++) {
      correlation += (mic[index] as number) * (ref[index - lag] as number)
    }
    const micWindow = (micPrefix[reducedLength] as number) - (micPrefix[lag] as number)
    const refWindow = refPrefix[reducedLength - lag] as number
    const peak = micWindow > 1e-12 && refWindow > 1e-12
      ? correlation / Math.sqrt(micWindow * refWindow)
      : 0
    if (peaks !== undefined) peaks[lag - minLagReduced] = peak
    if (peak > bestPeak) {
      bestPeak = peak
      bestLag = lag
    }
  }
  if (peaks !== undefined && Number.isFinite(bestPeak) && bestPeak > 0.25) {
    const earlyThreshold = Math.max(0.25, bestPeak * 0.82)
    for (let offset = 0; offset < peaks.length; offset++) {
      if ((peaks[offset] as number) >= earlyThreshold) {
        bestLag = minLagReduced + offset
        break
      }
    }
  }
  return {
    lag: bestLag * factor,
    peak: Number.isFinite(bestPeak) ? Math.max(-1, Math.min(1, bestPeak)) : 0,
  }
}

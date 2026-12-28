/** Small pure DSP helpers shared by capture, playback and tests. */

export function rms(samples: Float32Array): number {
  if (samples.length === 0) return 0
  let sum = 0
  for (let i = 0; i < samples.length; i++) {
    const value = samples[i] as number
    sum += value * value
  }
  return Math.sqrt(sum / samples.length)
}

/** Linear resampling is sufficient for speech at mono 16 kHz. */
export function resampleLinear(input: Float32Array, inputRate: number, outputRate = 16000): Float32Array {
  if (inputRate === outputRate || input.length === 0) return input.slice()
  const ratio = inputRate / outputRate
  const length = Math.max(1, Math.round(input.length / ratio))
  const output = new Float32Array(length)
  for (let i = 0; i < length; i++) {
    const position = i * ratio
    const lower = Math.min(input.length - 1, Math.floor(position))
    const upper = Math.min(input.length - 1, lower + 1)
    const fraction = position - lower
    output[i] = (input[lower] as number) * (1 - fraction) + (input[upper] as number) * fraction
  }
  return output
}

/** Canonical 16 kHz mono PCM16 WAV accepted by DSH's speech Remote. */
export function encodeWavPcm16(samples: Float32Array, sampleRate = 16000): Uint8Array {
  const bytes = new Uint8Array(44 + samples.length * 2)
  const view = new DataView(bytes.buffer)
  const text = (at: number, value: string): void => {
    for (let i = 0; i < value.length; i++) bytes[at + i] = value.charCodeAt(i)
  }
  text(0, 'RIFF')
  view.setUint32(4, bytes.length - 8, true)
  text(8, 'WAVE')
  text(12, 'fmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, 1, true)
  view.setUint32(24, sampleRate, true)
  view.setUint32(28, sampleRate * 2, true)
  view.setUint16(32, 2, true)
  view.setUint16(34, 16, true)
  text(36, 'data')
  view.setUint32(40, samples.length * 2, true)
  for (let i = 0; i < samples.length; i++) {
    const value = Math.max(-1, Math.min(1, samples[i] as number))
    view.setInt16(44 + i * 2, Math.round(value * (value < 0 ? 32768 : 32767)), true)
  }
  return bytes
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = ''
  for (let i = 0; i < bytes.length; i += 8192) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 8192))
  }
  return btoa(binary)
}

/** Decode base64 little-endian signed 16-bit mono PCM into normalized floats. */
export function pcm16Base64ToFloat32(base64: string): Float32Array {
  const binary = atob(base64)
  const byteLength = binary.length - (binary.length % 2)
  if (byteLength <= 0) return new Float32Array(0)
  const bytes = new Uint8Array(byteLength)
  for (let i = 0; i < byteLength; i++) bytes[i] = binary.charCodeAt(i)
  const view = new DataView(bytes.buffer)
  const samples = new Float32Array(byteLength / 2)
  for (let i = 0; i < samples.length; i++) {
    samples[i] = view.getInt16(i * 2, true) / 32768
  }
  return samples
}


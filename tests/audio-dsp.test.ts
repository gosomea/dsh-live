import test from 'node:test'
import assert from 'node:assert/strict'
import {
  bytesToBase64,
  encodeWavPcm16,
  pcm16Base64ToFloat32,
  resampleLinear,
  rms,
} from '../src/client/audio-dsp.ts'

test('rms of a constant signal is its magnitude', () => {
  assert.ok(Math.abs(rms(new Float32Array([0.5, 0.5, -0.5, -0.5])) - 0.5) < 1e-6)
  assert.equal(rms(new Float32Array(0)), 0)
})

test('resampleLinear halves the sample count from 32 kHz to 16 kHz and preserves a DC signal', () => {
  const input = new Float32Array(320).fill(0.25)
  const output = resampleLinear(input, 32000, 16000)
  assert.equal(output.length, 160)
  assert.ok(output.every(value => Math.abs(value - 0.25) < 1e-6))
})

test('encodeWavPcm16 writes a canonical 16 kHz mono PCM16 WAV header', () => {
  const samples = new Float32Array([0, 0.5, -0.5, 1, -1])
  const wav = encodeWavPcm16(samples, 16000)
  const view = new DataView(wav.buffer, wav.byteOffset, wav.byteLength)
  const ascii = (at: number, length: number): string => String.fromCharCode(...wav.subarray(at, at + length))
  assert.equal(ascii(0, 4), 'RIFF')
  assert.equal(ascii(8, 4), 'WAVE')
  assert.equal(ascii(12, 4), 'fmt ')
  assert.equal(ascii(36, 4), 'data')
  assert.equal(view.getUint16(20, true), 1)
  assert.equal(view.getUint16(22, true), 1)
  assert.equal(view.getUint32(24, true), 16000)
  assert.equal(view.getUint16(34, true), 16)
  assert.equal(view.getUint32(40, true), samples.length * 2)
  assert.equal(wav.byteLength, 44 + samples.length * 2)
  assert.equal(view.getInt16(44 + 2, true), Math.round(0.5 * 32767))
})

test('base64 PCM round trip keeps signed 16-bit samples', () => {
  const samples = new Float32Array([0, 0.25, -0.25, 0.5, -0.5])
  const encoded = bytesToBase64(encodeWavPcm16(samples))
  assert.equal(typeof encoded, 'string')
  const raw = new Uint8Array(4)
  const view = new DataView(raw.buffer)
  view.setInt16(0, 16384, true)
  view.setInt16(2, -16384, true)
  const decoded = pcm16Base64ToFloat32(bytesToBase64(raw))
  assert.equal(decoded.length, 2)
  assert.ok(Math.abs(decoded[0] - 0.5) < 1e-4)
  assert.ok(Math.abs(decoded[1] + 0.5) < 1e-4)
})


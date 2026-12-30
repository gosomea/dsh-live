import test from 'node:test'
import assert from 'node:assert/strict'
import { NlmsAec, estimateBulkDelay } from '../src/client/aec.ts'
import { EchoGuard } from '../src/client/echo-guard.ts'
import { rms } from '../src/client/audio-dsp.ts'

const RATE = 16000

function voicedSignal(seconds: number, seed: number, fundamental: number): Float32Array {
  const length = Math.round(seconds * RATE)
  const samples = new Float32Array(length)
  for (let index = 0; index < length; index++) {
    const time = index / RATE
    const phrase = 0.55 + 0.45 * Math.sin(2 * Math.PI * (1.3 + seed * 0.11) * time + seed)
    const syllable = 0.55 + 0.45 * Math.sin(2 * Math.PI * (4.1 + seed * 0.17) * time + seed * 0.7)
    const vibrato = 1 + 0.025 * Math.sin(2 * Math.PI * 5.1 * time + seed)
    const phase = 2 * Math.PI * fundamental * time * vibrato
    const carrier = Math.sin(phase)
      + 0.42 * Math.sin(2.01 * phase + seed)
      + 0.24 * Math.sin(3.03 * phase + 0.4 * seed)
      + 0.12 * Math.sin(4.07 * phase + 0.8 * seed)
    samples[index] = carrier * phrase * syllable * 0.14
  }
  return samples
}

function echoOf(reference: Float32Array, delaySamples: number, gain: number): Float32Array {
  const output = reference.slice()
  for (let index = 0; index < output.length; index++) {
    const primary = index >= delaySamples ? (reference[index - delaySamples] as number) * gain : 0
    const reflection = index >= delaySamples + 193 ? (reference[index - delaySamples - 193] as number) * gain * 0.22 : 0
    output[index] = primary + reflection
  }
  return output
}

test('estimateBulkDelay finds the acoustic lag and rejects unrelated signals', () => {
  const reference = voicedSignal(1.2, 1, 180)
  const microphone = new Float32Array(reference.length)
  const delay = 720
  for (let index = delay; index < microphone.length; index++) {
    microphone[index] = (reference[index - delay] as number) * 0.6
  }
  const found = estimateBulkDelay(microphone, reference, { maxLag: 1600 })
  assert.ok(Math.abs(found.lag - delay) <= 8, `expected ${delay}, got ${found.lag}`)
  assert.ok(found.peak > 0.65)

  const unrelated = voicedSignal(1.2, 7, 430)
  const rejected = estimateBulkDelay(unrelated, reference, { maxLag: 1600 })
  assert.ok(rejected.peak < 0.35)
})

test('NlmsAec reduces delayed echo and never emits non-finite samples', () => {
  const reference = voicedSignal(2, 2, 210)
  const delay = 1024
  const microphone = new Float32Array(reference.length).fill(Number.NaN)
  for (let index = 0; index < microphone.length; index++) {
    microphone[index] = index >= delay ? (reference[index - delay] as number) * 0.55 : 0
  }
  microphone[1234] = Number.NaN
  microphone[1235] = Number.POSITIVE_INFINITY
  const canceller = new NlmsAec({ filterLength: 1024, step: 0.1 })
  const cleaned = canceller.process(microphone, reference)
  assert.ok(cleaned.every(Number.isFinite))
  const inputTail = microphone.subarray(RATE + delay, RATE * 2)
  const outputTail = cleaned.subarray(RATE + delay, RATE * 2)
  assert.ok(rms(outputTail) < rms(inputTail) * 0.4)
})

test('EchoGuard keeps a full-duplex signal coherent and suppresses pure speaker echo', () => {
  const reference = voicedSignal(4.2, 3, 165)
  const delay = 1280
  const echo = echoOf(reference, delay, 0.62)
  const guard = new EchoGuard()
  const frames = Math.floor(reference.length / 1024)
  let doubleTalkFrames = 0
  let lastReduction = 0
  for (let frame = 0; frame < frames; frame++) {
    const start = frame * 1024
    const startMs = (start / RATE) * 1000
    guard.addReference(reference.subarray(start, start + 1024), startMs)
    guard.setPlaybackActive(true, startMs)
    const result = guard.process(echo.subarray(start, start + 1024), startMs)
    if (frame > 12 && result.doubleTalk) doubleTalkFrames++
    if (frame > 20) lastReduction = result.echoReductionDb
  }
  assert.equal(doubleTalkFrames, 0, 'pure echo must not be labeled double-talk')
  assert.ok(lastReduction > 10, `expected ERLE > 10 dB, got ${lastReduction}`)
})

test('EchoGuard recognizes real double-talk over active playback', () => {
  const reference = voicedSignal(4, 4, 170)
  const user = voicedSignal(4, 9, 310)
  const delay = 1120
  const echo = echoOf(reference, delay, 0.58)
  const guard = new EchoGuard()
  const frames = Math.floor(reference.length / 1024)
  let firstTalkFrame = -1
  let talkFrames = 0
  for (let frame = 0; frame < frames; frame++) {
    const start = frame * 1024
    const startMs = (start / RATE) * 1000
    guard.addReference(reference.subarray(start, start + 1024), startMs)
    guard.setPlaybackActive(true, startMs)
    const mixed = new Float32Array(1024)
    for (let index = 0; index < 1024; index++) {
      const absolute = start + index
      const wallSeconds = absolute / RATE
      const userActive = wallSeconds >= 2.1 && wallSeconds < 2.8
      mixed[index] = (echo[absolute] as number) + (userActive ? (user[absolute - Math.round(2.1 * RATE)] as number) * 1.6 : 0)
    }
    const result = guard.process(mixed, startMs)
    if (result.doubleTalk) {
      if (firstTalkFrame < 0) firstTalkFrame = frame
      talkFrames++
    }
  }
  assert.ok(firstTalkFrame >= 0, 'double-talk was never detected')
  assert.ok(firstTalkFrame >= Math.floor((2.1 * RATE) / 1024), 'double-talk fired before the user spoke')
  assert.ok(talkFrames >= 4, `expected sustained double-talk, got ${talkFrames} frames`)
})

test('EchoGuard stays silent for pure echo even without a reference (system speech fallback)', () => {
  const echo = echoOf(voicedSignal(3.5, 6, 195), 0, 0.5)
  const guard = new EchoGuard()
  const frames = Math.floor(echo.length / 1024)
  let doubleTalkFrames = 0
  for (let frame = 0; frame < frames; frame++) {
    const start = frame * 1024
    const startMs = (start / RATE) * 1000
    guard.setPlaybackActive(true, startMs)
    const result = guard.process(echo.subarray(start, start + 1024), startMs)
    if (result.doubleTalk) doubleTalkFrames++
  }
  assert.equal(doubleTalkFrames, 0)
})

test('delay lock prefers a causal lag under periodic speech ambiguity', () => {
  const reference = voicedSignal(1.2, 5, 180)
  const delay = 1760
  const echo = echoOf(reference, delay, 0.6)
  const found = estimateBulkDelay(echo, reference, { maxLag: 3200, preferEarly: true })
  assert.ok(found.lag <= delay + 8, `lock must not overshoot the direct echo path: ${found.lag} > ${delay}`)
  assert.ok(found.lag >= delay - 240, `lock drifted too early: ${found.lag}`)
  assert.ok(found.peak > 0.85)
})

test('EchoGuard retrains after a long answer gap without flagging the next echo onset', () => {
  const firstRef = voicedSignal(1.6, 11, 175)
  const firstEcho = echoOf(firstRef, 1280, 0.6)
  const guard = new EchoGuard()
  // Add frames individually to match player push timing, then emulate a long pause.
  let falseFrames = 0
  let firstEnd = 0
  for (let frame = 0; frame * 1024 + 1024 <= firstRef.length; frame++) {
    const offset = frame * 1024
    const frameStart = (offset / RATE) * 1000
    guard.addReference(firstRef.subarray(offset, offset + 1024), frameStart)
    guard.setPlaybackActive(true, frameStart)
    if (guard.process(firstEcho.subarray(offset, offset + 1024), frameStart).doubleTalk) falseFrames++
    firstEnd = frameStart + 64
  }
  guard.setPlaybackActive(false, firstEnd)
  const secondStart = firstEnd + 9000
  const secondRef = voicedSignal(1.6, 12, 190)
  const secondEcho = echoOf(secondRef, 1440, 0.6)
  for (let frame = 0; frame * 1024 + 1024 <= secondRef.length; frame++) {
    const offset = frame * 1024
    const frameStart = secondStart + (offset / RATE) * 1000
    guard.addReference(secondRef.subarray(offset, offset + 1024), frameStart)
    guard.setPlaybackActive(true, frameStart)
    if (guard.process(secondEcho.subarray(offset, offset + 1024), frameStart).doubleTalk) falseFrames++
  }
  assert.equal(falseFrames, 0)
})

import test from 'node:test'
import assert from 'node:assert/strict'
import { LiveHub, readTtsInfo, type TextToSpeechLike } from '../src/host/live-hub.ts'

interface RecordedEvent {
  readonly event: string
  readonly data: any
}

function fakeResponse(): { res: any; events: RecordedEvent[] } {
  const events: RecordedEvent[] = []
  let buffer = ''
  const res = {
    writableEnded: false,
    destroyed: false,
    write(chunk: string) {
      buffer += chunk
      let cut = buffer.indexOf('\n\n')
      while (cut >= 0) {
        const frame = buffer.slice(0, cut)
        buffer = buffer.slice(cut + 2)
        const event = /^event: (.+)$/m.exec(frame)?.[1]
        const raw = /^data: (.+)$/m.exec(frame)?.[1]
        if (event !== undefined && raw !== undefined) events.push({ event, data: JSON.parse(raw) })
        cut = buffer.indexOf('\n\n')
      }
      return true
    },
    end() { this.writableEnded = true },
  }
  return { res, events }
}

function fakeTts(sampleRate = 24000): TextToSpeechLike {
  let voice = 'stella'
  const service: TextToSpeechLike = {
    snapshot: () => ({
      selected: 'fake-tts',
      providers: [{
        id: 'fake-tts',
        voice,
        voices: ['stella', 'tide'],
        audio: { sampleRate },
        availability: { phase: 'ready' },
      }],
    }),
    resolve: (input) => input,
    configure: async (selection) => { voice = selection.voice },
    async *synthesize() {
      yield new Uint8Array(4800).fill(1)
      yield new Uint8Array(4800).fill(2)
    },
  }
  return service
}

function chunkedTts(chunks: readonly Uint8Array[], sampleRate = 24000): TextToSpeechLike {
  return {
    snapshot: () => ({
      selected: 'fake-tts',
      providers: [{
        id: 'fake-tts',
        voice: 'stella',
        voices: ['stella'],
        audio: { sampleRate },
        availability: { phase: 'ready' },
      }],
    }),
    resolve: (input) => input,
    async *synthesize() {
      for (const chunk of chunks) yield chunk
    },
  }
}

async function until(check: () => boolean, timeoutMs = 1000): Promise<void> {
  const start = Date.now()
  while (!check()) {
    if (Date.now() - start > timeoutMs) throw new Error('timed out waiting for event')
    await new Promise(resolve => setTimeout(resolve, 5))
  }
}

test('readTtsInfo reports provider facts and never invents availability', () => {
  assert.deepEqual(readTtsInfo(null), { available: false, reason: 'text-to-speech-unmounted' })
  const info = readTtsInfo(fakeTts())
  assert.equal(info.available, true)
  assert.equal(info.provider, 'fake-tts')
  assert.equal(info.sampleRate, 24000)
  assert.deepEqual(info.voices, ['stella', 'tide'])
})

test('setVoice switches the saved TTS voice and broadcasts it', async () => {
  const hub = new LiveHub()
  hub.setTts(fakeTts())
  const { res, events } = fakeResponse()
  hub.subscribe('s1', res)
  const info = await hub.setVoice('s1', 'tide').catch((error: unknown) => error)
  assert.ok(info instanceof Error)
  hub.start('s1')
  const updated = await hub.setVoice('s1', 'tide')
  assert.equal(updated.voice, 'tide')
  assert.equal(hub.ttsInfo().voice, 'tide')
  assert.ok(events.some(event => event.event === 'tts-info' && event.data.tts.voice === 'tide'))
  await assert.rejects(() => hub.setVoice('s1', 'unknown'), /unknown voice/)
})

test('speak emits caption, streamed PCM frames and idle in order', async () => {
  const hub = new LiveHub()
  hub.setTts(fakeTts())
  const { res, events } = fakeResponse()
  const unsubscribe = hub.subscribe('s1', res)
  hub.start('s1')
  const epoch = hub.beginStream('s1')
  assert.notEqual(epoch, null)
  hub.speak('s1', epoch as number, '你好。')
  await until(() => events.some(event => event.event === 'tts-idle'))
  unsubscribe()

  const names = events.map(event => event.event)
  assert.deepEqual(names.slice(0, 6), ['hello', 'live', 'turn-state', 'sentence', 'audio-start', 'audio'])
  assert.equal(names.filter(name => name === 'audio').length, 2)
  assert.ok(names.includes('audio-end'))
  const audio = events.filter(event => event.event === 'audio')
  assert.ok(audio.every(event => typeof event.data.pcm === 'string' && event.data.pcm.length > 0))
  assert.equal(events.find(event => event.event === 'sentence')?.data.tts, true)
  assert.equal(events.find(event => event.event === 'audio-start')?.data.sampleRate, 24000)
  assert.equal(hub.stats.audioFrames, 2)
})

test('arbitrary provider byte chunks are re-framed into sample-aligned 100 ms PCM frames', async () => {
  const hub = new LiveHub()
  const sizes = [1001, 1001, 3333, 4800, 1234, 9001]
  const parts = sizes.map((size, index) => new Uint8Array(size).fill(index + 1))
  const total = Buffer.concat(parts.map(part => Buffer.from(part)))
  hub.setTts(chunkedTts(parts))
  const { res, events } = fakeResponse()
  hub.subscribe('s1', res)
  hub.start('s1')
  const epoch = hub.beginStream('s1') as number
  hub.speak('s1', epoch, '测试。')
  await until(() => events.some(event => event.event === 'tts-idle'))
  const frames = events
    .filter(event => event.event === 'audio')
    .map(event => Buffer.from(event.data.pcm, 'base64'))
  assert.ok(frames.length > 1)
  for (const frame of frames.slice(0, -1)) assert.equal(frame.length, 4800)
  const last = frames.at(-1) as Buffer
  assert.ok(last.length > 0 && last.length < 4800)
  assert.equal(last.length % 2, 0)
  const joined = Buffer.concat(frames)
  assert.equal(joined.length, total.length)
  assert.ok(joined.equals(total))
  assert.ok(hub.stats.oddRawChunks >= 2)
})

test('interrupt mutes the current epoch and clears queued speech', async () => {
  const hub = new LiveHub()
  hub.setTts(fakeTts())
  const { res, events } = fakeResponse()
  hub.subscribe('s1', res)
  hub.start('s1')
  const epoch = hub.beginStream('s1') as number
  hub.interrupt('s1')
  hub.speak('s1', epoch, '这句不应该被播报。')
  await new Promise(resolve => setTimeout(resolve, 20))
  assert.equal(events.some(event => event.event === 'sentence' && event.data.text.includes('不应该')), false)
  assert.equal(hub.stats.interrupts, 1)
  const nextEpoch = hub.beginStream('s1') as number
  assert.equal(nextEpoch, epoch + 1)
})

test('turn-ended is published only for the active session and the last subscriber stops Live', async () => {
  const hub = new LiveHub()
  const { res, events } = fakeResponse()
  const unsubscribe = hub.subscribe('s1', res)
  hub.start('s1')
  hub.turnEnded('other')
  hub.turnEnded('s1')
  assert.ok(events.some(event => event.event === 'turn-end'))
  assert.ok(events.some(event => event.event === 'tts-idle'))
  unsubscribe()
  assert.equal(hub.activeSessionId(), null)
})

test('system TTS mode emits captions without calling the official provider', async () => {
  const hub = new LiveHub()
  let synthCalls = 0
  const tts = fakeTts()
  tts.synthesize = async function* () {
    synthCalls++
    yield new Uint8Array(4800)
  }
  hub.setTts(tts)
  const { res, events } = fakeResponse()
  hub.subscribe('s1', res)
  hub.start('s1', 'system')
  assert.equal(hub.currentTtsMode(), 'system')
  const epoch = hub.beginStream('s1') as number
  hub.speak('s1', epoch, '免费朗读。')
  hub.turnEnded('s1')
  await until(() => events.some(event => event.event === 'tts-idle'))
  assert.equal(synthCalls, 0)
  assert.equal(events.some(event => event.event === 'audio-start'), false)
  assert.ok(events.some(event => event.event === 'audio' ) === false)
  const sentence = events.find(event => event.event === 'sentence')
  assert.equal(sentence?.data.tts, false)
  assert.equal(sentence?.data.ttsMode, 'system')
})

test('switching TTS mode keeps the turn epoch alive and uses the new mode for later sentences', async () => {
  const hub = new LiveHub()
  const tts = fakeTts()
  hub.setTts(tts)
  const { res, events } = fakeResponse()
  hub.subscribe('s1', res)
  hub.start('s1')
  const epoch = hub.beginStream('s1') as number
  const nextMode = hub.setTtsMode('s1', 'system')
  assert.equal(nextMode, 'system')
  assert.ok(events.some(event => event.event === 'tts-mode' && event.data.ttsMode === 'system'))
  hub.speak('s1', epoch, '切换后仍然能朗读。')
  await until(() => events.some(event => event.event === 'sentence' && event.data.text.includes('切换后')))
  assert.equal(hub.setTtsMode('s1', 'official'), 'official')
  assert.equal(hub.currentTtsMode(), 'official')
  assert.throws(() => hub.setTtsMode('missing', 'system'), /not active/)
})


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


import test from 'node:test'
import assert from 'node:assert/strict'
import { SpeechStream } from '../src/host/speech-stream.ts'

test('emits complete sentences as soon as they finish, even mid-line', () => {
  const stream = new SpeechStream({ maxChars: 80 })
  assert.deepEqual(stream.feed('你好。今天天气'), ['你好。'])
  assert.deepEqual(stream.feed('怎么样？'), ['今天天气怎么样？'])
  assert.deepEqual(stream.flush(), [])
})

test('flushes the trailing partial sentence at stream end', () => {
  const stream = new SpeechStream()
  assert.deepEqual(stream.feed('没有标点的最后一句'), [])
  assert.deepEqual(stream.flush(), ['没有标点的最后一句'])
})

test('skips fenced code blocks across chunks', () => {
  const stream = new SpeechStream()
  assert.deepEqual(stream.feed('先说结论。\n```ts\nconst '), ['先说结论。'])
  assert.deepEqual(stream.feed('a = 1\n'), [])
  assert.deepEqual(stream.feed('```\n最后再检查。'), ['最后再检查。'])
  assert.deepEqual(stream.flush(), [])
})

test('drops table rows and keeps prose between them', () => {
  const stream = new SpeechStream()
  const out = [
    ...stream.feed('| 列 | 值 |\n|---|---|\n'),
    ...stream.feed('答案是一。\n'),
    ...stream.flush(),
  ]
  assert.deepEqual(out, ['答案是一。'])
})

test('does not split Latin decimals or abbreviations at a period', () => {
  const stream = new SpeechStream()
  assert.deepEqual(stream.feed('pi is 3.14 today'), [])
  assert.deepEqual(stream.feed('. Really?'), ['pi is 3.14 today.', 'Really?'])
})

test('cuts a long unpunctuated run at a clause mark and never loses trailing text', () => {
  const stream = new SpeechStream({ maxChars: 48 })
  const input = '这一句很长，'.repeat(16) + '结束'
  const out = stream.feed(input)
  assert.ok(out.length >= 2)
  assert.ok(out.every(part => part.length <= 50))
  const tail = stream.flush()
  assert.equal(out.join('') + tail.join(''), input)
})


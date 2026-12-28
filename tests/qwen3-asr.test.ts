import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { resolveQwen3Asr } from '../src/host/qwen3-asr.ts'

const FAKE_SIDECAR = `
let buffer = '';
process.stdin.setEncoding('utf8');
process.stdout.write(JSON.stringify({ event: 'ready', load_ms: 12 }) + '\\n');
process.stdin.on('data', (chunk) => {
  buffer += chunk;
  let cut;
  while ((cut = buffer.indexOf('\\n')) >= 0) {
    const line = buffer.slice(0, cut);
    buffer = buffer.slice(cut + 1);
    if (!line.trim()) continue;
    const request = JSON.parse(line);
    if (request.type === 'shutdown') process.exit(0);
    process.stdout.write(JSON.stringify({ id: request.id, ok: true, text: '收到，' + request.language, audio_seconds: 1.5, inference_ms: 12 }) + '\\n');
  }
});
setInterval(() => {}, 1000);
`

function fixture(): { root: string; script: string; model: string } {
  const root = mkdtempSync(join(tmpdir(), 'dsh-qwen3-asr-'))
  const base = join(root, 'qwen3-asr')
  const model = join(base, 'Qwen3-ASR-1.7B')
  mkdirSync(model, { recursive: true })
  writeFileSync(join(model, 'config.json'), '{}')
  const script = join(root, 'fake-sidecar.py')
  writeFileSync(script, FAKE_SIDECAR, 'utf8')
  return { root, script, model }
}

test('resolveQwen3Asr is unavailable when disabled or the model is absent', () => {
  const root = mkdtempSync(join(tmpdir(), 'dsh-qwen3-asr-missing-'))
  try {
    const disabled = resolveQwen3Asr({ config: { enabled: false }, env: { DSH_HOME: root } })
    assert.equal(disabled.available, false)
    if (!disabled.available) assert.equal(disabled.reason, 'disabled')
    const missing = resolveQwen3Asr({ env: { DSH_HOME: root } })
    assert.equal(missing.available, false)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('a ready local binding registers and speaks the JSON-line sidecar protocol', async () => {
  const { root, script, model } = fixture()
  try {
    const resolved = resolveQwen3Asr({
      env: { DSH_HOME: root },
      defaultScript: script,
      config: { python: process.execPath, model, device: 'cuda:0' },
    })
    assert.equal(resolved.available, true)
    if (!resolved.available) return
    assert.equal(resolved.provider.info.id, 'qwen3-asr')
    assert.equal(resolved.provider.info.location, 'host-local')
    assert.match(resolved.label, /Qwen3-ASR 1\.7B/)
    assert.ok(resolved.provider.info.languages.includes('auto'))

    const transcript = await resolved.provider.transcribe(
      { audio: new Uint8Array([1, 2, 3]), language: 'zh' },
      AbortSignal.timeout(5000),
    )
    assert.equal(transcript.text, '收到，zh')
    assert.equal(transcript.audioSeconds, 1.5)
    assert.equal(transcript.inferenceSeconds, 0.012)
    assert.equal(resolved.client.status().state, 'ready')
    await resolved.client.dispose()
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})


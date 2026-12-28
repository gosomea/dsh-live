/**
 * dsh-live — host half.
 *
 * The browser owns microphone capture, VAD, playback and the Live UI. This half
 * observes the active Session's model stream losslessly, turns text deltas into
 * spoken sentences through the official textToSpeech service, and carries PCM
 * audio and lifecycle events to the browser over authenticated same-origin SSE.
 */
import type { IncomingMessage, ServerResponse } from 'node:http'
import { LiveHub, type TextToSpeechLike } from './host/live-hub.ts'
import { SpeechStream } from './host/speech-stream.ts'

export const name = 'dsh-live'

/** Only the web server is required: TTS is optional and falls back to browser voices. */
export const inject = ['webServer']

const PREFIX = '/dsh-live'
const BODY_LIMIT = 64 * 1024

interface WebRequest extends IncomingMessage {
  url?: string
  method?: string
}

interface WebResponse extends ServerResponse {}

function respondJson(res: WebResponse, status: number, body: unknown): void {
  if (res.writableEnded) return
  const payload = JSON.stringify(body)
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(payload),
    'Cache-Control': 'no-store',
  })
  res.end(payload)
}

function readJson(req: WebRequest): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    let size = 0
    const chunks: Buffer[] = []
    req.on('data', (chunk: Buffer) => {
      size += chunk.byteLength
      if (size > BODY_LIMIT) {
        reject(new Error('request body too large'))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => {
      try {
        const text = Buffer.concat(chunks).toString('utf8').trim()
        const parsed: unknown = text === '' ? {} : JSON.parse(text)
        if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
          reject(new Error('JSON object expected'))
          return
        }
        resolve(parsed as Record<string, unknown>)
      } catch (error) {
        reject(error instanceof Error ? error : new Error(String(error)))
      }
    })
    req.on('error', reject)
  })
}

function sessionIdOf(body: Record<string, unknown>): string {
  const value = body.sessionId
  if (typeof value !== 'string' || value.length === 0 || value.length > 512) {
    throw new Error('sessionId must be a non-empty string')
  }
  return value
}

async function* observeStream(
  inner: AsyncIterable<{ type?: string; text?: string; reason?: unknown }>,
  sessionId: string,
  epoch: number,
  hub: LiveHub,
): AsyncIterable<never> {
  const speech = new SpeechStream({ maxChars: 180 })
  let finishReason: unknown = null
  const emit = (sentences: readonly string[]): void => {
    for (const sentence of sentences) hub.speak(sessionId, epoch, sentence)
  }
  try {
    for await (const chunk of inner) {
      if (chunk?.type === 'text-delta' && typeof chunk.text === 'string' && chunk.text !== '') {
        if (hub.isActive(sessionId)) emit(speech.feed(chunk.text))
      }
      if (chunk?.type === 'finish') finishReason = chunk.reason
      yield chunk as never
    }
  } finally {
    const aborted = finishReason !== null && typeof finishReason === 'object'
      && (finishReason as { kind?: unknown }).kind === 'aborted'
    if (!aborted && hub.isActive(sessionId)) {
      // A new epoch (interrupt) must not flush the interrupted answer's tail.
      const flushed = speech.flush()
      for (const sentence of flushed) {
        // hub.speak itself checks epoch; a stale epoch is silently dropped.
        hub.speak(sessionId, epoch, sentence)
      }
    }
  }
}

export function apply(ctx: {
  webServer: { register(route: { kind: 'prefix'; path: string; handler: (req: WebRequest, res: WebResponse) => void | Promise<void> }): () => void }
  effect?: (callback: () => (() => void) | void, label?: string) => void
  inject?: (names: readonly string[], callback: (scope: Record<string, unknown>) => void) => unknown
  on?: (event: string, listener: (...args: never[]) => unknown) => unknown
  logger?: { info?(message: string): void; warn?(message: string): void }
}, config: { keepaliveMs?: number } = {}): void {
  const hub = new LiveHub()
  const keepaliveMs = config.keepaliveMs ?? 15000
  let keepalive: ReturnType<typeof setInterval> | undefined

  if (typeof ctx.inject === 'function') {
    ctx.inject(['textToSpeech'], (scope) => {
      const service = scope.textToSpeech as TextToSpeechLike | undefined
      hub.setTts(service ?? null)
      const effect = (scope as { effect?: (cb: () => (() => void) | void, label?: string) => void }).effect
      effect?.(() => () => hub.setTts(null), 'dsh-live: textToSpeech lifetime')
    })
  }

  ctx.on?.('llm/stream', ((options: { sessionId?: unknown; purpose?: unknown }, next: () => AsyncIterable<never>) => {
    const sessionId = options?.sessionId
    hub.stats.streamsSeen++
    hub.stats.lastStreamSession = typeof sessionId === 'string' ? sessionId : String(sessionId)
    hub.stats.lastStreamPurpose = options?.purpose === undefined ? '' : String(options.purpose)
    if (typeof sessionId !== 'string' || options?.purpose !== undefined) return next()
    const epoch = hub.beginStream(sessionId)
    if (epoch === null) return next()
    return observeStream(next(), sessionId, epoch, hub) as AsyncIterable<never>
  }) as never)

  const turnEnd = (payload: { agent?: { id?: unknown } } | undefined): void => {
    const id = payload?.agent?.id
    if (typeof id === 'string') hub.turnEnded(id)
  }
  ctx.on?.('agent/turn-stopping', turnEnd as never)
  ctx.on?.('agent/error', turnEnd as never)

  const handler = (req: WebRequest, res: WebResponse): void | Promise<void> => {
    let url: URL
    try {
      url = new URL(req.url ?? '/', 'http://localhost')
    } catch {
      respondJson(res, 400, { ok: false, error: 'bad-url' })
      return
    }
    const path = url.pathname

    if (req.method === 'GET' && path === `${PREFIX}/health`) {
      respondJson(res, 200, {
        ok: true,
        name: 'dsh-live',
        activeSessionId: hub.activeSessionId(),
        tts: hub.ttsInfo(),
        stats: hub.stats,
      })
      return
    }

    if (req.method === 'GET' && path === `${PREFIX}/events`) {
      const sessionId = url.searchParams.get('sessionId')
      if (sessionId === null || sessionId === '' || sessionId.length > 512) {
        respondJson(res, 400, { ok: false, error: 'sessionId required' })
        return
      }
      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no',
      })
      res.flushHeaders?.()
      res.write('retry: 2000\n\n')
      const unsubscribe = hub.subscribe(sessionId, res)
      let closed = false
      const close = (): void => {
        if (closed) return
        closed = true
        unsubscribe()
      }
      req.on('close', close)
      res.on('close', close)
      return
    }

    if (req.method === 'POST' && path.startsWith(`${PREFIX}/`)) {
      const action = path.slice(PREFIX.length + 1)
      return readJson(req).then((body) => {
        if (action === 'start') {
          const sessionId = sessionIdOf(body)
          hub.start(sessionId)
          respondJson(res, 200, { ok: true, tts: hub.ttsInfo() })
          return
        }
        if (action === 'stop') {
          hub.stop(typeof body.sessionId === 'string' ? body.sessionId : undefined)
          respondJson(res, 200, { ok: true })
          return
        }
        if (action === 'interrupt') {
          hub.interrupt(sessionIdOf(body))
          respondJson(res, 200, { ok: true })
          return
        }
        respondJson(res, 404, { ok: false, error: 'unknown-action' })
      }).catch((error: unknown) => {
        respondJson(res, 400, { ok: false, error: error instanceof Error ? error.message : String(error) })
      })
    }

    respondJson(res, 404, { ok: false, error: 'not-found' })
  }

  const mount = (): (() => void) => {
    const dispose = ctx.webServer.register({ kind: 'prefix', path: PREFIX, handler })
    keepalive = setInterval(() => hub.ping(), keepaliveMs)
    keepalive.unref?.()
    return () => {
      if (keepalive !== undefined) clearInterval(keepalive)
      hub.dispose()
      dispose()
    }
  }

  if (typeof ctx.effect === 'function') ctx.effect(mount, 'dsh-live: authenticated routes and stream tap')
  else mount()
}


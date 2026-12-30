/**
 * Host-side orchestration for the one active Live voice session:
 * - authenticated SSE subscribers and lifecycle events;
 * - sentence queue -> official textToSpeech service -> PCM audio frames;
 * - a monotonic epoch that mutes the rest of an interrupted turn.
 */
import type { ServerResponse } from 'node:http'

/** PCM bytes per SSE audio frame (100 ms at 24 kHz, 16-bit mono). */
const FRAME_BYTES = 4800

export interface TtsProviderView {
  readonly id?: string
  readonly name?: string
  readonly voice?: string
  readonly voices?: readonly string[]
  readonly audio?: { readonly sampleRate?: number }
  readonly availability?: { readonly phase?: string; readonly reason?: string }
}

export interface TtsSnapshot {
  readonly providers?: readonly TtsProviderView[]
  readonly selected?: string
}

export interface TextToSpeechLike {
  snapshot(): TtsSnapshot
  resolve(input: { text: string; voice?: string }): unknown
  synthesize(spec: unknown, signal: AbortSignal): AsyncIterable<Uint8Array>
  configure?(selection: { voice: string }): Promise<void> | void
}

export interface TtsInfo {
  readonly available: boolean
  readonly phase?: string
  readonly reason?: string
  readonly provider?: string
  readonly voice?: string
  readonly voices?: readonly string[]
  readonly sampleRate?: number
}

export type TtsMode = 'official' | 'system'

export function readTtsInfo(tts: TextToSpeechLike | null): TtsInfo {
  if (tts === null) return { available: false, reason: 'text-to-speech-unmounted' }
  let snapshot: TtsSnapshot
  try {
    snapshot = tts.snapshot()
  } catch {
    return { available: false, reason: 'snapshot-failed' }
  }
  const provider = snapshot.providers?.find(item => item.id === snapshot.selected) ?? snapshot.providers?.[0]
  if (provider === undefined) return { available: false, reason: 'provider-not-registered' }
  const phase = provider.availability?.phase ?? 'ready'
  const available = phase === 'ready'
  return {
    available,
    phase,
    ...(available ? {} : { reason: provider.availability?.reason ?? 'unavailable' }),
    ...(provider.id === undefined ? {} : { provider: provider.id }),
    ...(provider.voice === undefined ? {} : { voice: provider.voice }),
    ...(provider.voices === undefined ? {} : { voices: provider.voices }),
    ...(provider.audio?.sampleRate === undefined ? {} : { sampleRate: provider.audio.sampleRate }),
  }
}

interface SseClient {
  readonly sessionId: string
  readonly res: ServerResponse
}

interface SpeechItem {
  readonly sessionId: string
  readonly epoch: number
  readonly utteranceId: string
  readonly text: string
  readonly sampleRate: number
}

function messageOf(error: unknown): string {
  if (error instanceof Error) return error.message
  return String(error)
}

function writeEvent(res: ServerResponse, event: string, data: unknown): boolean {
  if (res.writableEnded || res.destroyed) return false
  try {
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
    return true
  } catch {
    return false
  }
}

function toBytes(chunk: unknown): Uint8Array {
  if (chunk instanceof Uint8Array) return chunk
  if (chunk instanceof ArrayBuffer) return new Uint8Array(chunk)
  if (ArrayBuffer.isView(chunk)) return new Uint8Array(chunk.buffer, chunk.byteOffset, chunk.byteLength)
  if (typeof chunk === 'string') return Buffer.from(chunk, 'binary')
  return new Uint8Array(0)
}

export class LiveHub {
  private readonly clients = new Set<SseClient>()
  private active: { readonly sessionId: string } | null = null
  private epoch = 0
  private utteranceCounter = 0
  private queue: SpeechItem[] = []
  private pumping = false
  private currentAbort: AbortController | null = null
  private tts: TextToSpeechLike | null = null
  private ttsMode: TtsMode = 'official'
  private orphanTimer: ReturnType<typeof setTimeout> | null = null
  readonly stats = {
    streamsSeen: 0,
    streamsMatched: 0,
    lastStreamSession: '',
    lastStreamPurpose: '',
    sentences: 0,
    audioFrames: 0,
    rawChunks: 0,
    oddRawChunks: 0,
    partialFrames: 0,
    ttsErrors: 0,
    interrupts: 0,
    ttsMode: 'official' as TtsMode,
  }

  setTts(tts: TextToSpeechLike | null): void {
    this.tts = tts
    this.broadcastAll('tts-info', { tts: readTtsInfo(tts) })
  }

  ttsInfo(): TtsInfo {
    return readTtsInfo(this.tts)
  }

  currentTtsMode(): TtsMode {
    return this.ttsMode
  }

  activeSessionId(): string | null {
    return this.active?.sessionId ?? null
  }

  isActive(sessionId: string): boolean {
    return this.active?.sessionId === sessionId
  }

  start(sessionId: string, ttsMode: TtsMode = 'official'): void {
    if (this.active?.sessionId === sessionId) return
    if (this.active !== null) this.stop(this.active.sessionId)
    this.clearOrphanTimer()
    this.epoch++
    this.ttsMode = ttsMode
    this.stats.ttsMode = ttsMode
    this.active = { sessionId }
    this.orphanTimer = setTimeout(() => {
      this.orphanTimer = null
      if (this.clients.size === 0 && this.active?.sessionId === sessionId) this.stop(sessionId)
    }, 15000)
    this.orphanTimer.unref?.()
    this.broadcastAll('live', { active: true, sessionId })
  }

  stop(sessionId?: string): void {
    if (this.active === null) return
    if (sessionId !== undefined && this.active.sessionId !== sessionId) return
    const previous = this.active.sessionId
    this.clearOrphanTimer()
    this.epoch++
    this.queue = []
    try {
      this.currentAbort?.abort()
    } catch {
      // cancellation is best effort
    }
    this.currentAbort = null
    this.active = null
    this.broadcastAll('live', { active: false, sessionId: previous })
  }

  interrupt(sessionId: string): void {
    if (this.active?.sessionId !== sessionId) return
    this.stats.interrupts++
    this.epoch++
    this.queue = []
    try {
      this.currentAbort?.abort()
    } catch {
      // cancellation is best effort
    }
    this.currentAbort = null
    this.publishSession(sessionId, 'interrupted', { sessionId })
  }

  /**
   * Switch the spoken-output path without invalidating the current model
   * stream's epoch, so later sentences in the same reply keep working.
   */
  setTtsMode(sessionId: string, mode: TtsMode): TtsMode {
    if (this.active?.sessionId !== sessionId) throw new Error('Live mode is not active for this session')
    if (this.ttsMode === mode) return this.ttsMode
    this.ttsMode = mode
    this.stats.ttsMode = mode
    this.queue = []
    try {
      this.currentAbort?.abort()
    } catch {
      // cancellation is best effort
    }
    this.currentAbort = null
    this.broadcastAll('tts-mode', { sessionId, ttsMode: mode, tts: this.ttsInfo() })
    return this.ttsMode
  }

  /** Switch the saved TTS voice for the active Live session and notify every subscriber. */
  async setVoice(sessionId: string, voice: string): Promise<TtsInfo> {
    if (this.active?.sessionId !== sessionId) throw new Error('Live mode is not active for this session')
    const tts = this.tts
    if (tts === null) throw new Error('text-to-speech is unavailable')
    const info = readTtsInfo(tts)
    if (!info.voices?.includes(voice)) throw new Error(`unknown voice: ${voice}`)
    if (typeof tts.configure !== 'function') throw new Error('the configured TTS provider cannot switch voices')
    await tts.configure({ voice })
    const updated = readTtsInfo(tts)
    this.broadcastAll('tts-info', { tts: updated })
    return updated
  }

  /** Called at the start of a main model stream for the active session. */
  beginStream(sessionId: string): number | null {
    if (this.active?.sessionId !== sessionId) return null
    this.stats.streamsMatched++
    this.publishSession(sessionId, 'turn-state', { sessionId, state: 'thinking' })
    return this.epoch
  }

  /** Queue one speakable sentence. Captions are emitted even without a TTS provider. */
  speak(sessionId: string, epoch: number, text: string): void {
    if (this.active?.sessionId !== sessionId || epoch !== this.epoch) return
    const trimmed = text.trim()
    if (trimmed === '') return
    const utteranceId = `u${++this.utteranceCounter}`
    this.stats.sentences++
    const info = readTtsInfo(this.tts)
    const useOfficial = this.ttsMode === 'official' && info.available
    this.publishSession(sessionId, 'sentence', {
      sessionId,
      utteranceId,
      text: trimmed,
      tts: useOfficial,
      ttsMode: this.ttsMode,
    })
    if (!useOfficial) return
    this.queue.push({
      sessionId,
      epoch,
      utteranceId,
      text: trimmed,
      sampleRate: info.sampleRate ?? 24000,
    })
    void this.pump()
  }

  turnEnded(sessionId: string): void {
    if (this.active?.sessionId !== sessionId) return
    this.publishSession(sessionId, 'turn-end', { sessionId })
    if (this.queue.length === 0 && !this.pumping) {
      this.publishSession(sessionId, 'tts-idle', { sessionId })
    }
  }

  subscribe(sessionId: string, res: ServerResponse): () => void {
    this.clearOrphanTimer()
    const client: SseClient = { sessionId, res }
    this.clients.add(client)
    writeEvent(res, 'hello', {
      sessionId,
      protocol: 1,
      active: this.active?.sessionId === sessionId,
      activeSessionId: this.active?.sessionId ?? null,
      tts: this.ttsInfo(),
      ttsMode: this.ttsMode,
    })
    return () => {
      this.clients.delete(client)
      if (this.clients.size === 0 && this.active !== null) {
        this.stop(this.active.sessionId)
      }
    }
  }

  ping(): void {
    for (const client of [...this.clients]) {
      if (!client.res.writableEnded && !client.res.destroyed) {
        try {
          client.res.write(': ping\n\n')
        } catch {
          this.clients.delete(client)
        }
      } else {
        this.clients.delete(client)
      }
    }
  }

  dispose(): void {
    this.clearOrphanTimer()
    try {
      this.currentAbort?.abort()
    } catch {
      // ignore
    }
    this.currentAbort = null
    this.queue = []
    this.active = null
    for (const client of this.clients) {
      try {
        client.res.end()
      } catch {
        // ignore
      }
    }
    this.clients.clear()
  }

  private publishSession(sessionId: string, event: string, data: unknown): void {
    for (const client of [...this.clients]) {
      if (client.sessionId !== sessionId) continue
      if (!writeEvent(client.res, event, data)) this.clients.delete(client)
    }
  }

  private broadcastAll(event: string, data: unknown): void {
    for (const client of [...this.clients]) {
      if (!writeEvent(client.res, event, data)) this.clients.delete(client)
    }
  }

  private clearOrphanTimer(): void {
    if (this.orphanTimer !== null) clearTimeout(this.orphanTimer)
    this.orphanTimer = null
  }

  private async pump(): Promise<void> {
    if (this.pumping) return
    this.pumping = true
    try {
      while (this.queue.length > 0) {
        const item = this.queue.shift() as SpeechItem
        if (item.epoch !== this.epoch || this.active?.sessionId !== item.sessionId) continue
        const tts = this.tts
        const info = readTtsInfo(tts)
        if (tts === null || !info.available) {
          this.publishSession(item.sessionId, 'tts-error', {
            sessionId: item.sessionId,
            utteranceId: item.utteranceId,
            text: item.text,
            message: info.reason ?? 'text-to-speech-unavailable',
          })
          continue
        }
        const controller = new AbortController()
        this.currentAbort = controller
        this.publishSession(item.sessionId, 'audio-start', {
          sessionId: item.sessionId,
          utteranceId: item.utteranceId,
          sampleRate: info.sampleRate ?? item.sampleRate,
        })
        try {
          const spec = tts.resolve({ text: item.text })
          let seq = 0
          // TTS providers yield arbitrary byte chunks (often not sample-aligned).
          // Accumulate before framing: every non-final SSE frame is exactly
          // FRAME_BYTES (4800 = 100 ms @ 24 kHz, 16-bit mono) and starts on a
          // whole PCM16 sample, so the browser can play one continuous stream.
          let pending: Buffer = Buffer.alloc(0)
          for await (const chunk of tts.synthesize(spec, controller.signal)) {
            if (controller.signal.aborted || item.epoch !== this.epoch) break
            const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(toBytes(chunk))
            if (bytes.byteLength === 0) continue
            this.stats.rawChunks++
            if (bytes.byteLength % 2 !== 0) this.stats.oddRawChunks++
            pending = pending.byteLength === 0 ? bytes : Buffer.concat([pending, bytes])
            while (pending.byteLength >= FRAME_BYTES) {
              const frame = pending.subarray(0, FRAME_BYTES)
              pending = pending.subarray(FRAME_BYTES)
              this.publishAudioFrame(item, seq++, frame)
            }
          }
          if (!controller.signal.aborted && item.epoch === this.epoch) {
            // A valid PCM16 utterance always has an even byte count. Drop a
            // stray half sample if a provider ended on an odd byte.
            const usable = pending.byteLength - (pending.byteLength % 2)
            if (usable >= 2) {
              this.stats.partialFrames++
              this.publishAudioFrame(item, seq++, pending.subarray(0, usable))
            }
            this.publishSession(item.sessionId, 'audio-end', {
              sessionId: item.sessionId,
              utteranceId: item.utteranceId,
              frames: seq,
            })
          }
        } catch (error) {
          if (!controller.signal.aborted && item.epoch === this.epoch) {
            this.stats.ttsErrors++
            this.publishSession(item.sessionId, 'tts-error', {
              sessionId: item.sessionId,
              utteranceId: item.utteranceId,
              text: item.text,
              message: messageOf(error),
            })
          }
        } finally {
          if (this.currentAbort === controller) this.currentAbort = null
        }
      }
    } finally {
      this.pumping = false
      if (this.queue.length > 0 && this.active !== null) {
        void this.pump()
      } else if (this.active !== null) {
        this.publishSession(this.active.sessionId, 'tts-idle', { sessionId: this.active.sessionId })
      }
    }
  }

  private publishAudioFrame(item: SpeechItem, seq: number, frame: Buffer): void {
    this.publishSession(item.sessionId, 'audio', {
      sessionId: item.sessionId,
      utteranceId: item.utteranceId,
      seq,
      pcm: frame.toString('base64'),
    })
    this.stats.audioFrames++
  }
}


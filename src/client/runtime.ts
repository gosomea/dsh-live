/**
 * Browser state machine for Live voice mode.
 *
 * Audio capture and playback stay in the browser. Transcription goes through
 * the official Voice Input speech Remote and the transcript enters THIS DSH
 * Session through its SessionFace (or the composer fallback). Spoken replies
 * arrive from the dsh-live Host as streamed PCM frames over authenticated SSE.
 */
import { MicCapture } from './audio-capture.ts'
import { bytesToBase64, encodeWavPcm16 } from './audio-dsp.ts'
import { PcmPlayer } from './pcm-player.ts'

const API_BASE = '/dsh-live'
const MAX_CAPTION_CHARS = 900
const TURN_WATCHDOG_MS = 90000
const ERROR_DISMISS_MS = 8000

export type LivePhase = 'idle' | 'starting' | 'listening' | 'recognizing' | 'thinking' | 'speaking' | 'error'

export interface LiveUiState {
  readonly phase: LivePhase
  readonly active: boolean
  readonly sessionId: string | null
  readonly startedAt: number | null
  readonly level: number
  readonly muted: boolean
  readonly userText: string
  readonly assistantText: string
  readonly notice: string
  readonly error: string
  readonly ttsAvailable: boolean
}

export interface InputActionsLike {
  setDraft(text: string): void
  submit(): void
}

const INITIAL_STATE: LiveUiState = {
  phase: 'idle',
  active: false,
  sessionId: null,
  startedAt: null,
  level: 0,
  muted: false,
  userText: '',
  assistantText: '',
  notice: '',
  error: '',
  ttsAvailable: true,
}

function messageOf(error: unknown): string {
  if (error instanceof Error) return error.message
  return String(error)
}

function describeStartError(error: unknown): string {
  const name = (error as { name?: string } | null)?.name ?? ''
  const message = messageOf(error)
  if (name === 'NotAllowedError' || name === 'SecurityError') {
    return '需要麦克风权限：请在浏览器地址栏允许麦克风后重试'
  }
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return '没有找到可用的麦克风'
  if (name === 'NotReadableError') return '麦克风正被其他程序占用'
  if (message === 'microphone-unavailable') return '当前页面无法使用麦克风（需要 localhost 或 HTTPS）'
  if (message === 'audio-context-unavailable') return '浏览器不支持 Web Audio 音频播放'
  if (message === 'microphone-interrupted') return '麦克风连接中断'
  return message || '无法启动 Live 模式'
}

export class LiveRuntime {
  private state: LiveUiState = INITIAL_STATE
  private readonly listeners = new Set<() => void>()
  private readonly player = new PcmPlayer()
  private readonly ctx: unknown
  private mic: MicCapture | null = null
  private eventSource: EventSource | null = null
  private ticker: ReturnType<typeof setInterval> | null = null
  private errorTimer: ReturnType<typeof setTimeout> | null = null
  private watchdog: ReturnType<typeof setTimeout> | null = null
  private detachTimer: ReturnType<typeof setTimeout> | null = null
  private attachedSession: string | null = null
  private currentSession: string | null = null
  private inputActions: InputActionsLike | null = null
  private ticket = 0
  private starting = false
  private audioOpen = false
  private turnEnded = false
  private ttsIdle = true
  private synthQueue: string[] = []
  private synthBusy = false
  private currentSynth: SpeechSynthesisUtterance | null = null
  private synthVoice: SpeechSynthesisVoice | null = null
  private speechService: { transcribe?: (request: { audioBase64: string }, signal?: AbortSignal) => Promise<unknown> } | undefined

  constructor(ctx: unknown) {
    this.ctx = ctx
  }

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  readonly getSnapshot = (): LiveUiState => this.state

  /** Session whose composer currently owns this runtime; used only for local error presentation. */
  get currentSessionId(): string | null {
    return this.currentSession
  }

  /** Injected `remote.speech` service; set when the official Voice Input client is mounted. */
  setSpeechRemote(service: unknown): void {
    this.speechService = service as { transcribe?: (request: { audioBase64: string }, signal?: AbortSignal) => Promise<unknown> } | undefined
  }

  attach(sessionId: string, inputActions?: InputActionsLike): void {
    if (this.detachTimer !== null) {
      clearTimeout(this.detachTimer)
      this.detachTimer = null
    }
    this.attachedSession = sessionId
    this.currentSession = sessionId
    if (inputActions !== undefined) this.inputActions = inputActions
    if (this.state.active && this.state.sessionId !== null && this.state.sessionId !== sessionId) {
      void this.stop('session-switch')
    }
  }

  detach(sessionId: string): void {
    if (this.attachedSession !== sessionId) return
    this.attachedSession = null
    this.detachTimer = setTimeout(() => {
      this.detachTimer = null
      if (this.attachedSession === null && this.state.active) void this.stop('left-session')
    }, 0)
  }

  async start(sessionId: string, inputActions?: InputActionsLike): Promise<void> {
    if (this.starting) return
    if (this.state.active && this.state.sessionId === sessionId) return
    if (this.state.active) await this.stop('switch')
    this.attachedSession = sessionId
    this.currentSession = sessionId
    if (inputActions !== undefined) this.inputActions = inputActions
    const ticket = ++this.ticket
    this.starting = true
    this.audioOpen = false
    this.turnEnded = false
    this.ttsIdle = true
    this.stopSynth()
    this.player.stopAll()
    this.patch({
      active: true,
      phase: 'starting',
      sessionId,
      startedAt: Date.now(),
      level: 0,
      muted: false,
      userText: '',
      assistantText: '',
      notice: '',
      error: '',
    })
    try {
      await this.player.ensure(24000)
      const started = await this.post('start', { sessionId })
      if (ticket !== this.ticket) return
      const startedTts = started.tts as { available?: boolean } | undefined
      this.patch({ ttsAvailable: startedTts?.available === true })
      this.openEvents(sessionId)
      const mic = new MicCapture({
        onLevel: (level) => {
          if (this.mic !== mic || !this.state.active || this.state.phase === 'starting') return
          const visible = Math.max(level, this.player.level())
          if (Math.abs(visible - this.state.level) >= 0.015) this.patch({ level: visible })
        },
        onSpeechStart: () => {
          if (this.mic !== mic || !this.state.active || this.state.muted) return
          if (this.state.phase === 'speaking' || this.state.phase === 'thinking') void this.interrupt('barge-in')
          else if (this.state.notice !== '') this.patch({ notice: '' })
        },
        onSpeechEnd: (samples) => {
          if (this.mic !== mic) return
          void this.handleUtterance(samples)
        },
        onError: (error) => {
          if (this.mic !== mic) return
          void this.failLive(describeStartError(error))
        },
      })
      this.mic = mic
      await mic.start()
      if (ticket !== this.ticket) {
        await mic.stop().catch(() => undefined)
        return
      }
      this.patch({ phase: 'listening', level: 0 })
      this.startTicker()
    } catch (error) {
      if (ticket !== this.ticket) return
      await this.cleanupAudio()
      void this.post('stop', { sessionId }).catch(() => undefined)
      this.patch({ active: false, phase: 'error', sessionId: null, startedAt: null, error: describeStartError(error), level: 0 })
      this.scheduleErrorDismiss()
    } finally {
      if (ticket === this.ticket) this.starting = false
    }
  }

  async stop(_reason = 'user'): Promise<void> {
    const sessionId = this.state.sessionId ?? this.currentSession
    this.ticket++
    this.starting = false
    await this.cleanupAudio()
    if (sessionId !== null) void this.post('stop', { sessionId }).catch(() => undefined)
    this.patch({
      active: false,
      phase: 'idle',
      sessionId: null,
      startedAt: null,
      level: 0,
      muted: false,
      notice: '',
      error: '',
    })
  }

  async interrupt(_reason = 'user'): Promise<void> {
    const sessionId = this.state.sessionId
    if (sessionId === null || !this.state.active) return
    this.stopSynth()
    this.player.stopAll()
    this.audioOpen = false
    this.ttsIdle = true
    if (this.state.phase === 'speaking' || this.state.phase === 'thinking') {
      this.patch({ phase: 'listening', level: 0 })
    }
    try {
      await this.post('interrupt', { sessionId })
    } catch {
      // Interrupting is best effort; local playback has already stopped.
    }
  }

  toggleMute(): void {
    if (!this.state.active) return
    const muted = !this.state.muted
    this.mic?.setMuted(muted)
    this.patch({ muted, level: 0 })
    if (muted) this.stopSynth()
  }

  dismissError(): void {
    if (this.errorTimer !== null) {
      clearTimeout(this.errorTimer)
      this.errorTimer = null
    }
    if (this.state.phase === 'error') this.patch({ phase: 'idle', error: '' })
    else if (this.state.error !== '') this.patch({ error: '' })
  }

  async dispose(): Promise<void> {
    this.ticket++
    this.detachTimers()
    await this.cleanupAudio()
    await this.player.close()
  }

  private patch(partial: Partial<LiveUiState>): void {
    let changed = false
    for (const key of Object.keys(partial) as (keyof LiveUiState)[]) {
      if (this.state[key] !== partial[key]) {
        changed = true
        break
      }
    }
    if (!changed) return
    this.state = { ...this.state, ...partial }
    for (const listener of [...this.listeners]) {
      try {
        listener()
      } catch {
        // a broken subscriber must not affect audio or session work
      }
    }
  }

  private detachTimers(): void {
    if (this.detachTimer !== null) clearTimeout(this.detachTimer)
    this.detachTimer = null
  }

  private service(name: string): unknown {
    const ctx = this.ctx as { get?: (key: string) => unknown; [key: string]: unknown } | null
    if (ctx === null || ctx === undefined) return undefined
    try {
      if (typeof ctx.get === 'function') {
        const value = ctx.get(name)
        if (value !== undefined) return value
      }
    } catch {
      // optional service lookup can fail while a plugin is loading
    }
    try {
      return ctx[name]
    } catch {
      return undefined
    }
  }

  private speechRemote(): { transcribe?: (request: { audioBase64: string }, signal?: AbortSignal) => Promise<unknown> } | undefined {
    if (this.speechService !== undefined) return this.speechService
    const remote = this.service('remote') as { speech?: unknown } | undefined
    try {
      const speech = (remote as { speech?: unknown } | undefined)?.speech
      return speech as { transcribe?: (request: { audioBase64: string }, signal?: AbortSignal) => Promise<unknown> } | undefined
    } catch {
      return undefined
    }
  }

  private async post(action: string, body: unknown): Promise<Record<string, unknown>> {
    const response = await fetch(`${API_BASE}/${action}`, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      keepalive: action === 'stop' || action === 'interrupt',
    })
    if (!response.ok) throw new Error(`dsh-live ${action} failed (HTTP ${response.status})`)
    const parsed: unknown = await response.json().catch(() => ({}))
    return parsed !== null && typeof parsed === 'object' ? parsed as Record<string, unknown> : {}
  }

  private async cleanupAudio(): Promise<void> {
    this.stopTicker()
    this.clearWatchdog()
    this.stopSynth()
    this.player.stopAll()
    this.audioOpen = false
    this.turnEnded = false
    this.ttsIdle = true
    const mic = this.mic
    this.mic = null
    if (mic !== null) {
      try {
        await mic.stop()
      } catch {
        // device was already released
      }
    }
    const source = this.eventSource
    this.eventSource = null
    if (source !== null) {
      try {
        source.close()
      } catch {
        // ignore
      }
    }
  }

  private async failLive(message: string): Promise<void> {
    const sessionId = this.state.sessionId ?? this.currentSession
    this.ticket++
    await this.cleanupAudio()
    if (sessionId !== null) void this.post('stop', { sessionId }).catch(() => undefined)
    this.patch({ active: false, phase: 'error', sessionId: null, startedAt: null, level: 0, error: message })
    this.scheduleErrorDismiss()
  }

  private scheduleErrorDismiss(): void {
    if (this.errorTimer !== null) clearTimeout(this.errorTimer)
    this.errorTimer = setTimeout(() => {
      this.errorTimer = null
      if (this.state.phase === 'error') this.patch({ phase: 'idle', error: '' })
    }, ERROR_DISMISS_MS)
  }

  private async handleUtterance(samples: Float32Array): Promise<void> {
    const sessionId = this.state.sessionId
    if (!this.state.active || sessionId === null || this.state.muted || samples.length === 0) return
    const ticket = this.ticket
    if (this.state.phase === 'thinking' || this.state.phase === 'speaking') {
      await this.interrupt('new-utterance')
    }
    if (ticket !== this.ticket || this.state.sessionId !== sessionId) return
    this.patch({ phase: 'recognizing', userText: '', notice: '', error: '' })
    const speech = this.speechRemote()
    if (speech === undefined || typeof speech.transcribe !== 'function') {
      this.patch({ phase: 'listening', notice: '语音输入不可用：请在 DSH 插件中启用 Voice Input' })
      return
    }
    let text = ''
    try {
      const audioBase64 = bytesToBase64(encodeWavPcm16(samples, 16000))
      const result = await speech.transcribe({ audioBase64 }, AbortSignal.timeout(30000)) as
        | { ok?: boolean; value?: { text?: string }; text?: string; error?: { message?: string; details?: { code?: string } } }
        | undefined
      if (ticket !== this.ticket || this.state.sessionId !== sessionId) return
      if (result !== undefined && result.ok === false) {
        throw new Error(result.error?.message ?? result.error?.details?.code ?? '识别失败')
      }
      text = String(result?.value?.text ?? result?.text ?? '').trim()
    } catch (error) {
      if (ticket !== this.ticket) return
      this.patch({ phase: 'listening', notice: `识别失败：${messageOf(error)}` })
      return
    }
    if (text === '') {
      this.patch({ phase: 'listening', notice: '没听清，再说一次' })
      return
    }
    this.patch({ userText: text, phase: 'thinking', notice: '', assistantText: '' })
    let accepted = false
    try {
      accepted = await this.sendPrompt(sessionId, text)
    } catch (error) {
      this.patch({ phase: 'listening', notice: `发送失败：${messageOf(error)}` })
      return
    }
    if (!accepted) {
      this.patch({ phase: 'listening', notice: '发送失败：请先确认当前会话已选择模型' })
      return
    }
    this.armWatchdog(sessionId)
  }

  private async sendPrompt(sessionId: string, text: string): Promise<boolean> {
    const sessions = this.service('sessions') as
      | { binding?: (id: string) => { session?: { getSnapshot?: () => { running?: boolean }; prompt?: (content: { type: 'text'; text: string }[], mode: 'queue' | 'steer') => Promise<{ ok?: boolean; error?: { message?: string } } | undefined> } } | undefined }
      | undefined
    let session: { getSnapshot?: () => { running?: boolean }; prompt?: (content: { type: 'text'; text: string }[], mode: 'queue' | 'steer') => Promise<{ ok?: boolean; error?: { message?: string } } | undefined> } | undefined
    try {
      session = sessions?.binding?.(sessionId)?.session
    } catch {
      session = undefined
    }
    if (session !== undefined && typeof session.prompt === 'function') {
      let running = false
      try {
        running = session.getSnapshot?.()?.running === true
      } catch {
        running = false
      }
      try {
        const result = await session.prompt([{ type: 'text', text }], running ? 'steer' : 'queue')
        if (result === undefined || result.ok !== false) return true
        this.patch({ notice: `发送被拒绝：${result.error?.message ?? '未知原因'}` })
      } catch (error) {
        this.patch({ notice: `直接发送失败：${messageOf(error)}` })
      }
    }
    const actions = this.inputActions
    if (actions !== null && typeof actions.setDraft === 'function' && typeof actions.submit === 'function') {
      try {
        actions.setDraft(text)
        actions.submit()
        return true
      } catch {
        return false
      }
    }
    return false
  }

  private openEvents(sessionId: string): void {
    try {
      this.eventSource?.close()
    } catch {
      // ignore
    }
    let source: EventSource
    try {
      source = new EventSource(`${API_BASE}/events?sessionId=${encodeURIComponent(sessionId)}`)
    } catch (error) {
      throw new Error(`无法连接语音通道：${messageOf(error)}`)
    }
    this.eventSource = source
    const on = (event: string, handler: (data: Record<string, unknown>) => void): void => {
      source.addEventListener(event, (raw: Event) => {
        if (this.eventSource !== source || this.state.sessionId !== sessionId) return
        let data: Record<string, unknown> = {}
        try {
          const parsed: unknown = JSON.parse((raw as MessageEvent).data)
          if (parsed !== null && typeof parsed === 'object') data = parsed as Record<string, unknown>
        } catch {
          return
        }
        try {
          handler(data)
        } catch (error) {
          console.error('[dsh-live] event handler failed', event, error)
        }
      })
    }

    on('hello', (data) => {
      const tts = data.tts as { available?: boolean } | undefined
      this.patch({ ttsAvailable: tts?.available === true })
      if (!this.state.active) return
      if (data.activeSessionId !== sessionId) {
        void this.post('start', { sessionId }).then((started) => {
          if (this.eventSource !== source) return
          const info = started.tts as { available?: boolean } | undefined
          this.patch({ ttsAvailable: info?.available === true })
        }).catch(() => undefined)
      }
      if (this.state.notice === '语音通道重连中…') this.patch({ notice: '' })
    })
    on('live', (data) => {
      if (!this.state.active) return
      if (data.sessionId === sessionId && data.active === false) void this.stop('ended-by-host')
    })
    on('turn-state', (data) => {
      if (!this.state.active || data.sessionId !== sessionId) return
      if (data.state === 'thinking' && this.state.phase !== 'recognizing' && this.state.phase !== 'starting') {
        this.turnEnded = false
        this.clearWatchdog()
        this.patch({ phase: 'thinking', notice: '' })
      }
    })
    on('sentence', (data) => {
      if (!this.state.active || data.sessionId !== sessionId) return
      const text = typeof data.text === 'string' ? data.text.trim() : ''
      if (text === '') return
      this.turnEnded = false
      this.ttsIdle = false
      this.clearWatchdog()
      const assistantText = this.state.assistantText === '' ? text : `${this.state.assistantText} ${text}`
      this.patch({ assistantText: assistantText.slice(-MAX_CAPTION_CHARS), notice: '' })
      if (data.tts !== true || !this.state.ttsAvailable) this.speakFallback(text)
    })
    on('audio-start', (data) => {
      if (!this.state.active || data.sessionId !== sessionId) return
      this.audioOpen = true
      this.ttsIdle = false
      this.clearWatchdog()
      if (this.synthBusy || this.synthQueue.length > 0) this.stopSynth()
      this.player.setSampleRate(typeof data.sampleRate === 'number' && data.sampleRate > 0 ? data.sampleRate : 24000)
      this.patch({ phase: 'speaking', ttsAvailable: true, notice: '' })
    })
    on('audio', (data) => {
      if (!this.state.active || data.sessionId !== sessionId) return
      if (typeof data.pcm !== 'string') return
      this.player.pushBase64(data.pcm)
    })
    on('audio-end', (data) => {
      if (!this.state.active || data.sessionId !== sessionId) return
      this.audioOpen = false
    })
    on('tts-idle', (data) => {
      if (!this.state.active || data.sessionId !== sessionId) return
      this.ttsIdle = true
    })
    on('tts-error', (data) => {
      if (!this.state.active || data.sessionId !== sessionId) return
      this.patch({ ttsAvailable: false })
      const text = typeof data.text === 'string' ? data.text : ''
      if (text !== '') this.speakFallback(text)
      else this.patch({ notice: `语音合成不可用：${String(data.message ?? 'unknown')}` })
    })
    on('turn-end', (data) => {
      if (!this.state.active || data.sessionId !== sessionId) return
      this.turnEnded = true
      this.clearWatchdog()
      if (this.state.phase === 'thinking' && !this.audioOpen && !this.synthBusy && this.player.isIdle()) {
        this.patch({ phase: 'listening' })
      }
    })
    on('tts-info', (data) => {
      const tts = data.tts as { available?: boolean } | undefined
      this.patch({ ttsAvailable: tts?.available === true })
    })
    source.onerror = () => {
      if (this.eventSource === source && this.state.active) this.patch({ notice: '语音通道重连中…' })
    }
    source.onopen = () => {
      if (this.eventSource === source && this.state.notice === '语音通道重连中…') this.patch({ notice: '' })
    }
  }

  private speakFallback(text: string): void {
    if (typeof window === 'undefined' || window.speechSynthesis === undefined || typeof SpeechSynthesisUtterance === 'undefined') {
      this.patch({ notice: '当前浏览器没有可用的系统朗读' })
      return
    }
    this.synthQueue.push(text)
    this.pumpSynth()
  }

  private pumpSynth(): void {
    if (this.synthBusy) return
    const next = this.synthQueue.shift()
    if (next === undefined) return
    const synth = window.speechSynthesis
    const utterance = new SpeechSynthesisUtterance(next)
    utterance.lang = 'zh-CN'
    utterance.rate = 1.05
    utterance.pitch = 1.0
    try {
      if (this.synthVoice === null) {
        const voices = synth.getVoices()
        this.synthVoice = voices.find(voice => /zh[-_]CN/i.test(voice.lang) && /Xiaoxiao|Huihui|Yaoyao|Xiaoyi|Yunxi|Natural/i.test(voice.name))
          ?? voices.find(voice => /zh/i.test(voice.lang))
          ?? null
      }
      if (this.synthVoice !== null) utterance.voice = this.synthVoice
    } catch {
      // default voice is fine
    }
    this.synthBusy = true
    this.currentSynth = utterance
    const done = (): void => {
      if (this.currentSynth !== utterance) return
      this.currentSynth = null
      this.synthBusy = false
      this.pumpSynth()
    }
    utterance.onend = done
    utterance.onerror = done
    this.patch({ phase: 'speaking', notice: '' })
    try {
      synth.speak(utterance)
    } catch {
      done()
    }
  }

  private stopSynth(): void {
    this.synthQueue = []
    if (this.currentSynth !== null) this.currentSynth = null
    this.synthBusy = false
    try {
      window.speechSynthesis?.cancel()
    } catch {
      // ignore
    }
  }

  private startTicker(): void {
    this.stopTicker()
    this.ticker = setInterval(() => this.tick(), 90)
  }

  private stopTicker(): void {
    if (this.ticker !== null) clearInterval(this.ticker)
    this.ticker = null
  }

  private tick(): void {
    if (!this.state.active) return
    const level = Math.max(this.mic?.level ?? 0, this.player.level())
    if (Math.abs(level - this.state.level) >= 0.015) this.patch({ level })
    const playbackIdle = !this.audioOpen && !this.synthBusy && this.player.isIdle()
    if (this.state.phase === 'speaking' && playbackIdle) {
      this.patch({ phase: this.turnEnded ? 'listening' : 'thinking', level })
    } else if (this.state.phase === 'thinking' && this.turnEnded && playbackIdle) {
      this.patch({ phase: 'listening', level })
    }
  }

  private armWatchdog(sessionId: string): void {
    this.clearWatchdog()
    this.watchdog = setTimeout(() => {
      this.watchdog = null
      if (this.state.active && this.state.sessionId === sessionId && this.state.phase === 'thinking') {
        this.patch({ phase: 'listening', notice: '等了一会儿仍没有回复，我先继续听你说' })
      }
    }, TURN_WATCHDOG_MS)
  }

  private clearWatchdog(): void {
    if (this.watchdog !== null) clearTimeout(this.watchdog)
    this.watchdog = null
  }
}


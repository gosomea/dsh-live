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
import { EchoGuard } from './echo-guard.ts'
import { PcmPlayer } from './pcm-player.ts'

const API_BASE = '/dsh-live'
const MAX_CAPTION_CHARS = 900
const TURN_WATCHDOG_MS = 90000
const ERROR_DISMISS_MS = 8000
const TTS_MODE_STORAGE_KEY = 'dsh-live:tts-mode'
const SYSTEM_VOICE_STORAGE_KEY = 'dsh-live:system-voice'

export type TtsMode = 'official' | 'system'

export interface SystemVoiceOption {
  readonly uri: string
  readonly name: string
  readonly lang: string
  readonly local: boolean
}

function readSetting(key: string): string {
  try {
    return typeof localStorage === 'undefined' ? '' : localStorage.getItem(key) ?? ''
  } catch {
    return ''
  }
}

function writeSetting(key: string, value: string): void {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(key, value)
  } catch {
    // Private browsing can refuse storage; the in-memory choice still works.
  }
}

function initialTtsMode(): TtsMode {
  return readSetting(TTS_MODE_STORAGE_KEY) === 'system' ? 'system' : 'official'
}

interface SpeechResultLike {
  readonly ok?: boolean
  readonly value?: { readonly text?: string }
  readonly text?: string
  readonly error?: { readonly message?: string; readonly details?: { readonly code?: string } }
}

interface SpeechCatalogLike {
  readonly selection?: { readonly providerId?: string; readonly language?: string }
  readonly providers?: ReadonlyArray<{
    readonly id?: string
    readonly name?: string
    readonly preparation?: { readonly phase?: string }
  }>
}

interface SpeechRemoteLike {
  transcribe?: (
    request: { audioBase64: string; providerId?: string; language?: string },
    signal?: AbortSignal,
  ) => Promise<SpeechResultLike | undefined>
  catalog?: () => Promise<unknown>
}

function shortAsrName(providerId?: string, name?: string): string {
  const haystack = `${providerId ?? ''} ${name ?? ''}`
  if (/qwen3/i.test(haystack)) {
    if (/1\.7B/i.test(haystack)) return 'Qwen3-ASR 1.7B'
    if (/0\.6B/i.test(haystack)) return 'Qwen3-ASR 0.6B'
    return 'Qwen3-ASR'
  }
  if (/sensevoice/i.test(haystack)) return 'SenseVoice 本地'
  if (/deepseek/i.test(haystack)) return 'DeepSeek ASR'
  return name?.trim() || providerId || ''
}

export function voiceLabel(voice: string): string {
  if (voice === 'stella') return '女声 · Stella'
  if (voice === 'tide') return '男声 · Tide'
  if (voice === '') return '默认音色'
  return voice.charAt(0).toUpperCase() + voice.slice(1)
}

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
  readonly asrProvider: string
  readonly ttsVoice: string
  readonly ttsVoices: readonly string[]
  readonly ttsMode: TtsMode
  readonly systemVoice: string
  readonly systemVoices: readonly SystemVoiceOption[]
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
  asrProvider: '',
  ttsVoice: '',
  ttsVoices: [],
  ttsMode: initialTtsMode(),
  systemVoice: readSetting(SYSTEM_VOICE_STORAGE_KEY),
  systemVoices: [],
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
  private readonly echoGuard = new EchoGuard()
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
  private speechService: SpeechRemoteLike | undefined
  private speechCatalog: SpeechCatalogLike | null = null
  private systemVoicesBound = false
  private systemVoicesChanged: (() => void) | null = null
  private sidebarEnabled = false

  constructor(ctx: unknown) {
    this.ctx = ctx
    this.player.setReferenceListener((samples, startWallMs) => {
      this.echoGuard.addReference(samples, startWallMs)
    })
    if (readSetting('dsh-live:debug') === '1' && typeof window !== 'undefined') {
      ;(window as unknown as { __dshLiveDebug?: unknown }).__dshLiveDebug = {
        getState: () => this.state,
        getEcho: () => this.mic?.echoSnapshot ?? this.echoGuard.snapshot(),
        getEchoTrace: () => this.echoGuard.recentFrames(500),
        getReferences: () => this.echoGuard.getReferenceTimeline(),
        getPlayback: () => ({
          idle: this.player.isIdle(),
          audioOpen: this.audioOpen,
          synthBusy: this.synthBusy,
          playerLevel: this.player.level(),
        }),
      }
    }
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

  /** True once the DSH right-sidebar tab registration succeeded. */
  get sidebarAvailable(): boolean {
    return this.sidebarEnabled
  }

  setSidebarAvailable(enabled: boolean): void {
    this.sidebarEnabled = enabled
  }

  /** Open/focus the Live workspace tab in DSH's native right sidebar. */
  showSidebarPanel(sessionId: string | null = this.state.sessionId ?? this.currentSession): boolean {
    if (!this.sidebarEnabled || sessionId === null) return false
    const sidebar = this.service('sidebarRight') as {
      mounted?: { getSnapshot?: () => unknown }
      openTab?: (kind: string, options?: { revealIfOpened?: boolean }) => void
      openTabIn?: (targetSession: string, kind: string, options?: { revealIfOpened?: boolean }) => void
    } | undefined
    if (sidebar === undefined) return false
    try {
      const mounted = sidebar.mounted?.getSnapshot?.()
      if (mounted === sessionId && typeof sidebar.openTab === 'function') {
        sidebar.openTab('dsh-live', { revealIfOpened: true })
        return true
      }
      if (typeof sidebar.openTabIn === 'function') {
        sidebar.openTabIn(sessionId, 'dsh-live', { revealIfOpened: true })
        return true
      }
      if (typeof sidebar.openTab === 'function') {
        sidebar.openTab('dsh-live', { revealIfOpened: true })
        return true
      }
    } catch (error) {
      console.warn('[dsh-live] could not open the right-sidebar panel', error)
    }
    return false
  }

  /** Injected `remote.speech` service; set when the official Voice Input client is mounted. */
  setSpeechRemote(service: unknown): void {
    this.speechService = service as SpeechRemoteLike | undefined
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
    this.echoGuard.reset()
    this.bindSystemVoices()
    this.refreshSystemVoices()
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
      asrProvider: '',
    })
    this.showSidebarPanel(sessionId)
    try {
      await this.player.ensure(24000)
      const started = await this.post('start', { sessionId, ttsMode: this.state.ttsMode })
      if (ticket !== this.ticket) return
      this.applyTtsInfo(started.tts)
      const hostMode = this.ttsModeValue(started.ttsMode)
      if (hostMode !== null && hostMode !== this.state.ttsMode) this.commitTtsMode(hostMode)
      const asr = started.asr as { available?: boolean; state?: string } | undefined
      if (asr?.available === true && (asr.state === 'loading' || asr.state === 'cold')) {
        this.patch({ notice: 'Qwen3-ASR 正在加载模型，第一次识别可能要等十几秒…' })
      }
      this.openEvents(sessionId)
      void this.refreshSpeechInfo()
      const mic = new MicCapture({
        onLevel: (level) => {
          if (this.mic !== mic || !this.state.active || this.state.phase === 'starting') return
          const visible = Math.max(level, this.player.level())
          if (Math.abs(visible - this.state.level) >= 0.015) this.patch({ level: visible })
        },
        onSpeechStart: () => {
          if (this.mic !== mic || !this.state.active || this.state.muted) return
          if (
            this.state.phase === 'speaking'
            || this.state.phase === 'thinking'
            || this.isPlaybackActive()
          ) void this.interrupt('barge-in')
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
      }, this.echoGuard)
      this.mic = mic
      await mic.start()
      if (ticket !== this.ticket) {
        await mic.stop().catch(() => undefined)
        return
      }
      this.patch({ phase: 'listening', level: 0 })
      this.refreshPlaybackSignal()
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
    this.refreshPlaybackSignal()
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
    if (muted) {
      this.stopSynth()
      this.refreshPlaybackSignal()
    }
  }

  /** Switch between billable DeepSeek TTS and the browser's free local voices. */
  async setTtsMode(mode: TtsMode): Promise<void> {
    if (mode !== 'official' && mode !== 'system') return
    if (this.state.ttsMode === mode) return
    this.commitTtsMode(mode)
    this.stopSynth()
    this.player.stopAll()
    this.audioOpen = false
    this.ttsIdle = true
    this.synthVoice = null
    if (this.state.phase === 'speaking') this.patch({ phase: this.turnEnded ? 'listening' : 'thinking', level: 0 })
    this.refreshPlaybackSignal()
    if (mode === 'system') this.refreshSystemVoices()
    const sessionId = this.state.sessionId
    if (sessionId !== null && this.state.active) {
      try {
        const response = await this.post('tts-mode', { sessionId, ttsMode: mode })
        this.applyTtsInfo(response.tts)
      } catch (error) {
        this.patch({ notice: `切换朗读方式失败：${messageOf(error)}` })
      }
    }
  }

  selectSystemVoice(uri: string): void {
    const found = this.state.systemVoices.some(voice => voice.uri === uri)
    if (!found) return
    writeSetting(SYSTEM_VOICE_STORAGE_KEY, uri)
    this.synthVoice = null
    this.stopSynth()
    this.refreshPlaybackSignal()
    this.patch({ systemVoice: uri })
  }

  /** Cycle through the voices of the active speech engine. */
  async cycleVoice(): Promise<void> {
    if (this.state.ttsMode === 'system') {
      const voices = this.state.systemVoices
      if (voices.length < 2) return
      const index = voices.findIndex(voice => voice.uri === this.state.systemVoice)
      const next = voices[(index + 1) % voices.length]
      if (next !== undefined) this.selectSystemVoice(next.uri)
      return
    }
    const sessionId = this.state.sessionId
    const voices = this.state.ttsVoices
    if (sessionId === null || !this.state.active || !this.state.ttsAvailable || voices.length < 2) return
    const index = voices.indexOf(this.state.ttsVoice)
    const next = voices[(index + 1) % voices.length] as string
    await this.selectOfficialVoice(next)
  }

  async selectOfficialVoice(voice: string): Promise<void> {
    const sessionId = this.state.sessionId
    if (
      sessionId === null
      || !this.state.active
      || !this.state.ttsAvailable
      || !this.state.ttsVoices.includes(voice)
    ) return
    try {
      const response = await this.post('voice', { sessionId, voice })
      this.applyTtsInfo(response.tts)
    } catch (error) {
      this.patch({ notice: `切换音色失败：${messageOf(error)}` })
    }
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
    if (this.systemVoicesBound && this.systemVoicesChanged !== null) {
      try {
        window.speechSynthesis?.removeEventListener?.('voiceschanged', this.systemVoicesChanged)
      } catch {
        // ignore
      }
    }
    this.systemVoicesBound = false
    this.systemVoicesChanged = null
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

  private speechRemote(): SpeechRemoteLike | undefined {
    if (this.speechService !== undefined) return this.speechService
    const remote = this.service('remote') as { speech?: unknown } | undefined
    try {
      const speech = (remote as { speech?: unknown } | undefined)?.speech
      return speech as SpeechRemoteLike | undefined
    } catch {
      return undefined
    }
  }

  private applyTtsInfo(value: unknown): void {
    if (value === null || typeof value !== 'object') return
    const info = value as { available?: boolean; voice?: unknown; voices?: unknown }
    const voices = Array.isArray(info.voices)
      ? info.voices.filter((item): item is string => typeof item === 'string')
      : this.state.ttsVoices
    const voice = typeof info.voice === 'string' ? info.voice : this.state.ttsVoice
    this.patch({
      ttsAvailable: info.available === true,
      ttsVoice: voice,
      ttsVoices: voices,
    })
  }

  private ttsModeValue(value: unknown): TtsMode | null {
    return value === 'official' || value === 'system' ? value : null
  }

  private commitTtsMode(mode: TtsMode): void {
    writeSetting(TTS_MODE_STORAGE_KEY, mode)
    this.patch({ ttsMode: mode })
  }

  private bindSystemVoices(): void {
    if (this.systemVoicesBound || typeof window === 'undefined' || window.speechSynthesis === undefined) return
    const synth = window.speechSynthesis
    if (typeof synth.addEventListener !== 'function') return
    this.systemVoicesChanged = () => this.refreshSystemVoices()
    try {
      synth.addEventListener('voiceschanged', this.systemVoicesChanged)
      this.systemVoicesBound = true
    } catch {
      this.systemVoicesChanged = null
    }
  }

  private refreshSystemVoices(): void {
    if (typeof window === 'undefined' || window.speechSynthesis === undefined) {
      this.patch({ systemVoices: [], systemVoice: '' })
      return
    }
    let raw: SpeechSynthesisVoice[] = []
    try {
      raw = window.speechSynthesis.getVoices()
    } catch {
      raw = []
    }
    const seen = new Set<string>()
    const voices: SystemVoiceOption[] = []
    for (const voice of raw) {
      const uri = voice.voiceURI || voice.name
      if (seen.has(uri)) continue
      if (!/^(zh|cmn|yue)/i.test(voice.lang) && !/Chinese|中文|普通话/i.test(voice.name)) continue
      seen.add(uri)
      voices.push({
        uri,
        name: voice.name.replace(/^Microsoft\s+/i, '').replace(/\s*-\s*Chinese.*$/i, '').trim() || voice.name,
        lang: voice.lang,
        local: voice.localService === true,
      })
    }
    voices.sort((left, right) => {
      if (left.local !== right.local) return left.local ? -1 : 1
      const leftMandarin = /^zh[-_]CN/i.test(left.lang) ? 0 : 1
      const rightMandarin = /^zh[-_]CN/i.test(right.lang) ? 0 : 1
      if (leftMandarin !== rightMandarin) return leftMandarin - rightMandarin
      return left.name.localeCompare(right.name, 'zh-CN')
    })
    let selected = this.state.systemVoice
    if (!voices.some(voice => voice.uri === selected)) {
      selected = voices.find(voice => voice.local && /Xiaoxiao|Huihui|Yaoyao|Xiaoyi|Kangkang/i.test(voice.name))?.uri
        ?? voices.find(voice => voice.local)?.uri
        ?? voices[0]?.uri
        ?? ''
    }
    if (selected !== '' && selected !== this.state.systemVoice) writeSetting(SYSTEM_VOICE_STORAGE_KEY, selected)
    const previousSelected = this.state.systemVoice
    this.patch({ systemVoices: voices, systemVoice: selected })
    if (previousSelected !== selected) this.synthVoice = null
  }

  private isPlaybackActive(): boolean {
    // `audioOpen` means the TTS stream exists, not that sound is leaving the
    // speakers yet. The provider can take hundreds of ms to produce its first
    // frame; starting echo warm-up on audio-start would expire the calibration
    // window before a single echo sample exists.
    return this.synthBusy || this.currentSynth !== null || !this.player.isIdle()
  }

  private refreshPlaybackSignal(): void {
    this.mic?.setPlaybackActive(this.state.active && this.isPlaybackActive())
  }

  private async refreshSpeechInfo(): Promise<void> {
    const speech = this.speechRemote()
    if (speech === undefined || typeof speech.catalog !== 'function') return
    try {
      const catalog = this.unwrapCatalog(await speech.catalog())
      if (catalog !== undefined) {
        this.speechCatalog = catalog
        const id = catalog.selection?.providerId ?? ''
        const provider = catalog.providers?.find(item => item.id === id)
        this.patch({ asrProvider: shortAsrName(id, provider?.name) })
      }
    } catch {
      // The chip is an enhancement; transcription still reports its own failures.
    }
  }

  /** Host Remote methods may resolve to a value or to a RemoteResult wrapper; accept both. */
  private unwrapCatalog(raw: unknown): SpeechCatalogLike | undefined {
    if (raw === null || typeof raw !== 'object') return undefined
    const result = raw as { ok?: boolean; value?: unknown; providers?: unknown; selection?: unknown }
    if (result.ok === true && result.value !== null && typeof result.value === 'object') {
      return result.value as SpeechCatalogLike
    }
    if (result.ok === false) return undefined
    if (Array.isArray(result.providers) || result.selection !== undefined) return raw as SpeechCatalogLike
    return undefined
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
      mic.setPlaybackActive(false)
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
      if (typeof speech.catalog === 'function') {
        try {
          const fresh = this.unwrapCatalog(await speech.catalog())
          if (fresh !== undefined) {
            this.speechCatalog = fresh
            const id = fresh.selection?.providerId ?? ''
            const provider = fresh.providers?.find(item => item.id === id)
            this.patch({ asrProvider: shortAsrName(id, provider?.name) })
          }
        } catch {
          // Keep the last known catalog; transcription reports the real failure below.
        }
      }
      const catalog = this.speechCatalog
      const selectedId = catalog?.selection?.providerId ?? ''
      const transcribe = async (providerId?: string): Promise<SpeechResultLike | undefined> =>
        await speech.transcribe!(
          { audioBase64, ...(providerId === undefined ? {} : { providerId }) },
          AbortSignal.timeout(providerId === undefined ? 90000 : 30000),
        )
      let result: SpeechResultLike | undefined
      let failure: unknown
      try {
        result = await transcribe()
        if (result !== undefined && result.ok === false) {
          failure = new Error(result.error?.message ?? result.error?.details?.code ?? '识别失败')
        }
      } catch (error) {
        failure = error
      }
      if (failure !== undefined) {
        const fallbackAvailable = selectedId !== 'sensevoice-local'
          && catalog?.providers?.some(item => item.id === 'sensevoice-local') === true
        if (!fallbackAvailable) throw failure
        result = await transcribe('sensevoice-local')
        if (result !== undefined && result.ok === false) {
          throw new Error(result.error?.message ?? result.error?.details?.code ?? '识别失败')
        }
        this.patch({ asrProvider: 'SenseVoice 本地' })
      }
      if (ticket !== this.ticket || this.state.sessionId !== sessionId) return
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
      this.applyTtsInfo(data.tts)
      const hostMode = this.ttsModeValue(data.ttsMode)
      if (hostMode !== null && hostMode !== this.state.ttsMode) this.applyRemoteTtsMode(hostMode)
      if (!this.state.active) return
      if (data.activeSessionId !== sessionId) {
        void this.post('start', { sessionId, ttsMode: this.state.ttsMode }).then((started) => {
          if (this.eventSource !== source) return
          this.applyTtsInfo(started.tts)
          const mode = this.ttsModeValue(started.ttsMode)
          if (mode !== null && mode !== this.state.ttsMode) this.applyRemoteTtsMode(mode)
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
      if (this.state.ttsMode === 'system' || data.tts !== true || !this.state.ttsAvailable) this.speakFallback(text)
    })
    on('audio-start', (data) => {
      if (!this.state.active || data.sessionId !== sessionId) return
      if (this.state.ttsMode !== 'official') return
      this.audioOpen = true
      this.ttsIdle = false
      this.clearWatchdog()
      if (this.synthBusy || this.synthQueue.length > 0) this.stopSynth()
      this.player.setSampleRate(typeof data.sampleRate === 'number' && data.sampleRate > 0 ? data.sampleRate : 24000)
      this.patch({ phase: 'speaking', ttsAvailable: true, notice: '' })
      this.refreshPlaybackSignal()
    })
    on('audio', (data) => {
      if (!this.state.active || data.sessionId !== sessionId) return
      if (this.state.ttsMode !== 'official') return
      if (typeof data.pcm !== 'string') return
      this.player.pushBase64(data.pcm)
      this.refreshPlaybackSignal()
    })
    on('audio-end', (data) => {
      if (!this.state.active || data.sessionId !== sessionId) return
      this.audioOpen = false
      this.refreshPlaybackSignal()
    })
    on('tts-idle', (data) => {
      if (!this.state.active || data.sessionId !== sessionId) return
      this.ttsIdle = true
    })
    on('tts-error', (data) => {
      if (!this.state.active || data.sessionId !== sessionId) return
      this.audioOpen = false
      this.refreshPlaybackSignal()
      this.patch({ ttsAvailable: false })
      const text = typeof data.text === 'string' ? data.text : ''
      if (text !== '') this.speakFallback(text)
      else this.patch({ notice: `语音合成不可用：${String(data.message ?? 'unknown')}` })
    })
    on('turn-end', (data) => {
      if (!this.state.active || data.sessionId !== sessionId) return
      this.turnEnded = true
      this.clearWatchdog()
      if (
        this.state.phase === 'thinking'
        && this.ttsIdle
        && !this.audioOpen
        && !this.synthBusy
        && this.player.isIdle()
      ) {
        this.patch({ phase: 'listening' })
      }
    })
    on('tts-info', (data) => {
      this.applyTtsInfo(data.tts)
      const hostMode = this.ttsModeValue(data.ttsMode)
      if (hostMode !== null && hostMode !== this.state.ttsMode) this.applyRemoteTtsMode(hostMode)
    })
    on('tts-mode', (data) => {
      if (!this.state.active || data.sessionId !== sessionId) return
      const mode = this.ttsModeValue(data.ttsMode)
      this.applyTtsInfo(data.tts)
      if (mode !== null && mode !== this.state.ttsMode) this.applyRemoteTtsMode(mode)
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
        const requested = this.state.systemVoice
        this.synthVoice = (requested === ''
          ? undefined
          : voices.find(voice => voice.voiceURI === requested || voice.name === requested))
          ?? voices.find(voice => /zh[-_]CN/i.test(voice.lang) && /Xiaoxiao|Huihui|Yaoyao|Xiaoyi|Yunxi|Natural/i.test(voice.name))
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
      this.refreshPlaybackSignal()
    }
    utterance.onend = done
    utterance.onerror = done
    this.patch({ phase: 'speaking', notice: '' })
    this.refreshPlaybackSignal()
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
    this.refreshPlaybackSignal()
    const level = Math.max(this.mic?.level ?? 0, this.player.level())
    if (Math.abs(level - this.state.level) >= 0.015) this.patch({ level })
    const playbackIdle = this.ttsIdle
      && !this.audioOpen
      && !this.synthBusy
      && this.synthQueue.length === 0
      && this.player.isIdle()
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

  private applyRemoteTtsMode(mode: TtsMode): void {
    this.commitTtsMode(mode)
    this.stopSynth()
    this.player.stopAll()
    this.audioOpen = false
    this.ttsIdle = true
    this.synthVoice = null
    if (this.state.phase === 'speaking') this.patch({ phase: this.turnEnded ? 'listening' : 'thinking', level: 0 })
    this.refreshPlaybackSignal()
    if (mode === 'system') this.refreshSystemVoices()
  }
}


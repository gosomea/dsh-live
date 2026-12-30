/** Composer Live control (Codex-style bottom-right seat), active strip, and voice studio HUD. */
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import type { CSSProperties, ReactElement } from 'react'
import { createPortal } from 'react-dom'
import { voiceLabel, type InputActionsLike, type LivePhase, type LiveRuntime, type LiveUiState } from './runtime.ts'

const STRIP_BARS = 28
const STRIP_ITEMS = Array.from({ length: STRIP_BARS }, (_, index) => ({
  index,
  weight: 0.72 + ((index * 37) % 13) / 26,
}))

const HERO_BARS = 22
const HERO_ITEMS = Array.from({ length: HERO_BARS }, (_, index) => ({
  index,
  weight: 0.58 + ((index * 23) % 11) / 20,
}))

export interface LiveControlProps {
  readonly sessionId?: string
  readonly inputActions?: InputActionsLike
  readonly locked?: boolean
  readonly onActiveChange?: (active: boolean) => void
  readonly runtime: LiveRuntime
}

function MicIcon({ off = false }: { off?: boolean }): ReactElement {
  return (
    <svg viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.45" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="6" y="2.2" width="4" height="7" rx="2" />
      <path d="M3.6 7.4a4.4 4.4 0 0 0 8.8 0M8 11.8v2M5.8 13.8h4.4" />
      {off && <path d="M2.6 2.6l10.8 10.8" />}
    </svg>
  )
}

function StopIcon(): ReactElement {
  return (
    <svg viewBox="0 0 16 16" width="13" height="13" fill="currentColor" aria-hidden="true">
      <rect x="4" y="4" width="8" height="8" rx="2.2" />
    </svg>
  )
}

function InterruptIcon(): ReactElement {
  return (
    <svg viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.55" strokeLinecap="round" aria-hidden="true">
      <path d="M4 3.5v9M8 2.5v11M12 4.5v7" />
    </svg>
  )
}

function CloseIcon(): ReactElement {
  return (
    <svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true">
      <path d="M4 4l8 8M12 4l-8 8" />
    </svg>
  )
}

function RetryIcon(): ReactElement {
  return (
    <svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M13 8a5 5 0 1 1-1.5-3.55M13 2.8v3h-3" />
    </svg>
  )
}

function WaveIcon(): ReactElement {
  return (
    <svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true">
      <path d="M2.5 8.5v1.8M5.2 5.2v8.3M8 2.4v10.8M10.8 5.8v7.2M13.5 7.6v3.6" />
    </svg>
  )
}

function VoiceIcon(): ReactElement {
  return (
    <svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M2.5 6.3v3.4h2.4L8.3 12V4L4.9 6.3H2.5z" />
      <path d="M10.6 5.6a3.3 3.3 0 0 1 0 4.8M12.2 4a5.4 5.4 0 0 1 0 8" />
    </svg>
  )
}

function SwapIcon(): ReactElement {
  return (
    <svg viewBox="0 0 16 16" width="10" height="10" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3 6h9l-2.2-2.2M13 10H4l2.2 2.2" />
    </svg>
  )
}

function GearIcon(): ReactElement {
  return (
    <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="8" cy="8" r="2.2" />
      <path d="M8 1.8v1.4M8 12.8v1.4M1.8 8h1.4M12.8 8h1.4M3.6 3.6l1 1M11.4 11.4l1 1M12.4 3.6l-1 1M4.6 11.4l-1 1" />
    </svg>
  )
}

function ShieldIcon(): ReactElement {
  return (
    <svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M8 1.8l4.5 1.8v3.7c0 2.8-1.8 5.1-4.5 6.4-2.7-1.3-4.5-3.6-4.5-6.4V3.6L8 1.8z" />
      <path d="M5.8 7.9l1.5 1.5 3-3.1" />
    </svg>
  )
}

interface StatusCopy {
  readonly title: string
  readonly sub: string
  readonly short: string
  readonly hint: string
}

function copyFor(state: LiveUiState): StatusCopy {
  if (state.phase === 'error') {
    return {
      title: 'Live 暂时不可用',
      sub: state.error || '请稍后再试。',
      short: '不可用',
      hint: '',
    }
  }
  if (state.muted && state.active) {
    return {
      title: '麦克风已静音',
      sub: '我还可以继续朗读，点「恢复聆听」再接着聊。',
      short: '已静音',
      hint: '',
    }
  }
  switch (state.phase) {
    case 'starting':
      return {
        title: '正在唤醒小澜',
        sub: '打开麦克风，连接当前会话的语音通道。',
        short: '连接中',
        hint: '正在准备全双工语音…',
      }
    case 'listening':
      return {
        title: '我在听，慢慢说',
        sub: '说完停一下，我会把问题带进当前会话；我朗读时你也可以直接开口打断。',
        short: '在听',
        hint: '试着问：这道题的第一步应该怎么想？',
      }
    case 'recognizing':
      return {
        title: '正在听写',
        sub: '把刚才的话变成文字，很快就好。',
        short: '识别中',
        hint: '正在识别你刚才说的话…',
      }
    case 'thinking':
      return {
        title: '让我想一想',
        sub: '正在当前会话里推理或调用工具，答案准备好我就直接读出来。',
        short: '思考中',
        hint: '正在当前会话里处理，回答会自动读出来。',
      }
    case 'speaking':
      return {
        title: '正在回答你',
        sub: '全双工收音一直开着——你开口就会打断我；我自己的声音会被回声护栏消掉。',
        short: '回答中',
        hint: '',
      }
    default:
      return { title: '', sub: '', short: '', hint: '' }
  }
}

function formatElapsed(startedAt: number | null, now: number): string {
  if (startedAt === null) return '00:00'
  const total = Math.max(0, Math.floor((now - startedAt) / 1000))
  const minutes = Math.floor(total / 60)
  const seconds = total % 60
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
}

function useNow(active: boolean): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!active) return
    setNow(Date.now())
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [active])
  return now
}

interface HudPosition {
  readonly left: number
  readonly bottom: number
  readonly width: number
  readonly maxHeight: number
}

function useHudPosition(anchor: HTMLElement | null, visible: boolean): HudPosition {
  const [position, setPosition] = useState<HudPosition>({ left: 12, bottom: 96, width: 720, maxHeight: 730 })
  useEffect(() => {
    if (!visible) return
    let frame = 0
    const update = (): void => {
      const viewportWidth = window.innerWidth
      const viewportHeight = window.innerHeight
      if (anchor === null) {
        const width = Math.min(720, Math.max(300, viewportWidth - 24))
        const bottom = 96
        const maxHeight = Math.min(730, Math.max(320, viewportHeight - bottom - 12))
        setPosition({ left: Math.max(12, (viewportWidth - width) / 2), bottom, width, maxHeight })
        return
      }
      const rect = anchor.getBoundingClientRect()
      const width = Math.min(
        Math.max(rect.width, 640),
        760,
        Math.max(300, viewportWidth - 24),
      )
      const left = Math.max(12, Math.min(viewportWidth - width - 12, rect.left + (rect.width - width) / 2))
      const bottom = Math.max(12, viewportHeight - rect.top + 14)
      const maxHeight = Math.min(730, Math.max(320, viewportHeight - bottom - 12))
      setPosition(previous => (
        Math.abs(previous.left - left) < 0.5
        && Math.abs(previous.bottom - bottom) < 0.5
        && Math.abs(previous.width - width) < 0.5
        && Math.abs(previous.maxHeight - maxHeight) < 0.5
          ? previous
          : { left, bottom, width, maxHeight }
      ))
    }
    const schedule = (): void => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(update)
    }
    update()
    window.addEventListener('resize', schedule)
    window.addEventListener('scroll', schedule, true)
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(schedule) : null
    if (anchor !== null) observer?.observe(anchor)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('resize', schedule)
      window.removeEventListener('scroll', schedule, true)
      observer?.disconnect()
    }
  }, [anchor, visible])
  return position
}

function visualLevelFor(phase: LivePhase, level: number): number {
  if (phase === 'thinking') return Math.max(0.3, level)
  if (phase === 'starting') return Math.max(0.16, level * 0.5)
  if (phase === 'speaking') return Math.max(0.24, level)
  if (phase === 'recognizing') return Math.max(0.18, level)
  return level
}

function Equalizer(): ReactElement {
  return (
    <span className="dsl-eq" aria-hidden="true">
      {STRIP_ITEMS.map(bar => (
        <span
          key={bar.index}
          className="dsl-eq-bar"
          style={{ '--i': bar.index, '--w': bar.weight, height: `${Math.round(7 + bar.weight * 11)}px` } as CSSProperties}
        />
      ))}
    </span>
  )
}

function HeroWave(): ReactElement {
  return (
    <span className="dsl-hero-wave" aria-hidden="true">
      {HERO_ITEMS.map(bar => (
        <i
          key={bar.index}
          style={{ '--i': bar.index, '--k': bar.weight } as CSSProperties}
        />
      ))}
    </span>
  )
}

function LiveAvatar({ phase, muted, speaking }: { phase: LivePhase; muted: boolean; speaking: boolean }): ReactElement {
  return (
    <div
      className={`dsl-avatar${muted ? ' is-muted' : ''}${speaking ? ' is-speaking' : ''}`}
      data-phase={phase}
      data-testid="dsh-live-avatar"
      role="img"
      aria-label="小澜的语音头像"
    >
      <span className="dsl-avatar-orbit" aria-hidden="true" />
      <span className="dsl-avatar-halo" aria-hidden="true" />
      <span className="dsl-avatar-head" aria-hidden="true">
        <span className="dsl-avatar-hair" />
        <span className="dsl-avatar-brows">
          <i />
          <i />
        </span>
        <span className="dsl-avatar-eyes">
          <i className="dsl-eye is-left"><b /></i>
          <i className="dsl-eye is-right"><b /></i>
        </span>
        <span className="dsl-avatar-cheeks">
          <i />
          <i />
        </span>
        <span className="dsl-avatar-mouth">
          <i />
          <i />
          <i />
        </span>
      </span>
      <span className="dsl-avatar-badge" aria-hidden="true"><WaveIcon /></span>
    </div>
  )
}

function AnimatedDots(): ReactElement {
  return (
    <span className="dsl-dots" aria-hidden="true">
      <i />
      <i />
      <i />
    </span>
  )
}

function shortVoiceName(name: string): string {
  return name
    .replace(/^Microsoft\s+/i, '')
    .replace(/\s*-\s*Chinese.*$/i, '')
    .replace(/\s*\(.*?\)\s*/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

export function LiveControl(props: LiveControlProps): ReactElement | null {
  const { sessionId, inputActions, locked = false, onActiveChange, runtime } = props
  const state = useSyncExternalStore(runtime.subscribe, runtime.getSnapshot, runtime.getSnapshot)
  const activeHere = state.active && state.sessionId === sessionId
  const errorHere = state.phase === 'error' && state.error !== '' && runtime.currentSessionId === sessionId
  const hudVisible = activeHere || errorHere
  const now = useNow(activeHere)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  const transcriptRef = useRef<HTMLDivElement | null>(null)
  const probe = useCallback((node: HTMLSpanElement | null): void => {
    setAnchor((node?.closest('[data-composer-card]') as HTMLElement | null) ?? null)
  }, [])
  const position = useHudPosition(anchor, hudVisible)

  useEffect(() => {
    if (sessionId === undefined) return
    runtime.attach(sessionId, inputActions)
    return () => runtime.detach(sessionId)
  }, [runtime, sessionId, inputActions])

  useEffect(() => {
    onActiveChange?.(activeHere)
    return () => onActiveChange?.(false)
  }, [activeHere, onActiveChange])

  useEffect(() => {
    if (!hudVisible) setSettingsOpen(false)
  }, [hudVisible])

  useEffect(() => {
    const node = transcriptRef.current
    if (node !== null) node.scrollTop = node.scrollHeight
  }, [state.userText, state.assistantText, settingsOpen])

  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (event.defaultPrevented) return
      if ((event.ctrlKey || event.metaKey) && event.shiftKey && event.key.toLowerCase() === 'l') {
        event.preventDefault()
        if (state.active) void runtime.stop('shortcut')
        else if (sessionId !== undefined && !locked) void runtime.start(sessionId, inputActions)
        return
      }
      if (event.key === 'Escape' && activeHere) {
        const target = event.target as HTMLElement | null
        const tag = target?.tagName?.toLowerCase()
        if (tag === 'input' || tag === 'textarea' || target?.isContentEditable === true) return
        event.preventDefault()
        if (settingsOpen) setSettingsOpen(false)
        else void runtime.stop('escape')
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [activeHere, state.active, sessionId, locked, runtime, inputActions, settingsOpen])

  const copy = useMemo(
    () => copyFor(state),
    [state.phase, state.muted, state.active, state.error],
  )
  const visualLevel = visualLevelFor(state.phase, state.level)
  const rootStyle = { '--dsl-level': visualLevel.toFixed(3) } as CSSProperties
  const elapsed = formatElapsed(state.startedAt, now)
  const animated = state.phase === 'starting' || state.phase === 'recognizing' || state.phase === 'thinking'
  const showError = state.phase === 'error'
  const systemMode = state.ttsMode === 'system'
  const currentSystemVoice = state.systemVoices.find(voice => voice.uri === state.systemVoice)
  const voiceCanSwitch = systemMode
    ? state.systemVoices.length > 1
    : state.ttsAvailable && state.ttsVoices.length > 1
  const voiceText = systemMode
    ? (currentSystemVoice === undefined ? '本机声音' : shortVoiceName(currentSystemVoice.name))
    : (state.ttsAvailable ? voiceLabel(state.ttsVoice) : '系统朗读')
  const engineText = systemMode
    ? '系统朗读 · 免费'
    : (state.ttsAvailable ? 'DeepSeek TTS · 官方' : '系统朗读 · 兜底')
  const asrText = state.asrProvider || '语音识别'
  const displayPhase: LivePhase = state.muted && state.phase !== 'error' ? 'listening' : state.phase
  const assistantVisible = state.assistantText.length > 360
    ? `…${state.assistantText.slice(-360)}`
    : state.assistantText
  const compactHud = position.maxHeight < 640

  if (sessionId === undefined) return null

  const start = (): void => {
    if (locked) return
    void runtime.start(sessionId, inputActions)
  }

  const hud = hudVisible && typeof document !== 'undefined'
    ? createPortal(
      <section
        className={`dsl-hud${settingsOpen ? ' is-settings-open' : ''}${compactHud ? ' is-compact' : ''}`}
        data-testid="dsh-live-hud"
        data-phase={state.phase}
        data-active={activeHere ? 'true' : 'false'}
        data-muted={state.muted ? 'true' : 'false'}
        data-tts={state.ttsAvailable ? 'true' : 'false'}
        data-tts-mode={state.ttsMode}
        data-echo-guard="on"
        role="dialog"
        aria-modal="false"
        aria-label="Live 语音对话"
        style={{ ...rootStyle, left: `${position.left}px`, bottom: `${position.bottom}px`, width: `${position.width}px`, maxHeight: `${position.maxHeight}px` } as CSSProperties}
      >
        <header className="dsl-hud-head">
          <div className="dsl-head-copy">
            <span className="dsl-hud-name">DSH Live</span>
            <span className="dsl-hud-subtitle">小澜 · 实时语音伙伴</span>
          </div>
          {!showError && (
            <div className="dsl-hud-meta">
              <span className="dsl-hud-asr" data-testid="dsh-live-asr" title="当前语音识别引擎">
                <WaveIcon />
                {asrText}
              </span>
              <button
                type="button"
                className={`dsl-engine-chip${systemMode ? ' is-free' : ''}`}
                data-testid="dsh-live-tts-engine"
                title="打开朗读设置"
                onClick={() => setSettingsOpen(open => !open)}
              >
                <span className="dsl-engine-dot" aria-hidden="true" />
                {engineText}
              </button>
              {voiceCanSwitch ? (
                <button
                  type="button"
                  className="dsl-voice-chip"
                  data-testid="dsh-live-voice"
                  aria-label={`切换朗读音色，当前${voiceText}`}
                  title="切换朗读音色"
                  onClick={() => void runtime.cycleVoice()}
                >
                  <VoiceIcon />
                  {voiceText}
                  <SwapIcon />
                </button>
              ) : (
                <span className="dsl-voice-chip is-static" data-testid="dsh-live-voice" title="当前朗读方式">
                  <VoiceIcon />
                  {voiceText}
                </span>
              )}
              <span className="dsl-hud-timer" aria-label={`已经进行 ${elapsed}`}>{elapsed}</span>
              <button
                type="button"
                className={`dsl-icon-btn${settingsOpen ? ' is-active' : ''}`}
                data-testid="dsh-live-settings-button"
                aria-label="朗读设置"
                aria-expanded={settingsOpen}
                title="朗读设置"
                onClick={() => setSettingsOpen(open => !open)}
              >
                <GearIcon />
              </button>
            </div>
          )}
        </header>

        {!showError && (
          <div className="dsl-stage">
            <div className="dsl-avatar-wrap">
              <LiveAvatar phase={displayPhase} muted={state.muted} speaking={state.phase === 'speaking' && !state.muted} />
            </div>
            <div className="dsl-status">
              <div className="dsl-status-top">
                <span className="dsl-live-badge">
                  LIVE
                </span>
                <span className="dsl-guard-chip" data-testid="dsh-live-echo-guard">
                  <ShieldIcon />
                  全双工 · 回声护栏
                </span>
              </div>
              <h2 className="dsl-status-title" data-testid="dsh-live-title" aria-live="polite">
                {copy.title}
                {animated && !state.muted && <AnimatedDots />}
              </h2>
              <p className="dsl-status-sub" data-testid="dsh-live-sub">{copy.sub}</p>
              <div className="dsl-level-row" aria-hidden="true">
                <HeroWave />
                <span className="dsl-level-label">{copy.short}</span>
              </div>
            </div>
          </div>
        )}

        {settingsOpen && !showError && (
          <section className="dsl-settings" data-testid="dsh-live-settings" aria-label="朗读设置">
            <div className="dsl-settings-head">
              <div>
                <strong>朗读设置</strong>
                <span>切换后立即生效，并记住你的选择。</span>
              </div>
              <span className={`dsl-cost-badge${systemMode ? ' is-free' : ''}`}>
                {systemMode ? '当前 ¥0' : '当前可能计费'}
              </span>
            </div>
            <div className="dsl-mode-grid">
              <button
                type="button"
                className={`dsl-mode-card${state.ttsMode === 'official' ? ' is-selected' : ''}`}
                data-testid="dsh-live-tts-official"
                aria-pressed={state.ttsMode === 'official'}
                onClick={() => void runtime.setTtsMode('official')}
              >
                <span className="dsl-mode-icon is-official">✦</span>
                <span className="dsl-mode-copy">
                  <b>官方 DeepSeek TTS</b>
                  <small>自然、低延迟，按字符计费</small>
                </span>
                <span className="dsl-mode-tag">计费</span>
              </button>
              <button
                type="button"
                className={`dsl-mode-card${state.ttsMode === 'system' ? ' is-selected' : ''}`}
                data-testid="dsh-live-tts-system"
                aria-pressed={state.ttsMode === 'system'}
                onClick={() => void runtime.setTtsMode('system')}
              >
                <span className="dsl-mode-icon is-system">¥0</span>
                <span className="dsl-mode-copy">
                  <b>系统朗读</b>
                  <small>本机中文声音，不调用云端 TTS</small>
                </span>
                <span className="dsl-mode-tag is-free">免费</span>
              </button>
            </div>
            {state.ttsMode === 'official' ? (
              state.ttsAvailable && state.ttsVoices.length > 0 ? (
                <div className="dsl-voice-picker">
                  <span className="dsl-picker-label">官方音色</span>
                  <div className="dsl-voice-options">
                    {state.ttsVoices.map(voice => (
                      <button
                        key={voice}
                        type="button"
                        className={`dsl-voice-option${state.ttsVoice === voice ? ' is-selected' : ''}`}
                        aria-pressed={state.ttsVoice === voice}
                        onClick={() => void runtime.selectOfficialVoice(voice)}
                      >
                        {voiceLabel(voice)}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <p className="dsl-settings-note">官方 TTS 当前不可用，会自动使用下面免费的系统朗读兜底。</p>
              )
            ) : (
              <div className="dsl-voice-picker">
                <label className="dsl-picker-label" htmlFor="dsl-system-voice">本机声音</label>
                {state.systemVoices.length > 0 ? (
                  <select
                    id="dsl-system-voice"
                    className="dsl-voice-select"
                    data-testid="dsh-live-system-voice"
                    value={state.systemVoice}
                    onChange={event => runtime.selectSystemVoice(event.target.value)}
                  >
                    {state.systemVoices.map(voice => (
                      <option key={voice.uri} value={voice.uri}>
                        {shortVoiceName(voice.name)} · {voice.local ? '本机离线' : '系统语音'} · {voice.lang}
                      </option>
                    ))}
                  </select>
                ) : (
                  <span className="dsl-settings-note">未检测到本机中文语音，将使用浏览器默认声音。</span>
                )}
                <p className="dsl-settings-note is-free">
                  系统朗读完全免费，且官方 TTS 不会收到任何朗读请求。
                </p>
              </div>
            )}
          </section>
        )}

        {!showError && (
          <div className="dsl-transcript" ref={transcriptRef} data-testid="dsh-live-transcript">
            {state.userText !== '' && (
              <div className="dsl-caption is-user" key={`user-${state.userText}`}>
                <span className="dsl-caption-avatar" aria-hidden="true">你</span>
                <div className="dsl-caption-copy">
                  <span className="dsl-who">你 · 语音</span>
                  <p data-testid="dsh-live-user">{state.userText}</p>
                </div>
              </div>
            )}
            {state.assistantText !== '' && (
              <div className="dsl-caption is-assistant" key={`assistant-${state.assistantText.length}`}>
                <span className="dsl-caption-avatar is-bot" aria-hidden="true">澜</span>
                <div className="dsl-caption-copy">
                  <span className="dsl-who">小澜 · 回答</span>
                  <p data-testid="dsh-live-assistant">{assistantVisible}</p>
                </div>
              </div>
            )}
            {state.userText === '' && state.assistantText === '' && (
              <div className="dsl-hint-card">
                <span className="dsl-hint-icon" aria-hidden="true">✦</span>
                <div>
                  <strong>直接开口就行</strong>
                  <p className="dsl-hint">{copy.hint || '我会留在当前会话里，和你一轮一轮聊下去。'}</p>
                </div>
                <span className="dsl-hint-shortcut">Ctrl ⇧ L</span>
              </div>
            )}
          </div>
        )}

        {state.notice !== '' && !showError && (
          <div className="dsl-notice" data-testid="dsh-live-notice">{state.notice}</div>
        )}

        <footer className="dsl-hud-foot">
          {showError ? (
            <>
              <span className="dsl-keys">Live 模式需要麦克风与 DSH 语音输入</span>
              <button type="button" className="dsl-btn is-ghost" onClick={() => runtime.dismissError()}>
                <CloseIcon />关闭
              </button>
              <button type="button" className="dsl-btn is-primary" onClick={start} disabled={locked}>
                <RetryIcon />重试
              </button>
            </>
          ) : (
            <>
              <span className="dsl-keys">Esc 结束 · 开口即打断 · 全双工收音</span>
              <button
                type="button"
                className={`dsl-btn${state.muted ? ' is-off' : ''}`}
                aria-label={state.muted ? '恢复聆听' : '静音麦克风'}
                aria-pressed={state.muted}
                title={state.muted ? '恢复聆听' : '静音麦克风'}
                onClick={() => runtime.toggleMute()}
              >
                <MicIcon off={state.muted} />{state.muted ? '恢复聆听' : '静音'}
              </button>
              <button
                type="button"
                className="dsl-btn"
                data-testid="dsh-live-interrupt"
                onClick={() => void runtime.interrupt('button')}
                disabled={state.phase !== 'speaking'}
                title="停止当前朗读，继续听你说"
              >
                <InterruptIcon />打断
              </button>
              <button type="button" className="dsl-btn is-end" onClick={() => void runtime.stop('button')} title="结束 Live（Esc）">
                <StopIcon />结束 Live
              </button>
            </>
          )}
        </footer>
      </section>,
      document.body,
    )
    : null

  return (
    <div
      className={`dsl-root${activeHere ? ' is-active' : ''}`}
      data-testid="dsh-live-root"
      data-active={activeHere ? 'true' : 'false'}
      data-phase={state.phase}
      data-tts={state.ttsAvailable ? 'true' : 'false'}
      data-tts-mode={state.ttsMode}
      style={rootStyle}
    >
      <span ref={probe} hidden aria-hidden="true" />
      {activeHere ? (
        <div
          className={`dsl-strip${state.muted ? ' is-muted' : ''}`}
          data-testid="dsh-live-strip"
          data-phase={state.phase}
          role="group"
          aria-label="Live 语音状态"
        >
          <span className="dsl-strip-orb" aria-hidden="true" />
          <Equalizer />
          <span className="dsl-strip-copy">
            <span className="dsl-strip-title" data-testid="dsh-live-strip-title">{copy.short}</span>
            <span className="dsl-strip-sub">{state.phase === 'listening' ? '直接说话，或开口打断回答' : state.notice || copy.sub}</span>
          </span>
          <span className="dsl-timer" aria-label={`已经进行 ${elapsed}`}>{elapsed}</span>
          {state.phase === 'speaking' && (
            <button
              type="button"
              className="dsl-strip-btn"
              aria-label="打断朗读"
              title="打断朗读"
              onClick={() => void runtime.interrupt('button')}
            >
              <InterruptIcon />
            </button>
          )}
          <button
            type="button"
            className={`dsl-strip-btn${state.muted ? ' is-off' : ''}`}
            aria-label={state.muted ? '恢复聆听' : '静音麦克风'}
            aria-pressed={state.muted}
            title={state.muted ? '恢复聆听' : '静音麦克风'}
            onClick={() => runtime.toggleMute()}
          >
            <MicIcon off={state.muted} />
          </button>
          <button
            type="button"
            className="dsl-strip-btn is-danger"
            aria-label="结束 Live"
            title="结束 Live（Esc）"
            onClick={() => void runtime.stop('button')}
          >
            <StopIcon />
          </button>
        </div>
      ) : (
        <button
          type="button"
          className="dsl-idle"
          data-testid="dsh-live-button"
          aria-label="开始 Live 语音对话"
          aria-pressed="false"
          disabled={locked}
          onClick={start}
        >
          <span className="dsl-idle-orb" aria-hidden="true" />
          <span className="dsl-idle-label">Live</span>
          <span className="dsl-idle-spark" aria-hidden="true" />
          <span className="dsl-tip" role="tooltip">开始 Live 语音对话 · Ctrl+Shift+L</span>
        </button>
      )}
      {hud}
    </div>
  )
}

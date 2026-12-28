/** Composer Live control (Codex-style bottom-right seat), active strip, and floating HUD. */
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import type { CSSProperties, ReactElement } from 'react'
import { createPortal } from 'react-dom'
import { voiceLabel, type InputActionsLike, type LivePhase, type LiveRuntime, type LiveUiState } from './runtime.ts'

const STRIP_BARS = 28
const STRIP_ITEMS = Array.from({ length: STRIP_BARS }, (_, index) => ({
  index,
  weight: 0.72 + ((index * 37) % 13) / 26,
}))

const ORB_BARS = 32
const ORB_ITEMS = Array.from({ length: ORB_BARS }, (_, index) => ({
  index,
  rotation: (index * 360) / ORB_BARS,
  weight: 0.62 + ((index * 29) % 11) / 22,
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
    <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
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
    <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true">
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
      title: '已静音',
      sub: '麦克风已暂停，点击「恢复聆听」继续。',
      short: '已静音',
      hint: '当前不会收音，回答仍会继续朗读。',
    }
  }
  switch (state.phase) {
    case 'starting':
      return {
        title: '正在唤醒',
        sub: '打开麦克风，准备语音通道。',
        short: '连接中',
        hint: '正在打开麦克风…',
      }
    case 'listening':
      return {
        title: '我在听',
        sub: '直接说话；停顿后会自动把问题交给 DSH。',
        short: '在听',
        hint: '试着问：这道题的第一步应该怎么想？',
      }
    case 'recognizing':
      return {
        title: '正在识别',
        sub: '把刚才的话变成文字，马上就好。',
        short: '识别中',
        hint: '正在识别你刚才说的话…',
      }
    case 'thinking':
      return {
        title: '正在思考',
        sub: '正在当前会话里处理，答案准备好我就直接说。',
        short: '思考中',
        hint: '正在当前会话里处理，回答会自动读出来。',
      }
    case 'speaking':
      return {
        title: '正在回答',
        sub: '可以直接开口打断，也可以点下面的「打断」。',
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
}

function useHudPosition(anchor: HTMLElement | null, visible: boolean): HudPosition {
  const [position, setPosition] = useState<HudPosition>({ left: 12, bottom: 96, width: 520 })
  useEffect(() => {
    if (!visible) return
    let frame = 0
    const update = (): void => {
      const viewportWidth = window.innerWidth
      const viewportHeight = window.innerHeight
      if (anchor === null) {
        const width = Math.min(520, Math.max(280, viewportWidth - 24))
        setPosition({ left: Math.max(12, (viewportWidth - width) / 2), bottom: 96, width })
        return
      }
      const rect = anchor.getBoundingClientRect()
      const width = Math.min(Math.max(rect.width, 420), 600, Math.max(280, viewportWidth - 24))
      const left = Math.max(12, Math.min(viewportWidth - width - 12, rect.left + (rect.width - width) / 2))
      const bottom = Math.max(12, viewportHeight - rect.top + 12)
      setPosition(previous => (
        Math.abs(previous.left - left) < 0.5
        && Math.abs(previous.bottom - bottom) < 0.5
        && Math.abs(previous.width - width) < 0.5
          ? previous
          : { left, bottom, width }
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

function OrbVisualizer({ phase, muted }: { phase: LivePhase; muted: boolean }): ReactElement {
  return (
    <div className={`dsl-orb${muted ? ' is-muted' : ''}`} data-phase={phase} aria-hidden="true">
      <span className="dsl-orb-halo" />
      <span className="dsl-orb-ring dsl-ring-1" />
      <span className="dsl-orb-ring dsl-ring-2" />
      <span className="dsl-orb-ring dsl-ring-3" />
      <span className="dsl-orb-bars">
        {ORB_ITEMS.map(item => (
          <i
            key={item.index}
            className="dsl-orb-bar"
            style={{ '--rot': `${item.rotation.toFixed(2)}deg`, '--i': item.index, '--k': item.weight } as CSSProperties}
          />
        ))}
      </span>
      <span className="dsl-orb-core"><span className="dsl-orb-gloss" /></span>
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

export function LiveControl(props: LiveControlProps): ReactElement | null {
  const { sessionId, inputActions, locked = false, onActiveChange, runtime } = props
  const state = useSyncExternalStore(runtime.subscribe, runtime.getSnapshot, runtime.getSnapshot)
  const activeHere = state.active && state.sessionId === sessionId
  const errorHere = state.phase === 'error' && state.error !== '' && runtime.currentSessionId === sessionId
  const hudVisible = activeHere || errorHere
  const now = useNow(activeHere)
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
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
        void runtime.stop('escape')
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [activeHere, state.active, sessionId, locked, runtime, inputActions])

  const copy = useMemo(
    () => copyFor(state),
    [state.phase, state.muted, state.active, state.error],
  )
  const visualLevel = visualLevelFor(state.phase, state.level)
  const rootStyle = { '--dsl-level': visualLevel.toFixed(3) } as CSSProperties
  const elapsed = formatElapsed(state.startedAt, now)
  const animated = state.phase === 'starting' || state.phase === 'recognizing' || state.phase === 'thinking'
  const showError = state.phase === 'error'
  const voiceCanSwitch = state.ttsAvailable && state.ttsVoices.length > 1
  const voiceText = state.ttsAvailable ? voiceLabel(state.ttsVoice) : '系统语音'
  const asrText = state.asrProvider || '语音识别'
  const displayPhase: LivePhase = state.muted && state.phase !== 'error' ? 'listening' : state.phase

  if (sessionId === undefined) return null

  const start = (): void => {
    if (locked) return
    void runtime.start(sessionId, inputActions)
  }

  const hud = hudVisible && typeof document !== 'undefined'
    ? createPortal(
      <section
        className="dsl-hud"
        data-testid="dsh-live-hud"
        data-phase={state.phase}
        data-active={activeHere ? 'true' : 'false'}
        data-muted={state.muted ? 'true' : 'false'}
        data-tts={state.ttsAvailable ? 'true' : 'false'}
        role="dialog"
        aria-modal="false"
        aria-label="Live 语音对话"
        style={{ ...rootStyle, left: `${position.left}px`, bottom: `${position.bottom}px`, width: `${position.width}px`, maxHeight: 'calc(100vh - 110px)' } as CSSProperties}
      >
        <header className="dsl-hud-head">
          <span className="dsl-live-badge">{showError ? 'OFFLINE' : 'LIVE'}</span>
          <span className="dsl-hud-name">DSH Live</span>
          {!showError && (
            <span className="dsl-hud-meta">
              <span className="dsl-hud-asr" data-testid="dsh-live-asr" title="当前语音识别引擎">
                <WaveIcon />
                {asrText}
              </span>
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
            </span>
          )}
        </header>

        <div className="dsl-hud-body">
          <OrbVisualizer phase={displayPhase} muted={state.muted && !showError} />
          <div className="dsl-status">
            <h2 className="dsl-status-title" data-testid="dsh-live-title" aria-live="polite">
              {copy.title}
              {animated && !state.muted && <AnimatedDots />}
            </h2>
            <p className="dsl-status-sub" data-testid="dsh-live-sub">{copy.sub}</p>
          </div>
        </div>

        {!showError && (
          <div className="dsl-captions" aria-live="polite">
            {state.userText !== '' && (
              <div className="dsl-caption is-user" key={`user-${state.userText}`}>
                <span className="dsl-who">你</span>
                <p data-testid="dsh-live-user">{state.userText}</p>
              </div>
            )}
            {state.assistantText !== '' && (
              <div className="dsl-caption is-assistant" key={`assistant-${state.assistantText.length}`}>
                <span className="dsl-who">助手</span>
                <p data-testid="dsh-live-assistant">{state.assistantText.length > 240 ? `…${state.assistantText.slice(-240)}` : state.assistantText}</p>
              </div>
            )}
            {state.userText === '' && state.assistantText === '' && (
              <p className="dsl-hint">{copy.hint}</p>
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
              <span className="dsl-keys">Esc 结束 · 开口即打断</span>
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


/** Composer Live seat, active strip, and fallback overlay host for old DSH shells. */
import { useCallback, useEffect, useState, useSyncExternalStore } from 'react'
import type { CSSProperties, ReactElement } from 'react'
import { createPortal } from 'react-dom'
import { LivePanel } from './LivePanel.tsx'
import type { InputActionsLike, LivePhase, LiveRuntime, LiveUiState } from './runtime.ts'

const STRIP_BARS = 28
const STRIP_ITEMS = Array.from({ length: STRIP_BARS }, (_, index) => ({
  index,
  weight: 0.72 + ((index * 37) % 13) / 26,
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

function PanelIcon(): ReactElement {
  return (
    <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="1.8" y="2.4" width="12.4" height="11.2" rx="2.4" />
      <path d="M9.8 2.4v11.2" />
      <path d="M11.7 5.4h.9M11.7 7.8h.9" />
    </svg>
  )
}

function copyFor(state: LiveUiState): { short: string; sub: string } {
  if (state.phase === 'error') return { short: '不可用', sub: state.error || '请稍后再试。' }
  if (state.muted && state.active) return { short: '已静音', sub: '麦克风已暂停，点「恢复聆听」继续。' }
  switch (state.phase) {
    case 'starting': return { short: '连接中', sub: '打开麦克风，连接当前会话的语音通道。' }
    case 'listening': return { short: '在听', sub: '直接说话，或开口打断回答' }
    case 'recognizing': return { short: '识别中', sub: '把刚才的话变成文字，很快就好。' }
    case 'thinking': return { short: '思考中', sub: '正在当前会话里处理，回答会自动读出来。' }
    case 'speaking': return { short: '回答中', sub: '全双工收音中——你开口就会打断我' }
    default: return { short: '', sub: '' }
  }
}

function formatElapsed(startedAt: number | null, now: number): string {
  if (startedAt === null) return '00:00'
  const total = Math.max(0, Math.floor((now - startedAt) / 1000))
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`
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
        setPosition({
          left: Math.max(12, (viewportWidth - width) / 2),
          bottom,
          width,
          maxHeight: Math.min(730, Math.max(320, viewportHeight - bottom - 12)),
        })
        return
      }
      const rect = anchor.getBoundingClientRect()
      const width = Math.min(Math.max(rect.width, 640), 760, Math.max(300, viewportWidth - 24))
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

export function LiveControl(props: LiveControlProps): ReactElement | null {
  const { sessionId, inputActions, locked = false, onActiveChange, runtime } = props
  const state = useSyncExternalStore(runtime.subscribe, runtime.getSnapshot, runtime.getSnapshot)
  const activeHere = state.active && state.sessionId === sessionId
  const errorHere = state.phase === 'error' && state.error !== '' && runtime.currentSessionId === sessionId
  const fallbackVisible = !runtime.sidebarAvailable && (activeHere || errorHere)
  const now = useNow(activeHere)
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  const probe = useCallback((node: HTMLSpanElement | null): void => {
    setAnchor((node?.closest('[data-composer-card]') as HTMLElement | null) ?? null)
  }, [])
  const position = useHudPosition(anchor, fallbackVisible)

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
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [state.active, sessionId, locked, runtime, inputActions])

  const copy = copyFor(state)
  const visualLevel = visualLevelFor(state.phase, state.level)
  const rootStyle = { '--dsl-level': visualLevel.toFixed(3) } as CSSProperties
  const elapsed = formatElapsed(state.startedAt, now)
  const fallbackHud = fallbackVisible && sessionId !== undefined && typeof document !== 'undefined'
    ? createPortal(
      <LivePanel
        sessionId={sessionId}
        runtime={runtime}
        compact={position.maxHeight < 640}
        overlayStyle={{ left: `${position.left}px`, bottom: `${position.bottom}px`, width: `${position.width}px`, maxHeight: `${position.maxHeight}px` }}
      />,
      document.body,
    )
    : null

  if (sessionId === undefined) return null

  const start = (): void => {
    if (locked) return
    void runtime.start(sessionId, inputActions)
  }

  return (
    <div
      className={`dsl-root${activeHere ? ' is-active' : ''}`}
      data-testid="dsh-live-root"
      data-active={activeHere ? 'true' : 'false'}
      data-phase={state.phase}
      data-tts={state.ttsAvailable ? 'true' : 'false'}
      data-tts-mode={state.ttsMode}
      data-sidebar={runtime.sidebarAvailable ? 'native' : 'fallback'}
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
          {runtime.sidebarAvailable && (
            <button
              type="button"
              className="dsl-strip-btn dsl-strip-btn-panel"
              data-testid="dsh-live-strip-panel"
              aria-label="打开右侧 Live 面板"
              title="打开右侧 Live 面板"
              onClick={() => runtime.showSidebarPanel(sessionId)}
            >
              <PanelIcon />
            </button>
          )}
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
      {fallbackHud}
    </div>
  )
}

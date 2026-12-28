/**
 * dsh-live — browser entry.
 *
 * Registers the Live control in the composer's activity seat (right side,
 * immediately before Send, matching Codex's live voice placement) and owns the
 * runtime lifetime for the browser page.
 */
import { LiveControl } from './client/LiveControl.tsx'
import { LiveRuntime } from './client/runtime.ts'
import { ensureLiveStyles } from './client/styles.ts'

export const name = 'dsh-live'

/** Services required for the slot registration and the official speech Remote. */
export const inject = ['slots', 'sessions', 'remote']

interface SlotRegistration {
  name: 'conversation.input.activity'
  id: string
  priority: number
  inject: () => { runtime: LiveRuntime }
}

interface SlotService {
  inject(name: string, callback: () => (() => void) | void): void
  register(options: SlotRegistration, component: typeof LiveControl): (() => void) | void
}

export function apply(ctx: {
  slots: SlotService
  effect?: (callback: () => (() => void) | void, label?: string) => void
  inject?: (names: readonly string[], callback: (scope: Record<string, unknown> & { effect?: (callback: () => (() => void) | void, label?: string) => void }) => void) => unknown
}): void {
  ensureLiveStyles()
  const runtime = new LiveRuntime(ctx)
  try {
    ctx.inject?.(['remote.speech'], (scope) => {
      runtime.setSpeechRemote((scope.remote as { speech?: unknown } | undefined)?.speech)
      scope.effect?.(() => () => runtime.setSpeechRemote(undefined), 'dsh-live: speech remote lifetime')
    })
  } catch (error) {
    console.warn('[dsh-live] speech Remote is not available', error)
  }
  try {
    ctx.slots.inject('conversation.input.activity', () => ctx.slots.register({
      name: 'conversation.input.activity',
      id: 'dsh-live',
      priority: -20,
      inject: () => ({ runtime }),
    }, LiveControl))
  } catch (error) {
    console.warn('[dsh-live] failed to register the composer Live control', error)
  }
  ctx.effect?.(() => () => {
    void runtime.dispose()
  }, 'dsh-live: browser runtime disposal')
}


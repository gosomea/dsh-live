/**
 * dsh-live — browser entry.
 *
 * Registers the Live control in the composer's activity seat and the voice
 * studio as a native DSH right-sidebar tab. The floating HUD remains only as a
 * compatibility fallback when the right-sidebar services are unavailable.
 */
import { LiveControl } from './client/LiveControl.tsx'
import { LivePanel, LivePanelTitle } from './client/LivePanel.tsx'
import { LiveRuntime } from './client/runtime.ts'
import { ensureLiveStyles } from './client/styles.ts'

export const name = 'dsh-live'

/** Services required for composer/right-sidebar registration and the speech Remote. */
export const inject = ['slots', 'sessions', 'remote', 'sidebarRight', 'sidebarRightTabs']

const SIDEBAR_TAB_ID = 'dsh-live/voice'
const SIDEBAR_TAB_KIND = 'dsh-live'

interface SlotRegistration {
  name: string
  key?: string
  id?: string
  priority?: number
  inject?: () => Record<string, unknown>
}

interface SlotService {
  inject(name: string, callback: () => (() => void) | void): unknown
  register(options: SlotRegistration, component: unknown): (() => void) | void
}

interface SidebarTabDefinition {
  id: string
  kind: string
  title: (address?: string) => string
  keepMounted?: boolean
  guide?: ReadonlyArray<{
    id: string
    order: number
    title: () => string
    description?: () => string
  }>
}

interface SidebarTabRegistry {
  register(definition: SidebarTabDefinition): () => void
}

export function apply(ctx: {
  slots: SlotService
  sidebarRightTabs?: SidebarTabRegistry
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

  if (ctx.sidebarRightTabs !== undefined) {
    try {
      let disposeType: (() => void) | undefined
      let disposeBody: (() => void) | void
      let disposeTitle: (() => void) | void
      const setup = (): (() => void) => {
        disposeType = ctx.sidebarRightTabs!.register({
          id: SIDEBAR_TAB_ID,
          kind: SIDEBAR_TAB_KIND,
          title: () => 'DSH Live',
          keepMounted: true,
          guide: [{
            id: 'dsh-live-voice',
            order: 45,
            title: () => 'DSH Live 语音',
            description: () => '全双工语音工作台',
          }],
        })
        try {
          disposeBody = ctx.slots.inject('sidebar.right.pane.tab', () => ctx.slots.register({
            name: 'sidebar.right.pane.tab',
            key: SIDEBAR_TAB_ID,
            inject: () => ({ runtime, docked: true }),
          }, LivePanel)) as (() => void) | void
          disposeTitle = ctx.slots.inject('sidebar.right.pane.tab.title', () => ctx.slots.register({
            name: 'sidebar.right.pane.tab.title',
            key: SIDEBAR_TAB_ID,
            inject: () => ({ runtime }),
          }, LivePanelTitle)) as (() => void) | void
        } catch (error) {
          if (typeof disposeBody === 'function') disposeBody()
          disposeType?.()
          throw error
        }
        runtime.setSidebarAvailable(true)
        return () => {
          runtime.setSidebarAvailable(false)
          if (typeof disposeTitle === 'function') disposeTitle()
          if (typeof disposeBody === 'function') disposeBody()
          disposeType?.()
        }
      }
      if (typeof ctx.effect === 'function') ctx.effect(setup, 'dsh-live: right-sidebar tab')
      else setup()
    } catch (error) {
      runtime.setSidebarAvailable(false)
      console.warn('[dsh-live] failed to register the right-sidebar tab; using overlay fallback', error)
    }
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

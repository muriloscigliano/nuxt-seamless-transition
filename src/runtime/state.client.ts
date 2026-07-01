import { reactive } from 'vue'
import { createRegistry } from '../core/registry'
import { createState } from '../core/state'
import { createReadyBarrier } from '../core/ready-barrier'
import { createLifecycle } from '../core/lifecycle'
import { createScrollController } from '../core/scroll'
import type { Status } from '../core/types'

const registry = createRegistry()
const state = createState()
const barrier = createReadyBarrier()
const lifecycle = createLifecycle()
const scroll = createScrollController(() =>
  (typeof window !== 'undefined' ? (window as any).lenis : null) ?? null,
)

/** Reactive mirror of status for templates/composables. */
const reactiveStatus = reactive<{ value: Status }>({ value: 'IDLE' })
function syncStatus() { reactiveStatus.value = state.status }

/** Reference to the developer's overlay element + named refs, set by SeamlessOverlay. */
const overlay = reactive<{ el: HTMLElement | null; refs: Record<string, HTMLElement | HTMLElement[]> }>({
  el: null,
  refs: {},
})

export function useSeamlessSingleton() {
  return { registry, state, barrier, lifecycle, scroll, reactiveStatus, syncStatus, overlay }
}

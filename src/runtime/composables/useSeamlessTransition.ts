import { computed } from 'vue'
import type { GlobalHooks } from '../../core/types'
import { useSeamlessSingleton } from '../state.client'

export function useSeamlessTransition() {
  const { state, barrier, lifecycle, reactiveStatus } = useSeamlessSingleton()

  return {
    /** Reactive current status. */
    status: computed(() => reactiveStatus.value),
    isTransitioning: computed(() => reactiveStatus.value !== 'IDLE'),

    /** Register global hooks (scroll reset, analytics…). */
    registerHooks(hooks: GlobalHooks) { lifecycle.registerHooks(hooks) },

    /** Pages with slow entrance animations call these so the reveal waits exactly long enough. */
    markTransitionPending() { barrier.markPending() },
    markTransitionReady() { barrier.markReady() },

    /** Escape hatch for imperative resets. */
    reset() { state.reset() },
  }
}

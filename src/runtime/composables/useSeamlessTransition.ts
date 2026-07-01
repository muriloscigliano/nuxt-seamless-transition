import { computed } from 'vue'
import type { GlobalHooks } from '../../core/types'
import { statusToStage } from '../../core/stage'
import { useSeamlessSingleton } from '../state.client'

export function useSeamlessTransition() {
  const { state, barrier, lifecycle, scroll, reactiveStatus } = useSeamlessSingleton()

  return {
    /** Reactive current status. */
    status: computed(() => reactiveStatus.value),
    isTransitioning: computed(() => reactiveStatus.value !== 'IDLE'),

    /** Friendly transition stage for driving in-page UI: 'none' | 'leaving' | 'entering'. */
    stage: computed(() => statusToStage(reactiveStatus.value)),

    /** Register global hooks (scroll reset, analytics…). */
    registerHooks(hooks: GlobalHooks) { lifecycle.registerHooks(hooks) },

    /** Register your smooth-scroll instance (e.g. Lenis) so transitions pause/resume it. */
    registerScroll(instance: { stop?: () => void, start?: () => void } | null) { scroll.register(instance) },

    /** Pages with slow entrance animations call these so the reveal waits exactly long enough. */
    markTransitionPending() { barrier.markPending() },
    markTransitionReady() { barrier.markReady() },

    /** Escape hatch for imperative resets. */
    reset() { state.reset() },
  }
}

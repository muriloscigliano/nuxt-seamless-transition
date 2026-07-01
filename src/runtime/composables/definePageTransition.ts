import type { TransitionObject } from '../../core/types'
import { useUnveilSingleton } from '../state.client'

/** Register a page transition (Barba-style). Call inside a client plugin or setup. */
export function definePageTransition(t: TransitionObject): void {
  const { registry } = useUnveilSingleton()
  registry.add(t)
}

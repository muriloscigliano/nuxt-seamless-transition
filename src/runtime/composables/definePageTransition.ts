import type { TransitionObject } from '../../core/types'
import { useSeamlessSingleton } from '../state.client'

/** Register a page transition (Barba-style). Call inside a client plugin or setup. */
export function definePageTransition(t: TransitionObject): void {
  const { registry } = useSeamlessSingleton()
  registry.add(t)
}

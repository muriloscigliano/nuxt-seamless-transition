import type { RouteInfo } from './types'

export interface GuardInput {
  toPath: string
  fromPath: string
  isTransitioning: boolean
  hasOverlay: boolean
}

/** Pure decision: should we run a transition for this navigation? */
export function shouldTransition(i: GuardInput): boolean {
  if (i.toPath === i.fromPath) return false
  if (i.isTransitioning) return false
  if (!i.hasOverlay) return false
  return true
}

export interface GuardInput {
  toPath: string
  fromPath: string
  isTransitioning: boolean
  hasOverlay: boolean
  /** True when the target route sets meta.seamless === false. */
  optedOut?: boolean
  /** When true, same-path navigation is allowed (a `self` transition exists/handles it). */
  allowSelf?: boolean
}

/** Pure decision: should we run a transition for this navigation? */
export function shouldTransition(i: GuardInput): boolean {
  if (i.optedOut) return false
  if (i.toPath === i.fromPath && !i.allowSelf) return false
  if (i.isTransitioning) return false
  if (!i.hasOverlay) return false
  return true
}

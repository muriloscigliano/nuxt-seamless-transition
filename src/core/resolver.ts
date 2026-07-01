import type { Registry, IndexedTransition } from './registry'
import type { RuleSide, RouteInfo, TransitionContext } from './types'

/** Score weights: side presence (from+to vs each) and condition kind. */
const SIDE_PRESENT = 100        // points for the from side AND for the to side
const KIND_NAMESPACE = 1
const KIND_ROUTE = 2
const KIND_CUSTOM = 4

function asArray<T>(v: T | T[] | undefined): T[] {
  if (v === undefined) return []
  return Array.isArray(v) ? v : [v]
}

/** Returns false if any declared condition fails; otherwise the score contribution. */
function scoreSide(side: RuleSide | undefined, info: RouteInfo, ctx: TransitionContext): number | false {
  if (!side) return 0
  let score = SIDE_PRESENT
  if (side.namespace !== undefined) {
    const wanted = asArray(side.namespace)
    if (info.namespace === null || !wanted.includes(info.namespace)) return false
    score += KIND_NAMESPACE
  }
  if (side.route !== undefined) {
    const wanted = asArray(side.route)
    if (info.name === null || !wanted.includes(info.name)) return false
    score += KIND_ROUTE
  }
  if (side.custom !== undefined) {
    if (!side.custom(ctx)) return false
    score += KIND_CUSTOM
  }
  return score
}

export interface ResolveOptions {
  /** True when to/from are the same URL (Barba's `self`). */
  selfNavigation?: boolean
}

/** Resolve the highest-scoring matching transition, or null. */
export function resolveTransition(
  registry: Registry,
  ctx: TransitionContext,
  opts: ResolveOptions = {},
): IndexedTransition | null {
  // `self` transition wins for same-URL navigation, if one is registered.
  if (opts.selfNavigation) {
    const self = registry.list().find(t => t.name === 'self')
    if (self) return self
  }
  let best: IndexedTransition | null = null
  let bestScore = -1
  for (const t of registry.list()) {
    if (t.name === 'self') continue // never matched by scoring; only via selfNavigation
    const fromScore = scoreSide(t.from, ctx.route.from, ctx)
    if (fromScore === false) continue
    const toScore = scoreSide(t.to, ctx.route.to, ctx)
    if (toScore === false) continue
    const total = fromScore + toScore
    // strictly greater → earlier declaration order wins ties
    if (total > bestScore) {
      bestScore = total
      best = t
    }
  }
  return best
}

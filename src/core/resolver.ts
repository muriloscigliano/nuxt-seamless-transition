import type { Registry, IndexedTransition } from './registry'
import type { RuleSide, RouteInfo, TransitionContext } from './types'

/** Score weights: condition kind. */
const KIND_NAMESPACE = 1
const KIND_ROUTE = 2
const KIND_CUSTOM = 4

// Side-shape rank: from+to (3) > to (2) > from (1) > none (0). Primary key.
function shapeRank(hasFrom: boolean, hasTo: boolean): number {
  if (hasFrom && hasTo) return 3
  if (hasTo) return 2
  if (hasFrom) return 1
  return 0
}

function asArray<T>(v: T | T[] | undefined): T[] {
  if (v === undefined) return []
  return Array.isArray(v) ? v : [v]
}

/** Returns false if any declared condition fails; else the condition-kind sum for that side. */
function scoreSide(side: RuleSide | undefined, info: RouteInfo, ctx: TransitionContext): number | false {
  if (!side) return 0
  let score = 0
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
  let bestKey = -1
  for (const t of registry.list()) {
    if (t.name === 'self') continue // never matched by scoring; only via selfNavigation
    const fromScore = scoreSide(t.from, ctx.route.from, ctx)
    if (fromScore === false) continue
    const toScore = scoreSide(t.to, ctx.route.to, ctx)
    if (toScore === false) continue
    const shape = shapeRank(t.from !== undefined, t.to !== undefined)
    const key = shape * 1000 + fromScore + toScore
    if (key > bestKey) { // strictly greater → earlier declaration wins ties
      bestKey = key
      best = t
    }
  }
  return best
}

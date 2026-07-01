/** Lifecycle status of the transition state machine. */
export type Status = 'IDLE' | 'LEAVING' | 'FETCHING' | 'ENTERING'

/** Identifies where a navigation comes from / goes to, for rule matching. */
export interface RouteInfo {
  /** Developer-assigned namespace from route meta (e.g. 'home', 'project'). */
  namespace: string | null
  /** Vue Router route name, if any. */
  name: string | null
  /** Path, e.g. '/projects/foo'. */
  path: string
}

/** A single side of a rule (the `from` or `to` block of a transition). */
export interface RuleSide {
  namespace?: string | string[]
  route?: string | string[]
  custom?: (ctx: TransitionContext) => boolean
}

/** Context passed to every leave/enter hook and custom matcher. */
export interface TransitionContext {
  from: HTMLElement | null
  to: HTMLElement | null
  overlay: {
    el: HTMLElement | null
    refs: Record<string, HTMLElement | HTMLElement[]>
  }
  route: { from: RouteInfo; to: RouteInfo }
  trigger: HTMLElement | 'router' | 'back' | 'forward'
  /** True when the user prefers reduced motion; hooks should minimize movement. */
  reducedMotion: boolean
  /**
   * Reserved. The normal contract is to RETURN a promise/GSAP timeline from your
   * hook and the engine awaits it. `done` exists for future callback-style APIs and
   * is currently a no-op — do not rely on calling it to signal completion.
   */
  done: () => void
}

/** A hook may return a promise (or GSAP timeline — thenable), or nothing. */
export type HookResult = void | Promise<unknown> | { then: (...args: any[]) => any }

/** A registered transition object (Barba-style). */
export interface TransitionObject {
  name?: string
  from?: RuleSide
  to?: RuleSide
  /** When true, leave and enter run concurrently. */
  sync?: boolean
  leave?: (ctx: TransitionContext) => HookResult
  enter?: (ctx: TransitionContext) => HookResult
  /** Runs only on the very first client load (no leave). */
  once?: (ctx: TransitionContext) => HookResult
  /** Per-transition wrappers (Barba-style). Run inside this transition only. */
  beforeLeave?: (ctx: TransitionContext) => HookResult
  afterLeave?: (ctx: TransitionContext) => HookResult
  beforeEnter?: (ctx: TransitionContext) => HookResult
  afterEnter?: (ctx: TransitionContext) => HookResult
}

/** Global hooks fired for every navigation regardless of matched transition. */
export interface GlobalHooks {
  before?: (ctx: TransitionContext) => HookResult
  afterLeave?: (ctx: TransitionContext) => HookResult
  beforeEnter?: (ctx: TransitionContext) => HookResult
  after?: (ctx: TransitionContext) => HookResult
}

/** Resolved runtime configuration. */
export interface ResolvedConfig {
  enabled: boolean
  readyTimeout: number
  scrollUnderCover: boolean
  lenis: boolean
  respectReducedMotion: boolean
  paintStrictness: 'double-raf' | 'raf-timeout'
  contentSelector: string
}

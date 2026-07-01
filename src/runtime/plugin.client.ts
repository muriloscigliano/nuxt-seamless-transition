import { defineNuxtPlugin, useRouter, useRuntimeConfig } from '#app'
import { nextTick } from 'vue'
import { isNavigationFailure } from 'vue-router'
import type { RouteLocationNormalized } from 'vue-router'
import { useSeamlessSingleton } from './state.client'
import { resolveTransition } from '../core/resolver'
import { shouldTransition as shouldRun } from '../core/guard'
import { refreshScrollTrigger } from '../core/scrolltrigger'
import type { TransitionContext, RouteInfo, ResolvedConfig } from '../core/types'

export default defineNuxtPlugin((nuxtApp) => {
  const router = useRouter()
  const cfg = (useRuntimeConfig().public as any).seamlessTransition as ResolvedConfig
  const { registry, state, barrier, lifecycle, scroll, syncStatus, overlay } = useSeamlessSingleton()

  interface ActiveNav {
    id: number
    transition: ReturnType<typeof resolveTransition>
    ctx: TransitionContext          // snapshot taken at cover (frozen overlay refs)
  }
  let current: ActiveNav | null = null
  let navSeq = 0
  let duringOnce = false
  let lastTrigger: TransitionContext['trigger'] = 'router'

  const reducedMotion = () =>
    cfg.respectReducedMotion &&
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches

  function routeInfo(r: RouteLocationNormalized): RouteInfo {
    return {
      namespace: (r.meta?.seamless as any)?.namespace ?? null,
      name: (r.name as string) ?? null,
      path: r.path,
    }
  }

  let warnedMissingContent = false
  function contentEl(): HTMLElement | null {
    const el = document.querySelector<HTMLElement>(cfg.contentSelector)
    if (el === null && !warnedMissingContent && import.meta.dev) {
      warnedMissingContent = true
      // eslint-disable-next-line no-console
      console.warn(
        `[seamless] No element matched contentSelector "${cfg.contentSelector}". ` +
        `ctx.from/ctx.to will be null. Wrap <NuxtPage> in an element matching this selector, ` +
        `or set seamlessTransition.contentSelector in nuxt.config.`,
      )
    }
    return el
  }

  function buildContext(from: RouteLocationNormalized, to: RouteLocationNormalized): TransitionContext {
    const content = contentEl()
    return {
      from: content,
      to: content,
      overlay: { el: overlay.el, refs: { ...overlay.refs } },   // snapshot
      route: { from: routeInfo(from), to: routeInfo(to) },
      trigger: lastTrigger,
      reducedMotion: reducedMotion(),
      done() {},
    }
  }

  function lenis(action: 'stop' | 'start') {
    if (!cfg.lenis) return
    if (action === 'stop') scroll.pause()
    else scroll.resume()
  }

  function optedOut(to: RouteLocationNormalized) {
    return (to.meta?.seamless as any) === false
  }

  function shouldTransition(to: RouteLocationNormalized, from: RouteLocationNormalized) {
    const selfExists = registry.list().some(t => t.name === 'self')
    return shouldRun({
      toPath: to.path,
      fromPath: from.path,
      isTransitioning: state.isTransitioning(),
      hasOverlay: overlay.el !== null,
      optedOut: optedOut(to),
      allowSelf: selfExists,
    })
  }

  function paint(): Promise<void> {
    if (cfg.paintStrictness === 'raf-timeout') {
      return new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)))
    }
    return new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => r())))
  }

  /** Resolve once the overlay element is bound, or after `timeoutMs` (bounded poll). */
  function waitForOverlay(timeoutMs: number): Promise<void> {
    if (overlay.el !== null) return Promise.resolve()
    return new Promise((resolve) => {
      const started = performance.now()
      const tick = () => {
        if (overlay.el !== null || performance.now() - started >= timeoutMs) resolve()
        else requestAnimationFrame(tick)
      }
      requestAnimationFrame(tick)
    })
  }

  // Track the real click trigger element (best-effort) for ctx.trigger.
  if (typeof window !== 'undefined') {
    document.addEventListener('click', (e) => {
      const el = (e.target as HTMLElement | null)?.closest('a')
      lastTrigger = el ?? 'router'
    }, { capture: true })
    window.addEventListener('popstate', () => { lastTrigger = 'back' }, { capture: true })
  }

  // ---- ONCE (first client load) ----
  nuxtApp.hook('app:mounted', async () => {
    const r = router.currentRoute.value
    const t = resolveTransition(registry, buildContext(r, r))
    if (!t?.once) return
    // The <SeamlessOverlay> registers its element + slot refs during its own mount,
    // which can land AFTER app:mounted. Wait until the overlay is bound so the once
    // hook doesn't fire against an empty ctx.overlay (GSAP "target undefined").
    await nextTick()
    await waitForOverlay(cfg.readyTimeout)
    if (overlay.el === null) return
    duringOnce = true
    try { await lifecycle.runOnce(t, buildContext(r, r)) }
    catch { /* non-fatal */ }
    finally { duringOnce = false }
  })

  // ---- COVER ----
  router.beforeResolve(async (to, from) => {
    if (duringOnce) return true                 // H3: don't start a nav-transition mid-once
    if (!shouldTransition(to, from)) return true
    if (!state.startLeaving()) return true
    syncStatus()

    const id = ++navSeq
    const ctx = buildContext(from, to)          // snapshot overlay {el, refs} now
    const transition = resolveTransition(registry, ctx, { selfNavigation: to.path === from.path })
    if (!transition) { state.reset(); syncStatus(); current = null; return true }
    current = { id, transition, ctx }

    lenis('stop')

    try {
      if (transition.sync) {
        state.setFetching(); syncStatus()
        // sync mode defers both halves to the reveal phase
      } else {
        await lifecycle.runLeave(transition, ctx)
        state.setFetching(); syncStatus()
      }
    } catch {
      forceReset()
    }

    // Watchdog: if a cover ran but page:finish never reveals within a bound, recover.
    const watchId = id
    setTimeout(() => {
      if (current?.id === watchId && state.status === 'FETCHING') forceReset()
    }, cfg.readyTimeout + 3000)

    return true
  })

  // ---- REVEAL ----
  nuxtApp.hook('page:finish', async () => {
    const nav = current
    if (!nav || state.status !== 'FETCHING') return   // C2: only reveal a cover we started

    try {
      if (cfg.scrollUnderCover) window.scrollTo(0, 0)
      await nextTick()
      await barrier.waitForReady(cfg.readyTimeout)
      await paint()

      // Refresh ScrollTrigger if present (feature-detected, GSAP optional).
      refreshScrollTrigger(typeof window !== 'undefined' ? (window as any).ScrollTrigger : null)

      state.setEntering(); syncStatus()

      if (nav.transition?.sync) {
        await lifecycle.runSync(nav.transition, nav.ctx)
      } else if (nav.transition) {
        await lifecycle.runEnter(nav.transition, nav.ctx)
      }
    } catch {
      // fall through to cleanup
    } finally {
      if (current?.id === nav.id) current = null   // only clear if still ours
      lastTrigger = 'router'
      state.finish(); syncStatus()
      lenis('start')
    }
  })

  // ---- FAILURE / ERROR RECOVERY ----
  router.afterEach((_to, _from, failure) => {
    if (failure && isNavigationFailure(failure)) forceReset()
  })
  router.onError(() => forceReset())
  nuxtApp.hook('app:error', () => forceReset())

  function forceReset() {
    current = null
    lastTrigger = 'router'
    state.reset(); syncStatus()
    lenis('start')
  }
})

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

  let pending = false
  let activeTransition: ReturnType<typeof resolveTransition> = null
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

  function buildContext(from: RouteLocationNormalized, to: RouteLocationNormalized): TransitionContext {
    return {
      from: document.getElementById('main-content'),
      to: document.getElementById('main-content'),
      overlay: { el: overlay.el, refs: overlay.refs },
      route: { from: routeInfo(from), to: routeInfo(to) },
      trigger: lastTrigger,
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
    try { await lifecycle.runOnce(t, buildContext(r, r)) } catch { /* non-fatal */ }
  })

  // ---- COVER ----
  router.beforeResolve(async (to, from) => {
    if (!shouldTransition(to, from)) return true
    if (!state.startLeaving()) return true
    syncStatus()
    pending = true

    const ctx = buildContext(from, to)
    activeTransition = resolveTransition(registry, ctx, { selfNavigation: to.path === from.path })
    if (!activeTransition) { state.reset(); syncStatus(); pending = false; return true }

    lenis('stop')

    try {
      if (reducedMotion()) {
        // No motion: still cover instantly to hide the swap.
        state.setFetching(); syncStatus()
      } else if (activeTransition.sync) {
        state.setFetching(); syncStatus()
        // sync mode defers both halves to the reveal phase
      } else {
        await lifecycle.runLeave(activeTransition, ctx)
        state.setFetching(); syncStatus()
      }
    } catch {
      forceReset()
    }
    return true
  })

  // ---- REVEAL ----
  nuxtApp.hook('page:finish', async () => {
    if (!pending) return

    const to = router.currentRoute.value
    const ctx = buildContext(to, to)

    try {
      if (cfg.scrollUnderCover) window.scrollTo(0, 0)
      await nextTick()
      await barrier.waitForReady(cfg.readyTimeout)
      await paint()

      // Refresh ScrollTrigger if present (feature-detected, GSAP optional).
      refreshScrollTrigger(typeof window !== 'undefined' ? (window as any).ScrollTrigger : null)

      state.setEntering(); syncStatus()

      if (reducedMotion()) {
        // Reveal instantly.
      } else if (activeTransition?.sync) {
        await lifecycle.runSync(activeTransition, ctx)
      } else if (activeTransition) {
        await lifecycle.runEnter(activeTransition, ctx)
      }
    } catch {
      // fall through to cleanup
    } finally {
      pending = false
      activeTransition = null
      lastTrigger = 'router'
      state.finish(); syncStatus()
      lenis('start')
    }
  })

  // ---- FAILURE RECOVERY ----
  router.afterEach((_to, _from, failure) => {
    if (failure && isNavigationFailure(failure)) forceReset()
  })

  function forceReset() {
    pending = false
    activeTransition = null
    lastTrigger = 'router'
    state.reset(); syncStatus()
    lenis('start')
  }
})

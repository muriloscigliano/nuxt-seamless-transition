/** A smooth-scroll instance we can pause/resume (Lenis-shaped). */
export interface ScrollInstance {
  stop?: () => void
  start?: () => void
}

export interface ScrollController {
  register: (instance: ScrollInstance | null) => void
  pause: () => void
  resume: () => void
}

/**
 * Controls a smooth-scroll instance during transitions.
 * `getFallback` supplies a legacy instance (e.g. window.lenis) when none registered.
 */
export function createScrollController(getFallback: () => ScrollInstance | null): ScrollController {
  let registered: ScrollInstance | null = null
  const active = () => registered ?? getFallback()
  return {
    register(instance) { registered = instance },
    pause() { const i = active(); if (i && typeof i.stop === 'function') i.stop() },
    resume() { const i = active(); if (i && typeof i.start === 'function') i.start() },
  }
}

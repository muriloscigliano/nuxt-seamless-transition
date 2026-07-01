/** Minimal shape of GSAP ScrollTrigger we depend on. */
export interface ScrollTriggerLike { refresh?: (safe?: boolean) => void }

/** Refresh ScrollTrigger after a page swap, if present. Safe with null/partial objects. */
export function refreshScrollTrigger(ST: ScrollTriggerLike | null | undefined): void {
  if (ST && typeof ST.refresh === 'function') ST.refresh(true)
}

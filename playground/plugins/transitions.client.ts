import gsap from 'gsap'

export default defineNuxtPlugin(() => {
  // Default: panels slide up to cover, then up-and-away to reveal.
  // Also the catch-all `once`: on first client load, sweep the panels away.
  definePageTransition({
    once: ({ overlay }) => {
      gsap.set(overlay.refs.panels, { y: '0%' })
      return gsap.to(overlay.refs.panels, { y: '-100%', duration: 0.6, stagger: 0.06, ease: 'power2.inOut' })
        .then(() => { gsap.set(overlay.refs.panels, { y: '100%' }) })
    },
    leave: ({ overlay, reducedMotion }) => {
      const panels = overlay.refs.panels
      gsap.set(panels, { y: '100%' })
      return gsap.to(panels, { y: '0%', duration: reducedMotion ? 0 : 0.5, stagger: reducedMotion ? 0 : 0.08, ease: 'power2.out' })
    },
    enter: ({ overlay, reducedMotion }) => {
      const panels = overlay.refs.panels
      return gsap.to(panels, { y: '-100%', duration: reducedMotion ? 0 : 0.5, stagger: reducedMotion ? 0 : 0.08, ease: 'power2.in' })
        .then(() => { gsap.set(panels, { y: '100%' }) })
    },
  })

  // Same-URL navigation (self): a quick pulse when re-clicking the current route.
  definePageTransition({
    name: 'self',
    leave: ({ overlay }) => gsap.to(overlay.refs.panels, { y: '50%', duration: 0.2 }),
    enter: ({ overlay }) => gsap.to(overlay.refs.panels, { y: '100%', duration: 0.2 }),
  })

  // Art-directed: home -> project fades instead.
  definePageTransition({
    name: 'home-to-project',
    from: { namespace: 'home' },
    to: { namespace: 'project' },
    leave: ({ overlay }) => {
      const panels = overlay.refs.panels
      gsap.set(panels, { y: '0%', autoAlpha: 0 })
      return gsap.to(panels, { autoAlpha: 1, duration: 0.4 })
    },
    enter: ({ overlay }) => {
      const panels = overlay.refs.panels
      return gsap.to(panels, { autoAlpha: 0, duration: 0.4 })
        .then(() => { gsap.set(panels, { y: '100%' }) })
    },
  })

  // Iris reveal for the gallery (clip-path) — proves the visual is 100% developer-owned.
  definePageTransition({
    name: 'iris',
    to: { namespace: 'gallery' },
    leave: ({ overlay }) => gsap.fromTo(overlay.refs.shape,
      { clipPath: 'circle(0% at 50% 50%)' },
      { clipPath: 'circle(150% at 50% 50%)', duration: 0.6, ease: 'power2.inOut' }),
    enter: ({ overlay }) => gsap.to(overlay.refs.shape,
      { clipPath: 'circle(0% at 50% 50%)', duration: 0.6, ease: 'power2.inOut' }),
  })
})

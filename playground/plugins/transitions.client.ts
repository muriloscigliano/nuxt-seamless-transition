import gsap from 'gsap'

export default defineNuxtPlugin(() => {
  // Default: panels slide up to cover, then up-and-away to reveal.
  definePageTransition({
    leave: ({ overlay }) => {
      const panels = overlay.refs.panels
      gsap.set(panels, { y: '100%' })
      return gsap.to(panels, { y: '0%', duration: 0.5, stagger: 0.08, ease: 'power2.out' })
    },
    enter: ({ overlay }) => {
      const panels = overlay.refs.panels
      return gsap.to(panels, { y: '-100%', duration: 0.5, stagger: 0.08, ease: 'power2.in' })
        .then(() => { gsap.set(panels, { y: '100%' }) })
    },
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
})

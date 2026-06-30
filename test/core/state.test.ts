import { describe, it, expect } from 'vitest'
import { createState } from '../../src/core/state'

describe('state machine', () => {
  it('starts IDLE', () => {
    const s = createState()
    expect(s.status).toBe('IDLE')
    expect(s.isTransitioning()).toBe(false)
  })

  it('walks IDLE -> LEAVING -> FETCHING -> ENTERING -> IDLE', () => {
    const s = createState()
    expect(s.startLeaving()).toBe(true)
    expect(s.status).toBe('LEAVING')
    expect(s.isTransitioning()).toBe(true)
    s.setFetching(); expect(s.status).toBe('FETCHING')
    s.setEntering(); expect(s.status).toBe('ENTERING')
    s.finish(); expect(s.status).toBe('IDLE')
  })

  it('refuses to start when already transitioning', () => {
    const s = createState()
    expect(s.startLeaving()).toBe(true)
    expect(s.startLeaving()).toBe(false)
  })

  it('reset() forces IDLE from any state', () => {
    const s = createState()
    s.startLeaving()
    s.setFetching()
    s.reset()
    expect(s.status).toBe('IDLE')
  })

  it('ignores out-of-order transitions', () => {
    const s = createState()
    // setEntering only valid from FETCHING
    s.setEntering()
    expect(s.status).toBe('IDLE')
  })
})

import { describe, it, expect } from 'vitest'
import { shouldTransition } from '../../src/core/guard'

describe('shouldTransition', () => {
  const base = { toPath: '/b', fromPath: '/a', isTransitioning: false, hasOverlay: true }
  it('allows a normal navigation', () => expect(shouldTransition(base)).toBe(true))
  it('blocks same-path navigation', () => expect(shouldTransition({ ...base, toPath: '/a' })).toBe(false))
  it('blocks when already transitioning', () => expect(shouldTransition({ ...base, isTransitioning: true })).toBe(false))
  it('blocks when overlay absent', () => expect(shouldTransition({ ...base, hasOverlay: false })).toBe(false))
})

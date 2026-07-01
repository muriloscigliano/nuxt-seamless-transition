import { describe, it, expect, vi } from 'vitest'
import { refreshScrollTrigger } from '../../src/core/scrolltrigger'

describe('refreshScrollTrigger', () => {
  it('no-ops when ST is null/undefined', () => {
    expect(() => refreshScrollTrigger(null)).not.toThrow()
    expect(() => refreshScrollTrigger(undefined)).not.toThrow()
  })
  it('calls refresh(true) when ST has refresh', () => {
    const ST = { refresh: vi.fn() }
    refreshScrollTrigger(ST)
    expect(ST.refresh).toHaveBeenCalledWith(true)
  })
  it('no-ops when refresh is not a function', () => {
    expect(() => refreshScrollTrigger({ refresh: 123 } as any)).not.toThrow()
  })
})

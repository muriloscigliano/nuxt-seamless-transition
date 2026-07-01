import { describe, it, expect, vi } from 'vitest'
import { createScrollController } from '../../src/core/scroll'

describe('scroll controller', () => {
  it('does nothing when no instance registered and no fallback', () => {
    const sc = createScrollController(() => null)
    expect(() => sc.pause()).not.toThrow()
    expect(() => sc.resume()).not.toThrow()
  })

  it('calls stop/start on a registered lenis-like instance', () => {
    const inst = { stop: vi.fn(), start: vi.fn() }
    const sc = createScrollController(() => null)
    sc.register(inst)
    sc.pause(); sc.resume()
    expect(inst.stop).toHaveBeenCalledOnce()
    expect(inst.start).toHaveBeenCalledOnce()
  })

  it('prefers a registered instance over the fallback', () => {
    const registered = { stop: vi.fn(), start: vi.fn() }
    const fallback = { stop: vi.fn(), start: vi.fn() }
    const sc = createScrollController(() => fallback)
    sc.register(registered)
    sc.pause()
    expect(registered.stop).toHaveBeenCalledOnce()
    expect(fallback.stop).not.toHaveBeenCalled()
  })

  it('uses the fallback when nothing registered', () => {
    const fallback = { stop: vi.fn(), start: vi.fn() }
    const sc = createScrollController(() => fallback)
    sc.pause()
    expect(fallback.stop).toHaveBeenCalledOnce()
  })

  it('tolerates an instance missing stop/start', () => {
    const sc = createScrollController(() => ({} as any))
    expect(() => { sc.pause(); sc.resume() }).not.toThrow()
  })
})

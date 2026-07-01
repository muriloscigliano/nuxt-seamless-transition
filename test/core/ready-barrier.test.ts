import { describe, it, expect, vi } from 'vitest'
import { createReadyBarrier } from '../../src/core/ready-barrier'

describe('ready barrier', () => {
  it('resolves immediately when nothing is pending', async () => {
    const b = createReadyBarrier()
    const start = Date.now()
    await b.waitForReady(1000)
    expect(Date.now() - start).toBeLessThan(50)
  })

  it('resolves when the last pending clears', async () => {
    vi.useFakeTimers()
    const b = createReadyBarrier()
    b.markPending()
    b.markPending()
    let resolved = false
    const p = b.waitForReady(1000).then(() => { resolved = true })
    b.markReady()
    await Promise.resolve()
    expect(resolved).toBe(false)
    b.markReady()
    await p
    expect(resolved).toBe(true)
    vi.useRealTimers()
  })

  it('resolves on timeout even if still pending', async () => {
    vi.useFakeTimers()
    const b = createReadyBarrier()
    b.markPending()
    let resolved = false
    const p = b.waitForReady(300).then(() => { resolved = true })
    await vi.advanceTimersByTimeAsync(299)
    expect(resolved).toBe(false)
    await vi.advanceTimersByTimeAsync(1)
    await p
    expect(resolved).toBe(true)
    vi.useRealTimers()
  })

  it('clears pending count after each wait so the next navigation starts fresh', async () => {
    const b = createReadyBarrier()
    b.markPending()
    await b.waitForReady(0)
    expect(b.pendingCount()).toBe(0)
  })

  it('does not let a previous navigation timer resolve the next barrier early', async () => {
    vi.useFakeTimers()
    const b = createReadyBarrier()
    // Nav #1: pending cleared quickly, well before its 5000ms timeout.
    b.markPending()
    const p1 = b.waitForReady(5000)
    b.markReady()
    await p1 // resolves via pending→0
    // Nav #2 starts later with its own pending that stays pending.
    b.markPending()
    let resolved2 = false
    const p2 = b.waitForReady(300).then(() => { resolved2 = true })
    // Advance past nav#1's ORIGINAL 5000ms timeout window but not nav#2's 300ms...
    await vi.advanceTimersByTimeAsync(299)
    expect(resolved2).toBe(false) // nav#1's orphan timer must NOT have resolved p2
    await vi.advanceTimersByTimeAsync(1) // now nav#2's own timeout fires
    await p2
    expect(resolved2).toBe(true)
    vi.useRealTimers()
  })

  it('does not drop the first waiter if waitForReady is called twice', async () => {
    vi.useFakeTimers()
    const b = createReadyBarrier()
    b.markPending()
    let a = false
    const pa = b.waitForReady(1000).then(() => { a = true })
    // second call while first is in flight — must not silently drop the first resolver
    const pb = b.waitForReady(1000)
    b.markReady()
    await Promise.all([pa, pb])
    expect(a).toBe(true)
    vi.useRealTimers()
  })
})

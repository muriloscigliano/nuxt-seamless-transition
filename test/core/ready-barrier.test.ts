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
})

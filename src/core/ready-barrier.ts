export interface ReadyBarrier {
  markPending: () => void
  markReady: () => void
  pendingCount: () => number
  /** Resolves when pending hits 0 or after `timeoutMs`, whichever first. Resets count. */
  waitForReady: (timeoutMs: number) => Promise<void>
}

export function createReadyBarrier(): ReadyBarrier {
  let pending = 0
  let resolveWait: (() => void) | null = null

  function settle() {
    if (resolveWait) {
      const r = resolveWait
      resolveWait = null
      pending = 0
      r()
    }
  }

  return {
    markPending() { pending++ },
    markReady() {
      if (pending > 0) pending--
      if (pending === 0) settle()
    },
    pendingCount() { return pending },
    waitForReady(timeoutMs) {
      if (pending === 0) { pending = 0; return Promise.resolve() }
      return new Promise<void>((resolve) => {
        resolveWait = resolve
        setTimeout(() => settle(), timeoutMs)
      })
    },
  }
}

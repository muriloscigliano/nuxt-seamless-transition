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
  let timer: ReturnType<typeof setTimeout> | null = null

  function settle() {
    if (timer) { clearTimeout(timer); timer = null }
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
      // A second call supersedes any in-flight wait — resolve the old one first
      // so its awaiter never hangs, and clear its timer.
      if (resolveWait) settle()
      if (pending === 0) return Promise.resolve()
      return new Promise<void>((resolve) => {
        resolveWait = resolve
        timer = setTimeout(() => settle(), timeoutMs)
      })
    },
  }
}

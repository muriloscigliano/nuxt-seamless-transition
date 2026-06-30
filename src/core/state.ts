import type { Status } from './types'

export interface State {
  status: Status
  isTransitioning: () => boolean
  startLeaving: () => boolean
  setFetching: () => void
  setEntering: () => void
  finish: () => void
  reset: () => void
}

export function createState(): State {
  const s = {
    status: 'IDLE' as Status,
    isTransitioning() { return s.status !== 'IDLE' },
    startLeaving() {
      if (s.status !== 'IDLE') return false
      s.status = 'LEAVING'
      return true
    },
    setFetching() { if (s.status === 'LEAVING') s.status = 'FETCHING' },
    setEntering() { if (s.status === 'FETCHING') s.status = 'ENTERING' },
    finish() { s.status = 'IDLE' },
    reset() { s.status = 'IDLE' },
  }
  return s
}

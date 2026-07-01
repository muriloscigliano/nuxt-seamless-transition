import type { Status } from './types'

export type Stage = 'none' | 'leaving' | 'entering'

/** Project the 4-state machine onto a friendly stage for in-page UI. */
export function statusToStage(status: Status): Stage {
  switch (status) {
    case 'LEAVING':
    case 'FETCHING':
      return 'leaving'
    case 'ENTERING':
      return 'entering'
    default:
      return 'none'
  }
}

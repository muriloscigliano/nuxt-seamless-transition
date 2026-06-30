import type { TransitionObject } from './types'

/** A transition with its declaration index, used for tie-breaking in the resolver. */
export interface IndexedTransition extends TransitionObject {
  order: number
}

export interface Registry {
  add: (t: TransitionObject) => void
  list: () => IndexedTransition[]
}

export function createRegistry(): Registry {
  const items: IndexedTransition[] = []
  return {
    add(t) {
      items.push({ ...t, order: items.length })
    },
    list() {
      return items
    },
  }
}

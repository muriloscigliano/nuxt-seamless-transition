import type { Registry, IndexedTransition } from './registry'

/** Find a registered transition by its `name`, or null. */
export function findByName(registry: Registry, name: string): IndexedTransition | null {
  return registry.list().find(t => t.name === name) ?? null
}

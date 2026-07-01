import { describe, it, expect } from 'vitest'
import { createRegistry } from '../../src/core/registry'
import { findByName } from '../../src/core/named'

describe('findByName', () => {
  it('returns null when no match', () => {
    const r = createRegistry()
    r.add({ name: 'a' })
    expect(findByName(r, 'zzz')).toBeNull()
  })
  it('returns the transition with the matching name', () => {
    const r = createRegistry()
    r.add({ name: 'a' })
    r.add({ name: 'b' })
    expect(findByName(r, 'b')?.name).toBe('b')
  })
  it('returns the first when names duplicate', () => {
    const r = createRegistry()
    r.add({ name: 'dup', from: { namespace: 'x' } })
    r.add({ name: 'dup', from: { namespace: 'y' } })
    expect(findByName(r, 'dup')?.from?.namespace).toBe('x')
  })
})

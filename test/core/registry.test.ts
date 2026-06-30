import { describe, it, expect } from 'vitest'
import { createRegistry } from '../../src/core/registry'

describe('registry', () => {
  it('starts empty', () => {
    const r = createRegistry()
    expect(r.list()).toEqual([])
  })

  it('adds transitions in declaration order', () => {
    const r = createRegistry()
    const a = { name: 'a', leave() {} }
    const b = { name: 'b', leave() {} }
    r.add(a)
    r.add(b)
    expect(r.list().map(t => t.name)).toEqual(['a', 'b'])
  })

  it('preserves a stable index for tie-breaking', () => {
    const r = createRegistry()
    r.add({ name: 'first' })
    r.add({ name: 'second' })
    expect(r.list()[0]!.order).toBe(0)
    expect(r.list()[1]!.order).toBe(1)
  })
})

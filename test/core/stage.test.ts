import { describe, it, expect } from 'vitest'
import { statusToStage } from '../../src/core/stage'

describe('statusToStage', () => {
  it('maps IDLE to none', () => expect(statusToStage('IDLE')).toBe('none'))
  it('maps LEAVING to leaving', () => expect(statusToStage('LEAVING')).toBe('leaving'))
  it('maps FETCHING to leaving', () => expect(statusToStage('FETCHING')).toBe('leaving'))
  it('maps ENTERING to entering', () => expect(statusToStage('ENTERING')).toBe('entering'))
})

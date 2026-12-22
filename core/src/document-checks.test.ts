import { describe, expect, it } from 'vitest'
import { rateFromTyped } from './document-checks'

describe('rateFromTyped', () => {
  it('gives a rate typed with no whole part its 0', () => {
    expect(rateFromTyped('.08')).toBe('0.08')
    expect(rateFromTyped('.7')).toBe('0.7')
  })

  it('trims the rate before it gives a bare point its 0', () => {
    expect(rateFromTyped(' .08 ')).toBe('0.08')
  })

  it('keeps a rate that has a whole part as it was typed', () => {
    expect(rateFromTyped('0.08')).toBe('0.08')
    expect(rateFromTyped('1.50')).toBe('1.50')
    expect(rateFromTyped('110.5')).toBe('110.5')
  })

  it('leaves a rate typed with a sign as it was', () => {
    expect(rateFromTyped('-.08')).toBe('-.08')
  })

  it('leaves a lone point as it was', () => {
    expect(rateFromTyped('.')).toBe('.')
  })
})

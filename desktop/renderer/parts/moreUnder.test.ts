import { describe, expect, test } from 'vitest'
import { hasMoreUnder } from './moreUnder'

describe('hasMoreUnder', () => {
  test('a box that holds no more than it shows has none', () => {
    expect(hasMoreUnder(0, 300, 300)).toBe(false)
  })

  test('a box taller inside than it shows has more, until scrolled to its foot', () => {
    expect(hasMoreUnder(0, 300, 500)).toBe(true)
    expect(hasMoreUnder(150, 300, 500)).toBe(true)
    expect(hasMoreUnder(200, 300, 500)).toBe(false)
  })

  test('a pixel short of the foot counts as there, as a scaled window rounds', () => {
    expect(hasMoreUnder(199.5, 300, 500)).toBe(false)
  })
})

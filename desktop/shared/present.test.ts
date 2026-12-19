import { describe, expect, test } from 'vitest'
import { present } from './present'

describe('present', () => {
  test('a value that is there is itself', () => {
    expect(present(5, 'x')).toBe(5)
  })

  test('a zero is there', () => {
    expect(present(0, 'offsets[0]')).toBe(0)
  })

  test('a null is there', () => {
    expect(present<string | null>(null, 'x')).toBeNull()
  })

  test('undefined throws naming what was missing', () => {
    expect(() => present(undefined, 'offsets[i]')).toThrow(/^offsets\[i\] is missing$/)
  })

  test('undefined throws an Error', () => {
    expect(() => present(undefined, 'x')).toThrow(Error)
  })
})

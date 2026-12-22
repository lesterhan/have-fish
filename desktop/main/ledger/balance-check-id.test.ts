import { describe, expect, test } from 'vitest'
import { balanceCheckId } from './balance-check-id'

const FIELDS = {
  accountId: '00000000-0000-4000-8000-0000000000c1',
  date: '2026-10-31',
  currency: 'CAD',
}

describe('balanceCheckId', () => {
  test('is a version 5 UUID', () => {
    expect(balanceCheckId(FIELDS)).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    )
  })

  test('is fixed by its namespace and name', () => {
    expect(balanceCheckId(FIELDS)).toBe('0f984d77-265c-539e-9c99-34ed146ffb9f')
  })

  test('is another for another day or currency', () => {
    expect(balanceCheckId({ ...FIELDS, date: '2026-11-01' })).toBe(
      '9431b2e4-a041-5c1c-9df6-94969f882874',
    )
    expect(balanceCheckId({ ...FIELDS, currency: 'USD' })).toBe(
      '2f112b65-b3a9-53e7-aa3d-6649d7268832',
    )
  })
})

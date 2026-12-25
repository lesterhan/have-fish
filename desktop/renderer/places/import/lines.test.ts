import type { NeitherRow, StatementRow } from '@have-fish/core/statement'
import { describe, expect, test } from 'vitest'
import { copy } from '../../../copy'
import { capped, inLineOrder, problemWords, sides } from './lines'

describe('capped', () => {
  const fiftyOne = Array.from({ length: 51 }, (_, i) => i + 1)

  test('shows the first limit items and counts how many are left', () => {
    expect(capped(fiftyOne, 50)).toEqual({ shown: fiftyOne.slice(0, 50), more: 1 })
  })

  test('shows all the items when the list meets the limit', () => {
    const fifty = fiftyOne.slice(0, 50)
    expect(capped(fifty, 50)).toEqual({ shown: fifty, more: 0 })
  })

  test('shows every item and no more line when the limit is null', () => {
    expect(capped(fiftyOne, null)).toEqual({ shown: fiftyOne, more: 0 })
  })

  test('shows all the items and no more when the list is under the limit', () => {
    expect(capped([1, 2], 50)).toEqual({ shown: [1, 2], more: 0 })
  })
})

describe('problemWords', () => {
  test('names each line problem with its copy', () => {
    expect(problemWords({ line: 2, why: 'date', text: '14/07/2026' }, 'CZK')).toBe(
      copy.imports.lines.date(2, '14/07/2026'),
    )
    expect(problemWords({ line: 3, why: 'amount', text: '1,234.56' }, 'CZK')).toBe(
      copy.imports.lines.amount(3, '1,234.56'),
    )
    expect(problemWords({ line: 4, why: 'fits', text: '1500.50' }, 'JPY')).toBe(
      copy.imports.lines.fits(4, '1500.50', 'JPY'),
    )
  })

  test('says a paid code the app doesn’t know, naming the line', () => {
    expect(problemWords({ line: 5, why: 'currency', text: 'XYZ' }, 'CZK')).toBe(
      copy.imports.lines.currency(5, 'XYZ'),
    )
  })

  test('says a paid fits problem in its own currency, not the account’s', () => {
    expect(problemWords({ line: 6, why: 'fits', text: '1500.50', currency: 'JPY' }, 'CZK')).toBe(
      copy.imports.lines.fits(6, '1500.50', 'JPY'),
    )
  })

  test('says a part-of fee not less than its amount, naming the line', () => {
    expect(problemWords({ line: 5, why: 'fee', text: '61.40' }, 'CZK')).toBe(
      copy.imports.lines.fee(5, '61.40'),
    )
  })
})

describe('sides', () => {
  test('puts a negative amount under out without its minus, anything else under in, and zero under in', () => {
    expect(sides('-12.50')).toEqual({ out: '12.50', in: null })
    expect(sides('1500.00')).toEqual({ out: null, in: '1500.00' })
    expect(sides('0.00')).toEqual({ out: null, in: '0.00' })
  })
})

describe('inLineOrder', () => {
  const row = (line: number): StatementRow => ({
    line,
    date: '2026-07-14',
    amount: '-1.00',
    description: 'Coffee',
    currency: 'CZK',
  })
  const neither: NeitherRow = {
    line: 3,
    date: '2026-07-15',
    description: 'Swap',
    word: 'NEUTRAL',
    why: 'direction',
  }

  test('puts a neither row back in its place by line', () => {
    expect(inLineOrder([row(2), row(4)], [neither]).map((one) => one.line)).toEqual([2, 3, 4])
  })
})

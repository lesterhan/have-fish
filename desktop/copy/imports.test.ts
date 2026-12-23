import { describe, expect, test } from 'vitest'
import { copy } from '.'

describe('the words for an import', () => {
  test('says the rows written and left to sort', () => {
    expect(copy.imports.written('july.csv', 'wise:czk', { written: 2, skipped: 0, other: 0 })).toBe(
      'july.csv: 2 rows written into wise:czk, 2 left to sort',
    )
  })

  test('says one row written', () => {
    expect(copy.imports.written('july.csv', 'wise:czk', { written: 1, skipped: 0, other: 0 })).toBe(
      'july.csv: 1 row written into wise:czk, 1 left to sort',
    )
  })

  test('says nothing new when rows were there already', () => {
    expect(copy.imports.written('july.csv', 'wise:czk', { written: 0, skipped: 2, other: 0 })).toBe(
      'july.csv: nothing new written into wise:czk. 2 rows were there already',
    )
  })

  test('says how many rows were imported before and nothing saved yet', () => {
    expect(copy.imports.preview.someKnown('july.csv', 3, 1)).toBe(
      'july.csv: 3 rows, 1 imported before, nothing saved yet',
    )
  })

  test('says one row was imported before when nothing new is left', () => {
    expect(copy.imports.preview.nothingNew('july.csv', 1)).toBe(
      'july.csv: nothing new, 1 row was imported before',
    )
  })

  test('says several rows were imported before when nothing new is left', () => {
    expect(copy.imports.preview.nothingNew('july.csv', 2)).toBe(
      'july.csv: nothing new, 2 rows were imported before',
    )
  })

  test('lists written, skipped and other rows together', () => {
    expect(copy.imports.written('july.csv', 'wise:czk', { written: 1, skipped: 1, other: 1 })).toBe(
      'july.csv: 1 row written into wise:czk, 1 left to sort. 1 row was there already. 1 row in another currency was left out',
    )
  })

  test('says nothing new when every row is in another currency', () => {
    expect(copy.imports.written('july.csv', 'wise:czk', { written: 0, skipped: 0, other: 2 })).toBe(
      'july.csv: nothing new written into wise:czk. 2 rows in another currency were left out',
    )
  })

  test('says the date words with the named-month form', () => {
    expect(copy.imports.lines.date(2, '14/07/2026')).toBe(
      'Line 2: “14/07/2026” isn’t a date I can read. Dates go year first, like 2026-07-14, or day, month and year, like 14 Jul 2026',
    )
  })

  test("says the switch's label and note", () => {
    expect(copy.imports.liability.label).toBe('Import as what I owe')
    expect(copy.imports.liability.note).toBe(
      'On, an amount above zero is money out, as a card’s statement writes it',
    )
  })

  test('names the confirm button with the account', () => {
    expect(copy.imports.confirm('wise:czk')).toBe('Import into wise:czk')
  })

  test('says left to sort with the count', () => {
    expect(copy.imports.list.left(2)).toBe('2 left to sort')
    expect(copy.imports.list.left(1)).toBe('1 left to sort')
  })

  test('writes the account and what is left with a dot', () => {
    expect(copy.imports.opened.line('wise:czk', '2 left to sort')).toBe('wise:czk · 2 left to sort')
  })

  test('gives the bug-only refusals the try-again words', () => {
    expect(copy.errors.codes.STATEMENT_UNREADABLE).toBe('Something went wrong. Try again.')
    expect(copy.errors.codes.ACCOUNT_NOT_LOCKED).toBe('Something went wrong. Try again.')
  })
})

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

  test('names the confirm button with the account', () => {
    expect(copy.imports.confirm('wise:czk')).toBe('Import into wise:czk')
  })

  test('gives the bug-only refusals the try-again words', () => {
    expect(copy.errors.codes.STATEMENT_UNREADABLE).toBe('Something went wrong. Try again.')
    expect(copy.errors.codes.ACCOUNT_NOT_LOCKED).toBe('Something went wrong. Try again.')
  })
})

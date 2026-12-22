import type { CsvTable } from '@have-fish/core/csv'
import { readCsv } from '@have-fish/core/csv'
import type { Mapping } from '@have-fish/core/statement'
import { describe, expect, test } from 'vitest'
import type { ListedAccount } from '../../../shared/commands'
import { assign, columnsOf, complete, importable, openFile, sides } from './importing'

const tableOf = (text: string): CsvTable => {
  const result = readCsv(text)
  if (!result.ok) throw new Error(`expected a table, got ${result.refusal.why}`)
  return result.table
}

const COMMA_TEXT = 'Date,Amount,Description\n2026-07-14,-12.50,Coffee'

const account = (id: string, currency: string | null): ListedAccount => ({
  id,
  name: id,
  kind: 'bank',
  currency,
  start: null,
  balance: [],
  awaiting: [],
})

describe('openFile', () => {
  test('refuses a file whose name is not a CSV, and reads one whose name is, in any case', () => {
    expect(openFile('statement.pdf', COMMA_TEXT)).toEqual({
      file: 'statement.pdf',
      refusal: { why: 'notCsv' },
    })
    expect(openFile('JULY.CSV', COMMA_TEXT)).toEqual({
      file: 'JULY.CSV',
      table: tableOf(COMMA_TEXT),
    })
  })
})

describe('importable', () => {
  test('keeps only the accounts that hold one currency, in the order given', () => {
    expect(
      importable([account('wise:czk', 'CZK'), account('wallet', null), account('visa', 'CAD')]).map(
        (a) => a.id,
      ),
    ).toEqual(['wise:czk', 'visa'])
  })
})

describe('assign', () => {
  test('takes a column from another role, and sets currency to null', () => {
    expect(
      assign({ date: 'Date', amount: { kind: 'signed', column: 'Amount' } }, 'description', 'Date'),
    ).toEqual({ amount: { kind: 'signed', column: 'Amount' }, description: 'Date' })
    expect(assign({ date: 'Date', currency: 'Currency' }, 'currency', null)).toEqual({
      date: 'Date',
      currency: null,
    })
  })

  test('unsets a date or amount column when given null', () => {
    expect(assign({ date: 'Date', description: 'Description' }, 'date', null)).toEqual({
      description: 'Description',
    })
    expect(assign({ amount: { kind: 'signed', column: 'Amount' } }, 'amount', null)).toEqual({})
  })
})

describe('complete', () => {
  test('is null until date, amount and description are set, and defaults currency to null', () => {
    expect(complete({ date: 'Date', amount: { kind: 'signed', column: 'Amount' } })).toBeNull()
    expect(
      complete({
        date: 'Date',
        amount: { kind: 'signed', column: 'Amount' },
        description: 'Description',
      }),
    ).toEqual({
      date: 'Date',
      amount: { kind: 'signed', column: 'Amount' },
      description: 'Description',
      currency: null,
    } satisfies Mapping)
  })
})

describe('columnsOf', () => {
  test('lists the named columns in the header order', () => {
    expect(columnsOf(['Date', '', 'Amount'])).toEqual(['Date', 'Amount'])
  })
})

describe('sides', () => {
  test('puts a negative amount under out without its minus, anything else under in, and zero under in', () => {
    expect(sides('-12.50')).toEqual({ out: '12.50', in: null })
    expect(sides('1500.00')).toEqual({ out: null, in: '1500.00' })
    expect(sides('0.00')).toEqual({ out: null, in: '0.00' })
  })
})

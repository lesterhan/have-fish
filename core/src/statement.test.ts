import { describe, expect, test } from 'vitest'
import { type CsvTable, readCsv } from './csv'
import {
  type AmountLayout,
  type LineProblem,
  type Mapping,
  readStatement,
  type StatementRow,
} from './statement'

const tableOf = (text: string): CsvTable => {
  const result = readCsv(text)
  if (!result.ok) throw new Error(`expected a table, got ${result.refusal.why}`)
  return result.table
}

const OUT: Mapping = {
  date: 'Date',
  amount: { kind: 'signed', column: 'Amount' } satisfies AmountLayout,
  description: 'Description',
  currency: null,
}

function rowsOf(lines: string[], mapping: Mapping = OUT, held = 'CZK'): StatementRow[] {
  const result = readStatement(tableOf(lines.join('\n')), mapping, held)
  if (!result.ok) throw new Error(`expected rows, got ${result.lines.length} line problems`)
  return result.rows
}

function problemsOf(lines: string[], mapping: Mapping = OUT, held = 'CZK'): LineProblem[] {
  const result = readStatement(tableOf(lines.join('\n')), mapping, held)
  if (result.ok) throw new Error('expected line problems')
  return result.lines
}

const COMMA = ['Date,Amount,Description', '2026-07-14,-12.50,Coffee']

describe('readStatement', () => {
  test('reads a row whose amount is below zero as money out', () => {
    expect(rowsOf(COMMA)).toEqual([
      {
        line: 2,
        date: '2026-07-14',
        amount: '-12.50',
        description: 'Coffee',
        currency: 'CZK',
      },
    ])
  })

  test('reads a row whose amount is above zero as money in', () => {
    expect(rowsOf(['Date,Amount,Description', '2026-07-15,1500,Salary'])[0]?.amount).toBe('1500.00')
  })

  test('finds each mapped column by name wherever it stands', () => {
    expect(rowsOf(['Description,Date,Amount', 'Coffee,2026-07-14,-12.50'])).toEqual(rowsOf(COMMA))
  })

  test('throws when a mapped column is missing from the header', () => {
    expect(() =>
      readStatement(tableOf('Date,Total,Description\n2026-07-14,-1,a'), OUT, 'CZK'),
    ).toThrow(new RangeError('a mapped column is not in the header'))
  })

  test('reads a slash date as a calendar date', () => {
    expect(rowsOf(['Date,Amount,Description', '2026/07/14,-12.50,Coffee'])[0]?.date).toBe(
      '2026-07-14',
    )
  })

  test('keeps the written date of a date with a time, whatever the zone', () => {
    for (const date of ['2026-07-14 09:30:00', '2026-07-14T23:30:00Z']) {
      expect(rowsOf(['Date,Amount,Description', `${date},-12.50,Coffee`])[0]?.date).toBe(
        '2026-07-14',
      )
    }
  })

  test('refuses a day-first date on its line', () => {
    expect(problemsOf(['Date,Amount,Description', '14/07/2026,-12.50,Coffee'])).toEqual([
      { line: 2, why: 'date', text: '14/07/2026' },
    ])
  })

  test('refuses a day that is not on the calendar', () => {
    expect(problemsOf(['Date,Amount,Description', '2026-02-30,-12.50,Coffee'])).toEqual([
      { line: 2, why: 'date', text: '2026-02-30' },
    ])
  })

  test('refuses typed-date shorthands', () => {
    for (const date of ['t', '07-14']) {
      expect(problemsOf(['Date,Amount,Description', `${date},-12.50,Coffee`])).toEqual([
        { line: 2, why: 'date', text: date },
      ])
    }
  })

  test('refuses an amount with thousands separators and an empty amount', () => {
    for (const amount of ['1,234.56', '']) {
      expect(problemsOf(['Date,Amount,Description', `2026-07-14,"${amount}",Coffee`])).toEqual([
        { line: 2, why: 'amount', text: amount },
      ])
    }
  })

  test('refuses an amount past the cent', () => {
    expect(problemsOf(['Date,Amount,Description', '2026-07-14,12.505,Coffee'])).toEqual([
      { line: 2, why: 'amount', text: '12.505' },
    ])
  })

  test('refuses an amount with cents in a whole-currency account and formats one without', () => {
    expect(
      problemsOf(['Date,Amount,Description', '2026-07-14,1500.50,Coffee'], OUT, 'JPY'),
    ).toEqual([{ line: 2, why: 'fits', text: '1500.50' }])
    expect(
      rowsOf(['Date,Amount,Description', '2026-07-14,1500,Coffee'], OUT, 'JPY')[0]?.amount,
    ).toBe('1500.00')
  })

  test('lists every unreadable line in order and returns no rows', () => {
    expect(
      problemsOf([
        'Date,Amount,Description',
        '2026-07-14,-1,a',
        'bad,-2,b',
        '2026-07-16,-3,c',
        'bad,-4,d',
        '2026-07-18,-5,e',
      ]),
    ).toEqual([
      { line: 3, why: 'date', text: 'bad' },
      { line: 5, why: 'date', text: 'bad' },
    ])
  })

  test('trims the date, amount and description it reads', () => {
    expect(rowsOf(['Date,Amount,Description', ' 2026-07-14,  -12.50 , Coffee '])[0]).toEqual({
      line: 2,
      date: '2026-07-14',
      amount: '-12.50',
      description: 'Coffee',
      currency: 'CZK',
    })
  })

  test("reads the row's currency in capitals, or the account's when blank", () => {
    const mapping: Mapping = { ...OUT, currency: 'Currency' }
    const rows = rowsOf(
      ['Date,Amount,Description,Currency', '2026-07-14,-1,a,eur', '2026-07-15,-2,b,'],
      mapping,
      'CZK',
    )
    expect(rows.map((row) => row.currency)).toEqual(['EUR', 'CZK'])
  })

  test("does not refuse another currency's amount and checks fits only for the account's currency", () => {
    const mapping: Mapping = { ...OUT, currency: 'Currency' }
    expect(
      problemsOf(['Date,Amount,Description,Currency', '2026-07-14,12.505,Tea,EUR'], mapping, 'CZK'),
    ).toEqual([{ line: 2, why: 'amount', text: '12.505' }])
    const shown = rowsOf(
      ['Date,Amount,Description,Currency', '2026-07-14,12.50,Tea,EUR'],
      mapping,
      'CZK',
    )
    expect(shown[0]?.currency).toBe('EUR')
    const yen = rowsOf(
      ['Date,Amount,Description,Currency', '2026-07-14,1.50,Tea,EUR'],
      mapping,
      'JPY',
    )
    expect(yen[0]?.amount).toBe('1.50')
  })

  test('reads a header and 3,000 rows with the last at line 3,001', () => {
    const lines = ['Date,Amount,Description']
    for (let i = 1; i <= 3000; i++) lines.push(`2026-07-14,-${i}.00,Row ${i}`)
    const rows = rowsOf(lines)
    expect(rows).toHaveLength(3000)
    expect(rows.at(-1)?.line).toBe(3001)
  })
})

import { describe, expect, test } from 'vitest'
import { type CsvTable, readCsv } from './csv'

const tableOf = (text: string): CsvTable => {
  const result = readCsv(text)
  if (!result.ok) throw new Error(`expected a table, got ${result.refusal.why}`)
  return result.table
}

describe('readCsv', () => {
  test('reads a comma-delimited file', () => {
    expect(tableOf('Date,Amount,Description\n2026-07-14,-12.50,Coffee')).toEqual({
      header: ['Date', 'Amount', 'Description'],
      rows: [{ line: 2, cells: ['2026-07-14', '-12.50', 'Coffee'] }],
    })
  })

  test('takes a semicolon as the delimiter when the header has more', () => {
    expect(tableOf('Date;Amount;Description\n2026-07-14;-12.50;Coffee, to go').rows).toEqual([
      { line: 2, cells: ['2026-07-14', '-12.50', 'Coffee, to go'] },
    ])
  })

  test('takes a tab as the delimiter', () => {
    expect(tableOf('Date\tAmount\tDescription\n2026-07-14\t-12.50\tCoffee').rows[0]?.cells).toEqual(
      ['2026-07-14', '-12.50', 'Coffee'],
    )
  })

  test('takes a pipe as the delimiter', () => {
    expect(tableOf('Date|Amount|Description\n2026-07-14|-12.50|Coffee').rows[0]?.cells).toEqual([
      '2026-07-14',
      '-12.50',
      'Coffee',
    ])
  })

  test('comma wins a tie in delimiter counts', () => {
    expect(tableOf('a,b;c,d;e\n1,2;3,4;5').header).toEqual(['a', 'b;c', 'd;e'])
  })

  test('reads quoted cells, undoing doubled quotes', () => {
    expect(
      tableOf('Date,Amount,Description\n2026-07-14,-12.50,"Smith, John said ""hi"""').rows[0]
        ?.cells[2],
    ).toBe('Smith, John said "hi"')
  })

  test('ignores a comma inside a quoted header when choosing the delimiter', () => {
    expect(tableOf('"Name, first, last";Amount;Date\nx;1;2026-07-14').header).toEqual([
      'Name, first, last',
      'Amount',
      'Date',
    ])
  })

  test('counts physical lines across a quoted multiline cell', () => {
    expect(tableOf('A,B,C\n2026-07-14,"two\nlines",x\n2026-07-15,y,z').rows).toEqual([
      { line: 2, cells: ['2026-07-14', 'two\nlines', 'x'] },
      { line: 4, cells: ['2026-07-15', 'y', 'z'] },
    ])
  })

  test('reads CRLF line endings with no carriage return in a cell', () => {
    expect(tableOf('Date,Amount,Description\r\n2026-07-14,-12.50,Coffee\r\n')).toEqual({
      header: ['Date', 'Amount', 'Description'],
      rows: [{ line: 2, cells: ['2026-07-14', '-12.50', 'Coffee'] }],
    })
  })

  test('drops a BOM before the header', () => {
    expect(tableOf('\uFEFF"Date",Amount,Description\n2026-07-14,-12.50,Coffee').header[0]).toBe(
      'Date',
    )
  })

  test('skips blank lines and counts them in line numbers', () => {
    expect(tableOf('Date,Amount,Description\n\n2026-07-14,-12.50,Coffee\n').rows).toEqual([
      { line: 3, cells: ['2026-07-14', '-12.50', 'Coffee'] },
    ])
  })

  test('skips a blank line before the header and takes its delimiter from the header', () => {
    expect(tableOf('\nDate;Amount;Description\n2026-07-14;-12.50;Coffee')).toEqual({
      header: ['Date', 'Amount', 'Description'],
      rows: [{ line: 3, cells: ['2026-07-14', '-12.50', 'Coffee'] }],
    })
  })

  test('refuses repeated header names after trimming', () => {
    expect(readCsv('Date,Amount,Amount\n2026-07-14,1,2')).toEqual({
      ok: false,
      refusal: { why: 'repeated', name: 'Amount' },
    })
    expect(readCsv('Date, Date ,Description\n2026-07-14,1,a')).toEqual({
      ok: false,
      refusal: { why: 'repeated', name: 'Date' },
    })
  })

  test('trimmed header names are the columns', () => {
    expect(tableOf(' Date ,Amount,Description\n2026-07-14,1,a').header).toEqual([
      'Date',
      'Amount',
      'Description',
    ])
  })

  test("keeps a trailing empty header column so rows aren't ragged", () => {
    expect(tableOf('Date,Amount,Description,\n2026-07-14,-12.50,Coffee,').header).toEqual([
      'Date',
      'Amount',
      'Description',
      '',
    ])
  })

  test('refuses an empty file and a header with no rows', () => {
    expect(readCsv('')).toEqual({ ok: false, refusal: { why: 'empty' } })
    expect(readCsv('Date,Amount,Description\n')).toEqual({
      ok: false,
      refusal: { why: 'empty' },
    })
  })

  test('refuses fewer than three named columns', () => {
    expect(readCsv('Date,Amount\n2026-07-14,1')).toEqual({
      ok: false,
      refusal: { why: 'tooFew' },
    })
    expect(readCsv('Date,Amount,\n2026-07-14,1,')).toEqual({
      ok: false,
      refusal: { why: 'tooFew' },
    })
  })

  test('refuses an unclosed quote at the line that opened it', () => {
    expect(
      readCsv('Date,Description,Amount\n2026-07-14,"two\nlines","-12.50\n2026-07-15,-1'),
    ).toEqual({
      ok: false,
      refusal: { why: 'quote', line: 3 },
    })
  })

  test('refuses a ragged row with its line and counts', () => {
    expect(readCsv('Date,Amount,Description\n2026-07-14,-1,a\n2026-07-15,-2')).toEqual({
      ok: false,
      refusal: { why: 'ragged', line: 3, cells: 2, columns: 3 },
    })
  })
})

import { cents } from '@have-fish/core/money'
import { type Mapping, readStatement } from '@have-fish/core/statement'
import { describe, expect, test } from 'vitest'
import { bankMoney } from './statements'
import { cellsOf, fileText, guideOf, MAPPINGS, seeded, tableOf } from './statements.fixtures'

function expectQuoted(text: string) {
  for (const line of text.trimEnd().split('\n')) {
    expect(line).toMatch(/^"(?:[^"]|"")*"(?:,"(?:[^"]|"")*")*$/)
  }
}

function quotedCells(line: string): { value: string; quoted: boolean }[] {
  const cells: { value: string; quoted: boolean }[] = []
  let i = 0
  while (i <= line.length) {
    let quoted = false
    let value = ''
    if (line[i] === '"') {
      quoted = true
      i++
      while (i < line.length && line[i] !== '"') {
        value += line[i]
        i++
      }
      i++
    } else {
      while (i < line.length && line[i] !== ',') {
        value += line[i]
        i++
      }
    }
    cells.push({ value, quoted })
    if (line[i] === ',') i++
    else break
  }
  return cells
}

function parseDayFirst(text: string): string {
  const [day, mon, year] = text.split(' ')
  const months = [
    'Jan',
    'Feb',
    'Mar',
    'Apr',
    'May',
    'Jun',
    'Jul',
    'Aug',
    'Sep',
    'Oct',
    'Nov',
    'Dec',
  ]
  const m = months.indexOf(mon ?? '') + 1
  return `${year}-${String(m).padStart(2, '0')}-${day}`
}

describe('the statements files', () => {
  test('chequing files quote every cell and write amounts in their style', () => {
    const where = seeded()
    const text = fileText(where, 'chequing-1.csv')
    const lines = text.trimEnd().split('\n')

    expect(lines[0]).toBe('"date","transaction","description","amount","balance","currency"')
    expectQuoted(text)
    expect(bankMoney(-2700)).toBe('-27.0')
    expect(bankMoney(-475)).toBe('-4.75')
    expect(bankMoney(123450)).toBe('1234.5')
    const table = tableOf(where, 'chequing-1.csv')
    const codeAt = table.header.indexOf('transaction')
    const amountAt = table.header.indexOf('amount')
    const balanceAt = table.header.indexOf('balance')
    for (const row of table.rows) {
      expect(['INT', 'SPEND', 'AFT_OUT', 'AFT_IN']).toContain(row.cells[codeAt])
      expect(row.cells[amountAt], 'amount style').toMatch(/^-?\d+\.(\d[1-9]|\d)$/)
      expect(row.cells[balanceAt], 'balance style').toMatch(/^-?\d+\.(\d[1-9]|\d)$/)
    }
  })

  test('card-day-first has its layout and newest rows first', () => {
    const where = seeded()
    const text = fileText(where, 'card-day-first.csv')
    expect(text.trimEnd().split('\n')[0]).toBe('Date,Date Processed,Description,Amount')
    expect(text).not.toContain('"')
    const table = tableOf(where, 'card-day-first.csv')
    expect(table.header).toEqual(['Date', 'Date Processed', 'Description', 'Amount'])
    const dateAt = table.header.indexOf('Date')
    const processedAt = table.header.indexOf('Date Processed')
    const amountAt = table.header.indexOf('Amount')
    let previous = ''
    for (const row of table.rows) {
      const date = row.cells[dateAt] ?? ''
      const processed = row.cells[processedAt] ?? ''
      expect(date).toMatch(/^\d{2} [A-Z][a-z]{2} \d{4}$/)
      expect(processed).toMatch(/^\d{2} [A-Z][a-z]{2} \d{4}$/)
      expect(parseDayFirst(processed) >= parseDayFirst(date)).toBe(true)
      const iso = parseDayFirst(date)
      expect(iso <= previous || previous === '').toBe(true)
      previous = iso
      expect(cents(row.cells[amountAt] ?? '0')).toBeGreaterThan(0)
    }
  })

  test('card-positive quotes every cell and dates its purchases', () => {
    const where = seeded()
    const text = fileText(where, 'card-positive.csv')
    const lines = text.trimEnd().split('\n')
    expect(lines[0]).toBe('"transaction_date","post_date","type","details","amount","currency"')
    expectQuoted(text)
    const table = tableOf(where, 'card-positive.csv')
    expect(table.header).toEqual([
      'transaction_date',
      'post_date',
      'type',
      'details',
      'amount',
      'currency',
    ])
    for (const row of table.rows) {
      const cells = cellsOf(table, row)
      expect(cells.type).toBe('Purchase')
      expect(cells.post_date ?? '').toMatch(/^\d{4}-\d{2}-\d{2}$/)
      expect(cells.transaction_date ?? '').toMatch(/^\d{4}-\d{2}-\d{2}$/)
      expect((cells.post_date ?? '') >= (cells.transaction_date ?? '')).toBe(true)
    }
  })

  test('card.csv is the simple newest-first layout the guide picks', () => {
    const where = seeded()
    const text = fileText(where, 'card.csv')
    expect(text.trimEnd().split('\n')[0]).toBe('Date,Description,Amount')
    expect(text).not.toContain('"')
    for (const line of text.trimEnd().split('\n')) expect(line.split(',')).toHaveLength(3)
    const table = tableOf(where, 'card.csv')
    let previous = ''
    let below = 0
    let above = 0
    for (const row of table.rows) {
      const [date, description, amount] = row.cells
      expect(date).toMatch(/^\d{4}-\d{2}-\d{2}$/)
      expect(description ?? '').not.toMatch(/[",]/)
      expect(amount ?? '').toMatch(/^-?\d+\.\d{2}$/)
      expect(date && previous === '' ? true : (date ?? '') <= previous).toBe(true)
      previous = date ?? ''
      if (cents(amount ?? '0') < 0) below++
      if (cents(amount ?? '0') > 0) above++
    }
    expect(below).toBeGreaterThan(0)
    expect(above).toBeGreaterThanOrEqual(2)
    const guide = guideOf(where)
    expect(guide).toContain('card.csv (simplified)')
    expect(guide).toContain('Date, Amount and Description, Currency None')
  })

  test('wise.csv is the simple oldest-first layout with its currency column', () => {
    const where = seeded()
    const text = fileText(where, 'wise.csv')
    expect(text.trimEnd().split('\n')[0]).toBe('Date,Description,Amount,Currency')
    expect(text).not.toContain('"')
    for (const line of text.trimEnd().split('\n')) expect(line.split(',')).toHaveLength(4)
    const table = tableOf(where, 'wise.csv')
    const currencies = new Set<string>()
    let previous = ''
    for (const row of table.rows) {
      const [date, description, amount, currency] = row.cells
      expect(date).toMatch(/^\d{4}-\d{2}-\d{2}$/)
      expect(description ?? '').not.toMatch(/[",]/)
      expect(amount ?? '').toMatch(/^-?\d+\.\d{2}$/)
      expect(['CAD', 'EUR', 'CZK']).toContain(currency)
      currencies.add(currency ?? '')
      expect((date ?? '') >= previous).toBe(true)
      previous = date ?? ''
    }
    expect([...currencies].sort()).toEqual(['CAD', 'CZK', 'EUR'])
    const guide = guideOf(where)
    const lines = guide.split('\n').filter((line) => line.includes('wise.csv (simplified) into '))
    expect(lines).toHaveLength(1)
    expect(lines[0]).toContain('wise.csv (simplified) into wise:cad')
    expect(lines[0]).toContain('Date, Amount, Description and Currency')
    expect(guide).not.toContain('wise.csv (simplified) into wise:eur')
    expect(guide).not.toContain('wise.csv (simplified) into wise:czk')
  })

  test('wise-history has its twenty-one named columns', () => {
    const where = seeded()
    const first = fileText(where, 'wise-history.csv').split('\n')[0]
    expect(first).toBe(
      'ID,Status,Direction,"Created on","Finished on","Source fee amount","Source fee currency","Target fee amount","Target fee currency","Source name","Source amount (after fees)","Source currency","Target name","Target amount (after fees)","Target currency","Exchange rate",Reference,Batch,"Created by",Category,Note',
    )
  })

  test('wise-history quotes only ids, times, spaces and commas', () => {
    const where = seeded()
    const lines = fileText(where, 'wise-history.csv').trimEnd().split('\n')
    const header = quotedCells(lines[0] ?? '').map((c) => c.value)
    let sawQuoted = false
    let sawBare = false
    let sawEmpty = false
    for (const line of lines.slice(1)) {
      const cells = quotedCells(line)
      expect(cells).toHaveLength(header.length)
      cells.forEach((cell, i) => {
        const column = header[i] ?? ''
        if (cell.value === '') {
          expect(cell.quoted, column).toBe(false)
          sawEmpty = true
          return
        }
        const expected =
          column === 'ID' ||
          column === 'Created on' ||
          column === 'Finished on' ||
          cell.value.includes(' ') ||
          cell.value.includes(',')
        expect(cell.quoted, `${column} ${cell.value}`).toBe(expected)
        if (cell.quoted) sawQuoted = true
        else sawBare = true
      })
    }
    expect(sawQuoted).toBe(true)
    expect(sawBare).toBe(true)
    expect(sawEmpty).toBe(true)
  })

  test('each wise-history row converts its source amount to its target', () => {
    const where = seeded()
    const table = tableOf(where, 'wise-history.csv')
    const rows = table.rows.map((row) => cellsOf(table, row))
    const ids = new Set<string>()
    const targets = new Set<string>()
    for (const row of rows) {
      expect(row.Status).toBe('COMPLETED')
      expect(row.Direction).toBe('OUT')
      expect(row['Source currency']).toBe('CAD')
      expect(['EUR', 'CZK']).toContain(row['Target currency'])
      targets.add(row['Target currency'] ?? '')
      expect(row.ID).toMatch(/^CARD_TRANSACTION-\d+$/)
      if (row.ID !== undefined) ids.add(row.ID)
      expect(row['Source name']).toBe(row['Created by'])
      expect(row['Source name']).not.toBe('')
      expect(row.Category).toMatch(/^\w+$/)
      expect(row['Target fee amount']).toBe('')
      expect(row['Target fee currency']).toBe('')
      expect(row.Reference).toBe('')
      expect(row.Batch).toBe('')
      expect(row.Note).toBe('')
      expect(row['Created on']).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/)
      expect(row['Finished on']).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/)
      expect(row['Source fee amount']).toMatch(/^\d+\.\d{2}$/)
      expect(row['Source amount (after fees)']).toMatch(/^\d+\.\d{2}$/)
      expect(row['Target amount (after fees)']).toMatch(/^\d+\.\d{2}$/)
      const rate = row['Exchange rate'] ?? ''
      expect(rate).toMatch(/^\d+\.\d{16}$/)
      const [whole = '', frac = ''] = String(Number(rate)).split('.')
      expect(rate).toBe(`${whole}.${frac.padEnd(16, '0')}`)
      const source = cents(row['Source amount (after fees)'] ?? '0')
      const target = cents(row['Target amount (after fees)'] ?? '0')
      expect(Math.round(source * Number(rate))).toBe(target)
    }
    expect(ids.size).toBe(rows.length)
    expect(targets.has('EUR')).toBe(true)
    expect(targets.has('CZK')).toBe(true)
  })

  test('card-day-first reads its processed dates too', () => {
    const where = seeded()
    const table = tableOf(where, 'card-day-first.csv')
    const mapping: Mapping = { ...MAPPINGS['card-day-first.csv'], date: 'Date Processed' }
    const read = readStatement(table, mapping, 'CAD')
    if (!read.ok) throw new Error('card-day-first processed dates unreadable')

    expect(read.rows).toHaveLength(table.rows.length)
    for (const [i, row] of table.rows.entries()) {
      expect(read.rows[i]?.date).toBe(parseDayFirst(cellsOf(table, row)['Date Processed'] ?? ''))
    }
  })
})

// Reading a statement's rows through a column mapping: dates, exact amounts and the currency held.

import { isCalendarDate } from './calendar-date'
import type { CsvTable } from './csv'
import { fitsCurrency } from './currencies'
import { format, parseExact } from './money'

export type AmountLayout = { kind: 'signed'; column: string }

export type Mapping = {
  date: string
  amount: AmountLayout
  description: string
  currency: string | null
}

export type StatementRow = {
  line: number
  date: string
  amount: string
  description: string
  currency: string
}

export type LineProblem = {
  line: number
  why: 'date' | 'amount' | 'fits'
  text: string
}

const DATE = /^(\d{4})([-/])(\d{2})\2(\d{2})(?:$|[T ])/

function readDate(text: string): string | null {
  const match = DATE.exec(text.trim())
  if (match === null) return null
  const date = `${match[1]}-${match[3]}-${match[4]}`
  return isCalendarDate(date) ? date : null
}

export function readStatement(
  table: CsvTable,
  mapping: Mapping,
  held: string,
): { ok: true; rows: StatementRow[] } | { ok: false; lines: LineProblem[] } {
  const columnOf = (name: string): number => {
    const index = table.header.indexOf(name)
    if (index === -1) throw new RangeError('a mapped column is not in the header')
    return index
  }
  const amountColumn = (layout: AmountLayout): number => {
    switch (layout.kind) {
      case 'signed':
        return columnOf(layout.column)
      default: {
        const never: never = layout.kind
        throw new RangeError(`unknown amount layout: ${String(never)}`)
      }
    }
  }
  const dateAt = columnOf(mapping.date)
  const amountAt = amountColumn(mapping.amount)
  const descriptionAt = columnOf(mapping.description)
  const currencyAt = mapping.currency === null ? null : columnOf(mapping.currency)

  const rows: StatementRow[] = []
  const lines: LineProblem[] = []
  for (const row of table.rows) {
    const rawDate = row.cells[dateAt] ?? ''
    const date = readDate(rawDate)
    if (date === null) {
      lines.push({ line: row.line, why: 'date', text: rawDate })
      continue
    }
    const rawAmount = row.cells[amountAt] ?? ''
    const cents = parseExact(rawAmount.trim())
    if (cents === null) {
      lines.push({ line: row.line, why: 'amount', text: rawAmount })
      continue
    }
    const rawCurrency = currencyAt === null ? '' : (row.cells[currencyAt] ?? '')
    const trimmed = rawCurrency.trim()
    const currency = trimmed === '' ? held : trimmed.toUpperCase()
    if (currency === held && !fitsCurrency(cents, held)) {
      lines.push({ line: row.line, why: 'fits', text: rawAmount })
      continue
    }
    rows.push({
      line: row.line,
      date,
      amount: format(cents),
      description: (row.cells[descriptionAt] ?? '').trim(),
      currency,
    })
  }
  return lines.length > 0 ? { ok: false, lines } : { ok: true, rows }
}

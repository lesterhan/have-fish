// Reading a statement's rows through a column mapping: dates, exact amounts and the currency held.

import { isCalendarDate } from './calendar-date'
import type { CsvTable } from './csv'
import { fitsCurrency } from './currencies'
import { format, parseExact } from './money'

/** Signed as written, a card's way (above zero money out), or by a word in a column of its own. */
export type AmountLayout =
  | { kind: 'signed'; column: string }
  | { kind: 'liability'; column: string }
  | { kind: 'direction'; column: string; direction: string; outWord: string; inWord: string | null }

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

/** A row whose word is neither money out nor money in: shown, never written. */
export type NeitherRow = { line: number; date: string; description: string; word: string }

export type StatementRead =
  | { ok: true; rows: StatementRow[]; neither: NeitherRow[] }
  | { ok: false; lines: LineProblem[] }

const DATE = /^(\d{4})([-/])(\d{2})\2(\d{2})(?:$|[T ])/
const NAMED = /^(\d{1,2}) ([A-Za-z]+) (\d{4})$/
const MONTH_NAMES = [
  'january',
  'february',
  'march',
  'april',
  'may',
  'june',
  'july',
  'august',
  'september',
  'october',
  'november',
  'december',
]

function readDate(text: string): string | null {
  const trimmed = text.trim()
  const match = DATE.exec(trimmed)
  if (match !== null) {
    const date = `${match[1]}-${match[3]}-${match[4]}`
    return isCalendarDate(date) ? date : null
  }
  const named = NAMED.exec(trimmed)
  if (named === null) return null
  const day = named[1] ?? ''
  const name = (named[2] ?? '').toLowerCase()
  const year = named[3] ?? ''
  const month = MONTH_NAMES.findIndex((one) => name === one || name === one.slice(0, 3))
  if (month === -1) return null
  const date = `${year}-${String(month + 1).padStart(2, '0')}-${day.padStart(2, '0')}`
  return isCalendarDate(date) ? date : null
}

function signOf(layout: Exclude<AmountLayout, { kind: 'direction' }>): 1 | -1 {
  const kind = layout.kind
  switch (kind) {
    case 'signed':
      return 1
    case 'liability':
      return -1
    default: {
      const never: never = kind
      throw new RangeError(`unknown amount layout: ${String(never)}`)
    }
  }
}

export function readStatement(table: CsvTable, mapping: Mapping, held: string): StatementRead {
  const layout = mapping.amount
  const columnOf = (name: string): number => {
    const index = table.header.indexOf(name)
    if (index === -1) throw new RangeError('a mapped column is not in the header')
    return index
  }
  const dateAt = columnOf(mapping.date)
  const amountAt = columnOf(layout.column)
  const descriptionAt = columnOf(mapping.description)
  const currencyAt = mapping.currency === null ? null : columnOf(mapping.currency)
  const directionAt = layout.kind === 'direction' ? columnOf(layout.direction) : null
  const outWord = layout.kind === 'direction' ? layout.outWord.toLowerCase() : null
  const inWord =
    layout.kind === 'direction' && layout.inWord !== null ? layout.inWord.toLowerCase() : null

  const rows: StatementRow[] = []
  const neither: NeitherRow[] = []
  const lines: LineProblem[] = []
  for (const row of table.rows) {
    const rawDate = row.cells[dateAt] ?? ''
    const date = readDate(rawDate)
    if (date === null) {
      lines.push({ line: row.line, why: 'date', text: rawDate })
      continue
    }
    const rawAmount = row.cells[amountAt] ?? ''
    const written = parseExact(rawAmount.trim())
    if (written === null) {
      lines.push({ line: row.line, why: 'amount', text: rawAmount })
      continue
    }
    let cents: number
    if (layout.kind === 'direction') {
      const rawWord = directionAt === null ? '' : (row.cells[directionAt] ?? '')
      const word = rawWord.trim()
      const lowered = word.toLowerCase()
      if (outWord !== null && lowered === outWord) cents = -Math.abs(written)
      else if (inWord !== null && lowered === inWord) {
        cents = Math.abs(written)
      } else {
        neither.push({
          line: row.line,
          date,
          description: (row.cells[descriptionAt] ?? '').trim(),
          word,
        })
        continue
      }
    } else {
      cents = written * signOf(layout)
    }
    const rawCurrency = currencyAt === null ? '' : (row.cells[currencyAt] ?? '')
    const trimmed = rawCurrency.trim()
    const currency = trimmed === '' ? held : trimmed.toUpperCase()
    if (currency === held && !fitsCurrency(written, held)) {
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
  return lines.length > 0 ? { ok: false, lines } : { ok: true, rows, neither }
}

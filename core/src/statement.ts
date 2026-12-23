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

/** A status column, and the words in it that mean a payment went through. */
export type StatusWords = { column: string; through: string[] }

export type Mapping = {
  date: string
  amount: AmountLayout
  description: string
  currency: string | null
  /** Left out: every row is read. Else a row whose status isn't in through is left out. */
  status?: StatusWords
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

/** Left out by its word, in or out or status: shown, never written; its day '' if unreadable. */
export type NeitherRow = {
  line: number
  date: string
  description: string
  word: string
  why: 'direction' | 'status'
}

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
  const statusAt = mapping.status === undefined ? null : columnOf(mapping.status.column)
  const through = mapping.status?.through.map((word) => word.toLowerCase()) ?? null
  const directionAt = layout.kind === 'direction' ? columnOf(layout.direction) : null
  const outWord = layout.kind === 'direction' ? layout.outWord.toLowerCase() : null
  const inWord =
    layout.kind === 'direction' && layout.inWord !== null ? layout.inWord.toLowerCase() : null

  const rows: StatementRow[] = []
  const neither: NeitherRow[] = []
  const lines: LineProblem[] = []
  for (const row of table.rows) {
    const rawDate = row.cells[dateAt] ?? ''
    const description = (row.cells[descriptionAt] ?? '').trim()
    if (through !== null) {
      const statusWord = statusAt === null ? '' : (row.cells[statusAt] ?? '').trim()
      if (!through.includes(statusWord.toLowerCase())) {
        neither.push({
          line: row.line,
          date: readDate(rawDate) ?? '',
          description,
          word: statusWord,
          why: 'status',
        })
        continue
      }
    }
    let directionSign: 1 | -1 = 1
    if (layout.kind === 'direction') {
      const rawWord = directionAt === null ? '' : (row.cells[directionAt] ?? '')
      const word = rawWord.trim()
      const lowered = word.toLowerCase()
      if (outWord !== null && lowered === outWord) directionSign = -1
      else if (inWord !== null && lowered === inWord) directionSign = 1
      else {
        neither.push({
          line: row.line,
          date: readDate(rawDate) ?? '',
          description,
          word,
          why: 'direction',
        })
        continue
      }
    }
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
      cents = Math.abs(written) * directionSign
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
      description,
      currency,
    })
  }
  return lines.length > 0 ? { ok: false, lines } : { ok: true, rows, neither }
}

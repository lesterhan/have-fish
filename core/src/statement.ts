// Reading a statement's rows through a column mapping: dates, exact amounts, the currency held,
// and what a row paid in another currency and the fee beside it.

import { isCalendarDate } from './calendar-date'
import type { CsvTable } from './csv'
import { fitsCurrency, isValidCurrency } from './currencies'
import { format, parseExact } from './money'

/** Signed as written, a card's way (above zero money out), or by a word in a column of its own. */
export type AmountLayout =
  | { kind: 'signed'; column: string }
  | { kind: 'liability'; column: string }
  | { kind: 'direction'; column: string; direction: string; outWord: string; inWord: string | null }

/** A status column, and the words in it that mean a payment went through. */
export type StatusWords = { column: string; through: string[] }

/** Whether a fee is on top of the amount or part of it. */
export type FeeOn = 'top' | 'part'

export type Mapping = {
  date: string
  amount: AmountLayout
  description: string
  currency: string | null
  /** Left out: every row is read. Else a row whose status isn't in through is left out. */
  status?: StatusWords
  /** The columns of what a row paid in another currency and its code; its amount is the cost. */
  paid?: { amount: string; currency: string }
  /** The fee's column and code (null: the account's), and on top of the amount or part of it. */
  fee?: { amount: string; currency: string | null; on: FeeOn }
}

export type StatementRow = {
  line: number
  date: string
  amount: string
  description: string
  currency: string
  /** What it paid in another currency, above zero; its amount is then what that cost. */
  paid?: { amount: string; currency: string }
  /** A fee in the account's currency, above zero; amount stays as read, for the id. */
  fee?: { amount: string; on: FeeOn }
}

export type LineProblem = {
  line: number
  why: 'date' | 'amount' | 'fits' | 'currency' | 'fee'
  text: string
  /** The currency a fits amount has no cents in, when it isn't the account's. */
  currency?: string
}

/** Left out by its word or its fee's currency: shown, never written; its day '' if unreadable. */
export type NeitherRow = {
  line: number
  date: string
  description: string
  word: string
  why: 'direction' | 'status' | 'fee'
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
  const status =
    mapping.status === undefined
      ? null
      : {
          at: columnOf(mapping.status.column),
          through: mapping.status.through.map((word) => word.toLowerCase()),
        }
  const paidAt =
    mapping.paid === undefined
      ? null
      : { amount: columnOf(mapping.paid.amount), code: columnOf(mapping.paid.currency) }
  const feeAt =
    mapping.fee === undefined
      ? null
      : {
          amount: columnOf(mapping.fee.amount),
          code: mapping.fee.currency === null ? null : columnOf(mapping.fee.currency),
          on: mapping.fee.on,
        }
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
    const leaveOut = (word: string, why: NeitherRow['why']): void => {
      neither.push({ line: row.line, date: readDate(rawDate) ?? '', description, word, why })
    }
    if (status !== null) {
      const word = (row.cells[status.at] ?? '').trim()
      if (!status.through.includes(word.toLowerCase())) {
        leaveOut(word, 'status')
        continue
      }
    }
    let sign: 1 | -1
    if (layout.kind === 'direction') {
      const rawWord = directionAt === null ? '' : (row.cells[directionAt] ?? '')
      const word = rawWord.trim()
      const lowered = word.toLowerCase()
      if (outWord !== null && lowered === outWord) sign = -1
      else if (inWord !== null && lowered === inWord) sign = 1
      else {
        leaveOut(word, 'direction')
        continue
      }
    } else {
      sign = signOf(layout)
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
    const cents = (layout.kind === 'direction' ? Math.abs(written) : written) * sign
    const rawCurrency = currencyAt === null ? '' : (row.cells[currencyAt] ?? '')
    const trimmed = rawCurrency.trim()
    const currency = trimmed === '' ? held : trimmed.toUpperCase()
    if (currency === held && !fitsCurrency(written, held)) {
      lines.push({ line: row.line, why: 'fits', text: rawAmount })
      continue
    }
    let paid: StatementRow['paid']
    if (paidAt !== null && currency === held && cents < 0) {
      const rawCode = row.cells[paidAt.code] ?? ''
      const code = rawCode.trim().toUpperCase()
      if (code !== '' && code !== held) {
        if (!isValidCurrency(code)) {
          lines.push({ line: row.line, why: 'currency', text: rawCode })
          continue
        }
        const rawPaid = row.cells[paidAt.amount] ?? ''
        const writtenPaid = parseExact(rawPaid.trim())
        if (writtenPaid === null || writtenPaid === 0) {
          lines.push({ line: row.line, why: 'amount', text: rawPaid })
          continue
        }
        const value = Math.abs(writtenPaid)
        if (!fitsCurrency(value, code)) {
          lines.push({ line: row.line, why: 'fits', text: rawPaid, currency: code })
          continue
        }
        paid = { amount: format(value), currency: code }
      }
    }
    let fee: StatementRow['fee']
    if (feeAt !== null && currency === held && cents < 0) {
      const rawFee = row.cells[feeAt.amount] ?? ''
      const trimmedFee = rawFee.trim()
      if (trimmedFee !== '') {
        const writtenFee = parseExact(trimmedFee)
        if (writtenFee === null) {
          lines.push({ line: row.line, why: 'amount', text: rawFee })
          continue
        }
        if (writtenFee !== 0) {
          if (feeAt.code !== null) {
            const rawCode = row.cells[feeAt.code] ?? ''
            const code = rawCode.trim().toUpperCase()
            if (code !== '' && code !== held) {
              if (!isValidCurrency(code)) {
                lines.push({ line: row.line, why: 'currency', text: rawCode })
                continue
              }
              leaveOut(code, 'fee')
              continue
            }
          }
          const value = Math.abs(writtenFee)
          if (!fitsCurrency(value, held)) {
            lines.push({ line: row.line, why: 'fits', text: rawFee })
            continue
          }
          if (feeAt.on === 'part' && value >= -cents) {
            lines.push({ line: row.line, why: 'fee', text: rawFee })
            continue
          }
          fee = { amount: format(value), on: feeAt.on }
        }
      }
    }
    rows.push({
      line: row.line,
      date,
      amount: format(cents),
      description,
      currency,
      ...(paid === undefined ? {} : { paid }),
      ...(fee === undefined ? {} : { fee }),
    })
  }
  return lines.length > 0 ? { ok: false, lines } : { ok: true, rows, neither }
}

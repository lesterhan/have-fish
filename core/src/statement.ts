// Reading a statement's rows through a column mapping: dates, exact amounts, the currency held,
// what a row paid in another currency and the fee beside it, and a move into another account of
// mine.

import { isCalendarDate } from './calendar-date'
import type { CsvTable } from './csv'
import { fitsCurrency } from './currencies'
import { format, parseExact } from './money'
import { readFee, readPaid } from './paid'

/** Signed as written, a card's way (above zero money out), or by a word in a column of its own. */
export type AmountLayout =
  | { kind: 'signed'; column: string }
  | { kind: 'liability'; column: string }
  | {
      kind: 'direction'
      column: string
      direction: string
      outWord: string
      inWord: string | null
      /** The word for a move into another account of mine. */
      move?: { word: string }
    }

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
  /** A move into another account of mine: what reached it, above zero; amount is what left. */
  move?: { amount: string; currency: string }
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

/**
 * A row not written, shown in its place, its day '' if unreadable: left out by its status or word,
 * as a move of no money, or as a move into a currency it may not reach; or, what stopsImport names,
 * holding a fee in another currency, money in that arrived in another, or a move of no money with a
 * fee. word is the status or in-or-out word as written for 'status', 'direction', 'zero' and
 * 'zeroFee'; the fee's code for 'fee'; the code the move reached for 'move'; the code it arrived in
 * for 'arrived'.
 */
export type NeitherRow = {
  line: number
  /** The line its row ends on, only when the row spans lines: the stop line names each line. */
  last?: number
  date: string
  description: string
  word: string
  why: 'direction' | 'status' | 'fee' | 'move' | 'arrived' | 'zero' | 'zeroFee'
}

/** A left-out row whose money can't be written nor left out unseen: it stops the import. */
export function stopsImport(row: Pick<NeitherRow, 'why'>): boolean {
  return row.why === 'fee' || row.why === 'arrived' || row.why === 'zeroFee'
}

/** Each row that stops the import as its lines, rows and lines highest first, to cut as read. */
export function rowsToCut(neither: readonly NeitherRow[]): number[][] {
  return neither
    .filter(stopsImport)
    .sort((a, b) => b.line - a.line)
    .map((row) => {
      const lines: number[] = []
      for (let line = row.last ?? row.line; line >= row.line; line--) lines.push(line)
      return lines
    })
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

function moveOf(
  word: string,
  reach: readonly string[] | undefined,
): { word: string; reach: readonly string[] } {
  if (reach === undefined) throw new RangeError('a move needs the currencies it may reach')
  return { word: word.toLowerCase(), reach }
}

/** A cell some exports fill with dashes when it holds nothing: money in reads it as blank. */
const DASHES = /^[-–—\s]+$/

/** The rows read through the mapping; a move is read only into a currency of reach. */
export function readStatement(
  table: CsvTable,
  mapping: Mapping,
  held: string,
  reach?: readonly string[],
): StatementRead {
  const layout = mapping.amount
  const moving =
    layout.kind === 'direction' && layout.move !== undefined
      ? moveOf(layout.move.word, reach)
      : null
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
      neither.push({
        line: row.line,
        ...(row.last === undefined ? {} : { last: row.last }),
        date: readDate(rawDate) ?? '',
        description,
        word,
        why,
      })
    }
    if (status !== null) {
      const word = (row.cells[status.at] ?? '').trim()
      if (!status.through.includes(word.toLowerCase())) {
        leaveOut(word, 'status')
        continue
      }
    }
    let sign: 1 | -1
    let rowMove: typeof moving = null
    let word = ''
    if (layout.kind === 'direction') {
      const rawWord = directionAt === null ? '' : (row.cells[directionAt] ?? '')
      word = rawWord.trim()
      const lowered = word.toLowerCase()
      if (outWord !== null && lowered === outWord) sign = -1
      else if (inWord !== null && lowered === inWord) sign = 1
      else if (moving !== null && lowered === moving.word) {
        sign = -1
        rowMove = moving
      } else {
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
    if (rowMove === null && paidAt !== null && cents > 0) {
      const arrived = (row.cells[paidAt.code] ?? '').trim().toUpperCase()
      if (arrived !== '' && !DASHES.test(arrived) && arrived !== currency) {
        leaveOut(arrived, 'arrived')
        continue
      }
    }
    let paid: StatementRow['paid']
    let move: StatementRow['move']
    if (rowMove !== null && currency === held) {
      if (cents === 0) {
        const read = readPaid(row, paidAt, held)
        if (read.kind !== 'none') {
          lines.push({ line: row.line, why: 'amount', text: rawAmount })
          continue
        }
        if (feeAt !== null) {
          const rawFee = row.cells[feeAt.amount] ?? ''
          const trimmedFee = rawFee.trim()
          if (trimmedFee !== '') {
            const writtenFee = parseExact(trimmedFee)
            if (writtenFee === null) {
              lines.push({ line: row.line, why: 'amount', text: rawFee })
              continue
            }
            if (writtenFee !== 0) {
              leaveOut(word, 'zeroFee')
              continue
            }
          }
        }
        leaveOut(word, 'zero')
        continue
      }
      const read = readPaid(row, paidAt, held)
      if (read.kind === 'problem') {
        lines.push(read.problem)
        continue
      }
      const reached =
        read.kind === 'paid' ? read.paid : { amount: format(Math.abs(cents)), currency: held }
      if (!rowMove.reach.includes(reached.currency)) {
        leaveOut(reached.currency, 'move')
        continue
      }
      move = reached
    } else if (paidAt !== null && currency === held && cents < 0) {
      const read = readPaid(row, paidAt, held)
      if (read.kind === 'problem') {
        lines.push(read.problem)
        continue
      }
      if (read.kind === 'paid') paid = read.paid
    }
    let fee: StatementRow['fee']
    if (feeAt !== null && currency === held && cents < 0) {
      const read = readFee(row, feeAt, held, cents)
      if (read.kind === 'problem') {
        lines.push(read.problem)
        continue
      }
      if (read.kind === 'leaveOut') {
        leaveOut(read.word, 'fee')
        continue
      }
      if (read.kind === 'fee') {
        fee = read.fee
        if (fee.on === 'part' && move !== undefined && move.currency === held) {
          move = { ...move, amount: format(Math.abs(cents) - read.cents) }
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
      ...(move === undefined ? {} : { move }),
      ...(fee === undefined ? {} : { fee }),
    })
  }
  return lines.length > 0 ? { ok: false, lines } : { ok: true, rows, neither }
}

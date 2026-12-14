// The rates behind a figure of Reports: what it guessed and what it used, by day and currency.

import { type ComparedLine, isIn } from '@have-fish/core/spending'
import type { Guess, InputOf, ReportedSpend, Used } from '../../shared/commands'
import { sure } from '../ledger/amounts'

/** A figure's place: its row by key (null for the total) and the week it sums. */
export type FigureAt = { key: string | null; week: 'shown' | 'before' | 'both' }

/** A guessed day's name among the popover's lines: its day and currency. */
export const guessKey = (guess: Pick<Guess, 'date' | 'currency'>): string =>
  `${guess.date}-${guess.currency}`

/** The order the popover reads its lines in: by day, then by currency within the day. */
const byDay = (a: Pick<Guess, 'date' | 'currency'>, b: Pick<Guess, 'date' | 'currency'>): number =>
  a.date.localeCompare(b.date) || a.currency.localeCompare(b.currency)

/** The guessed spends' guesses behind `line` (every spend's for null), by day then currency. */
function guessesIn(
  spent: readonly ReportedSpend[],
  line: Pick<ComparedLine, 'holds' | 'category'> | null,
): Guess[] {
  const guesses: Guess[] = []
  for (const s of spent) {
    if (s.guess === undefined || (line !== null && !isIn(s, line))) continue
    guesses.push(s.guess)
  }
  guesses.sort(byDay)
  return guesses
}

/**
 * The guessed lines behind `line` (every spend's for null), a day and currency once each, by day
 * then currency.
 */
export function guessesBehind(
  spent: readonly ReportedSpend[],
  line: Pick<ComparedLine, 'holds' | 'category'> | null,
): Guess[] {
  const lines = new Map<string, Guess>()
  for (const guess of guessesIn(spent, line)) {
    const key = guessKey(guess)
    if (!lines.has(key)) lines.set(key, guess)
  }
  return [...lines.values()]
}

/** A guessed figure's popover: its lines, and every guessed day and currency behind them. */
export type Fixing = { lines: Guess[]; days: AskedDay[] }

/** One day and currency a fetch asks for. */
export type AskedDay = InputOf<'rate.fetch'>['days'][number]

/** The keys of every guessed day and currency behind `spent`, each once. */
export const guessedKeysOf = (spent: readonly ReportedSpend[]): Set<string> =>
  new Set(guessesIn(spent, null).map(guessKey))

/** A sure rate's line in the popover that lists the rates a figure used. */
export type UsedLine = Used & { mark: 'cost' | 'mine' | 'estimate' }

/** The line of `key` among `lines`, or null when none is. */
export const lineOf = <T extends Pick<Guess, 'date' | 'currency'>>(
  lines: readonly T[],
  key: string,
): T | null => lines.find((line) => guessKey(line) === key) ?? null

/** The row the figure sums (null for the total) and the spends of the week or weeks behind it. */
function spentAt(
  at: FigureAt,
  shown: readonly ReportedSpend[],
  before: readonly ReportedSpend[],
  rows: readonly Pick<ComparedLine, 'key' | 'holds' | 'category'>[],
): {
  row: Pick<ComparedLine, 'key' | 'holds' | 'category'> | null
  spent: readonly ReportedSpend[]
} {
  const row = at.key === null ? null : (rows.find((r) => r.key === at.key) ?? null)
  const spent = at.week === 'before' ? before : at.week === 'both' ? [...shown, ...before] : shown
  return { row, spent }
}

/** The lines behind a guessed figure, and every day and currency it guessed, each once. */
export function fixingFor(
  at: FigureAt,
  shown: readonly ReportedSpend[],
  before: readonly ReportedSpend[],
  rows: readonly Pick<ComparedLine, 'key' | 'holds' | 'category'>[],
): Fixing {
  const { row, spent } = spentAt(at, shown, before, rows)
  const days = new Map<string, AskedDay>()
  for (const guess of guessesIn(spent, row)) {
    const one = { date: guess.date, currency: guess.currency }
    if (!days.has(guessKey(one))) days.set(guessKey(one), one)
  }
  return { lines: guessesBehind(spent, row), days: [...days.values()] }
}

/**
 * The sure rates behind a figure, a day and currency once, in the order guessesIn sorts: each
 * with the mark of the spend that used it.
 */
export function usedFor(
  at: FigureAt,
  shown: readonly ReportedSpend[],
  before: readonly ReportedSpend[],
  rows: readonly Pick<ComparedLine, 'key' | 'holds' | 'category'>[],
): UsedLine[] {
  const { row, spent } = spentAt(at, shown, before, rows)
  const lines = new Map<string, UsedLine>()
  for (const s of spent) {
    if (s.used === undefined || !sure(s.mark) || (row !== null && !isIn(s, row))) continue
    const key = guessKey(s.used)
    if (!lines.has(key)) lines.set(key, { ...s.used, mark: s.mark })
  }
  return [...lines.values()].sort(byDay)
}

/** A figure's popover: its guessed lines and the sure rates beside them, or a sure one's rates. */
export type FigureRates =
  | ({ kind: 'fix'; used: UsedLine[] } & Fixing)
  | { kind: 'used'; lines: UsedLine[] }

/**
 * The popover a figure opens: its guesses and sure rates while it looks guessed, else the rates
 * it used.
 */
export function ratesFor(
  at: FigureAt,
  shown: readonly ReportedSpend[],
  before: readonly ReportedSpend[],
  rows: readonly Pick<ComparedLine, 'key' | 'holds' | 'category'>[],
): FigureRates {
  const fixing = fixingFor(at, shown, before, rows)
  if (fixing.lines.length > 0) {
    return { kind: 'fix', ...fixing, used: usedFor(at, shown, before, rows) }
  }
  return { kind: 'used', lines: usedFor(at, shown, before, rows) }
}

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

/** A guessed figure's popover: its lines, a day and currency once each. */
export type Fixing = { lines: Guess[] }

/** One day and currency a fetch asks for. */
export type AskedDay = InputOf<'rate.fetch'>['days'][number]

/** Each guessed day and currency behind `spent`, by its key to its guess. */
export const guessesOf = (spent: readonly ReportedSpend[]): Map<string, Guess> =>
  new Map(guessesIn(spent, null).map((guess) => [guessKey(guess), guess]))

/** The lines as they opened, but a fixed currency's others as the week now guesses them. */
export function readAgain(opened: readonly Guess[], guessed: ReadonlyMap<string, Guess>): Guess[] {
  const fixed = new Set(
    opened.filter((line) => !guessed.has(guessKey(line))).map((line) => line.currency),
  )
  return opened.map((line) => {
    const now = guessed.get(guessKey(line))
    return fixed.has(line.currency) && now !== undefined ? now : line
  })
}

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

/** The lines behind a guessed figure, a day and currency once each. */
export function fixingFor(
  at: FigureAt,
  shown: readonly ReportedSpend[],
  before: readonly ReportedSpend[],
  rows: readonly Pick<ComparedLine, 'key' | 'holds' | 'category'>[],
): Fixing {
  const { row, spent } = spentAt(at, shown, before, rows)
  return { lines: guessesBehind(spent, row) }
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

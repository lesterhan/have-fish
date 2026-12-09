// The Reports place's rules: the week it shows, how each row reads, the tree it draws, and the
// spends beside it.

import { addDays, weekOf } from '@have-fish/core/calendar-date'
import { cents, format } from '@have-fish/core/money'
import { type Mark, weaker } from '@have-fish/core/rate-for'
import {
  type ComparedLine,
  comparedAt,
  isIn,
  netOf,
  type Spent,
  type Uncounted,
} from '@have-fish/core/spending'
import { copy } from '../../../copy'
import type {
  Fetched,
  Guess,
  InputOf,
  ListedTransaction,
  Missed,
  Money,
  ReportedSpend,
  Used,
  Values,
  Wire,
} from '../../../shared/commands'
import { day, money } from '../../format'
import { type HomeFigure, sure } from '../../ledger/amounts'
import type { Ask } from '../../ledger/query'
import type { TreeSpot } from '../../parts/listbox'

export type Week = { start: string; end: string }

/** The week `today` is in. */
export const thisWeek = (today: string): Week => weekOf(today)

/** The week `by` weeks after `week`; before it, when negative. */
export const weekAfter = (week: Week, by: number): Week => weekOf(addDays(week.start, by * 7))

/** What the report sums, in cents, with each spend's rate's mark and what it couldn't count. */
export const spentOf = (report: Values['report.spending']): Spent[] =>
  report.spent.map((s) => ({
    id: s.id,
    category: s.category,
    cents: cents(s.amount),
    mark: s.mark,
    ...(s.uncounted === undefined
      ? {}
      : { uncounted: { currency: s.uncounted.currency, cents: cents(s.uncounted.amount) } }),
  }))

/** How a line names itself. */
export function lineLabel(line: Pick<ComparedLine, 'holds' | 'label'>): string {
  if (line.holds === 'unsorted') return copy.reports.tree.unsorted
  if (line.holds === 'own') return copy.reports.tree.own(line.label)
  return line.label
}

/** A report's sum, for `Money`. */
export const moneyOf = (cents: number, currency: string): Money => ({
  amount: format(cents),
  currency,
})

/** Each spend's figure in the home currency: its parts summed, the weakest of their marks. */
export function homeFiguresOf(spent: readonly Spent[], currency: string): Map<string, HomeFigure> {
  const parts = new Map<string, Pick<Spent, 'cents' | 'mark'>>()
  for (const part of spent) {
    const at = parts.get(part.id)
    parts.set(part.id, {
      cents: (at?.cents ?? 0) + part.cents,
      mark: at === undefined ? part.mark : weaker(at.mark, part.mark),
    })
  }
  return new Map(
    [...parts].map(([id, part]) => [id, { money: moneyOf(part.cents, currency), mark: part.mark }]),
  )
}

/** How a week's figure reads: what it counted, then each currency it couldn't, by code. */
export type Figure = {
  counted: Money | null
  uncounted: { money: Money; sign: 'plus' | 'minus' | null }[]
}

/**
 * A figure from its sum and what it couldn't count: no `0.00` when nothing was counted. With no
 * home nothing is, and a figure with nothing left uncounted either is null: the dash says it.
 */
export function figureOf(
  cents: number,
  uncounted: readonly Uncounted[],
  currency: string | null,
): Figure | null {
  if (currency === null && uncounted.length === 0) return null
  const counted =
    currency === null || (cents === 0 && uncounted.length > 0) ? null : moneyOf(cents, currency)
  return {
    counted,
    uncounted: uncounted.map((one, i) => {
      // The first said alone keeps its own minus; any after a sign is said without one.
      const alone = counted === null && i === 0
      return {
        money: moneyOf(alone ? one.cents : Math.abs(one.cents), one.currency),
        sign: alone ? null : one.cents < 0 ? 'minus' : 'plus',
      }
    }),
  }
}

/** A week's sum as the header says it, on one line: `36.20 + 1,500 JPY`. */
export function sumText(
  cents: number,
  uncounted: readonly Uncounted[],
  currency: string | null,
): string {
  const figure = figureOf(cents, uncounted, currency)
  if (figure === null) return copy.reports.tree.dash
  const { counted, uncounted: lines } = figure
  const parts = lines.map(({ money: one, sign }) => {
    const said = money(one.amount, one.currency, { home: currency })
    return sign === null ? said : [copy.reports.tree[sign], said].join(' ')
  })
  return [...(counted === null ? [] : [format(cents)]), ...parts].join(' ')
}

/** The change's mark: the weaker of its two weeks', or the one week's that has one. */
export const changeMarkOf = (mark: Mark | null, beforeMark: Mark | null): Mark | null =>
  mark === null ? beforeMark : beforeMark === null ? mark : weaker(mark, beforeMark)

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

/** A line a call filled: the rate it wrote, its note under the field, and its card's mark. */
export type Fill = { rate: string; note: string; mark: 'mine' | 'estimate' }

/** The lines a call filled, by key. */
export type Fills = Readonly<Record<string, Fill>>

/** What a line's save came to: on its way, saved, refused and why, or filled by a call. */
export type LineOutcome = 'sending' | 'saved' | { refused: string } | Fill

/** Whether an outcome is a call's fill. */
const isFill = (one: LineOutcome | undefined): one is Fill =>
  typeof one === 'object' && 'rate' in one

/** A line's refusal, if it was refused; null while it waits, once saved or filled, or untried. */
export const refusalOf = (one: LineOutcome | undefined): string | null =>
  typeof one === 'object' && 'refused' in one ? one.refused : null

/** The keys of the lines saved here, typed or filled, from each line's outcome. */
export const savedKeysOf = (outcomes: Readonly<Record<string, LineOutcome>>): Set<string> =>
  new Set(Object.keys(outcomes).filter((key) => outcomes[key] === 'saved' || isFill(outcomes[key])))

/** The note under a saved line: Saved ✓, or how a call filled it; null for any other line. */
export function noteOf(one: LineOutcome | undefined): string | null {
  if (one === 'saved') return copy.reports.guesses.saved
  return isFill(one) ? one.note : null
}

/** The rate a call filled a line with, or null where none did. */
export const filledRate = (one: LineOutcome | undefined): string | null =>
  isFill(one) ? one.rate : null

/** lineSaves' state, as `followGuessed` reads it: what each line came to, and what to give back. */
export type LinesNow = {
  outcomes: Readonly<Record<string, LineOutcome>>
  kept: Readonly<Record<string, Fill>>
  rates: Readonly<Record<string, string>>
}

/** The lines after an undo or redo, and the keys an undo took back, in outcomes' order. */
export type Followed = {
  outcomes: Record<string, LineOutcome>
  kept: Record<string, Fill>
  reset: string[]
}

/**
 * A line saved or filled here that the week guesses again is undone, and kept as it showed; a
 * kept line the week guesses no longer is redone; one typed again is not. A line on its way or
 * refused stays.
 */
export function followGuessed(now: LinesNow, guessed: ReadonlySet<string>): Followed {
  const outcomes: Record<string, LineOutcome> = {}
  const kept: Record<string, Fill> = {}
  const reset: string[] = []
  for (const [key, one] of Object.entries(now.outcomes)) {
    if (!guessed.has(key) || one === 'sending' || refusalOf(one) !== null) {
      outcomes[key] = one
      continue
    }
    reset.push(key)
    kept[key] = isFill(one)
      ? one
      : { rate: now.rates[key] ?? '', note: copy.reports.guesses.saved, mark: 'mine' }
  }
  for (const [key, one] of Object.entries(now.kept)) {
    if (outcomes[key] !== undefined || kept[key] !== undefined) continue
    if (guessed.has(key)) kept[key] = one
    else outcomes[key] = one
  }
  return { outcomes, kept, reset }
}

/** The note under a fetched line: Fetched ✓, or the day its rate is of; Use it's says saved. */
function fetchedNote(one: Fetched, how: 'fetch' | 'use', today: string): string {
  const words = copy.reports.guesses
  const of = day(one.published, today)
  if (how === 'use') return words.savedFrom(of)
  return one.published === one.date ? words.fetched : words.fetchedOf(of)
}

/** The lines a fetch or Use it filled, by key: each rate as it came, and its note. */
export function fetchedFills(
  rates: readonly Fetched[],
  how: 'fetch' | 'use',
  today: string,
): Fills {
  return Object.fromEntries(
    rates.map((one) => [
      guessKey(one),
      { rate: one.rate, note: fetchedNote(one, how, today), mark: 'estimate' },
    ]),
  )
}

/** The borrowed lines Use nearest filled, by key: each at the rate it used, saved from its day. */
export function nearestFills(lines: readonly Guess[], today: string): Fills {
  const { savedFrom } = copy.reports.guesses
  return Object.fromEntries(
    lines.flatMap((line) =>
      line.from === null
        ? []
        : [
            [
              guessKey(line),
              { rate: line.from.rate, note: savedFrom(day(line.from.date, today)), mark: 'mine' },
            ],
          ],
    ),
  )
}

/** The lines not saved here: what a fetch or Use nearest may still fill. */
export const unsavedLines = (lines: readonly Guess[], saved: ReadonlySet<string>): Guess[] =>
  lines.filter((line) => !saved.has(guessKey(line)))

/** The missed day of one line, from what a fetch left: none before one has answered. */
export function missedOn(line: Guess, left: readonly Missed[] | null): Missed[] {
  const key = guessKey(line)
  return (left ?? []).filter((one) => guessKey(one) === key)
}

/** The line of `key` among `lines`, or null when none is. */
export const lineOf = (lines: readonly Guess[], key: string): Guess | null =>
  lines.find((line) => guessKey(line) === key) ?? null

/** The days a try again asks: every guessed day at first, then only what missed. */
export function daysToAsk(left: readonly Missed[] | null, days: readonly AskedDay[]): AskedDay[] {
  return left === null ? [...days] : left.map((one) => ({ date: one.date, currency: one.currency }))
}

/** What a fetch asks: daysToAsk's days, less each line saved here. */
export function fetchDays(
  left: readonly Missed[] | null,
  days: readonly AskedDay[],
  saved: ReadonlySet<string>,
): AskedDay[] {
  return daysToAsk(left, days).filter((one) => !saved.has(guessKey(one)))
}

/** The line the cursor goes to after key saved: the next not saved, from the first again. */
export function nextAsking(
  shown: readonly Guess[],
  saved: ReadonlySet<string>,
  key: string,
): string | null {
  const at = shown.findIndex((line) => guessKey(line) === key)
  if (at < 0) return null
  const after = [...shown.slice(at + 1), ...shown.slice(0, at)]
  const next = after.find((line) => !saved.has(guessKey(line)))
  return next === undefined ? null : guessKey(next)
}

/** Whether every shown line is saved, so the foot is Done. */
export const allSaved = (shown: readonly Guess[], saved: ReadonlySet<string>): boolean =>
  shown.length > 0 && shown.every((line) => saved.has(guessKey(line)))

/** A line's rate as I typed it, as rate.write takes it. */
export function rateOf(line: Guess, rate: string): InputOf<'rate.write'> {
  return { date: line.date, currency: line.currency, rate }
}

/** What Use it leaves: every missed day it didn't write, then what its answer missed. */
export function leftAfterOffer(
  left: readonly Missed[],
  offered: readonly AskedDay[],
  missed: readonly Missed[],
): Missed[] {
  const done = new Set(offered.map(guessKey))
  return [...left.filter((one) => !done.has(guessKey(one))), ...missed]
}

/** Whether the missed days' words are an offer to act on rather than a refusal: no code, an offer. */
export const offering = (missed: readonly Missed[]): boolean =>
  missed.every((one) => one.why === 'none') && missed.some((one) => one.offer !== null)

/** The missed days with an older rate, each once: what a line's Use it fetches. */
export const offerOf = (missed: readonly Missed[]): AskedDay[] =>
  missed.flatMap((one) => (one.offer === null ? [] : [{ date: one.date, currency: one.currency }]))

/** The row the figure sums (null for the total) and the spends of the week or weeks behind it. */
function spentAt(
  at: FigureAt,
  shown: readonly ReportedSpend[],
  before: readonly ReportedSpend[],
  rows: readonly Pick<TreeRow, 'key' | 'holds' | 'category'>[],
): {
  row: Pick<TreeRow, 'key' | 'holds' | 'category'> | null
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
  rows: readonly Pick<TreeRow, 'key' | 'holds' | 'category'>[],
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
  rows: readonly Pick<TreeRow, 'key' | 'holds' | 'category'>[],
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

/** How a card's rate stands: none, borrowed, or one of the sure marks. */
export type CardMark = 'missing' | 'borrowed' | UsedLine['mark']

/** One card of the popover: a day and currency, its mark, and its rate, null when missing. */
export type RateCard = {
  key: string
  date: string
  currency: string
  mark: CardMark
  rate: string | null
}

/** What a card was last fixed as here: its mark and its rate. */
export type Fixed = Pick<RateCard, 'mark' | 'rate'>

/** What a line's outcome fixes its card as: mine at the rate typed, a fill's own, else null. */
export function fixedAs(one: LineOutcome | undefined, typed: string | undefined): Fixed | null {
  if (one === 'saved') return { mark: 'mine', rate: typed ?? null }
  return isFill(one) ? { mark: one.mark, rate: one.rate } : null
}

/** The popover's cards: each guessed line as fixed here, then each sure rate, in order. */
export function cardsOf(
  lines: readonly Guess[],
  used: readonly UsedLine[],
  now: Pick<LinesNow, 'outcomes' | 'rates'> & { fixed: Readonly<Record<string, Fixed>> },
  guessed: ReadonlySet<string>,
): RateCard[] {
  const lineCards = lines.map((line): RateCard => {
    const key = guessKey(line)
    const at = { key, date: line.date, currency: line.currency }
    const fixed =
      fixedAs(now.outcomes[key], now.rates[key]) ??
      (guessed.has(key) ? null : (now.fixed[key] ?? null))
    if (fixed !== null) return { ...at, ...fixed }
    if (line.from === null) return { ...at, mark: 'missing', rate: null }
    return { ...at, mark: 'borrowed', rate: line.from.rate }
  })
  return [...lineCards, ...used.map((line) => ({ ...line, key: guessKey(line) }))]
}

/**
 * The popover a figure opens: its guesses and sure rates while it looks guessed, else the rates
 * it used.
 */
export function ratesFor(
  at: FigureAt,
  shown: readonly ReportedSpend[],
  before: readonly ReportedSpend[],
  rows: readonly Pick<TreeRow, 'key' | 'holds' | 'category'>[],
): FigureRates {
  const fixing = fixingFor(at, shown, before, rows)
  if (fixing.lines.length > 0) {
    return { kind: 'fix', ...fixing, used: usedFor(at, shown, before, rows) }
  }
  return { kind: 'used', lines: usedFor(at, shown, before, rows) }
}

/** Where a sure rate came from, as the popovers word it. */
const whereFrom = (mark: UsedLine['mark'], currency: string): string =>
  mark === 'cost' ? copy.reports.used.cost(currency) : copy.reports.used[mark]

/** A sure rate's line as the popover words it: what one of it is in home, and its source. */
export function usedWords(
  line: UsedLine,
  home: string,
  today: string,
): { label: string; from: string } {
  const label = copy.reports.guesses.rate(line.currency, home, day(line.date, today))
  const from = whereFrom(line.mark, line.currency)
  return { label, from }
}

/** A card's icon, and what it says to a screen reader: missing, borrowed, or its source. */
export function cardWords(card: RateCard): { icon: string; says: string } {
  const icon = copy.reports.cards.icon[card.mark]
  const says =
    card.mark === 'missing'
      ? copy.reports.cards.missing
      : card.mark === 'borrowed'
        ? copy.reports.cards.borrowed
        : whereFrom(card.mark, card.currency)
  return { icon, says }
}

/** A guessed line's label, and what its field holds until a rate is typed. */
export function guessWords(
  guess: Guess,
  home: string,
  today: string,
): { label: string; hint: string } {
  const { date, currency, from, came } = guess
  const { rate, borrowed, missing } = copy.reports.guesses
  const words = came === true ? copy.reports.guesses.came : rate
  const label = words(currency, home, day(date, today))
  if (from === null) return { label, hint: missing(currency, home) }
  return { label, hint: borrowed(from.rate, day(from.date, today)) }
}

/** The rates the popover's borrowed lines used, as rate.writeAll takes them, in order. */
export function nearestOf(lines: readonly Guess[]): InputOf<'rate.writeAll'>['rates'] {
  return lines.flatMap((line) =>
    line.from === null ? [] : [{ date: line.date, currency: line.currency, rate: line.from.rate }],
  )
}

/**
 * A row of the tree: a line of a level, and where it sits in it. An open category's children
 * follow it, a level deeper.
 */
export type TreeRow = ComparedLine &
  TreeSpot & {
    /** Its parent row's key; null at the top. */
    parent: string | null
  }

/**
 * The tree's rows: the top level, and under each open category its own level. `opened` holds the
 * categories that are open.
 */
export function treeRows(
  shown: readonly Spent[],
  before: readonly Spent[],
  opened: ReadonlySet<string>,
): TreeRow[] {
  const rows: TreeRow[] = []
  const add = (level: string, depth: number, parent: string | null) => {
    const at = comparedAt(shown, before, level)
    at.lines.forEach((line, i) => {
      const row: TreeRow = {
        ...line,
        parent,
        level: depth,
        open: line.opens ? opened.has(line.category) : undefined,
        setsize: at.lines.length,
        posinset: i + 1,
      }
      rows.push(row)
      if (row.open === true) add(row.category, depth + 1, row.key)
    })
  }
  add('', 1, null)
  return rows
}

/** What a tree's key does: open or close a category, move to another row, or nothing. */
export type TreeMove = { toggle: string } | { active: string } | null

/**
 * Where `key` moves the tree from the row `active`: → opens a closed row or goes to its first
 * child, ← closes an open row or goes to its parent, Enter opens or closes.
 */
export function treeKey(rows: readonly TreeRow[], active: string | null, key: string): TreeMove {
  const at = rows.findIndex((r) => r.key === active)
  if (at < 0) return null
  const row = rows[at] as TreeRow
  if (key === 'Enter') return row.opens ? { toggle: row.category } : null
  if (key === 'ArrowRight') {
    if (!row.opens) return null
    if (row.open === false) return { toggle: row.category }
    const child = rows[at + 1]
    return child && child.parent === row.key ? { active: child.key } : null
  }
  if (key === 'ArrowLeft') {
    if (row.open === true) return { toggle: row.category }
    return row.parent === null ? null : { active: row.parent }
  }
  return null
}

/** A line's change: how much, and which way, never below zero. */
export type Change = { cents: number; way: 'more' | 'less' | 'same' }

/** This week less the week before, a dash counting as zero. */
export function changeOf(cents: number | null, before: number | null): Change {
  const [now, then] = [cents ?? 0, before ?? 0]
  const way = now > then ? 'more' : now < then ? 'less' : 'same'
  return { cents: Math.abs(now - then), way }
}

/** How a change reads: what moved counted, then each currency it couldn't, netted and signed. */
export type ChangeFigure = {
  counted: Change | null
  uncounted: { money: Money; sign: 'plus' | 'minus' }[]
}

/** A change and both weeks' uncounted: no `same` when only what it couldn't count moved. */
export function changeFigureOf(
  counted: Change,
  uncounted: readonly Uncounted[],
  beforeUncounted: readonly Uncounted[],
): ChangeFigure {
  const net = netOf(uncounted, beforeUncounted)
  return {
    counted: counted.cents === 0 && net.length > 0 ? null : counted,
    uncounted: net.map((one) => ({
      money: moneyOf(Math.abs(one.cents), one.currency),
      sign: one.cents < 0 ? 'minus' : 'plus',
    })),
  }
}

/** A tree's columns, in the order they read. */
export type TreeCell = 'name' | 'shown' | 'before' | 'change'

/** Below this width of tree, in CSS pixels, Last week goes: the tree runs out first. */
export const NARROW_TREE = 440

const TREE_WIDTHS: Record<TreeCell, string> = {
  name: 'minmax(0,1fr)',
  shown: '5em',
  before: '5em',
  change: '7em',
}

/** The cells a tree this wide shows, and their grid columns. */
export function treeColumnsOf(width: number): { cells: TreeCell[]; template: string } {
  const cells: TreeCell[] =
    width < NARROW_TREE ? ['name', 'shown', 'change'] : ['name', 'shown', 'before', 'change']
  return { cells, template: cells.map((cell) => TREE_WIDTHS[cell]).join(' ') }
}

/** The spends Reports asks main for: the week's, once each, whatever is selected. */
export function idsWanted(spent: readonly Spent[]): string[] {
  return [...new Set(spent.map((s) => s.id))]
}

/**
 * The spends beside the tree: behind the picked row, or, with none picked, every spend of the
 * week: in the list's order, newest first.
 */
export function spendsBehind(
  transactions: readonly ListedTransaction[],
  spent: readonly Spent[],
  picked: Pick<ComparedLine, 'holds' | 'category'> | undefined,
): ListedTransaction[] {
  const ids = new Set(spent.filter((s) => (picked ? isIn(s, picked) : true)).map((s) => s.id))
  return transactions.filter((t) => ids.has(t.id))
}

/** The week, the week before it, and the week's spends, from one load. */
export type WeekSpending = {
  report: Values['report.spending']
  earlier: Values['report.spending']
  spends: ListedTransaction[]
}

/** Reports' load: the week beside the week before, then its spends. The first failure wins. */
export async function weekSpending(
  ask: Ask<'report.spending' | 'transaction.get'>,
  week: Week,
): Promise<Wire<WeekSpending>> {
  const before = weekAfter(week, -1)
  const [report, earlier] = await Promise.all([
    ask('report.spending', { start: week.start, end: week.end }),
    ask('report.spending', { start: before.start, end: before.end }),
  ])
  if (!report.ok) return report
  if (!earlier.ok) return earlier
  const ids = idsWanted(spentOf(report.value))
  const spends: Wire<ListedTransaction[]> =
    ids.length === 0 ? { ok: true, value: [] } : await ask('transaction.get', { ids })
  if (!spends.ok) return spends
  return { ok: true, value: { report: report.value, earlier: earlier.value, spends: spends.value } }
}

/**
 * A runner that waits for `caughtUp` before its `then`, and runs it only while no later call was
 * made: a week's guesses, read once the report has caught up with every change.
 */
export function lastAfter(caughtUp: () => Promise<void>): (then: () => void) => Promise<void> {
  let latest = 0
  return async (then: () => void): Promise<void> => {
    const mine = ++latest
    await caughtUp()
    if (mine === latest) then()
  }
}

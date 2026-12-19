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
import type { ListedTransaction, Money, Values, Wire } from '../../../shared/commands'
import { present } from '../../../shared/present'
import { money } from '../../format'
import type { HomeFigure } from '../../ledger/amounts'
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
  const row = present(rows[at], 'rows[at]')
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
const NARROW_TREE = 440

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

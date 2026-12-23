// A ledger row's rules: which way its money went, the days it falls into, and their checks.

import type { ShapeName } from '@have-fish/core/shapes'
import type { DayNet, ListedCheck, ListedDay, ListedTransaction } from '../../shared/commands'
import { present } from '../../shared/present'
import type { Way } from '../format'

/** Income comes in; a transfer or an exchange moves between accounts of mine; the rest go out. */
export function wayOf(shape: ShapeName): Way {
  if (shape === 'income') return 'in'
  return shape === 'transfer' || shape === 'exchange' ? 'between' : 'out'
}

/** The shapes whose To main moves: an exchange keeps its To, and a start or an other has none. */
const REFILABLE: ReadonlySet<ShapeName> = new Set([
  'spend',
  'transfer',
  'income',
  'converted',
  'awaiting',
])

/** Whether R can refile a row of this shape. */
export const canRefile = (shape: ShapeName): boolean => REFILABLE.has(shape)

/**
 * Each run of rows on one day, in order: the days of a list the window holds whole, such as a
 * report's spends. The ledger's list asks main for its days instead.
 */
export function daysOf(rows: readonly Pick<ListedTransaction, 'date'>[]): ListedDay[] {
  const days: ListedDay[] = []
  for (const { date } of rows) {
    const last = days.at(-1)
    if (last?.date === date) last.count++
    else days.push({ date, count: 1 })
  }
  return days
}

/**
 * The index of the row whose band carries `date`: the first row of that day, or of the next
 * older day with rows; -1 when no listed day is `date`, or no day from it on has rows.
 */
export function rowOfDay(days: readonly ListedDay[], date: string): number {
  const at = days.findIndex((d) => d.date === date)
  if (at < 0) return -1
  let row = 0
  for (let i = 0; i < at; i++) row += present(days[i], 'days[i]').count
  return days.slice(at).some((d) => d.count > 0) ? row : -1
}

/** The checks a row shows: those on the bands it carries, else its own day's; newest first. */
export function checksOfRow(
  days: readonly ListedDay[],
  nets: ReadonlyMap<string, DayNet>,
  row: number,
): ListedCheck[] {
  if (row < 0) return []
  let at = -1
  let starts = false
  let seen = 0
  for (let i = 0; i < days.length; i++) {
    const day = present(days[i], 'days[i]')
    if (day.count === 0) continue
    if (row < seen + day.count) {
      at = i
      starts = row === seen
      break
    }
    seen += day.count
  }
  if (at === -1) return []
  let from = at
  if (starts) {
    while (from > 0 && present(days[from - 1], 'days[from - 1]').count === 0) from--
  }
  const checks: ListedCheck[] = []
  for (let i = from; i <= at; i++) {
    const day = present(days[i], 'days[i]')
    checks.push(...(nets.get(day.date)?.checks ?? []))
  }
  return checks
}

/** A ledger row's cells, in the order they read. */
export type Cell = 'from' | 'amount' | 'to' | 'description'

/**
 * Below this width of list, in CSS pixels, From goes. It's the list that runs out, not the window:
 * the list is half of it while a pane is beside it, and half again in Reports.
 */
export const NARROW_LIST = 520

// From, Amount, To and Description (DESIGN.md, "Layout").
const WIDTHS: Record<Cell, string> = {
  from: 'clamp(120px,20%,240px)',
  amount: '134px',
  to: 'minmax(0,1.3fr)',
  description: 'minmax(0,1fr)',
}

/** The cells a ledger row shows in a list this wide, and their grid columns. */
export function columnsOf(width: number): { cells: Cell[]; template: string } {
  const cells: Cell[] = ['from', 'amount', 'to', 'description']
  const shown = width < NARROW_LIST ? cells.slice(1) : cells
  return { cells: shown, template: shown.map((c) => WIDTHS[c]).join(' ') }
}

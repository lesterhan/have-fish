// A ledger row's rules: which way its money went, and the days a list held whole falls into.

import type { ShapeName } from '@have-fish/core/shapes'
import type { ListedDay, ListedTransaction } from '../../shared/commands'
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

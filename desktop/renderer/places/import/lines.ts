// How the preview draws a read line: its sides, its order among the rows, its words, and how
// many are drawn beside a step.

import { cents, neg } from '@have-fish/core/money'
import type { LineProblem, NeitherRow, StatementRow } from '@have-fish/core/statement'
import { copy } from '../../../copy'

/** The most lines drawn beside a setup step. */
export const BESIDE_LINES = 50

/** The first `limit` items and how many are left; all and 0 when limit is null. */
export function capped<T>(items: readonly T[], limit: number | null): { shown: T[]; more: number } {
  const shown = [...items]
  if (limit === null) return { shown, more: 0 }
  return { shown: shown.slice(0, limit), more: Math.max(0, shown.length - limit) }
}

export function problemWords(problem: LineProblem, held: string): string {
  switch (problem.why) {
    case 'date':
      return copy.imports.lines.date(problem.line, problem.text)
    case 'amount':
      return copy.imports.lines.amount(problem.line, problem.text)
    case 'fits':
      return copy.imports.lines.fits(problem.line, problem.text, problem.currency ?? held)
    case 'currency':
      return copy.imports.lines.currency(problem.line, problem.text)
    case 'fee':
      return copy.imports.lines.fee(problem.line, problem.text)
  }
}

export function inLineOrder(
  rows: readonly StatementRow[],
  neither: readonly NeitherRow[],
): (StatementRow | NeitherRow)[] {
  return [...rows, ...neither].sort((a, b) => a.line - b.line)
}

export function sides(amount: string): { out: string | null; in: string | null } {
  if (cents(amount) < 0) return { out: neg(amount), in: null }
  return { out: null, in: amount }
}

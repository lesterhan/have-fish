// How the preview draws a read line: its sides, its order among the rows, and its words.

import { cents, neg } from '@have-fish/core/money'
import type { LineProblem, NeitherRow, StatementRow } from '@have-fish/core/statement'
import { copy } from '../../../copy'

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

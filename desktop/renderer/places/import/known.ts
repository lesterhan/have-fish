// Which of a statement's rows the ledger holds already, as main answers it, and what the
// preview says of them.

import type { StatementRow } from '@have-fish/core/statement'
import { copy } from '../../../copy'
import type { Bridge, InputOf } from '../../../shared/commands'
import { type Query, query } from '../../ledger/query'

/** The lines main says the ledger holds, for the exact input that was asked. */
export type Known = {
  asked: InputOf<'import.known'>
  lines: ReadonlySet<number>
}

/** Main's answer for the statement the preview shows, keyed to the input it sent. */
export function knownQuery(
  bridge: Pick<Bridge, 'invoke' | 'onChanged'>,
): Query<InputOf<'import.known'>, Known> {
  return query(bridge, ['import.known'], async (ask, asked) => {
    const answer = await ask('import.known', asked)
    return answer.ok ? { ok: true, value: { asked, lines: new Set(answer.value.lines) } } : answer
  })
}

/** The lines to draw: the answer's own while its asked is the ask shown, else nothing yet. */
export function linesFor(
  answer: Known | null,
  asking: InputOf<'import.known'> | null,
): ReadonlySet<number> | null {
  return answer !== null && answer.asked === asking ? answer.lines : null
}

/** How many rows are known, and how many fresh rows are left, whatever their currency, and
 * each row left out that holds the import. */
export function countKnown(
  rows: readonly StatementRow[],
  lines: ReadonlySet<number>,
  holdingCount: number,
): { known: number; fresh: number } {
  let known = 0
  let fresh = 0
  for (const row of rows) {
    if (lines.has(row.line)) known += 1
    else fresh += 1
  }
  return { known, fresh: fresh + holdingCount }
}

/** Which of the preview's states the rows and main's answer make. */
export function stateOf(
  rows: readonly StatementRow[],
  lines: ReadonlySet<number> | null,
  holdingCount: number,
): { state: 'unanswered' | 'none-known' | 'some-known' | 'nothing-new'; known: number } {
  if (lines === null) return { state: 'unanswered', known: 0 }
  const { known, fresh } = countKnown(rows, lines, holdingCount)
  if (known === 0) return { state: 'none-known', known }
  if (fresh === 0) return { state: 'nothing-new', known }
  return { state: 'some-known', known }
}

/** The preview's summary line: plain until main answers, then counted; and the rows left out. */
export function summaryOf(
  file: string,
  rows: readonly StatementRow[],
  lines: ReadonlySet<number> | null,
  neither: number,
  holdingCount: number,
): string {
  const { state, known } = stateOf(rows, lines, holdingCount)
  const count = rows.length + holdingCount
  let summary: string
  if (state === 'unanswered' || state === 'none-known') {
    summary = copy.imports.preview.summary(file, count)
  } else if (state === 'nothing-new') {
    summary = copy.imports.preview.nothingNew(file, known)
  } else {
    summary = copy.imports.preview.someKnown(file, count, known)
  }
  const leftOut = neither - holdingCount
  return leftOut > 0 ? copy.imports.preview.withNeither(summary, leftOut) : summary
}

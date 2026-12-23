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
    return answer.ok ? { ok: true, value: { asked, lines: new Set(answer.value) } } : answer
  })
}

/** How many rows are known, and how many fresh rows are left in the account's currency. */
export function countKnown(
  rows: readonly StatementRow[],
  currency: string,
  lines: ReadonlySet<number>,
): { known: number; fresh: number } {
  let known = 0
  let fresh = 0
  for (const row of rows) {
    if (lines.has(row.line)) known += 1
    else if (row.currency === currency) fresh += 1
  }
  return { known, fresh }
}

/** The preview's summary line, from main's answer: plain until it comes, or counts them. */
export function summaryOf(
  file: string,
  rows: readonly StatementRow[],
  currency: string,
  lines: ReadonlySet<number> | null,
): string {
  if (lines === null) return copy.imports.preview.summary(file, rows.length)
  const { known, fresh } = countKnown(rows, currency, lines)
  if (known === 0) return copy.imports.preview.summary(file, rows.length)
  if (fresh === 0) return copy.imports.preview.nothingNew(file, known)
  return copy.imports.preview.someKnown(file, rows.length, known)
}

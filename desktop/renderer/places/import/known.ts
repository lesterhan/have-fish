// Which of a statement's rows the ledger holds already, as main answers it, and what the
// preview says of them; the transfers main lists for the others, and those the file should hold
// a row of, with whether the count of them keeps its room.

import type { StatementRow } from '@have-fish/core/statement'
import { copy } from '../../../copy'
import type { Bridge, ImportKnown, InputOf, WireFailure } from '../../../shared/commands'
import { type Query, query } from '../../ledger/query'
import { wordsFor } from '../../ledger/refusals'

/** Main's answer for the exact input that was asked: the lines the ledger holds and the
 * transfers each other row could be, and the transfers the file should hold a row of, or why it
 * refused. */
export type Known =
  | {
      asked: InputOf<'import.known'>
      lines: ReadonlySet<number>
      transfers: ImportKnown['transfers']
      due: ImportKnown['due']
    }
  | { asked: InputOf<'import.known'>; refused: WireFailure }

/** Main's answer or refusal for the statement the preview shows, keyed to the input it sent. */
export function knownQuery(
  bridge: Pick<Bridge, 'invoke' | 'onChanged'>,
): Query<InputOf<'import.known'>, Known> {
  return query(bridge, ['import.known'], async (ask, asked) => {
    const answer = await ask('import.known', asked)
    const value: Known = answer.ok
      ? {
          asked,
          lines: new Set(answer.value.lines),
          transfers: answer.value.transfers,
          due: answer.value.due,
        }
      : { asked, refused: answer }
    return { ok: true, value }
  })
}

/** Whether two asks are for the same file, setup and accounts, whatever their moves' Went to. */
export function askedAlike(a: InputOf<'import.known'>, b: InputOf<'import.known'>): boolean {
  return (
    a.file === b.file &&
    a.bytes === b.bytes &&
    a.accountId === b.accountId &&
    a.mapping === b.mapping &&
    a.byCurrency === b.byCurrency
  )
}

/** The lines to draw: the answer's own while it was asked for this file and setup, whatever
 * Went to said; else nothing yet. */
export function linesFor(
  answer: Known | null,
  asking: InputOf<'import.known'> | null,
): ReadonlySet<number> | null {
  return answer !== null &&
    'lines' in answer &&
    asking !== null &&
    (answer.asked === asking || askedAlike(answer.asked, asking))
    ? answer.lines
    : null
}

/** The transfers to offer: the answer's while it was asked for this file and setup, less a
 * move whose Went to changed since, which waits for main's answer to its own. */
export function listedFor(
  answer: Known | null,
  asking: InputOf<'import.known'> | null,
): ImportKnown['transfers'] | null {
  if (answer === null || asking === null || !('transfers' in answer)) return null
  if (answer.asked === asking) return answer.transfers
  if (!askedAlike(answer.asked, asking)) return null
  const before = movedByLine(answer.asked)
  const now = movedByLine(asking)
  return answer.transfers.filter((entry) => before.get(entry.line) === now.get(entry.line))
}

/** The transfers the file should hold a row of, from main's answer to this very ask; else nothing
 * yet, as a Went to just picked could be one. */
export function dueFor(
  answer: Known | null,
  asking: InputOf<'import.known'> | null,
): ImportKnown['due'] | null {
  return answer !== null && asking !== null && 'due' in answer && answer.asked === asking
    ? answer.due
    : null
}

/** Whether the last answer for this file and setup, whatever Went to said, lists a transfer the
 * file should hold a row of: the count keeps its room under the rows while it does, so one that
 * comes covers nothing. */
export function roomFor(answer: Known | null, asking: InputOf<'import.known'> | null): boolean {
  return (
    answer !== null &&
    asking !== null &&
    'due' in answer &&
    askedAlike(answer.asked, asking) &&
    answer.due.length > 0
  )
}

/** Where each line's move went in one ask, by its line. */
function movedByLine(ask: InputOf<'import.known'>): Map<number, string> {
  return new Map((ask.movedTo ?? []).map((entry) => [entry.line, entry.accountId]))
}

/** Whether main has answered or refused this very ask, every Went to in it. */
export function answeredFor(answer: Known | null, asking: InputOf<'import.known'> | null): boolean {
  return answer !== null && asking !== null && answer.asked === asking
}

/** The words of main's refusal while its asked is the ask shown, else null. */
export function refusedFor(
  answer: Known | null,
  asking: InputOf<'import.known'> | null,
): string | null {
  return answer !== null && answer.asked === asking && 'refused' in answer
    ? wordsFor(answer.refused)
    : null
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

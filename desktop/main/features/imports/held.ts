// What the ledger holds of an imported file's identified rows, and whether a fee is written.

import type { StatementRow } from '@have-fish/core/statement'
import type { Context } from '../../context'
import { wentWithImport } from '../../ledger/document-types'
import { getDocument, heldIds, liveIds } from '../../ledger/store'

export type IdentifiedRow = { row: StatementRow; id: string }
export type IdentifiedRowWithFee = IdentifiedRow & { feeId: string | null }
export type Held = { known: ReadonlySet<string>; live: ReadonlySet<string> }

/**
 * Which of the rows' ids and fee ids the ledger holds, and which purchases with a fee are live.
 * A row taken out with its import isn't held, so importing its file again writes it back.
 */
export function heldOf(db: Context['ledger']['db'], rows: readonly IdentifiedRowWithFee[]): Held {
  const known = heldIds(
    db,
    rows.flatMap(({ id, feeId }) => (feeId === null ? [id] : [id, feeId])),
  )
  const live = liveIds(
    db,
    rows.filter(({ feeId }) => feeId !== null).map(({ id }) => id),
  )
  for (const id of known) {
    const stored = getDocument(db, 'transaction', id)
    if (stored !== null && wentWithImport(db, stored.doc)) known.delete(id)
  }
  return { known, live }
}

/** Whether a row's fee is written, given its id and what the ledger holds. */
export function writesFee(
  { row, id }: IdentifiedRow,
  feeId: string,
  { known, live }: Held,
): boolean {
  if (known.has(feeId)) return false
  if (!known.has(id)) return true
  // A purchase deleted by hand stays out with its fee; a live one already took out a part-of fee.
  return live.has(id) && row.fee?.on === 'top'
}

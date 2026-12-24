// What the ledger holds of an imported file's identified rows, and whether a fee is written.

import type { ImportDoc } from '@have-fish/core/documents'
import type { StatementRow } from '@have-fish/core/statement'
import type { Context } from '../../context'
import { getDocument, heldIds, liveIds } from '../../ledger/store'
import { wentWithImport } from '../../ledger/transaction-rules'

export type IdentifiedRow = { row: StatementRow; id: string }
export type IdentifiedRowWithFee = IdentifiedRow & { feeId: string | null }
export type Held = {
  known: ReadonlySet<string>
  /** The held ids that are live. */
  live: ReadonlySet<string>
  /** The held ids taken out with their import: not in known, so they come back. */
  takenOut: ReadonlySet<string>
}

/**
 * Which of the rows' ids and fee ids the ledger holds, and which of those are live.
 * A row taken out with its import isn't held, so importing its file again writes it back.
 */
export function heldOf(db: Context['ledger']['db'], rows: readonly IdentifiedRowWithFee[]): Held {
  const known = heldIds(
    db,
    rows.flatMap(({ id, feeId }) => (feeId === null ? [id] : [id, feeId])),
  )
  const live = liveIds(db, [...known])
  const takenOut = new Set<string>()
  const imports = new Map<string, ImportDoc | null>()
  for (const id of known) {
    if (live.has(id)) continue
    const stored = getDocument(db, 'transaction', id)
    if (stored === null) continue
    const doc = stored.doc
    let imp: ImportDoc | null = null
    if (doc.origin.source === 'import') {
      const importId = doc.origin.importId
      if (!imports.has(importId)) {
        imports.set(importId, getDocument(db, 'import', importId)?.doc ?? null)
      }
      imp = imports.get(importId) ?? null
    }
    if (!wentWithImport(doc, imp)) continue
    takenOut.add(id)
    known.delete(id)
  }
  return { known, live, takenOut }
}

/** Whether a row's fee is written, given its id and what the ledger holds. */
export function writesFee(
  { row, id }: IdentifiedRow,
  feeId: string,
  { known, live, takenOut }: Held,
): boolean {
  if (known.has(feeId)) return false
  if (!known.has(id)) return true
  // A live purchase took out a part-of fee already; one deleted by hand gets back only a fee
  // taken out with its import, never one deleted by hand or never written.
  if (live.has(id)) return row.fee?.on === 'top'
  return takenOut.has(feeId)
}

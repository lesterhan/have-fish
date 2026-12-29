// Which of a statement's rows writing it would skip, as import.known answers before the write.

import type { Outcome } from '@have-fish/core/outcome'
import type { InputOf } from '../../../shared/commands'
import type { Context } from '../../context'
import { heldOf, writesFee } from './held'
import { readAccountStatement } from './identified'

/** The lines of a statement's rows, in a currency it goes into, that writing it would skip. */
export function knownLines(ctx: Context, input: InputOf<'import.known'>): Outcome<number[]> {
  const shared = readAccountStatement(ctx, input)
  if (!shared.ok) return shared
  const rows = shared.value.accounts.flatMap((account) => account.rows)
  const held = heldOf(ctx.ledger.db, rows)
  return {
    ok: true,
    value: rows
      .filter(
        ({ row, id, feeId }) =>
          held.known.has(id) && (feeId === null || !writesFee({ row, id }, feeId, held)),
      )
      .map(({ row }) => row.line)
      .sort((a, b) => a - b),
  }
}

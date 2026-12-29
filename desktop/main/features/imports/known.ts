// Which of a statement's rows writing it would skip, and the transfers each other row could be,
// as import.known answers before the write.

import type { Outcome } from '@have-fish/core/outcome'
import type { ImportKnown, InputOf } from '../../../shared/commands'
import type { Context } from '../../context'
import { heldOf, writesFee } from './held'
import { hashOf, readAccountStatement } from './identified'
import { matchesOf } from './transfers'

/**
 * The lines of a statement's rows, in a currency it goes into, that writing it would skip, and
 * for each other row the transfers the ledger holds that it could be.
 */
export function knownLines(ctx: Context, input: InputOf<'import.known'>): Outcome<ImportKnown> {
  const shared = readAccountStatement(ctx, input)
  if (!shared.ok) return shared
  const rows = shared.value.accounts.flatMap((account) => account.rows)
  const held = heldOf(ctx.ledger.db, rows)
  const found = matchesOf(ctx.ledger.db, shared.value, held, hashOf(input.bytes))
  const transfers = [...found.entries()]
    .sort(([a], [b]) => a - b)
    .map(([line, { matches }]) => ({
      line,
      candidates: matches.map(({ transfer, accountId, date }) => ({
        id: transfer.id,
        accountId,
        date,
        description: transfer.description,
      })),
    }))
  return {
    ok: true,
    value: {
      lines: rows
        .filter(
          ({ row, id, feeId }) =>
            held.known.has(id) && (feeId === null || !writesFee({ row, id }, feeId, held)),
        )
        .map(({ row }) => row.line)
        .sort((a, b) => a - b),
      transfers,
    },
  }
}

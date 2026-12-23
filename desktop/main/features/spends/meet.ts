// Making an account's start meet a failing balance check: the amount that makes it pass, on a
// day before the account's oldest row, as one undo step.

import { nameOf } from '@have-fish/core/account-path'
import { addDays } from '@have-fish/core/calendar-date'
import { DOCUMENT_TYPES, type TransactionDoc } from '@have-fish/core/documents'
import { format, cents as toCents } from '@have-fish/core/money'
import { failure, type Outcome } from '@have-fish/core/outcome'
import type { InputOf, MetStart } from '../../../shared/commands'
import { outcomeOf } from '../../commands/applied'
import type { Context } from '../../context'
import { perConnection } from '../../db/prepared'
import { startsOf } from '../../ledger/starts'
import { getDocument } from '../../ledger/store'
import { applyKeeping, record } from '../../undo/steps'
import { checksOn } from './checks'

const statements = perConnection((_orm, db) => ({
  /** The earliest day of a live transaction, other than the start, posting to the account. */
  oldest: db
    .prepare<{ accountId: string; currency: string; transactionId: string }, string | null>(
      `SELECT min(t.date)
        FROM postings AS p
        JOIN transactions AS t ON t.id = p.transactionId
        WHERE p.accountId = :accountId AND p.currency = :currency
          AND t.deletedAt IS NULL AND t.id != :transactionId`,
    )
    .pluck(),
}))

/** Moves an account's start, or removes it at zero, to make a failing check pass, as one step. */
export function meetCheck(
  ctx: Context,
  input: InputOf<'balanceCheck.meet'>,
): Outcome<{ met: MetStart | null }> {
  const { db } = ctx.ledger
  const stored = getDocument(db, 'balanceCheck', input.id)
  if (stored === null) return failure('BALANCE_CHECK_NOT_FOUND', { id: input.id })
  const check = checksOn(db, [stored.doc.date]).find((c) => c.id === input.id)
  if (check === undefined) return failure('BALANCE_CHECK_NOT_FOUND', { id: input.id })
  if (check.amount !== input.amount || check.held !== input.held) {
    return failure('BALANCE_CHECK_CHANGED', { id: input.id })
  }
  if (check.off === null) return { ok: true, value: { met: null } }

  const start = startsOf(db).get(check.accountId)
  if (start === undefined || start.currency !== check.currency) {
    return failure('START_MISSING', { accountId: check.accountId, currency: check.currency })
  }
  if (start.opening.currency !== start.currency) {
    return failure('START_COSTED', { accountId: check.accountId })
  }

  const held = toCents(check.held)
  const rest = start.date <= check.date ? held - start.cents : held
  const newCents = toCents(check.amount) - rest

  const oldest =
    statements(db).oldest.get({
      accountId: check.accountId,
      currency: check.currency,
      transactionId: start.transactionId,
    }) ?? null
  const beforeOldest = oldest === null ? null : addDays(oldest, -1)
  const stays = start.date <= check.date && (oldest === null || start.date < oldest)
  const day = stays
    ? start.date
    : beforeOldest === null || beforeOldest > check.date
      ? check.date
      : beforeOldest

  const storedTransaction = getDocument(db, 'transaction', start.transactionId)
  if (storedTransaction === null) {
    return failure('TRANSACTION_NOT_FOUND', { id: start.transactionId })
  }
  const original = storedTransaction.doc
  const now = ctx.now()
  let doc: TransactionDoc
  if (newCents === 0) {
    doc = DOCUMENT_TYPES.transaction.tombstone(original, now)
  } else {
    doc = {
      ...original,
      date: day,
      postings: original.postings.map((p) => {
        if (p.accountId === check.accountId) return { ...p, amount: format(newCents) }
        if (p.currency === start.opening.currency && toCents(p.amount) === start.opening.cents) {
          return { ...p, amount: format(-newCents) }
        }
        return p
      }),
    }
  }
  const { applied, changes } = applyKeeping(ctx, [doc], now, [doc])
  const written = outcomeOf(applied, doc)
  if (!written.ok) return written
  record(ctx, { action: 'meetCheck', name: nameOf(check.path), date: check.date }, changes, {
    spends: [],
    accounts: [],
  })
  return {
    ok: true,
    value: {
      met: {
        path: check.path,
        currency: check.currency,
        before: { amount: format(start.cents), date: start.date },
        after: newCents === 0 ? null : { amount: format(newCents), date: day },
      },
    },
  }
}

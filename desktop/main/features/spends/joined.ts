// What an edit does to the bank rows joined into a transfer: each stays joined while the transfer
// still goes through its account, on its bank's day and amount; each it leaves comes back, or
// stays out with its file where that was removed.

import {
  type AccountDoc,
  DOCUMENT_TYPES,
  type ImportDoc,
  type PostingDoc,
  type TransactionDoc,
} from '@have-fish/core/documents'
import { cents as toCents } from '@have-fish/core/money'
import { failure, type Outcome } from '@have-fish/core/outcome'
import { UNSORTED_INCOME } from '@have-fish/core/own-accounts'
import { legsOf } from '@have-fish/core/shapes'
import type Database from 'better-sqlite3'
import { accountFor, postingsOf } from '../../commands/applied'
import { joinedImportOf, joinedRowsOf, joinsThrough } from '../../ledger/transaction-rules'
import type { Made } from './ends'

type Joined = { row: TransactionDoc; imp: ImportDoc; posting: PostingDoc }

/** The edited transfer as written, and each row it leaves: its own, or out with a removed file. */
export function joinedEdit(
  db: Database.Database,
  before: TransactionDoc,
  after: TransactionDoc,
  made: Made,
): Outcome<{ transfer: TransactionDoc; back: TransactionDoc[]; accounts: AccountDoc[] }> {
  const kept: Joined[] = []
  for (const row of joinedRowsOf(db, before.id)) {
    const imp = joinedImportOf(db, row)
    if (imp === null || !joinsThrough(db, before, imp.accountId)) continue
    const posting = before.postings.find((one) => one.accountId === imp.accountId)
    if (posting === undefined) throw new RangeError('a joined row off its transfer')
    kept.push({ row, imp, posting })
  }
  if (kept.length === 0) return { ok: true, value: { transfer: after, back: [], accounts: [] } }

  const staying: Joined[] = []
  const leaving: Joined[] = []
  for (const entry of kept) {
    const posting = after.postings.find((one) => one.accountId === entry.imp.accountId)
    if (posting === undefined) {
      leaving.push(entry)
      continue
    }
    if (!joinsThrough(db, after, entry.imp.accountId)) {
      return failure('TRANSFER_JOINED', { id: before.id })
    }
    if (
      toCents(posting.amount) !== toCents(entry.posting.amount) ||
      posting.currency !== entry.posting.currency
    ) {
      return failure('TRANSFER_JOINED', { id: before.id })
    }
    staying.push(entry)
  }

  const dayOf = new Map<string, string>()
  for (const { row, imp } of staying) {
    if (imp.deletedAt === null && !dayOf.has(imp.accountId)) {
      dayOf.set(imp.accountId, row.date)
    }
  }
  const transfer: TransactionDoc = {
    ...after,
    postings: after.postings.map((posting) => {
      const { date: _date, ...rest } = posting
      const date = dayOf.get(posting.accountId)
      return date === undefined ? rest : { ...rest, date }
    }),
  }

  const back: TransactionDoc[] = []
  const live: Joined[] = []
  for (const entry of leaving) {
    if (entry.imp.deletedAt !== null) {
      back.push(DOCUMENT_TYPES.transaction.tombstone(entry.row, entry.imp.deletedAt))
    } else {
      live.push(entry)
    }
  }
  if (live.length === 0) return { ok: true, value: { transfer, back, accounts: [] } }
  const income = accountFor(db, UNSORTED_INCOME, made)
  for (const { row, imp, posting } of live) {
    const c = toCents(posting.amount)
    if (c <= 0) throw new RangeError('a joined row off the side money left')
    const legs = legsOf({
      from: { accountId: income.id, cents: -c, currency: posting.currency },
      to: { accountId: imp.accountId, cents: c, currency: posting.currency },
    })
    const { joinedInto, ...rest } = row
    back.push({ ...rest, postings: postingsOf(legs), deletedAt: null })
  }
  return { ok: true, value: { transfer, back, accounts: income.made } }
}

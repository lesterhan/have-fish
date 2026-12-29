// What an edit does to the bank rows joined into a transfer: each stays joined while the transfer
// still goes through its account, on its bank's day and amount, and each it leaves comes back.

import { canonicalize } from '@have-fish/core/document-checks'
import type { AccountDoc, TransactionDoc } from '@have-fish/core/documents'
import { cents as toCents } from '@have-fish/core/money'
import { failure, type Outcome } from '@have-fish/core/outcome'
import { UNSORTED_INCOME } from '@have-fish/core/own-accounts'
import { legsOf } from '@have-fish/core/shapes'
import type Database from 'better-sqlite3'
import { accountFor, postingsOf } from '../../commands/applied'
import { joinedAccountOf, joinedRowsOf, joinsThrough } from '../../ledger/transaction-rules'

/** The edited transfer as written, with the rows it leaves brought back as their own. */
export function joinedEdit(
  db: Database.Database,
  before: TransactionDoc,
  after: TransactionDoc,
  made: { createdAt: number; deviceId: string },
): Outcome<{ transfer: TransactionDoc; back: TransactionDoc[]; accounts: AccountDoc[] }> {
  const kept: { row: TransactionDoc; account: string }[] = []
  for (const row of joinedRowsOf(db, before.id)) {
    const account = joinedAccountOf(db, row)
    if (account === null || !joinsThrough(db, before, account)) continue
    kept.push({ row, account })
  }
  if (kept.length === 0) return { ok: true, value: { transfer: after, back: [], accounts: [] } }

  const staying: { row: TransactionDoc; account: string; leaves: boolean }[] = []
  for (const { row, account } of kept) {
    const posting = after.postings.find((one) => one.accountId === account)
    if (posting === undefined) {
      staying.push({ row, account, leaves: true })
      continue
    }
    if (!joinsThrough(db, after, account)) {
      return failure('TRANSFER_JOINED', { id: before.id })
    }
    const old = before.postings.find((one) => one.accountId === account)
    if (old === undefined) throw new RangeError('a joined row off its transfer')
    if (toCents(posting.amount) !== toCents(old.amount) || posting.currency !== old.currency) {
      return failure('TRANSFER_JOINED', { id: before.id })
    }
    staying.push({ row, account, leaves: false })
  }

  const dayOf = new Map<string, string>()
  for (const { row, account, leaves } of staying) {
    if (!leaves && !dayOf.has(account)) dayOf.set(account, row.date)
  }
  const transfer = canonicalize({
    ...after,
    postings: after.postings.map((posting) => {
      const { date: _date, ...rest } = posting
      const date = dayOf.get(posting.accountId)
      return date === undefined ? rest : { ...rest, date }
    }),
  })

  const leaving = staying.filter((entry) => entry.leaves)
  if (leaving.length === 0) {
    return { ok: true, value: { transfer, back: [], accounts: [] } }
  }
  const income = accountFor(db, UNSORTED_INCOME, made)
  const back: TransactionDoc[] = []
  for (const { row, account } of leaving) {
    const posting = before.postings.find((one) => one.accountId === account)
    if (posting === undefined) throw new RangeError('a joined row off its transfer')
    const c = toCents(posting.amount)
    if (c <= 0) throw new RangeError('a joined row off the side money left')
    const legs = legsOf({
      from: { accountId: income.id, cents: -c, currency: posting.currency },
      to: { accountId: account, cents: c, currency: posting.currency },
    })
    const { joinedInto, ...rest } = row
    back.push({ ...rest, postings: postingsOf(legs), deletedAt: null })
  }
  return { ok: true, value: { transfer, back, accounts: income.made } }
}

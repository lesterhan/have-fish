// What an edit does to the bank rows joined into a transfer: each stays joined while the transfer
// still goes through its account, on its bank's day and amount; each it leaves comes back, or
// stays out with its file where that was removed.

import { isAddable } from '@have-fish/core/account-kind'
import { nameOf } from '@have-fish/core/account-path'
import { addDays } from '@have-fish/core/calendar-date'
import {
  type AccountDoc,
  DOCUMENT_TYPES,
  type ImportDoc,
  type PostingDoc,
  type TransactionDoc,
} from '@have-fish/core/documents'
import { format, cents as toCents } from '@have-fish/core/money'
import { failure, type Outcome } from '@have-fish/core/outcome'
import { UNSORTED_INCOME } from '@have-fish/core/own-accounts'
import { legsOf } from '@have-fish/core/shapes'
import type Database from 'better-sqlite3'
import { accountFor, postingsOf } from '../../commands/applied'
import { perConnection } from '../../db/prepared'
import { getAccount } from '../../ledger/account-checks'
import { liveAccountAt } from '../../ledger/store'
import {
  getImport,
  getTransaction,
  joinedImportOf,
  joinedRowsOf,
  joinRow,
  joinsThrough,
} from '../../ledger/transaction-rules'
import type { Made } from './ends'

type Joined = { row: TransactionDoc; imp: ImportDoc; posting: PostingDoc }

const statements = perConnection((_, db) => ({
  // + keeps SQLite off postings_account_balance, which reads every posting of the amount.
  rowsOn: db.prepare<
    { accountId: string; currency: string; cents: number; from: string; to: string },
    { id: string }
  >(
    `SELECT t.id FROM transactions t
        JOIN imports i ON i.id = t.originImportId
        WHERE t.deletedAt IS NULL AND t.date BETWEEN :from AND :to
          AND i.accountId = :accountId
          AND EXISTS (SELECT 1 FROM postings p WHERE p.transactionId = t.id
            AND p.accountId = :accountId AND +p.currency = :currency AND +p.amountCents = :cents)
          AND (SELECT count(*) FROM postings p WHERE p.transactionId = t.id) = 2`,
  ),
}))

/** The posting on `accountId` of a two-posting row, or undefined. */
const postingOn = (doc: TransactionDoc, accountId: string): PostingDoc | undefined =>
  doc.postings.find((posting) => posting.accountId === accountId)

/** The name a listed row's other side sits in, null when it is income:unsorted. */
function insideOf(
  db: Database.Database,
  row: TransactionDoc,
  accountId: string,
  unsorted: string | undefined,
): string | null {
  const other = row.postings.find((posting) => posting.accountId !== accountId)
  if (other === undefined) return null
  if (other.accountId === unsorted) return null
  const account = getAccount(db, other.accountId)
  return account === null ? null : nameOf(account.doc.path)
}

/**
 * The rows another account's own file holds that a sort onto it could be, or null when this edit
 * doesn't make a bank row a transfer onto a new account of mine with such rows.
 */
export function sameMoneyOf(
  db: Database.Database,
  before: TransactionDoc,
  after: TransactionDoc,
): { accountId: string; rows: TransactionDoc[] } | null {
  if (before.origin.source !== 'import') return null
  if (after.postings.length !== 2) return null
  const positive = after.postings.find((posting) => toCents(posting.amount) > 0)
  if (positive === undefined) return null
  const accountId = positive.accountId
  if (before.postings.some((posting) => posting.accountId === accountId)) return null
  if (!joinsThrough(db, after, accountId)) return null
  const imp = getImport(db, before.origin.importId)?.doc
  const source = imp?.accountId
  if (imp === undefined || source === undefined || source === accountId) return null
  const out = postingOn(after, source)
  if (out === undefined) return null
  const day = out.date ?? after.date
  const found = statements(db).rowsOn.all({
    accountId,
    currency: positive.currency,
    cents: toCents(positive.amount),
    from: addDays(day, -1),
    to: addDays(day, 7),
  })
  const unsorted = liveAccountAt(db, UNSORTED_INCOME.path)
  const rows = found.flatMap(({ id }) => {
    const row = getTransaction(db, id)?.doc
    if (row === undefined) return []
    const other = row.postings.find((posting) => posting.accountId !== accountId)
    if (other === undefined) return []
    const otherAccount = getAccount(db, other.accountId)?.doc
    if (otherAccount === undefined || isAddable(otherAccount.kind)) return []
    return [row]
  })
  if (rows.length === 0) return null
  const inside = new Map(
    rows.map((row) => [row.id, insideOf(db, row, accountId, unsorted)] as const),
  )
  rows.sort((a, b) => {
    const side = (row: TransactionDoc) => (row.date >= day ? 0 : 1)
    const empty = (row: TransactionDoc) => (inside.get(row.id) === null ? 0 : 1)
    if (empty(a) !== empty(b)) return empty(a) - empty(b)
    if (side(a) !== side(b)) return side(a) - side(b)
    const gapA = Math.abs(Date.parse(a.date) - Date.parse(day))
    const gapB = Math.abs(Date.parse(b.date) - Date.parse(day))
    if (gapA !== gapB) return gapA - gapB
    return a.id < b.id ? -1 : 1
  })
  return { accountId, rows }
}

/**
 * What an edit that asks did to B's rows: asks first where one could be the same money, or joins
 * the named row into the transfer as a hidden row, and puts the transfer's B posting on its day.
 */
export function sameJoin(
  db: Database.Database,
  before: TransactionDoc,
  after: TransactionDoc,
  join: string | null | undefined,
  at: number,
): Outcome<TransactionDoc[]> {
  const found = sameMoneyOf(db, before, after)
  if (found === null) {
    if (join === undefined || join === null) return { ok: true, value: [after] }
    return failure('INPUT_MALFORMED', { path: 'join', issue: join })
  }
  const { accountId, rows } = found
  if (join === undefined) {
    const positive = after.postings.find((posting) => posting.accountId === accountId)
    if (positive === undefined) throw new RangeError('a transfer without its account')
    const unsorted = liveAccountAt(db, UNSORTED_INCOME.path)
    return failure('SAME_MONEY_UNANSWERED', {
      accountId,
      amount: format(toCents(positive.amount)),
      currency: positive.currency,
      rows: rows.map((row) => ({
        id: row.id,
        date: row.date,
        description: row.description,
        inside: insideOf(db, row, accountId, unsorted),
      })),
    })
  }
  if (join === null) return { ok: true, value: [after] }
  const row = rows.find((one) => one.id === join)
  if (row === undefined) return failure('INPUT_MALFORMED', { path: 'join', issue: join })
  const joined = joinRow(after, accountId, row, at)
  const [hidden, ...rest] = joined
  if (hidden === undefined) throw new RangeError('a join without its row')
  return { ok: true, value: [rest[0] ?? after, hidden] }
}

/** The edited transfer as written; each row it leaves comes back, or stays out with its file. */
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

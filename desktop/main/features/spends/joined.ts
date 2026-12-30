// What an edit does to the bank rows of the accounts it touches: the rows joined into a transfer
// stay joined while it still goes through their accounts, on their bank's day and amount; each it
// leaves comes back, or stays out with its file where that was removed. An edit onto another
// account of mine asks about rows of that account's own file, and a yes joins the named one.
// An edit never takes a bank row off the account its own file was read into.

import { isAddable } from '@have-fish/core/account-kind'
import { nameOf } from '@have-fish/core/account-path'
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
import { legsOf, type Shape } from '@have-fish/core/shapes'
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
  matchOrder,
  spanOf,
} from '../../ledger/transaction-rules'
import type { Made } from './ends'

type Joined = { row: TransactionDoc; imp: ImportDoc; posting: PostingDoc }
type ListedRow = { row: TransactionDoc; inside: string | null }
type SameMoney = {
  accountId: string
  amount: string
  currency: string
  rows: ListedRow[]
}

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
 * The rows another account's own file holds that a sort onto it could be, with what the transfer
 * puts there and where each row sits, or null when this edit doesn't make a bank row a transfer
 * onto a new account of mine with such rows.
 */
export function sameMoneyOf(
  db: Database.Database,
  before: TransactionDoc,
  after: TransactionDoc,
): SameMoney | null {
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
  const cents = toCents(positive.amount)
  const span = spanOf(cents, day)
  const found = statements(db).rowsOn.all({
    accountId,
    currency: positive.currency,
    cents,
    from: span.from,
    to: span.to,
  })
  const unsorted = liveAccountAt(db, UNSORTED_INCOME.path)
  const rows: ListedRow[] = found.flatMap(({ id }) => {
    const row = getTransaction(db, id)?.doc
    if (row === undefined) return []
    const other = row.postings.find((posting) => posting.accountId !== accountId)
    if (other === undefined) return []
    const otherAccount = getAccount(db, other.accountId)?.doc
    if (otherAccount === undefined || isAddable(otherAccount.kind)) return []
    return [{ row, inside: insideOf(db, row, accountId, unsorted) }]
  })
  if (rows.length === 0) return null
  const order = matchOrder(
    cents,
    (one: ListedRow) => one.row.date,
    () => day,
    (one: ListedRow) => one.row.id,
  )
  rows.sort((a, b) => {
    if ((a.inside === null) !== (b.inside === null)) return a.inside === null ? -1 : 1
    return order(a, b)
  })
  return { accountId, amount: format(cents), currency: positive.currency, rows }
}

/**
 * Refuses an edit moving a transfer's or income's To off the account its own file was read into;
 * then answers a sort onto another account of mine: asks where one of its rows could be the same
 * money, joins the named row into the transfer as a hidden row, and dates the transfer's posting
 * on that account.
 */
export function sameJoin(
  db: Database.Database,
  before: TransactionDoc,
  after: TransactionDoc,
  join: string | null | undefined,
  at: number,
  shape: Shape,
): Outcome<TransactionDoc[]> {
  if (
    (shape.shape === 'transfer' || shape.shape === 'income') &&
    !after.postings.some((posting) => posting.accountId === shape.to.accountId)
  ) {
    const imp = joinedImportOf(db, before)
    if (imp !== null && imp.deletedAt === null && imp.accountId === shape.to.accountId) {
      return failure('IMPORTED_ROW_MOVED', { id: before.id })
    }
  }
  const found = sameMoneyOf(db, before, after)
  if (found === null) {
    if (join === undefined || join === null) return { ok: true, value: [after] }
    return failure('INPUT_MALFORMED', { path: 'join', issue: join })
  }
  const { accountId, amount, currency, rows } = found
  if (join === undefined) {
    return failure('SAME_MONEY_UNANSWERED', {
      accountId,
      amount,
      currency,
      rows: rows.map(({ row, inside }) => ({
        id: row.id,
        date: row.date,
        description: row.description,
        inside,
      })),
    })
  }
  if (join === null) return { ok: true, value: [after] }
  const listed = rows.find(({ row }) => row.id === join)
  if (listed === undefined) return failure('INPUT_MALFORMED', { path: 'join', issue: join })
  const [hidden, changed] = joinRow(after, accountId, listed.row, at)
  return { ok: true, value: changed === undefined ? [after, hidden] : [changed, hidden] }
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

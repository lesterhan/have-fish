// What a local write must hold of the accounts it names. It holds getAccount too, which its checks
// read and STORED_TYPES imports, so the two files don't import each other at run time.

import { isAddable } from '@have-fish/core/account-kind'
import type {
  AccountDoc,
  BalanceCheckDoc,
  BankFormatDoc,
  TransactionDoc,
} from '@have-fish/core/documents'
import { type Failure, failure, type Outcome } from '@have-fish/core/outcome'
import type { Versioned } from '@have-fish/core/versioned'
import type Database from 'better-sqlite3'
import { and, countDistinct, eq, gte, isNull, lt, sql } from 'drizzle-orm'
import { perConnection } from '../db/prepared'
import { accounts, postings } from '../db/schema'
import type { Refusal } from './apply'
import type { WrittenItem } from './document-types'
import { accountOf } from './rows'

const statements = perConnection((orm) => ({
  account: orm
    .select()
    .from(accounts)
    .where(eq(accounts.id, sql.placeholder('id')))
    .prepare(),
  transactionsUsing: orm
    .select({ n: countDistinct(postings.transactionId) })
    .from(postings)
    .where(eq(postings.accountId, sql.placeholder('accountId')))
    .prepare(),
  currenciesPostedTo: orm
    .selectDistinct({ currency: postings.currency })
    .from(postings)
    .where(eq(postings.accountId, sql.placeholder('accountId')))
    .orderBy(postings.currency)
    .prepare(),
  childAccount: orm
    .select({ id: accounts.id })
    .from(accounts)
    .where(
      and(
        isNull(accounts.deletedAt),
        gte(accounts.pathKey, sql.placeholder('low')),
        lt(accounts.pathKey, sql.placeholder('high')),
      ),
    )
    .limit(1)
    .prepare(),
}))

export function getAccount(db: Database.Database, id: string): Versioned<AccountDoc> | null {
  const account = statements(db).account.get({ id })
  return account === undefined ? null : accountOf(account)
}

/** The account this file holds and has not deleted, or why it can't be used. */
function liveAccount(db: Database.Database, accountId: string): Outcome<AccountDoc> {
  const account = getAccount(db, accountId)
  if (account === null) return failure('ACCOUNT_NOT_FOUND', { accountId })
  if (account.doc.deletedAt !== null) return failure('ACCOUNT_DELETED', { accountId })
  return { ok: true, value: account.doc }
}

/**
 * A local bank format points at an account this file holds and has not deleted; each currency's
 * account is live, takes its currency, and isn't for Into's own.
 */
export function checkFormatAccount(db: Database.Database, doc: BankFormatDoc): Failure | null {
  if (doc.deletedAt !== null) return null
  const into = liveAccount(db, doc.accountId)
  if (!into.ok) return into.failure
  for (const entry of doc.byCurrency) {
    const refusal = accountRefusal(db, entry.accountId, [entry.currency])
    if (refusal !== null) return refusal
    if (into.value.currency !== null && entry.currency === into.value.currency) {
      return { code: 'BANK_FORMAT_ACCOUNT_REPEATED', details: { accountId: entry.accountId } }
    }
  }
  return null
}

/**
 * An account this file holds and has not deleted, or the lock that refuses one of its currencies.
 */
export function accountRefusal(
  db: Database.Database,
  accountId: string,
  currencies: readonly string[],
): Failure | null {
  const account = liveAccount(db, accountId)
  if (!account.ok) return account.failure
  const locked = account.value.currency
  if (locked === null) return null
  const currency = currencies.find((c) => c !== locked)
  if (currency === undefined) return null
  return { code: 'ACCOUNT_CURRENCY_LOCKED', details: { accountId, currency, locked } }
}

/**
 * A local posting points at an account this file holds, that is live, in a currency it takes;
 * one with its own day, at an account of mine.
 */
export function checkPostedAccounts(db: Database.Database, doc: TransactionDoc): Failure | null {
  for (const accountId of new Set(doc.postings.map((p) => p.accountId))) {
    const postings = doc.postings.filter((p) => p.accountId === accountId)
    const currencies = postings.map((p) => p.currency)
    const refusal = accountRefusal(db, accountId, currencies)
    if (refusal !== null) return refusal
    if (postings.some((p) => p.date !== undefined)) {
      const account = getAccount(db, accountId)
      if (account === null || !isAddable(account.doc.kind)) {
        return { code: 'POSTING_DATE_NOT_MINE', details: { accountId } }
      }
    }
  }
  return null
}

/**
 * After the whole batch, so deleting an account with the transactions that used it succeeds, and
 * so does locking one in the batch that moves its other currencies off it.
 */
export function checkAccounts(
  db: Database.Database,
  written: WrittenItem<AccountDoc>[],
): Refusal | null {
  for (const { at, doc } of written) {
    if (doc.deletedAt === null) continue
    const transactions = countTransactionsUsing(db, doc.id)
    if (transactions > 0) {
      return { at, code: 'ACCOUNT_IN_USE', details: { accountId: doc.id, transactions } }
    }
  }

  // Only a lock the batch sets, and its last word on each account: a rename keeps the lock.
  const locks = new Map<string, { at: number; locked: string }>()
  for (const { at, doc, previous } of written) {
    if (doc.currency === null) locks.delete(doc.id)
    else if (doc.currency !== (previous?.currency ?? null)) {
      locks.set(doc.id, { at, locked: doc.currency })
    }
  }
  for (const [accountId, { at, locked }] of locks) {
    const currencies = currenciesPostedTo(db, accountId).filter((c) => c !== locked)
    if (currencies.length > 0) {
      return { at, code: 'ACCOUNT_HOLDS_OTHER_CURRENCIES', details: { accountId, currencies } }
    }
  }
  return null
}

/** How many transactions post to this account. A tombstone has no postings, so all are live. */
export function countTransactionsUsing(db: Database.Database, accountId: string): number {
  return statements(db).transactionsUsing.get({ accountId })?.n ?? 0
}

/** The currencies posted to this account, sorted. A tombstone has no postings, so all are live. */
export function currenciesPostedTo(db: Database.Database, accountId: string): string[] {
  return statements(db)
    .currenciesPostedTo.all({ accountId })
    .map((r) => r.currency)
}

/**
 * After the whole batch: a new live check may not sit on an account with accounts under it and no
 * postings of its own.
 */
export function checkNewChecks(
  db: Database.Database,
  written: WrittenItem<BalanceCheckDoc>[],
): Refusal | null {
  for (const { at, doc, previous } of written) {
    if (previous !== null || doc.deletedAt !== null) continue
    const account = liveAccount(db, doc.accountId)
    if (!account.ok) continue
    const pathKey = account.value.path.toLowerCase()
    // ';' is the byte after ':', so the range holds exactly the paths under this one.
    const low = `${pathKey}:`
    const high = `${pathKey};`
    if (statements(db).childAccount.get({ low, high }) === undefined) continue
    if (countTransactionsUsing(db, doc.accountId) === 0) {
      return { at, code: 'BALANCE_CHECK_PARENT_EMPTY', details: { accountId: doc.accountId } }
    }
  }
  return null
}

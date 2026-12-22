// What a local write must hold of the accounts it names.

import type { AccountDoc, BankFormatDoc, TransactionDoc } from '@have-fish/core/documents'
import { failure, type Outcome } from '@have-fish/core/outcome'
import type { Versioned } from '@have-fish/core/versioned'
import type Database from 'better-sqlite3'
import { countDistinct, eq, sql } from 'drizzle-orm'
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

/** A local bank format points at an account this file holds and has not deleted. */
export function checkFormatAccount(db: Database.Database, doc: BankFormatDoc): Failure | null {
  if (doc.deletedAt !== null) return null
  const account = liveAccount(db, doc.accountId)
  return account.ok ? null : account.failure
}

/** A local posting points at an account this file holds, that is live, in a currency it takes. */
export function checkPostedAccounts(db: Database.Database, doc: TransactionDoc): Failure | null {
  for (const accountId of new Set(doc.postings.map((p) => p.accountId))) {
    const account = liveAccount(db, accountId)
    if (!account.ok) return account.failure
    const locked = account.value.currency
    if (locked === null) continue
    const other = doc.postings.find((p) => p.accountId === accountId && p.currency !== locked)
    if (other !== undefined) {
      return {
        code: 'ACCOUNT_CURRENCY_LOCKED',
        details: { accountId, currency: other.currency, locked },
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

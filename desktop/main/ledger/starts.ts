// Each account's starting balance: the live transactions with a leg on the opening account,
// read for the accounts list and for meeting a balance check.

import type Database from 'better-sqlite3'
import { and, eq, isNull, ne } from 'drizzle-orm'
import { alias } from 'drizzle-orm/sqlite-core'
import { perConnection } from '../db/prepared'
import { accounts, postings, transactions } from '../db/schema'

const openingLeg = alias(postings, 'opening_leg')
const openingAccount = alias(accounts, 'opening_account')

const statements = perConnection((orm) => ({
  // Each live transaction with a leg on the opening account: its other legs, oldest first. CROSS
  // JOIN pins the order SQLite reads them in: from the opening account out, a few rows, where
  // any other order reads every transaction (see #608).
  starts: orm
    .select({
      accountId: postings.accountId,
      cents: postings.amountCents,
      currency: postings.currency,
      date: transactions.date,
      transactionId: transactions.id,
      openingAccountId: openingLeg.accountId,
      openingCents: openingLeg.amountCents,
      openingCurrency: openingLeg.currency,
    })
    .from(openingAccount)
    .crossJoin(openingLeg)
    .crossJoin(transactions)
    .crossJoin(postings)
    .where(
      and(
        eq(openingAccount.kind, 'opening'),
        eq(openingLeg.accountId, openingAccount.id),
        eq(transactions.id, openingLeg.transactionId),
        isNull(transactions.deletedAt),
        eq(postings.transactionId, openingLeg.transactionId),
        ne(postings.accountId, openingLeg.accountId),
      ),
    )
    .orderBy(transactions.date, transactions.originCreatedAt, transactions.id)
    .prepare(),
}))

export type Start = {
  cents: number
  currency: string
  date: string
  transactionId: string
  opening: { accountId: string; cents: number; currency: string }
}

/** Each account's starting balance, by id: the oldest, if sync ever brings two. */
export function startsOf(db: Database.Database): Map<string, Start> {
  const found = new Map<string, Start>()
  const starts = statements(db).starts.all()
  for (const row of starts) {
    const { accountId, openingAccountId, openingCents, openingCurrency, ...start } = row
    if (!found.has(accountId))
      found.set(accountId, {
        ...start,
        opening: { accountId: openingAccountId, cents: openingCents, currency: openingCurrency },
      })
  }
  return found
}

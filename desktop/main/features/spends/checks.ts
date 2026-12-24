// A balance check: writing what a statement says an account held at the end of a day, removing
// one, and what each check on a page's days says against the ledger, worked out when read.

import { nameOf } from '@have-fish/core/account-path'
import { calendarDateAt, isCalendarDate } from '@have-fish/core/calendar-date'
import { fitsCurrency, isValidCurrency } from '@have-fish/core/currencies'
import { type BalanceCheckDoc, DOCUMENT_TYPES } from '@have-fish/core/documents'
import { format, parseTyped, splitCode, cents as toCents } from '@have-fish/core/money'
import { failure, type Outcome } from '@have-fish/core/outcome'
import type Database from 'better-sqlite3'
import type { InputOf, ListedCheck } from '../../../shared/commands'
import { present } from '../../../shared/present'
import { idOf, outcomeOf } from '../../commands/applied'
import type { Context } from '../../context'
import { perConnection } from '../../db/prepared'
import { checkNewChecks } from '../../ledger/account-checks'
import { balanceCheckId } from '../../ledger/balance-check-id'
import { homeCurrencyIn } from '../../ledger/home-currency'
import { getDocument } from '../../ledger/store'
import { applyKeeping, record } from '../../undo/steps'

type Row = {
  id: string
  accountId: string
  date: string
  path: string
  amount: string
  currency: string
  held: number
}

// Built apart, so a file before migration 0013 never prepares this statement.
const statements = perConnection((_orm, db) => ({
  // Each check sums whichever side of its day holds fewer transactions: the account's whole
  // balance, from postings_account_balance alone, less what came after the day; or what came on
  // or before it. At the list's two ends that is a few days; at its middle, half the ledger.
  // A posting's own day counts where it has one, through postings_dated.
  checks: db.prepare<[string], Row>(
    `SELECT c.id, c.accountId, c.date, a.path, c.amount, c.currency,
      CASE WHEN 2 * (SELECT count(*) FROM transactions WHERE deletedAt IS NULL AND date > c.date)
          <= (SELECT count(*) FROM transactions WHERE deletedAt IS NULL)
        THEN (SELECT coalesce(sum(amountCents), 0) FROM postings
            WHERE accountId = c.accountId AND currency = c.currency)
          - (SELECT coalesce(sum(p.amountCents), 0)
            FROM transactions AS t CROSS JOIN postings AS p
            WHERE t.deletedAt IS NULL AND t.date > c.date AND p.accountId = c.accountId
              AND p.transactionId = t.id AND p.currency = c.currency)
        ELSE (SELECT coalesce(sum(p.amountCents), 0)
            FROM transactions AS t CROSS JOIN postings AS p
            WHERE t.deletedAt IS NULL AND t.date <= c.date AND p.accountId = c.accountId
              AND p.transactionId = t.id AND p.currency = c.currency)
      END
      + (SELECT coalesce(sum(CASE
            WHEN p.date <= c.date AND c.date < t.date THEN p.amountCents
            WHEN t.date <= c.date AND c.date < p.date THEN -p.amountCents
            ELSE 0 END), 0)
        FROM postings AS p CROSS JOIN transactions AS t
        WHERE p.accountId = c.accountId AND p.currency = c.currency AND p.date IS NOT NULL
          AND t.id = p.transactionId AND t.deletedAt IS NULL) AS held
      FROM balanceChecks AS c CROSS JOIN accounts AS a
      WHERE c.date IN (SELECT value FROM json_each(?)) AND c.deletedAt IS NULL
        AND a.id = c.accountId AND a.deletedAt IS NULL
      ORDER BY c.date DESC, a.path, c.currency`,
  ),
  // Days with a live check: read whole as checks do, no index on balanceChecks (PR 811).
  daysBetween: db
    .prepare<{ after: string; before: string | null }, string>(
      `SELECT DISTINCT c.date FROM balanceChecks AS c CROSS JOIN accounts AS a
        WHERE c.deletedAt IS NULL AND c.date > :after AND (:before IS NULL OR c.date < :before)
          AND a.id = c.accountId AND a.deletedAt IS NULL
        ORDER BY c.date DESC`,
    )
    .pluck(),
}))

/** A statement's figure for an account's day, written as one balance check and one undo step. */
export function writeCheck(
  ctx: Context,
  input: InputOf<'balanceCheck.write'>,
): Outcome<ListedCheck> {
  const { amount: typed, currency: code } = splitCode(input.amount)
  const cents = parseTyped(typed)
  if (cents === null) return failure('AMOUNT_INVALID', { amount: input.amount })
  if (code !== undefined && !isValidCurrency(code)) {
    return failure('UNSUPPORTED_CURRENCY', { currency: code })
  }
  const db = ctx.ledger.db
  const account = getDocument(db, 'account', input.accountId)?.doc
  const currency = code ?? account?.currency ?? homeCurrencyIn(db)
  if (currency === null) return failure('CURRENCY_MISSING')
  if (!fitsCurrency(cents, currency)) {
    return failure('AMOUNT_TOO_PRECISE', { amount: input.amount, currency })
  }
  const now = ctx.now()
  const typedDate = input.date ?? ''
  const date = typedDate === '' ? calendarDateAt(now, ctx.timeZone()) : typedDate
  if (!isCalendarDate(date)) return failure('DATE_INVALID', { date })

  const id = balanceCheckId({ accountId: input.accountId, date, currency })
  const stored = getDocument(db, 'balanceCheck', id)?.doc ?? null
  const check: BalanceCheckDoc = {
    type: 'balanceCheck',
    id,
    accountId: input.accountId,
    date,
    amount: format(cents),
    currency,
    deletedAt: null,
    origin: stored?.origin ?? {
      source: 'manual',
      createdAt: now,
      deviceId: ctx.ledger.meta.deviceId,
    },
  }
  if (stored !== null && stored.deletedAt !== null) {
    // A check written over its own tombstone is new to the person writing it.
    const refused = checkNewChecks(db, [{ at: 0, doc: check, previous: null }])
    if (refused !== null) return failure(refused.code, refused.details)
  }
  const { applied, changes } = applyKeeping(ctx, [check], now, [check])
  const written = outcomeOf(applied, check)
  if (!written.ok) return written
  record(
    ctx,
    { action: 'checkBalance', name: nameOf(present(account, 'account').path), date },
    changes,
  )
  const entry = present(
    checksOn(db, [date]).find((c) => c.id === id),
    'check',
  )
  return { ok: true, value: entry }
}

/** A balance check taken off its day, as one undo step: its tombstone. */
export function removeCheck(
  ctx: Context,
  input: InputOf<'balanceCheck.remove'>,
): Outcome<{ id: string }> {
  const db = ctx.ledger.db
  const stored = getDocument(db, 'balanceCheck', input.id)
  if (stored === null || stored.doc.deletedAt !== null) {
    return failure('BALANCE_CHECK_NOT_FOUND', { id: input.id })
  }
  const doc = stored.doc
  const now = ctx.now()
  const tombstone = DOCUMENT_TYPES.balanceCheck.tombstone(doc, now)
  const { applied, changes } = applyKeeping(ctx, [tombstone], now, [tombstone])
  const removed = idOf(applied, input.id)
  if (!removed.ok) return removed
  const account = getDocument(db, 'account', doc.accountId)?.doc
  record(
    ctx,
    {
      action: 'removeCheck',
      name: nameOf(present(account, 'account').path),
      date: doc.date,
    },
    changes,
  )
  return removed
}

/**
 * The days with a live check on a live account, strictly after `after` and strictly before
 * `before` (no upper bound when null), newest first.
 */
export function checkDaysBetween(
  db: Database.Database,
  after: string,
  before: string | null,
): string[] {
  return statements(db).daysBetween.all({ after, before })
}

/** The live checks on a page's days, newest day first, then by path, then currency. */
export function checksOn(db: Database.Database, dates: readonly string[]): ListedCheck[] {
  return statements(db)
    .checks.all(JSON.stringify(dates))
    .map((row) => {
      const amount = toCents(row.amount)
      return {
        id: row.id,
        accountId: row.accountId,
        date: row.date,
        path: row.path,
        amount: row.amount,
        currency: row.currency,
        held: format(row.held),
        off: amount === row.held ? null : format(Math.abs(amount - row.held)),
      }
    })
}

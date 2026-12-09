// What went to each category in a period: the money a spending report sums.

import type { AccountKind } from '@have-fish/core/account-kind'
import { nameOf } from '@have-fish/core/account-path'
import { isCalendarDate } from '@have-fish/core/calendar-date'
import { isValidCurrency } from '@have-fish/core/currencies'
import type { RateDoc } from '@have-fish/core/documents'
import { format } from '@have-fish/core/money'
import { failure, type Outcome } from '@have-fish/core/outcome'
import { UNSORTED } from '@have-fish/core/own-accounts'
import {
  costOn,
  costRowsOf,
  type IdentifiedTransaction,
  type Pools,
  poolsOf,
} from '@have-fish/core/pool'
import {
  type Mark,
  type MarkedRate,
  type RateBook,
  rateBookOf,
  rateFor,
  worthFrom,
} from '@have-fish/core/rate-for'
import { convert, invert, readRate, significant } from '@have-fish/core/rates'
import { type Shape, type ShapeLeg, shapeOf } from '@have-fish/core/shapes'
import type Database from 'better-sqlite3'
import { and, between, eq, inArray, isNull, ne, sql } from 'drizzle-orm'
import type { Guess, InputOf, Used, Values } from '../../../shared/commands'
import type { Money } from '../../../shared/currency'
import { perConnection } from '../../db/prepared'
import { accounts, postings, rates, transactions } from '../../db/schema'
import { homeCurrencyIn } from '../../ledger/home-currency'
import { rateOf } from '../../ledger/rows'

const statements = perConnection((orm, db) => ({
  // Each live posting of a transaction in the period, together, so core can say its shape.
  postingsIn: orm
    .select({
      id: transactions.id,
      date: transactions.date,
      accountId: postings.accountId,
      kind: accounts.kind,
      path: accounts.path,
      pathKey: accounts.pathKey,
      cents: postings.amountCents,
      currency: postings.currency,
    })
    .from(postings)
    .innerJoin(transactions, eq(transactions.id, postings.transactionId))
    .innerJoin(accounts, eq(accounts.id, postings.accountId))
    .where(
      and(
        isNull(transactions.deletedAt),
        between(transactions.date, sql.placeholder('start'), sql.placeholder('end')),
      ),
    )
    .orderBy(transactions.date, transactions.id, postings.position)
    .prepare(),
  // Each live posting of every transaction that holds one in another currency: what each currency
  // I hold cost me, since euros bought with dollars carry what the dollars cost.
  history: orm
    .select({
      id: transactions.id,
      date: transactions.date,
      accountId: postings.accountId,
      kind: accounts.kind,
      cents: postings.amountCents,
      currency: postings.currency,
    })
    .from(postings)
    .innerJoin(transactions, eq(transactions.id, postings.transactionId))
    .innerJoin(accounts, eq(accounts.id, postings.accountId))
    .where(
      and(
        isNull(transactions.deletedAt),
        inArray(
          transactions.id,
          orm
            .select({ id: postings.transactionId })
            .from(postings)
            .where(ne(postings.currency, sql.placeholder('home'))),
        ),
      ),
    )
    .orderBy(transactions.date, transactions.id, postings.position)
    .prepare(),
  // Every rate the ledger holds, by day: for a spend with no cost, and money I didn't buy.
  rates: orm.select().from(rates).where(isNull(rates.deletedAt)).prepare(),
  // How many rows this connection has changed: any write moves it, so a reading can't outlive one.
  changes: db.prepare<[], { changes: number }>('SELECT total_changes() AS changes'),
}))

/** What a currency I hold cost me, and the rates beside it: how a spend converts. */
type Reading = {
  pools: Pools
  book: RateBook
  /** Every live rate document, as the ledger holds it: the day rates are read from these. */
  rates: readonly RateDoc[]
  /** Every transaction with a posting in another currency, as a row reads it. */
  transactions: IdentifiedTransaction[]
  kindOf: (accountId: string) => AccountKind | undefined
}

/** One spend's money in the home currency, and how good the rate it took is. */
type Amount = {
  amount: string
  mark: Mark
  /** Why the rate is a guess: for a borrowed or missing one, and no other. */
  guess?: Guess
  /** The sure rate it took: for cost, mine or estimate, and no other. */
  used?: Used
  /** Its own amount, for a missing one or any with no home, and no other. */
  uncounted?: Money
}

/** The reading in hand for a connection, and the write count it was made at. */
const kept = new WeakMap<Database.Database, { changes: number; reading: Reading }>()

/** A leg's own money, as a figure that couldn't count it says it. */
const ownOf = (leg: { cents: number; currency: string }): Money => ({
  amount: format(leg.cents),
  currency: leg.currency,
})

/** The legs a spend counts: a converted one's charge, in what it paid, else each category's. */
function countedOf<L extends ShapeLeg>(
  legs: readonly L[],
  shape: Shape,
  kindOf: (accountId: string) => AccountKind | undefined,
): L[] {
  if (shape.shape !== 'converted') return legs.filter((leg) => kindOf(leg.accountId) === 'category')
  const { from, to } = shape
  return legs
    .filter((leg) => leg.accountId === to.accountId)
    .map((leg) => ({ ...leg, cents: -from.cents, currency: from.currency }))
}

/** Why a rate is a guess: the day and currency a fetch asks for, and the day it borrowed. */
function guessOf(
  leg: { currency: string; date: string },
  rate: Extract<MarkedRate, { mark: 'borrowed' | 'missing' }>,
): Guess {
  if (rate.mark === 'missing') {
    return rate.arrived === undefined
      ? { date: leg.date, currency: leg.currency, from: null }
      : { date: rate.arrived, currency: leg.currency, from: null, came: true }
  }
  // Money that came at another day's rate is fixed on the day it came, in its currency.
  const wanted = rate.arrival ?? { currency: leg.currency, arrived: leg.date, rate: rate.rate }
  const from = { date: rate.day, rate: significant(wanted.rate, 4) }
  return {
    date: wanted.arrived,
    currency: wanted.currency,
    from,
    ...(rate.arrival === undefined ? {} : { came: true }),
  }
}

/**
 * Each spend's money in a category from `start` to `end`, both days in it, in the home currency.
 * Transfers between my accounts, income and starting balances go to no category, so they are not
 * spending. A spend in another currency counts what it cost me, at the best rate there is, and
 * says how good that rate is; one with none counts nothing, marked `missing`. With no home,
 * nothing converts: each counts 0.00, unmarked, and says its own money.
 */
export function spendingIn(
  db: Database.Database,
  { start, end }: InputOf<'report.spending'>,
): Outcome<Values['report.spending']> {
  for (const date of [start, end]) {
    if (!isCalendarDate(date)) return failure('DATE_INVALID', { date })
  }
  if (end < start) return failure('DATE_INVALID', { date: end })

  const home = homeCurrencyIn(db)
  const spent: Values['report.spending']['spent'] = []
  /** The reading this call is using, asked for once, by the first spend in another currency. */
  let reading: Reading | null = null
  /** A leg's money in the home currency, and how good the rate it took there is. */
  const amountOf = (leg: { cents: number; currency: string; date: string }): Amount => {
    // With no home nothing converts: each spend is its own money, uncounted, with no mark to fix.
    if (home === null) return { amount: format(0), mark: 'exact', uncounted: ownOf(leg) }
    if (leg.currency === home) return { amount: format(leg.cents), mark: 'exact' }
    reading ??= readingIn(db, home)
    const { pools, book } = reading
    const rate = rateFor({ currency: leg.currency, date: leg.date, own: null }, pools, book, home)
    // A spend with no rate at all adds nothing to the sums it is in.
    if (rate.mark === 'missing') {
      return {
        amount: format(0),
        mark: rate.mark,
        guess: guessOf(leg, rate),
        uncounted: ownOf(leg),
      }
    }
    const amount = format(convert(leg.cents, rate.rate))
    if (rate.mark === 'borrowed') return { amount, mark: rate.mark, guess: guessOf(leg, rate) }
    return {
      amount,
      mark: rate.mark,
      used: { date: leg.date, currency: leg.currency, rate: significant(rate.rate, 4) },
    }
  }

  const byTransaction = Map.groupBy(statements(db).postingsIn.all({ start, end }), (p) => p.id)
  for (const [id, posted] of byTransaction) {
    const accountKinds = new Map(posted.map((p) => [p.accountId, p.kind]))
    const kindOf = (accountId: string) => accountKinds.get(accountId)
    const shape = shapeOf(posted, kindOf)
    for (const leg of countedOf(posted, shape, kindOf)) {
      // A spend with no category reports as unsorted, `''`.
      const category = leg.pathKey === UNSORTED.path ? '' : nameOf(leg.path)
      spent.push({ id, category, ...amountOf(leg) })
    }
  }
  return { ok: true, value: { currency: home, spent } }
}

/** What each currency but home cost me on `date`, as how much of it one of home bought. */
export function heldCostsIn(
  db: Database.Database,
  { date }: InputOf<'report.costs'>,
): Outcome<Values['report.costs']> {
  if (!isCalendarDate(date)) return failure('DATE_INVALID', { date })
  const home = homeCurrencyIn(db)
  // No home, nothing to cost in: the pools are empty, and nothing is read.
  if (home === null) return { ok: true, value: { costs: [] } }
  const { pools } = readingIn(db, home)
  // The pool holds every currency but home.
  const costs: Values['report.costs']['costs'] = [...pools.keys()]
    .sort((a, b) => (a < b ? -1 : 1))
    .map((currency) => {
      const day = costOn(pools, currency, date)
      // Worth spent to nothing priced only the spend that emptied it: what is left has no cost.
      if (day === null || day.rate === null || day.lapsed === true) return { currency, rate: null }
      const rate = significant(invert(day.rate), 4)
      return day.borrowed === undefined ? { currency, rate } : { currency, rate, borrowed: true }
    })
  return { ok: true, value: { costs } }
}

/** The arrivals `currency`'s cost on `date` comes from, oldest first. */
export function heldCostRowsIn(
  db: Database.Database,
  { currency, date }: InputOf<'report.costRows'>,
): Outcome<Values['report.costRows']> {
  if (!isCalendarDate(date)) return failure('DATE_INVALID', { date })
  if (!isValidCurrency(currency)) return failure('UNSUPPORTED_CURRENCY', { currency })
  const home = homeCurrencyIn(db)
  if (home === null) return { ok: true, value: { rows: [] } }
  const { transactions, kindOf, book } = readingIn(db, home)
  const found = costRowsOf(transactions, kindOf, home, worthFrom(book), currency, date)
  const rows = found.map((row) => ({
    id: row.id,
    date: row.date,
    got: { amount: format(row.got.cents), currency: row.got.currency },
    paid:
      row.paid === null ? null : { amount: format(row.paid.cents), currency: row.paid.currency },
    ...(row.worth === undefined
      ? {}
      : { worth: { amount: format(row.worth.cents), currency: home, from: row.worth.from } }),
    start: row.start,
    costed: row.costed,
  }))
  return { ok: true, value: { rows } }
}

/**
 * Each day `currency` needed a rate and had none, with the day it borrowed or null: a spend's
 * guess anywhere in the ledger, and money I didn't buy held on `date` that arrived that day.
 */
function gapsIn(
  reading: Reading,
  home: string,
  currency: string,
  date: string,
): Map<string, string | null> {
  const { pools, book, transactions, kindOf } = reading
  const gaps = new Map<string, string | null>()
  for (const transaction of transactions) {
    const shape = shapeOf(transaction.legs, kindOf)
    for (const leg of countedOf(transaction.legs, shape, kindOf)) {
      if (leg.currency === home) continue
      const at = { currency: leg.currency, date: transaction.date }
      const rate = rateFor({ ...at, own: null }, pools, book, home)
      if (rate.mark !== 'borrowed' && rate.mark !== 'missing') continue
      const guess = guessOf(at, rate)
      if (guess.currency === currency) gaps.set(guess.date, guess.from?.date ?? null)
    }
  }
  for (const row of costRowsOf(transactions, kindOf, home, worthFrom(book), currency, date)) {
    // Money I didn't buy: no worth where no day has a rate, and a `from` where it borrowed one.
    if (row.paid !== null) continue
    if (row.worth === undefined) gaps.set(row.date, null)
    else if (row.worth.from !== null) gaps.set(row.date, row.worth.from)
  }
  return gaps
}

/** The rates the ledger holds for `currency`, and the days it had none: newest first. */
export function dayRatesIn(
  db: Database.Database,
  { currency, date }: InputOf<'report.dayRates'>,
): Outcome<Values['report.dayRates']> {
  if (!isCalendarDate(date)) return failure('DATE_INVALID', { date })
  if (!isValidCurrency(currency)) return failure('UNSUPPORTED_CURRENCY', { currency })
  const home = homeCurrencyIn(db)
  if (home === null) return { ok: true, value: { rates: [] } }
  const reading = readingIn(db, home)
  const rates: Values['report.dayRates']['rates'] = []
  for (const doc of reading.rates) {
    const paired =
      (doc.from === currency && doc.to === home) || (doc.from === home && doc.to === currency)
    if (!paired) continue
    const read = readRate(doc.rate)
    if (!read.ok) continue
    const rate = significant(doc.from === home ? read.value : invert(read.value), 4)
    rates.push({ id: doc.id, date: doc.date, rate, typed: doc.origin.source === 'manual' })
  }
  for (const [day, from] of gapsIn(reading, home, currency, date)) {
    rates.push({ id: `gap-${day}`, date: day, from })
  }
  rates.sort((a, b) => {
    if (a.date !== b.date) return a.date < b.date ? 1 : -1
    return Number('typed' in b && b.typed) - Number('typed' in a && a.typed)
  })
  return { ok: true, value: { rates } }
}

/**
 * The pool and the book for `db`, in `home`: the reading in hand while no write has moved the
 * ledger since it was made, else one read from the whole ledger, which every week then shares.
 */
function readingIn(db: Database.Database, home: string): Reading {
  const found = statements(db)
  const changes = found.changes.get()?.changes ?? 0
  const inHand = kept.get(db)
  if (inHand !== undefined && inHand.changes === changes) return inHand.reading
  const reading = readingOf(found, home)
  kept.set(db, { changes, reading })
  return reading
}

/** The pool and the book of every currency, from the whole ledger, in `home`. */
function readingOf(found: ReturnType<typeof statements>, home: string): Reading {
  const kindByAccount = new Map<string, AccountKind>()
  const byTransaction = new Map<string, { id: string; date: string; legs: ShapeLeg[] }>()
  for (const row of found.history.all({ home })) {
    kindByAccount.set(row.accountId, row.kind)
    const leg = { accountId: row.accountId, cents: row.cents, currency: row.currency }
    const group = byTransaction.get(row.id)
    if (group === undefined) byTransaction.set(row.id, { id: row.id, date: row.date, legs: [leg] })
    else group.legs.push(leg)
  }
  const docs = found.rates.all().map((row) => rateOf(row).doc)
  const kindOf = (accountId: string) => kindByAccount.get(accountId)
  const transactions: IdentifiedTransaction[] = [...byTransaction.values()]
  const book = rateBookOf(docs, home)
  return {
    transactions,
    kindOf,
    // Money I didn't buy is worth its day's rate, so the pool reads the book.
    pools: poolsOf(transactions, kindOf, home, worthFrom(book)),
    book,
    rates: docs,
  }
}

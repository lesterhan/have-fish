// The shared builders both pool test files use: the kinds and accounts they name, the transactions they spend, and the worth they hold.

import type { AccountKind } from './account-kind'
import { addDays } from './calendar-date'
import {
  type CostRow,
  costOn,
  costRowsOf,
  type IdentifiedTransaction,
  type PoolDay,
  type Pools,
  type PoolTransaction,
  type Worth,
  type WorthOn,
} from './pool'
import type { ShapeLeg } from './shapes'

// One account of each kind the examples name, by its letter.
const KINDS: Record<string, AccountKind> = {
  w: 'bank',
  w2: 'cash',
  c: 'bank',
  v: 'card',
  j: 'bank',
  x: 'conversion',
  o: 'opening',
  i: 'income',
  f: 'category',
  fee: 'category',
}
export const kindOf = (accountId: string) => KINDS[accountId]

export const leg = (accountId: string, cents: number, currency: string): ShapeLeg => ({
  accountId,
  cents,
  currency,
})
export const tx = (date: string, ...legs: ShapeLeg[]): PoolTransaction => ({ date, legs })

export const HOME = 'CAD'

/** No day has a rate: money I didn't buy is of unknown cost. */
export const NO_WORTH: WorthOn = () => null

/** The worth each `${currency} ${date}` is given, and the day it came from: the pool's book. */
export const stubWorth =
  (named: Record<string, Worth>): WorthOn =>
  (currency, date) =>
    named[`${currency} ${date}`] ?? null

/** 1.45 for one `currency` on `date`, typed for its own day: an arrival's rate of its own. */
export const typedOn = (date: string, currency = 'EUR'): WorthOn =>
  stubWorth({ [`${currency} ${date}`]: { rate: { num: 29n, den: 20n }, day: date } })

/** A worth stub: answers any EUR arriving on 2026-11-02 with 1.50 borrowed from the day after. */
export const BORROWED_WORTH = stubWorth({
  'EUR 2026-11-02': { rate: { num: 3n, den: 2n }, day: '2026-11-03' },
})

/** The day `costOn` answers, which a test expects to be there. */
export const day = (all: Pools, currency: string, date: string): PoolDay => {
  const found = costOn(all, currency, date)
  if (found === null) throw new Error(`nothing was held in ${currency} on ${date}`)
  return found
}

/** `paid` home cents buying `cents` of `currency` into `accountId` on `date`, through `x`. */
export const boughtWithCad = (
  date: string,
  accountId: string,
  currency: string,
  cents: number,
  paid: number,
): PoolTransaction =>
  tx(
    date,
    leg(accountId, cents, currency),
    leg('x', -cents, currency),
    leg('x', paid, 'CAD'),
    leg('c', -paid, 'CAD'),
  )

/** `cents` of `currency` spent from `accountId` to `f` on `date`. */
export const spend = (
  date: string,
  cents: number,
  accountId = 'w',
  currency = 'EUR',
): PoolTransaction => tx(date, leg('f', cents, currency), leg(accountId, -cents, currency))

/** A card owing `cents` of `currency`, which cost `paid` home cents, on `date`. */
export const owedAt = (
  date: string,
  accountId: string,
  currency: string,
  cents: number,
  paid: number,
) =>
  tx(
    date,
    leg(accountId, -cents, currency),
    leg('x', cents, currency),
    leg('x', -paid, 'CAD'),
    leg('o', paid, 'CAD'),
  )

/** `cents` of `currency` started into `accountId` on `date`, at `paid` home cents when given. */
export const startedAt = (
  date: string,
  accountId: string,
  currency: string,
  cents: number,
  paid?: number,
): PoolTransaction =>
  paid === undefined
    ? tx(date, leg(accountId, cents, currency), leg('o', -cents, currency))
    : tx(
        date,
        leg(accountId, cents, currency),
        leg('x', -cents, currency),
        leg('x', paid, 'CAD'),
        leg('o', -paid, 'CAD'),
      )

/** `cents` of `currency` income into `w` on `date`: money I didn't buy. */
export const earned = (date: string, cents: number, currency = 'EUR'): PoolTransaction =>
  tx(date, leg('w', cents, currency), leg('i', -cents, currency))

/** `euros` changed into `yen` of JPY on `date`, through the conversion account. */
export const carriedInto = (date: string, euros: number, yen: number): PoolTransaction =>
  tx(
    date,
    leg('j', yen, 'JPY'),
    leg('x', -yen, 'JPY'),
    leg('x', euros, 'EUR'),
    leg('w', -euros, 'EUR'),
  )

/** Fifty thousand transactions over ten years: one in ten an exchange from CAD, the rest spends. */
export function tenYears(): PoolTransaction[] {
  return Array.from({ length: 50_000 }, (_, i) => {
    const date = addDays('2016-01-01', Math.floor((i * 3650) / 50000))
    const euros = Math.floor(i / 10) % 2 === 0
    if (i % 10 === 0) {
      return euros
        ? boughtWithCad(date, 'w', 'EUR', 15000, 20000)
        : boughtWithCad(date, 'j', 'JPY', 1600000, 20000)
    }
    return euros ? spend(date, 500) : tx(date, leg('f', 40000, 'JPY'), leg('j', -40000, 'JPY'))
  })
}

/** The transactions, each identified as t1, t2, … in the order given. */
export const identified = (transactions: readonly PoolTransaction[]): IdentifiedTransaction[] =>
  transactions.map((transaction, i) => ({ ...transaction, id: `t${i + 1}` }))

/** What `currency`'s cost on `date` lists, worth as `worthOn` says. */
export const rows = (
  transactions: readonly PoolTransaction[],
  currency: string,
  date: string,
  worthOn: WorthOn = NO_WORTH,
): CostRow[] => costRowsOf(identified(transactions), kindOf, HOME, worthOn, currency, date)

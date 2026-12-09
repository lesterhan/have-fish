import { describe, expect, it } from 'vitest'
import type { AccountKind } from './account-kind'
import { addDays } from './calendar-date'
import {
  type BorrowedWorth,
  type CostRow,
  costOn,
  costRowsOf,
  type IdentifiedTransaction,
  type PoolDay,
  type Pools,
  type PoolTransaction,
  poolsOf,
  type Worth,
  type WorthOn,
} from './pool'
import { convert, type Rate, significant } from './rates'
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
const kindOf = (accountId: string) => KINDS[accountId]

const leg = (accountId: string, cents: number, currency: string): ShapeLeg => ({
  accountId,
  cents,
  currency,
})
const tx = (date: string, ...legs: ShapeLeg[]): PoolTransaction => ({ date, legs })

const HOME = 'CAD'

/** No day has a rate: money I didn't buy is of unknown cost. */
const NO_WORTH: WorthOn = () => null
const pools = (transactions: readonly PoolTransaction[], worthOn: WorthOn = NO_WORTH): Pools =>
  poolsOf(transactions, kindOf, HOME, worthOn)

/** The worth each `${currency} ${date}` is given, and the day it came from: the pool's book. */
const stubWorth =
  (named: Record<string, Worth>): WorthOn =>
  (currency, date) =>
    named[`${currency} ${date}`] ?? null

/** 1.45 for a euro on `date`, typed for its own day: an arrival's rate of its own. */
const typedOn = (date: string): WorthOn =>
  stubWorth({ [`EUR ${date}`]: { rate: { num: 29n, den: 20n }, day: date } })

/** 0.009 for a yen on `date`, typed for its own day: an arrival's rate of its own. */
const typedYenOn = (date: string): WorthOn =>
  stubWorth({ [`JPY ${date}`]: { rate: { num: 9n, den: 1000n }, day: date } })

/** A worth stub: answers any EUR arriving on 2026-11-02 with 1.50 borrowed from the day after. */
const BORROWED_WORTH = stubWorth({
  'EUR 2026-11-02': { rate: { num: 3n, den: 2n }, day: '2026-11-03' },
})

/** What BORROWED_WORTH makes of the income's money: its currency, its day and the rate it took. */
const BORROWED: BorrowedWorth = {
  currency: 'EUR',
  arrived: '2026-11-02',
  from: '2026-11-03',
  rate: { num: 3n, den: 2n },
}

/** The day `costOn` answers, which a test expects to be there. */
const day = (all: Pools, currency: string, date: string): PoolDay => {
  const found = costOn(all, currency, date)
  if (found === null) throw new Error(`nothing was held in ${currency} on ${date}`)
  return found
}

/** The rate of a day, which a test expects to be there. */
const rateOf = (held: PoolDay): Rate => {
  if (held.rate === null) throw new Error(`${held.date} has no rate`)
  return held.rate
}

/** `paid` home cents buying `cents` of `currency` into `accountId` on `date`, through `x`. */
const boughtWithCad = (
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

/** `cents` of EUR spent from `accountId` to `f` on `date`. */
const spend = (date: string, cents: number, accountId = 'w'): PoolTransaction =>
  tx(date, leg('f', cents, 'EUR'), leg(accountId, -cents, 'EUR'))

/** 200 CAD into 150 EUR on 05-01, through the conversion account. */
const ONE = [boughtWithCad('2026-05-01', 'w', 'EUR', 15000, 20000)]

/** (ONE), then 100 of those EUR spent on 05-03. */
const SPEND_KEEPS = [...ONE, spend('2026-05-03', 10000)]

/** 200 CAD into 138 EUR on 05-07, through the conversion account. */
const SECOND_EXCHANGE = boughtWithCad('2026-05-07', 'w', 'EUR', 13800, 20000)

/** (SPEND_KEEPS), then (SECOND_EXCHANGE), its 2.00 fee a spend apart. */
const EXAMPLE = [
  ...SPEND_KEEPS,
  SECOND_EXCHANGE,
  tx('2026-05-07', leg('fee', 200, 'CAD'), leg('c', -200, 'CAD')),
]

/** EUR started with on 04-01, of no known cost. */
const UNKNOWN_START = [tx('2026-04-01', leg('w', 20000, 'EUR'), leg('o', -20000, 'EUR'))]

/** (UNKNOWN_START), (ONE), then the 05-03 spend: 50 EUR known, 200 not. */
const POOL_FIRST = [...UNKNOWN_START, ...ONE, spend('2026-05-03', 10000)]

/** (POOL_FIRST), then 80 EUR spent on 05-04, past the known money. */
const PAST_KNOWN = [...POOL_FIRST, spend('2026-05-04', 8000)]

/** A card kept to EUR, owed 200 that cost 300 CAD, on the day given. */
const owedStart = (date: string) => owedAt(date, 'v', 'EUR', 20000, 30000)

/** A card owing `cents` of `currency`, which cost `paid` home cents, on `date`. */
const owedAt = (date: string, accountId: string, currency: string, cents: number, paid: number) =>
  tx(
    date,
    leg(accountId, -cents, currency),
    leg('x', cents, currency),
    leg('x', -paid, 'CAD'),
    leg('o', paid, 'CAD'),
  )

/** `cents` of `currency` started into `accountId` on `date`, at `paid` home cents when given. */
const startedAt = (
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

/** `cents` of EUR income into `w` on `date`. */
const earned = (date: string, cents: number): PoolTransaction =>
  tx(date, leg('w', cents, 'EUR'), leg('i', -cents, 'EUR'))

/** `cents` of JPY income into `accountId` on `date`: money I didn't buy. */
const freeYen = (date: string, cents: number, accountId = 'w2'): PoolTransaction =>
  tx(date, leg(accountId, cents, 'JPY'), leg('i', -cents, 'JPY'))

/** `cents` of JPY spent from `accountId` to `f` on `date`. */
const yenSpend = (date: string, cents: number, accountId = 'w2'): PoolTransaction =>
  tx(date, leg('f', cents, 'JPY'), leg(accountId, -cents, 'JPY'))

/** 100 EUR spent on the card on 05-01, then 140 CAD paid in on 05-02 to settle it. */
const PAYS_DEBT = [
  spend('2026-05-01', 10000, 'v'),
  boughtWithCad('2026-05-02', 'v', 'EUR', 10000, 14000),
]

/** 100 EUR of the pool changed into 16,000 JPY on `date`, through the conversion account. */
const chainInto = (date: string) => carriedInto(date, 10000, 1600000)

/** `euros` changed into `yen` of JPY on `date`, through the conversion account. */
const carriedInto = (date: string, euros: number, yen: number): PoolTransaction =>
  tx(
    date,
    leg('j', yen, 'JPY'),
    leg('x', -yen, 'JPY'),
    leg('x', euros, 'EUR'),
    leg('w', -euros, 'EUR'),
  )

/** Fifty thousand transactions over ten years: one in ten an exchange from CAD, the rest spends. */
function tenYears(): PoolTransaction[] {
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
const identified = (transactions: readonly PoolTransaction[]): IdentifiedTransaction[] =>
  transactions.map((transaction, i) => ({ ...transaction, id: `t${i + 1}` }))

/** What `currency`'s cost on `date` lists, worth as `worthOn` says. */
const rows = (
  transactions: readonly PoolTransaction[],
  currency: string,
  date: string,
  worthOn: WorthOn = NO_WORTH,
): CostRow[] => costRowsOf(identified(transactions), kindOf, HOME, worthOn, currency, date)

describe('what a currency cost me', () => {
  it('one exchange out of the home currency sets the rate', () => {
    expect(day(pools(ONE), 'EUR', '2026-05-01')).toEqual({
      date: '2026-05-01',
      rate: { num: 4n, den: 3n },
      known: 15000,
      unknown: 0,
    })
  })

  it('a spend lowers what is held and leaves the rate', () => {
    const held = day(pools(SPEND_KEEPS), 'EUR', '2026-05-03')
    expect(held.rate).toEqual(day(pools(ONE), 'EUR', '2026-05-01').rate)
    expect(held.known).toBe(5000)
  })

  it('a second exchange averages what is still held with what arrived', () => {
    expect(day(pools(EXAMPLE), 'EUR', '2026-05-07')).toEqual({
      date: '2026-05-07',
      rate: { num: 26666666667n, den: 18800000000n },
      known: 18800,
      unknown: 0,
    })
  })

  it('shows the average to five figures: 1.4184, and 1.3333 before', () => {
    const all = pools(EXAMPLE)
    expect(significant(rateOf(day(all, 'EUR', '2026-05-07')), 5)).toBe('1.4184')
    expect(significant(rateOf(day(all, 'EUR', '2026-05-01')), 5)).toBe('1.3333')
  })

  it('converts 100 EUR at the average into 14,184 cents', () => {
    expect(convert(10000, rateOf(day(pools(EXAMPLE), 'EUR', '2026-05-07')))).toBe(14184)
  })

  it('a day between two of them takes the one before it', () => {
    expect(day(pools(EXAMPLE), 'EUR', '2026-05-05')).toEqual({
      date: '2026-05-03',
      rate: { num: 4n, den: 3n },
      known: 5000,
      unknown: 0,
    })
  })

  it('a day before the first of them answers null', () => {
    expect(costOn(pools(EXAMPLE), 'EUR', '2026-04-30')).toBeNull()
  })

  it('the home currency is never pooled', () => {
    expect(costOn(pools(EXAMPLE), 'CAD', '2026-05-07')).toBeNull()
  })

  it('moving money between my accounts changes nothing', () => {
    const moved = [...EXAMPLE, tx('2026-05-04', leg('w2', 5000, 'EUR'), leg('w', -5000, 'EUR'))]
    expect(pools(moved).get('EUR')).toEqual(pools(EXAMPLE).get('EUR'))
  })

  it('an awaiting spend moves nothing: the yen reads as with no transaction at all', () => {
    const waiting = tx(
      '2026-05-03',
      leg('f', 840000, 'JPY'),
      leg('x', -840000, 'JPY'),
      leg('x', 0, 'CAD'),
      leg('v', 0, 'CAD'),
    )
    expect(pools([waiting])).toEqual(pools([]))
  })

  it("a spend listed before its day's exchange takes the rate after it", () => {
    const spendFirst = [spend('2026-05-01', 10000), ...ONE]
    expect(day(pools(spendFirst), 'EUR', '2026-05-01')).toEqual({
      date: '2026-05-01',
      rate: { num: 4n, den: 3n },
      known: 5000,
      unknown: 0,
    })
  })

  it('the order the transactions come in changes nothing', () => {
    expect(pools([...EXAMPLE].reverse())).toEqual(pools(EXAMPLE))
  })

  it('a start with no cost is held apart, with no rate', () => {
    expect(day(pools(UNKNOWN_START), 'EUR', '2026-04-01')).toEqual({
      date: '2026-04-01',
      rate: null,
      known: 0,
      unknown: 20000,
      unpriced: '2026-04-01',
    })
  })

  it('a spend uses known-cost money first and the rate holds', () => {
    expect(day(pools(POOL_FIRST), 'EUR', '2026-05-03')).toEqual({
      date: '2026-05-03',
      rate: { num: 4n, den: 3n },
      known: 5000,
      unknown: 20000,
    })
  })

  it('what is left is of unknown cost, past the known money', () => {
    expect(day(pools(PAST_KNOWN), 'EUR', '2026-05-04')).toEqual({
      date: '2026-05-04',
      rate: { num: 4n, den: 3n },
      known: 0,
      unknown: 17000,
    })
  })

  it('an arrival after the known money is gone prices itself alone', () => {
    const held = day(pools([...PAST_KNOWN, SECOND_EXCHANGE]), 'EUR', '2026-05-07')
    expect(significant(rateOf(held), 5)).toBe('1.4493')
    expect(held.known).toBe(13800)
  })

  it('income arrives of unknown cost, with no rate', () => {
    expect(
      day(
        pools([tx('2026-05-01', leg('w', 10000, 'EUR'), leg('i', -10000, 'EUR'))]),
        'EUR',
        '2026-05-01',
      ),
    ).toEqual({
      date: '2026-05-01',
      rate: null,
      known: 0,
      unknown: 10000,
      unpriced: '2026-05-01',
    })
  })

  it('a refund is of unknown cost beside what is held at a cost', () => {
    const refunded = [...ONE, tx('2026-05-02', leg('w', 1000, 'EUR'), leg('f', -1000, 'EUR'))]
    expect(day(pools(refunded), 'EUR', '2026-05-02')).toEqual({
      date: '2026-05-02',
      rate: { num: 4n, den: 3n },
      known: 15000,
      unknown: 1000,
    })
  })

  it('a start with its cost sets the rate', () => {
    const started = [
      tx(
        '2026-04-01',
        leg('w', 20000, 'EUR'),
        leg('x', -20000, 'EUR'),
        leg('x', 30000, 'CAD'),
        leg('o', -30000, 'CAD'),
      ),
    ]
    expect(day(pools(started), 'EUR', '2026-04-01')).toEqual({
      date: '2026-04-01',
      rate: { num: 3n, den: 2n },
      known: 20000,
      unknown: 0,
    })
  })

  it('a start I owe lowers what is held and sets the rate where there is none', () => {
    expect(day(pools([owedStart('2026-04-01')]), 'EUR', '2026-04-01')).toEqual({
      date: '2026-04-01',
      rate: { num: 3n, den: 2n },
      known: 0,
      unknown: -20000,
    })
  })

  it('a debt takes known-cost money first and leaves the rate', () => {
    expect(day(pools([...ONE, owedStart('2026-05-02')]), 'EUR', '2026-05-02')).toEqual({
      date: '2026-05-02',
      rate: { num: 4n, den: 3n },
      known: 0,
      unknown: -5000,
    })
  })

  it('euros changed into yen carry what the known euros cost', () => {
    const held = day(pools([...ONE, chainInto('2026-05-03')]), 'JPY', '2026-05-03')
    expect(significant(rateOf(held), 4)).toBe('0.008333')
    expect(held.known).toBe(1600000)
  })

  it("the euros' pool shows what the exchange took", () => {
    expect(day(pools([...ONE, chainInto('2026-05-03')]), 'EUR', '2026-05-03')).toEqual({
      date: '2026-05-03',
      rate: { num: 4n, den: 3n },
      known: 5000,
      unknown: 0,
    })
  })

  it('euros of unknown cost give yen of unknown cost', () => {
    expect(day(pools([...UNKNOWN_START, chainInto('2026-05-03')]), 'JPY', '2026-05-03')).toEqual({
      date: '2026-05-03',
      rate: null,
      known: 0,
      unknown: 1600000,
    })
  })

  it('a yen arrival listed before the euros takes its cost as the day orders it', () => {
    const held = day(pools([chainInto('2026-05-01'), ...ONE]), 'JPY', '2026-05-01')
    expect(significant(rateOf(held), 4)).toBe('0.008333')
  })

  it('an exchange into the home currency takes from the currency that left', () => {
    const soldBack = [
      ...ONE,
      tx(
        '2026-05-02',
        leg('c', 7000, 'CAD'),
        leg('x', -7000, 'CAD'),
        leg('x', 5000, 'EUR'),
        leg('w', -5000, 'EUR'),
      ),
    ]
    expect(day(pools(soldBack), 'EUR', '2026-05-02')).toEqual({
      date: '2026-05-02',
      rate: { num: 4n, den: 3n },
      known: 10000,
      unknown: 0,
    })
  })

  it("a debt listed before its day's exchange departs after it", () => {
    const debtFirst = [owedStart('2026-05-01'), ...ONE]
    expect(day(pools(debtFirst), 'EUR', '2026-05-01')).toEqual({
      date: '2026-05-01',
      rate: { num: 4n, den: 3n },
      known: 0,
      unknown: -5000,
    })
  })

  it('money of a known cost paid in settles what I owe', () => {
    expect(day(pools(PAYS_DEBT), 'EUR', '2026-05-02')).toEqual({
      date: '2026-05-02',
      rate: { num: 7n, den: 5n },
      known: 0,
      unknown: 0,
    })
  })

  it("the euros that settled a debt don't weigh the next average", () => {
    const settled = [...PAYS_DEBT, boughtWithCad('2026-05-05', 'w', 'EUR', 15000, 20000)]
    expect(day(pools(settled), 'EUR', '2026-05-05')).toEqual({
      date: '2026-05-05',
      rate: { num: 4n, den: 3n },
      known: 15000,
      unknown: 0,
    })
  })

  it('what is left over after a debt is held at its share of the cost', () => {
    const part = [
      spend('2026-05-01', 10000, 'v'),
      boughtWithCad('2026-05-02', 'w', 'EUR', 15000, 20000),
    ]
    expect(day(pools(part), 'EUR', '2026-05-02')).toEqual({
      date: '2026-05-02',
      rate: { num: 6666666667n, den: 5000000000n },
      known: 5000,
      unknown: 0,
    })
  })

  it("an exchange into a debt's currency settles part of it and leaves the rate", () => {
    const paid = [owedStart('2026-04-01'), ...ONE]
    expect(day(pools(paid), 'EUR', '2026-05-01')).toEqual({
      date: '2026-05-01',
      rate: { num: 3n, den: 2n },
      known: 0,
      unknown: -5000,
    })
  })

  it('a converted spend uses known-cost money and leaves the paid currency out', () => {
    const converted = [
      ...ONE,
      tx(
        '2026-05-02',
        leg('f', 400000, 'JPY'),
        leg('x', -400000, 'JPY'),
        leg('x', 2500, 'EUR'),
        leg('v', -2500, 'EUR'),
      ),
    ]
    const all = pools(converted)
    expect(day(all, 'EUR', '2026-05-02').known).toBe(12500)
    expect(costOn(all, 'JPY', '2026-05-02')).toBeNull()
  })

  it('one bank holding both currencies sets the rate from the two legs', () => {
    const inOneBank = [
      tx(
        '2026-05-01',
        leg('w', 8000, 'EUR'),
        leg('x', -8000, 'EUR'),
        leg('x', 10000, 'CAD'),
        leg('w', -10000, 'CAD'),
      ),
    ]
    expect(day(pools(inOneBank), 'EUR', '2026-05-01')).toEqual({
      date: '2026-05-01',
      rate: { num: 5n, den: 4n },
      known: 8000,
      unknown: 0,
    })
  })

  it('euros whose known money is used up give yen of unknown cost', () => {
    const all = pools([...PAST_KNOWN, chainInto('2026-05-05')])
    expect(day(all, 'JPY', '2026-05-05')).toEqual({
      date: '2026-05-05',
      rate: null,
      known: 0,
      unknown: 1600000,
    })
    expect(day(all, 'EUR', '2026-05-05')).toEqual({
      date: '2026-05-05',
      rate: { num: 4n, den: 3n },
      known: 0,
      unknown: 7000,
    })
  })

  it('only the share of yen bought with known-cost euros carries a cost', () => {
    const all = pools([...POOL_FIRST, chainInto('2026-05-04')])
    const held = day(all, 'JPY', '2026-05-04')
    expect(held.known).toBe(800000)
    expect(held.unknown).toBe(800000)
    expect(significant(rateOf(held), 4)).toBe('0.008333')
    expect(day(all, 'EUR', '2026-05-04')).toEqual({
      date: '2026-05-04',
      rate: { num: 4n, den: 3n },
      known: 0,
      unknown: 15000,
    })
  })

  it('pools fifty thousand transactions over ten years, warm, in under 250 ms', () => {
    const transactions = tenYears()
    pools(transactions)
    const began = performance.now()
    pools(transactions)
    // Measured at about 17 ms warm; the bound is loose so a slow runner doesn't fail it.
    expect(performance.now() - began).toBeLessThan(250)
  })
})

describe('money I didn’t buy', () => {
  it('income is worth its day’s rate', () => {
    const all = pools([earned('2026-11-02', 10000)], typedOn('2026-11-02'))

    expect(day(all, 'EUR', '2026-11-02')).toEqual({
      date: '2026-11-02',
      rate: { num: 29n, den: 20n },
      known: 10000,
      unknown: 0,
    })
  })

  it('a start with no cost is worth its day’s rate', () => {
    const all = pools([startedAt('2026-11-02', 'w', 'EUR', 20000)], typedOn('2026-11-02'))

    expect(day(all, 'EUR', '2026-11-02')).toEqual({
      date: '2026-11-02',
      rate: { num: 29n, den: 20n },
      known: 20000,
      unknown: 0,
    })
  })

  it('a refund is worth its day’s rate, weighed as an arrival', () => {
    const all = pools(
      [
        boughtWithCad('2026-11-02', 'w', 'EUR', 15000, 20000),
        tx('2026-11-03', leg('w', 1000, 'EUR'), leg('f', -1000, 'EUR')),
      ],
      typedOn('2026-11-03'),
    )

    expect(day(all, 'EUR', '2026-11-03')).toEqual({
      date: '2026-11-03',
      rate: { num: 429n, den: 320n },
      known: 16000,
      unknown: 0,
    })
  })

  it('each arrival weighs the average by what it holds, not by its rate', () => {
    const all = pools(
      [earned('2026-11-02', 10000), boughtWithCad('2026-11-03', 'w', 'EUR', 15000, 20000)],
      typedOn('2026-11-02'),
    )

    const held = day(all, 'EUR', '2026-11-03')
    expect(rateOf(held)).toEqual({ num: 69n, den: 50n })
    expect(held.known).toBe(25000)
  })

  it('a start whose cost I typed keeps it', () => {
    const all = pools([startedAt('2026-11-02', 'w', 'EUR', 20000, 30000)], typedOn('2026-11-02'))

    expect(rateOf(day(all, 'EUR', '2026-11-02'))).toEqual({ num: 3n, den: 2n })
  })

  it('a refund that only pays a debt sets no rate', () => {
    const all = pools(
      [
        spend('2026-11-02', 10000, 'v'),
        tx('2026-11-03', leg('v', 4000, 'EUR'), leg('f', -4000, 'EUR')),
      ],
      typedOn('2026-11-03'),
    )

    expect(day(all, 'EUR', '2026-11-03')).toEqual({
      date: '2026-11-03',
      rate: null,
      known: 0,
      unknown: -6000,
    })
  })

  it('yen bought with euros I didn’t buy carry their worth', () => {
    const all = pools(
      [earned('2026-11-02', 10000), carriedInto('2026-11-03', 10000, 1600000)],
      typedOn('2026-11-02'),
    )

    const held = day(all, 'JPY', '2026-11-03')
    expect(rateOf(held)).toEqual({ num: 29n, den: 3200n })
    expect(held.known).toBe(1600000)
  })

  it('a day with no rate borrows the nearest, and says which', () => {
    const all = pools([earned('2026-11-02', 10000)], BORROWED_WORTH)

    expect(day(all, 'EUR', '2026-11-02')).toEqual({
      date: '2026-11-02',
      rate: { num: 3n, den: 2n },
      known: 10000,
      unknown: 0,
      borrowed: BORROWED,
    })
  })

  it('a bought arrival blends into a borrowed average, and it stays borrowed', () => {
    const all = pools(
      [earned('2026-11-02', 10000), boughtWithCad('2026-11-04', 'w', 'EUR', 15000, 20000)],
      BORROWED_WORTH,
    )

    const held = day(all, 'EUR', '2026-11-04')
    expect(rateOf(held)).toEqual({ num: 7n, den: 5n })
    expect(held.borrowed).toEqual(BORROWED)
  })

  it('the spend that empties borrowed worth keeps its mark, and the next finds no rate', () => {
    const all = pools(
      [earned('2026-11-02', 10000), spend('2026-11-03', 10000), spend('2026-11-04', 2000)],
      BORROWED_WORTH,
    )

    expect(day(all, 'EUR', '2026-11-03')).toEqual({
      date: '2026-11-03',
      rate: { num: 3n, den: 2n },
      known: 0,
      unknown: 0,
      borrowed: BORROWED,
      lapsed: true,
    })
    expect(day(all, 'EUR', '2026-11-04')).toEqual({
      date: '2026-11-04',
      rate: null,
      known: 0,
      unknown: -2000,
    })
  })

  it('the average starts over at a purchase, and the mark goes', () => {
    const all = pools(
      [
        earned('2026-11-02', 10000),
        spend('2026-11-03', 10000),
        boughtWithCad('2026-11-04', 'w', 'EUR', 15000, 20000),
      ],
      BORROWED_WORTH,
    )

    expect(day(all, 'EUR', '2026-11-04')).toEqual({
      date: '2026-11-04',
      rate: { num: 4n, den: 3n },
      known: 15000,
      unknown: 0,
    })
  })

  it('the mark names the first borrowed arrival, not the latest', () => {
    const all = pools(
      [earned('2026-11-02', 10000), earned('2026-11-06', 5000)],
      stubWorth({
        'EUR 2026-11-02': { rate: { num: 3n, den: 2n }, day: '2026-11-03' },
        'EUR 2026-11-06': { rate: { num: 8n, den: 5n }, day: '2026-11-07' },
      }),
    )

    expect(day(all, 'EUR', '2026-11-06')).toEqual({
      date: '2026-11-06',
      rate: { num: 23n, den: 15n },
      known: 15000,
      unknown: 0,
      borrowed: BORROWED,
    })
  })

  it('yen bought with borrowed euros name the euros’ day and currency', () => {
    const all = pools(
      [earned('2026-11-02', 10000), carriedInto('2026-11-03', 10000, 1600000)],
      BORROWED_WORTH,
    )

    const held = day(all, 'JPY', '2026-11-03')
    expect(rateOf(held)).toEqual({ num: 3n, den: 320n })
    expect(held.borrowed).toEqual(BORROWED)
  })

  it('money that only pays a debt marks nothing', () => {
    const all = pools(
      [
        spend('2026-11-02', 10000, 'v'),
        tx('2026-11-03', leg('v', 4000, 'EUR'), leg('f', -4000, 'EUR')),
      ],
      stubWorth({ 'EUR 2026-11-03': { rate: { num: 3n, den: 2n }, day: '2026-11-04' } }),
    )

    expect(day(all, 'EUR', '2026-11-03')).toEqual({
      date: '2026-11-03',
      rate: null,
      known: 0,
      unknown: -6000,
    })
  })

  it('an average made only of worth ends once none of it is held', () => {
    const all = pools(
      [earned('2026-11-02', 10000), spend('2026-11-04', 10000), spend('2026-11-06', 5000, 'v')],
      typedOn('2026-11-02'),
    )

    expect(day(all, 'EUR', '2026-11-04')).toEqual({
      date: '2026-11-04',
      rate: { num: 29n, den: 20n },
      known: 0,
      unknown: 0,
      lapsed: true,
    })
    expect(day(all, 'EUR', '2026-11-06')).toEqual({
      date: '2026-11-06',
      rate: null,
      known: 0,
      unknown: -5000,
    })
  })

  it('bought money’s rate outlives it, as on main', () => {
    const all = pools([
      boughtWithCad('2026-11-02', 'w', 'EUR', 15000, 20000),
      spend('2026-11-04', 15000),
      spend('2026-11-06', 5000, 'v'),
    ])

    expect(rateOf(day(all, 'EUR', '2026-11-06'))).toEqual({ num: 4n, den: 3n })
  })

  it('an average with any bought money in it keeps its rate', () => {
    const all = pools(
      [
        earned('2026-11-02', 10000),
        boughtWithCad('2026-11-03', 'w', 'EUR', 15000, 20000),
        spend('2026-11-04', 25000),
        spend('2026-11-06', 5000, 'v'),
      ],
      typedOn('2026-11-02'),
    )

    expect(rateOf(day(all, 'EUR', '2026-11-06'))).toEqual({ num: 69n, den: 50n })
  })

  it('yen bought with worth alone end as the worth does', () => {
    const all = pools(
      [
        earned('2026-11-02', 10000),
        carriedInto('2026-11-03', 10000, 1600000),
        tx('2026-11-04', leg('f', 1600000, 'JPY'), leg('j', -1600000, 'JPY')),
        tx('2026-11-06', leg('f', 1000, 'JPY'), leg('j', -1000, 'JPY')),
      ],
      typedOn('2026-11-02'),
    )

    expect(rateOf(day(all, 'JPY', '2026-11-04'))).toEqual({ num: 29n, den: 3200n })
    expect(day(all, 'JPY', '2026-11-06').rate).toBeNull()
  })

  it('worth spent past nothing keeps its rate for that spend, lapsed', () => {
    const all = pools(
      [earned('2026-11-02', 10000), spend('2026-11-06', 15000)],
      typedOn('2026-11-02'),
    )

    expect(day(all, 'EUR', '2026-11-06')).toEqual({
      date: '2026-11-06',
      rate: { num: 29n, den: 20n },
      known: 0,
      unknown: -5000,
      lapsed: true,
    })
  })

  it('bought money spent past nothing keeps its rate, not lapsed', () => {
    const all = pools([
      boughtWithCad('2026-11-02', 'w', 'EUR', 15000, 20000),
      spend('2026-11-06', 20000),
    ])

    expect(day(all, 'EUR', '2026-11-06')).toEqual({
      date: '2026-11-06',
      rate: { num: 4n, den: 3n },
      known: 0,
      unknown: -5000,
    })
  })

  it('a card started owing at a cost keeps its rate after a spend on it', () => {
    const all = pools([owedStart('2026-11-01'), spend('2026-11-02', 1000, 'v')])

    expect(day(all, 'EUR', '2026-11-02')).toEqual({
      date: '2026-11-02',
      rate: { num: 3n, den: 2n },
      known: 0,
      unknown: -21000,
    })
  })

  it('a card started owing past worth still held takes the debt’s cost', () => {
    const transactions = [
      earned('2026-11-02', 10000),
      owedAt('2026-11-03', 'v', 'EUR', 20000, 30000),
      spend('2026-11-04', 1000, 'v'),
    ]
    const all = pools(transactions, typedOn('2026-11-02'))

    expect(day(all, 'EUR', '2026-11-03')).toEqual({
      date: '2026-11-03',
      rate: { num: 3n, den: 2n },
      known: 0,
      unknown: -10000,
    })
    expect(day(all, 'EUR', '2026-11-04')).toEqual({
      date: '2026-11-04',
      rate: { num: 3n, den: 2n },
      known: 0,
      unknown: -11000,
    })
    expect(rows(transactions, 'EUR', '2026-11-04', typedOn('2026-11-02'))).toEqual([
      {
        id: 't2',
        date: '2026-11-03',
        got: { currency: 'EUR', cents: 20000 },
        paid: { currency: 'CAD', cents: 30000 },
        start: true,
        costed: true,
      },
    ])
  })

  it('a card started owing after worth spent past nothing takes the debt’s cost', () => {
    const transactions = [
      earned('2026-11-02', 10000),
      spend('2026-11-03', 15000),
      owedAt('2026-11-04', 'v', 'EUR', 20000, 30000),
      spend('2026-11-05', 1000, 'v'),
    ]
    const all = pools(transactions, typedOn('2026-11-02'))

    expect(day(all, 'EUR', '2026-11-04')).toEqual({
      date: '2026-11-04',
      rate: { num: 3n, den: 2n },
      known: 0,
      unknown: -25000,
    })
    expect(rows(transactions, 'EUR', '2026-11-05', typedOn('2026-11-02'))).toEqual([
      {
        id: 't3',
        date: '2026-11-04',
        got: { currency: 'EUR', cents: 20000 },
        paid: { currency: 'CAD', cents: 30000 },
        start: true,
        costed: true,
      },
    ])
  })

  it('euros carried into lapsed yen that only pay a debt set the yen rate', () => {
    const transactions = [
      tx('2026-11-02', leg('j', 1600000, 'JPY'), leg('i', -1600000, 'JPY')),
      tx('2026-11-03', leg('f', 2000000, 'JPY'), leg('j', -2000000, 'JPY')),
      boughtWithCad('2026-11-03', 'w', 'EUR', 10000, 15000),
      carriedInto('2026-11-04', 10000, 300000),
    ]
    const worth = stubWorth({
      'JPY 2026-11-02': { rate: { num: 1n, den: 100n }, day: '2026-11-02' },
    })
    const all = pools(transactions, worth)

    expect(day(all, 'JPY', '2026-11-04')).toEqual({
      date: '2026-11-04',
      rate: { num: 1n, den: 20n },
      known: 0,
      unknown: -100000,
    })
  })

  it('bought money that only pays a debt sets the rate over lapsed worth', () => {
    const transactions = [
      earned('2026-11-02', 10000),
      spend('2026-11-03', 15000),
      boughtWithCad('2026-11-04', 'w', 'EUR', 3000, 4500),
    ]
    const all = pools(transactions, typedOn('2026-11-02'))

    expect(day(all, 'EUR', '2026-11-04')).toEqual({
      date: '2026-11-04',
      rate: { num: 3n, den: 2n },
      known: 0,
      unknown: -2000,
    })
    expect(rows(transactions, 'EUR', '2026-11-04', typedOn('2026-11-02'))).toEqual([
      {
        id: 't3',
        date: '2026-11-04',
        got: { currency: 'EUR', cents: 3000 },
        paid: { currency: 'CAD', cents: 4500 },
        start: false,
        costed: true,
      },
    ])
  })

  it('a day of money I didn’t buy with no rate keeps the day it came, while any of it is held', () => {
    const all = pools([freeYen('2025-12-09', 1000000), yenSpend('2026-12-08', 150000)])

    expect(day(all, 'JPY', '2025-12-09')).toEqual({
      date: '2025-12-09',
      rate: null,
      known: 0,
      unknown: 1000000,
      unpriced: '2025-12-09',
    })
    expect(day(all, 'JPY', '2026-12-08')).toEqual({
      date: '2026-12-08',
      rate: null,
      known: 0,
      unknown: 850000,
      unpriced: '2025-12-09',
    })
  })

  it('a later unbought arrival keeps the first one’s day', () => {
    const all = pools([freeYen('2025-12-09', 1000000), freeYen('2026-01-05', 500000)])

    expect(day(all, 'JPY', '2026-01-05')).toEqual({
      date: '2026-01-05',
      rate: null,
      known: 0,
      unknown: 1500000,
      unpriced: '2025-12-09',
    })
  })

  it('spending all of it takes the day with it', () => {
    const all = pools([
      freeYen('2025-12-09', 1000000),
      yenSpend('2026-01-05', 1000000),
      yenSpend('2026-12-08', 150000),
    ])

    expect(day(all, 'JPY', '2026-01-05')).toEqual({
      date: '2026-01-05',
      rate: null,
      known: 0,
      unknown: 0,
    })
    expect(day(all, 'JPY', '2026-12-08')).toEqual({
      date: '2026-12-08',
      rate: null,
      known: 0,
      unknown: -150000,
    })
  })

  it('an arrival that only settled what I owed names no day', () => {
    const all = pools([yenSpend('2025-12-01', 150000), freeYen('2025-12-09', 100000)])

    expect(day(all, 'JPY', '2025-12-09')).toEqual({
      date: '2025-12-09',
      rate: null,
      known: 0,
      unknown: -50000,
    })
  })

  it('money carried in from another currency of unknown cost names no day', () => {
    const all = pools([earned('2025-12-09', 10000), carriedInto('2025-12-10', 10000, 1600000)])

    expect(day(all, 'JPY', '2025-12-10')).toEqual({
      date: '2025-12-10',
      rate: null,
      known: 0,
      unknown: 1600000,
    })
  })

  it('a day whose money I didn’t buy has a rate names no day', () => {
    const all = pools([freeYen('2025-12-09', 1000000)], typedYenOn('2025-12-09'))

    expect(day(all, 'JPY', '2025-12-09')).toEqual({
      date: '2025-12-09',
      rate: { num: 9n, den: 1000n },
      known: 1000000,
      unknown: 0,
    })
  })
})

describe('where a currency’s cost comes from', () => {
  /** 200.00 CAD changed into 150.00 EUR on 2026-10-26. */
  const exchange = boughtWithCad('2026-10-26', 'w', 'EUR', 15000, 20000)
  /** 50.00 EUR started with on 2026-11-03, which cost 62.50 CAD. */
  const costedStart = startedAt('2026-11-03', 'w', 'EUR', 5000, 6250)
  /** 30.00 EUR started with on 2026-11-06, of no known cost. */
  const unknownStart = startedAt('2026-11-06', 'w', 'EUR', 3000)
  /** A card started owing 90.00 EUR, which cost 120.00 CAD, on 2026-11-01. */
  const owing = owedAt('2026-11-01', 'v', 'EUR', 9000, 12000)

  it('shows the exchange that bought the euros, what came and what it cost', () => {
    expect(rows([exchange], 'EUR', '2026-10-27')).toEqual([
      {
        id: 't1',
        date: '2026-10-26',
        got: { currency: 'EUR', cents: 15000 },
        paid: { currency: 'CAD', cents: 20000 },
        start: false,
        costed: true,
      },
    ])
  })

  it('shows a start at its cost as the row the rate comes from', () => {
    expect(rows([costedStart], 'EUR', '2026-11-03')).toEqual([
      {
        id: 't1',
        date: '2026-11-03',
        got: { currency: 'EUR', cents: 5000 },
        paid: { currency: 'CAD', cents: 6250 },
        start: true,
        costed: true,
      },
    ])
  })

  it('shows a start of unknown cost with nothing paid', () => {
    expect(rows([unknownStart], 'EUR', '2026-11-06')).toEqual([
      {
        id: 't1',
        date: '2026-11-06',
        got: { currency: 'EUR', cents: 3000 },
        paid: null,
        start: true,
        costed: false,
      },
    ])
  })

  it('shows income as an arrival of unknown cost', () => {
    expect(rows([earned('2026-11-06', 4000)], 'EUR', '2026-11-06')).toEqual([
      {
        id: 't1',
        date: '2026-11-06',
        got: { currency: 'EUR', cents: 4000 },
        paid: null,
        start: false,
        costed: false,
      },
    ])
  })

  it('lists the arrivals oldest first, whatever order they came in', () => {
    expect(rows([unknownStart, costedStart, exchange], 'EUR', '2026-11-06')).toEqual([
      {
        id: 't3',
        date: '2026-10-26',
        got: { currency: 'EUR', cents: 15000 },
        paid: { currency: 'CAD', cents: 20000 },
        start: false,
        costed: true,
      },
      {
        id: 't2',
        date: '2026-11-03',
        got: { currency: 'EUR', cents: 5000 },
        paid: { currency: 'CAD', cents: 6250 },
        start: true,
        costed: true,
      },
      {
        id: 't1',
        date: '2026-11-06',
        got: { currency: 'EUR', cents: 3000 },
        paid: null,
        start: true,
        costed: false,
      },
    ])
  })

  it('drops an arrival once the money it bought has run out', () => {
    const bought = [
      boughtWithCad('2026-10-26', 'w', 'EUR', 15000, 20000),
      spend('2026-10-28', 15000),
      boughtWithCad('2026-11-07', 'w', 'EUR', 13800, 20000),
    ]
    expect(rows(bought, 'EUR', '2026-11-07')).toEqual([
      {
        id: 't3',
        date: '2026-11-07',
        got: { currency: 'EUR', cents: 13800 },
        paid: { currency: 'CAD', cents: 20000 },
        start: false,
        costed: true,
      },
    ])
  })

  it('keeps an arrival while some of the money it bought is still held', () => {
    const bought = [
      boughtWithCad('2026-10-26', 'w', 'EUR', 15000, 20000),
      spend('2026-10-28', 10000),
      boughtWithCad('2026-11-07', 'w', 'EUR', 13800, 20000),
    ]
    expect(rows(bought, 'EUR', '2026-11-07')).toEqual([
      {
        id: 't1',
        date: '2026-10-26',
        got: { currency: 'EUR', cents: 15000 },
        paid: { currency: 'CAD', cents: 20000 },
        start: false,
        costed: true,
      },
      {
        id: 't3',
        date: '2026-11-07',
        got: { currency: 'EUR', cents: 13800 },
        paid: { currency: 'CAD', cents: 20000 },
        start: false,
        costed: true,
      },
    ])
  })

  it('drops an arrival of unknown cost once its money has run out', () => {
    const ofUnknown = [
      startedAt('2026-11-01', 'w', 'EUR', 3000),
      spend('2026-11-02', 3000),
      earned('2026-11-03', 2000),
    ]
    expect(rows(ofUnknown, 'EUR', '2026-11-03')).toEqual([
      {
        id: 't3',
        date: '2026-11-03',
        got: { currency: 'EUR', cents: 2000 },
        paid: null,
        start: false,
        costed: false,
      },
    ])
  })

  it('shows yen bought with known euros as paid in euros, at a known cost', () => {
    const toYen = [
      boughtWithCad('2026-10-26', 'w', 'EUR', 15000, 20000),
      carriedInto('2026-11-02', 10000, 1600000),
    ]
    expect(rows(toYen, 'JPY', '2026-11-02')).toEqual([
      {
        id: 't2',
        date: '2026-11-02',
        got: { currency: 'JPY', cents: 1600000 },
        paid: { currency: 'EUR', cents: 10000 },
        start: false,
        costed: true,
      },
    ])
  })

  it('shows yen bought with euros of unknown cost as cost unknown', () => {
    const toYen = [
      startedAt('2026-11-01', 'w', 'EUR', 3000),
      carriedInto('2026-11-02', 3000, 480000),
    ]
    expect(rows(toYen, 'JPY', '2026-11-02')).toEqual([
      {
        id: 't2',
        date: '2026-11-02',
        got: { currency: 'JPY', cents: 480000 },
        paid: { currency: 'EUR', cents: 3000 },
        start: false,
        costed: false,
      },
    ])
  })

  it('shows yen bought with known and unknown euros as costed', () => {
    const toYen = [
      startedAt('2026-11-01', 'w', 'EUR', 3000),
      boughtWithCad('2026-11-01', 'w', 'EUR', 7000, 10000),
      carriedInto('2026-11-02', 10000, 1600000),
    ]
    expect(rows(toYen, 'JPY', '2026-11-02')).toEqual([
      {
        id: 't3',
        date: '2026-11-02',
        got: { currency: 'JPY', cents: 1600000 },
        paid: { currency: 'EUR', cents: 10000 },
        start: false,
        costed: true,
      },
    ])
  })

  it('keeps a debt’s row after a spend on the card', () => {
    const spent = [owing, spend('2026-11-02', 1000, 'v')]
    expect(rows(spent, 'EUR', '2026-11-02')).toEqual([
      {
        id: 't1',
        date: '2026-11-01',
        got: { currency: 'EUR', cents: 9000 },
        paid: { currency: 'CAD', cents: 12000 },
        start: true,
        costed: true,
      },
    ])
  })

  it('keeps the rows while no arrival has started the average over', () => {
    const spent = [
      boughtWithCad('2026-10-26', 'w', 'EUR', 15000, 20000),
      earned('2026-10-27', 2000),
      spend('2026-10-28', 15000),
    ]
    expect(rows(spent, 'EUR', '2026-10-28')).toEqual([
      {
        id: 't1',
        date: '2026-10-26',
        got: { currency: 'EUR', cents: 15000 },
        paid: { currency: 'CAD', cents: 20000 },
        start: false,
        costed: true,
      },
      {
        id: 't2',
        date: '2026-10-27',
        got: { currency: 'EUR', cents: 2000 },
        paid: null,
        start: false,
        costed: false,
      },
    ])
  })

  it('drops an unknown arrival when its money ran out below zero', () => {
    const spent = [
      startedAt('2026-11-01', 'w', 'EUR', 3000),
      spend('2026-11-02', 4000),
      earned('2026-11-03', 2000),
    ]
    expect(rows(spent, 'EUR', '2026-11-03')).toEqual([
      {
        id: 't3',
        date: '2026-11-03',
        got: { currency: 'EUR', cents: 2000 },
        paid: null,
        start: false,
        costed: false,
      },
    ])
  })

  it('shows no refund that only paid off what I owe', () => {
    const refunded = [owing, tx('2026-11-02', leg('v', 4000, 'EUR'), leg('f', -4000, 'EUR'))]
    expect(rows(refunded, 'EUR', '2026-11-02')).toEqual([
      {
        id: 't1',
        date: '2026-11-01',
        got: { currency: 'EUR', cents: 9000 },
        paid: { currency: 'CAD', cents: 12000 },
        start: true,
        costed: true,
      },
    ])
  })

  it('shows no purchase that only paid off what I owe', () => {
    const bought = [owing, boughtWithCad('2026-11-02', 'v', 'EUR', 4000, 5000)]
    expect(rows(bought, 'EUR', '2026-11-02')).toEqual([
      {
        id: 't1',
        date: '2026-11-01',
        got: { currency: 'EUR', cents: 9000 },
        paid: { currency: 'CAD', cents: 12000 },
        start: true,
        costed: true,
      },
    ])
  })

  it('shows an arrival that paid a debt and set the rate', () => {
    const first = [
      startedAt('2026-11-01', 'v', 'EUR', -9000),
      boughtWithCad('2026-11-02', 'v', 'EUR', 4000, 5000),
    ]
    expect(rows(first, 'EUR', '2026-11-02')).toEqual([
      {
        id: 't2',
        date: '2026-11-02',
        got: { currency: 'EUR', cents: 4000 },
        paid: { currency: 'CAD', cents: 5000 },
        start: false,
        costed: true,
      },
    ])
  })

  it('keeps the euro rows when its euros are carried into yen', () => {
    const toYen = [
      boughtWithCad('2026-10-26', 'w', 'EUR', 15000, 20000),
      carriedInto('2026-11-02', 10000, 1600000),
    ]
    expect(rows(toYen, 'EUR', '2026-11-02')).toEqual([
      {
        id: 't1',
        date: '2026-10-26',
        got: { currency: 'EUR', cents: 15000 },
        paid: { currency: 'CAD', cents: 20000 },
        start: false,
        costed: true,
      },
    ])
  })

  it('keeps both yen rows when a second carry lands on known yen', () => {
    const toYen = [
      boughtWithCad('2026-10-26', 'w', 'EUR', 15000, 20000),
      carriedInto('2026-11-01', 5000, 800000),
      carriedInto('2026-11-02', 5000, 750000),
    ]
    expect(rows(toYen, 'JPY', '2026-11-02')).toEqual([
      {
        id: 't2',
        date: '2026-11-01',
        got: { currency: 'JPY', cents: 800000 },
        paid: { currency: 'EUR', cents: 5000 },
        start: false,
        costed: true,
      },
      {
        id: 't3',
        date: '2026-11-02',
        got: { currency: 'JPY', cents: 750000 },
        paid: { currency: 'EUR', cents: 5000 },
        start: false,
        costed: true,
      },
    ])
  })

  it('shows no carry whose yen only paid off what is owed', () => {
    const toYen = [
      boughtWithCad('2026-11-01', 'w', 'EUR', 5000, 6250),
      carriedInto('2026-11-01', 5000, 800000),
      tx('2026-11-02', leg('v', -2000000, 'JPY'), leg('o', 2000000, 'JPY')),
      startedAt('2026-11-03', 'w', 'EUR', 5000),
      carriedInto('2026-11-03', 5000, 800000),
    ]
    expect(rows(toYen, 'JPY', '2026-11-03')).toEqual([
      {
        id: 't2',
        date: '2026-11-01',
        got: { currency: 'JPY', cents: 800000 },
        paid: { currency: 'EUR', cents: 5000 },
        start: false,
        costed: true,
      },
    ])
  })

  it('shows a carry that paid a debt and set the rate', () => {
    const toYen = [
      boughtWithCad('2026-11-01', 'w', 'EUR', 5000, 6250),
      tx('2026-11-02', leg('v', -2000000, 'JPY'), leg('o', 2000000, 'JPY')),
      carriedInto('2026-11-03', 5000, 800000),
    ]
    expect(rows(toYen, 'JPY', '2026-11-03')).toEqual([
      {
        id: 't3',
        date: '2026-11-03',
        got: { currency: 'JPY', cents: 800000 },
        paid: { currency: 'EUR', cents: 5000 },
        start: false,
        costed: true,
      },
    ])
  })

  it('shows a carry whose known yen paid a debt as of unknown cost', () => {
    const toYen = [
      boughtWithCad('2026-11-01', 'w', 'EUR', 5000, 6250),
      carriedInto('2026-11-01', 5000, 800000),
      tx('2026-11-02', leg('v', -1800000, 'JPY'), leg('o', 1800000, 'JPY')),
      startedAt('2026-11-03', 'w', 'EUR', 5000),
      boughtWithCad('2026-11-03', 'w', 'EUR', 5000, 6250),
      carriedInto('2026-11-03', 10000, 1600000),
    ]
    expect(rows(toYen, 'JPY', '2026-11-03')).toEqual([
      {
        id: 't2',
        date: '2026-11-01',
        got: { currency: 'JPY', cents: 800000 },
        paid: { currency: 'EUR', cents: 5000 },
        start: false,
        costed: true,
      },
      {
        id: 't6',
        date: '2026-11-03',
        got: { currency: 'JPY', cents: 1600000 },
        paid: { currency: 'EUR', cents: 10000 },
        start: false,
        costed: false,
      },
    ])
  })

  it('lists nothing for a day before the first arrival', () => {
    expect(rows([exchange], 'EUR', '2026-10-25')).toEqual([])
  })

  it('lists the rows of the currency asked, and no other', () => {
    const both = [exchange, startedAt('2026-11-06', 'j', 'JPY', 1600000)]
    expect(rows(both, 'EUR', '2026-11-06')).toEqual([
      {
        id: 't1',
        date: '2026-10-26',
        got: { currency: 'EUR', cents: 15000 },
        paid: { currency: 'CAD', cents: 20000 },
        start: false,
        costed: true,
      },
    ])
  })

  it('lists nothing for the home currency', () => {
    const inHome = [exchange, tx('2026-10-27', leg('c', 500, 'CAD'), leg('i', -500, 'CAD'))]
    expect(rows(inHome, 'CAD', '2026-10-27')).toEqual([])
  })

  it('shows a card started owing as the row its rate comes from', () => {
    expect(rows([owing], 'EUR', '2026-11-01')).toEqual([
      {
        id: 't1',
        date: '2026-11-01',
        got: { currency: 'EUR', cents: 9000 },
        paid: { currency: 'CAD', cents: 12000 },
        start: true,
        costed: true,
      },
    ])
  })

  it('shows no debt start that set no rate', () => {
    const withDebt = [exchange, owedAt('2026-10-27', 'v', 'EUR', 9000, 12000)]
    expect(rows(withDebt, 'EUR', '2026-10-27')).toEqual([
      {
        id: 't1',
        date: '2026-10-26',
        got: { currency: 'EUR', cents: 15000 },
        paid: { currency: 'CAD', cents: 20000 },
        start: false,
        costed: true,
      },
    ])
  })

  it('lists fifty thousand transactions over ten years, warm, in under 250 ms', () => {
    const transactions = identified(tenYears())
    costRowsOf(transactions, kindOf, HOME, NO_WORTH, 'EUR', addDays('2016-01-01', 3650))
    const began = performance.now()
    costRowsOf(transactions, kindOf, HOME, NO_WORTH, 'EUR', addDays('2016-01-01', 3650))
    // Measured at about 10 ms warm; the bound is loose so a slow runner doesn't fail it.
    expect(performance.now() - began).toBeLessThan(250)
  })
})

describe('money I didn’t buy, as its row', () => {
  it('shows income at its worth on its own day’s rate', () => {
    expect(rows([earned('2026-11-02', 10000)], 'EUR', '2026-11-06', typedOn('2026-11-02'))).toEqual(
      [
        {
          id: 't1',
          date: '2026-11-02',
          got: { currency: 'EUR', cents: 10000 },
          paid: null,
          start: false,
          costed: true,
          worth: { cents: 14500, from: null },
        },
      ],
    )
  })

  it('names the day whose rate it borrowed', () => {
    expect(rows([earned('2026-11-02', 10000)], 'EUR', '2026-11-06', BORROWED_WORTH)).toEqual([
      {
        id: 't1',
        date: '2026-11-02',
        got: { currency: 'EUR', cents: 10000 },
        paid: null,
        start: false,
        costed: true,
        worth: { cents: 15000, from: '2026-11-03' },
      },
    ])
  })

  it('names each borrowed arrival’s own day, not the average’s first', () => {
    const worths = rows(
      [earned('2026-11-02', 10000), earned('2026-11-06', 5000)],
      'EUR',
      '2026-11-06',
      stubWorth({
        'EUR 2026-11-02': { rate: { num: 3n, den: 2n }, day: '2026-11-03' },
        'EUR 2026-11-06': { rate: { num: 8n, den: 5n }, day: '2026-11-07' },
      }),
    ).map((row) => row.worth)

    expect(worths).toEqual([
      { cents: 15000, from: '2026-11-03' },
      { cents: 8000, from: '2026-11-07' },
    ])
  })

  it('shows a start with no cost at its worth', () => {
    expect(
      rows([startedAt('2026-11-02', 'w', 'EUR', 5000)], 'EUR', '2026-11-02', typedOn('2026-11-02')),
    ).toEqual([
      {
        id: 't1',
        date: '2026-11-02',
        got: { currency: 'EUR', cents: 5000 },
        paid: null,
        start: true,
        costed: true,
        worth: { cents: 7250, from: null },
      },
    ])
  })

  it('shows a bought arrival at what it cost, with no worth', () => {
    expect(
      rows(
        [boughtWithCad('2026-11-02', 'w', 'EUR', 15000, 20000)],
        'EUR',
        '2026-11-02',
        typedOn('2026-11-02'),
      ),
    ).toEqual([
      {
        id: 't1',
        date: '2026-11-02',
        got: { currency: 'EUR', cents: 15000 },
        paid: { currency: 'CAD', cents: 20000 },
        start: false,
        costed: true,
      },
    ])
  })

  it('shows yen bought with borrowed worth as paid in euros, with no worth of their own', () => {
    expect(
      rows(
        [earned('2026-11-02', 10000), carriedInto('2026-11-03', 10000, 1600000)],
        'JPY',
        '2026-11-03',
        BORROWED_WORTH,
      ),
    ).toEqual([
      {
        id: 't2',
        date: '2026-11-03',
        got: { currency: 'JPY', cents: 1600000 },
        paid: { currency: 'EUR', cents: 10000 },
        start: false,
        costed: true,
      },
    ])
  })

  it('shows no refund whose worth only paid off what I owe', () => {
    const refunded = [
      spend('2026-11-02', 10000, 'v'),
      tx('2026-11-03', leg('v', 4000, 'EUR'), leg('f', -4000, 'EUR')),
    ]

    expect(rows(refunded, 'EUR', '2026-11-03', typedOn('2026-11-03'))).toEqual([])
  })

  it('shows no yen bought with worth that only paid off what I owe', () => {
    const toYen = [
      tx('2026-11-01', leg('v', -2000000, 'JPY'), leg('o', 2000000, 'JPY')),
      earned('2026-11-02', 10000),
      carriedInto('2026-11-03', 10000, 1600000),
    ]

    expect(rows(toYen, 'JPY', '2026-11-03', typedOn('2026-11-02'))).toEqual([])
  })

  it('drops worth spent past nothing in one spend', () => {
    expect(
      rows(
        [earned('2026-11-02', 10000), spend('2026-11-06', 15000)],
        'EUR',
        '2026-11-06',
        typedOn('2026-11-02'),
      ),
    ).toEqual([])
  })

  it('drops worth once its rate has ended', () => {
    expect(
      rows(
        [earned('2026-11-02', 10000), spend('2026-11-04', 10000), spend('2026-11-06', 5000, 'v')],
        'EUR',
        '2026-11-06',
        typedOn('2026-11-02'),
      ),
    ).toEqual([])
  })

  it('keeps worth and a purchase spent past nothing together, as their rate stays', () => {
    expect(
      rows(
        [
          earned('2026-11-02', 10000),
          boughtWithCad('2026-11-03', 'w', 'EUR', 15000, 20000),
          spend('2026-11-04', 30000),
        ],
        'EUR',
        '2026-11-04',
        typedOn('2026-11-02'),
      ).map((row) => row.id),
    ).toEqual(['t1', 't2'])
  })
})

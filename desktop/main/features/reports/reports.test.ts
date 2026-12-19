// The reports feature: what each currency cost, where a cost comes from, a currency’s day rates, and the weeks at ten years.

import { failure } from '@have-fish/core/outcome'
import { afterAll, describe, expect, test } from 'vitest'
import { applyLocal } from '../../ledger/apply'
import { aLedgerOf, aRate, NOW, ok, openTempLedger, recorded, SYSTEM } from '../../ledger/fixtures'
import { writeRate } from '../rates/rates'
import { dayRatesIn, heldCostRowsIn, heldCostsIn, spendingIn } from './reports'
import { setup } from './reports.fixtures'

describe('what each currency cost me', () => {
  test('200.00 CAD into 150.00 EUR on 2026-10-26, asked the next day, is 0.75 of it', () => {
    const { account, exchange, costs } = setup()
    const chequing = account('chequing', 'bank', 'CAD')
    const wallet = account('cash:eur', 'cash', 'EUR')
    exchange('2026-10-26', chequing, '200.00', wallet, '150.00')

    expect(costs('2026-10-27')).toEqual({ costs: [{ currency: 'EUR', rate: '0.75' }] })
  })

  test('the same exchange, asked the day before, has no rate yet', () => {
    const { account, exchange, costs } = setup()
    const chequing = account('chequing', 'bank', 'CAD')
    const wallet = account('cash:eur', 'cash', 'EUR')
    exchange('2026-10-26', chequing, '200.00', wallet, '150.00')

    expect(costs('2026-10-25')).toEqual({ costs: [{ currency: 'EUR', rate: null }] })
  })

  test('a euro start with no cost has no rate', () => {
    const { account, costs } = setup()
    account('cash:eur', 'cash', 'EUR', '130')

    expect(costs('2026-10-29')).toEqual({ costs: [{ currency: 'EUR', rate: null }] })
  })

  test('a euro start of 130.00 that cost 162.50 is 0.8 of it', () => {
    const { account, costs } = setup()
    account('cash:eur', 'cash', 'EUR', '130', '162.50')

    expect(costs('2026-10-29')).toEqual({ costs: [{ currency: 'EUR', rate: '0.8' }] })
  })

  test('by code: GBP first, then JPY, which is 110.5', () => {
    const { account, costs, on } = setup()
    on('2026-10-30')
    account('cash:jpy', 'cash', 'JPY', '11050', '100')
    on('2026-10-31')
    account('cash:gbp', 'cash', 'GBP', '55', '100')

    const { costs: found } = costs('2026-11-01')
    expect(found.map((cost) => cost.currency)).toEqual(['GBP', 'JPY'])
    expect(found[1]?.rate).toBe('110.5')
  })

  test('the home currency is left out of costs', () => {
    const { account, exchange, costs } = setup()
    const chequing = account('chequing', 'bank', 'CAD', '1000')
    const wallet = account('cash:eur', 'cash', 'EUR')
    exchange('2026-10-26', chequing, '200.00', wallet, '150.00')

    expect(costs('2026-10-27').costs.map((cost) => cost.currency)).toEqual(['EUR'])
  })

  test('a home of EUR: 100.00 CAD bought for 80.00 EUR is 1.25', () => {
    const { account, exchange, costs, home } = setup()
    home('EUR')
    const wise = account('wise', 'bank', 'EUR', '1000')
    const chequing = account('chequing', 'bank', 'CAD')
    exchange('2026-10-26', wise, '80.00', chequing, '100.00')

    expect(costs('2026-10-27')).toEqual({ costs: [{ currency: 'CAD', rate: '1.25' }] })
  })

  test('income on a day with its own rate is its worth, not borrowed', () => {
    const { account, earn, rate, costs } = setup()
    const purse = account('purse', 'cash', 'EUR')
    earn('100', purse, '2026-11-02')
    rate({ date: '2026-11-02', from: 'EUR', to: 'CAD', rate: '1.45' })

    expect(costs('2026-11-06')).toEqual({ costs: [{ currency: 'EUR', rate: '0.6897' }] })
  })

  test('income worth another day’s rate makes the cost borrowed', () => {
    const { account, earn, rate, costs } = setup()
    const purse = account('purse', 'cash', 'EUR')
    earn('100', purse, '2026-11-02')
    rate({ date: '2026-11-03', from: 'EUR', to: 'CAD', rate: '1.50' })

    expect(costs('2026-11-06')).toEqual({
      costs: [{ currency: 'EUR', rate: '0.6667', borrowed: true }],
    })
  })

  test('income spent past nothing leaves no cost, and no mark', () => {
    const { account, earn, rate, spend, costs } = setup()
    const purse = account('purse', 'cash', 'EUR')
    earn('100', purse, '2026-11-02')
    rate({ date: '2026-11-03', from: 'EUR', to: 'CAD', rate: '1.50' })
    spend('150', 'food', '2026-11-06', purse.id)

    expect(costs('2026-11-06')).toEqual({ costs: [{ currency: 'EUR', rate: null }] })
  })

  test('a card started owing at a cost keeps it after a spend on the card', () => {
    const { account, spend, costs } = setup()
    const visa = account('visa', 'card', 'EUR', '200', '300')
    spend('10', 'food', '2026-11-02', visa.id)

    expect(costs('2026-11-02')).toEqual({ costs: [{ currency: 'EUR', rate: '0.6667' }] })
  })

  test('a debt start past worth still held sets its typed cost, and the card spend reads it', () => {
    const { account, earn, rate, spend, costs, week } = setup()
    const purse = account('purse', 'cash', 'EUR')
    earn('100', purse, '2026-10-27')
    rate({ date: '2026-10-27', from: 'EUR', to: 'CAD', rate: '1.45' })
    const visa = account('visa', 'card', 'EUR', '200', '300')
    const id = spend('10', 'food', '2026-11-02', visa.id)

    expect(costs('2026-11-02')).toEqual({ costs: [{ currency: 'EUR', rate: '0.6667' }] })
    expect(week('2026-11-02', '2026-11-08').spent.find((s) => s.id === id)).toEqual({
      id,
      category: 'food',
      amount: '15.00',
      mark: 'cost',
      used: { date: '2026-11-02', currency: 'EUR', rate: '1.5' },
    })
  })

  test('a date that is no day is refused', () => {
    const { ledger } = setup()

    expect(heldCostsIn(ledger.db, { date: '2026-13-01' })).toEqual({
      ok: false,
      failure: { code: 'DATE_INVALID', details: { date: '2026-13-01' } },
    })
  })

  test('asked twice with no write between, the second reads no history or rates', () => {
    const { account, costs } = setup()
    account('cash:eur', 'cash', 'EUR', '130', '162.50')
    costs('2026-10-29')

    const ran = recorded(() => costs('2026-10-29'))
    expect(ran).toHaveLength(2)
    expect(ran[0]?.sql).toContain('settings')
    expect(ran[1]?.sql).toContain('total_changes()')
  })
})

describe('where a currency’s cost comes from', () => {
  test('the exchange that bought the euros is the row, at what it cost', () => {
    const { account, exchange, costRows } = setup()
    const chequing = account('chequing', 'bank', 'CAD', '1000')
    const euros = account('cash:eur', 'cash', 'EUR')
    const id = exchange('2026-10-26', chequing, '200.00', euros, '150.00')

    expect(costRows('EUR', '2026-10-27')).toEqual({
      rows: [
        {
          id,
          date: '2026-10-26',
          got: { amount: '150.00', currency: 'EUR' },
          paid: { amount: '200.00', currency: 'CAD' },
          start: false,
          costed: true,
        },
      ],
    })
  })

  test('income is the row at its worth on its own day’s rate', () => {
    const { account, earn, rate, costRows } = setup()
    const purse = account('purse', 'cash', 'EUR')
    const id = earn('100', purse, '2026-11-02')
    rate({ date: '2026-11-02', from: 'EUR', to: 'CAD', rate: '1.45' })

    expect(costRows('EUR', '2026-11-06')).toEqual({
      rows: [
        {
          id,
          date: '2026-11-02',
          got: { amount: '100.00', currency: 'EUR' },
          paid: null,
          worth: { amount: '145.00', currency: 'CAD', from: null },
          start: false,
          costed: true,
        },
      ],
    })
  })

  test('income worth another day’s rate names that day', () => {
    const { account, earn, rate, costRows } = setup()
    const purse = account('purse', 'cash', 'EUR')
    earn('100', purse, '2026-11-02')
    rate({ date: '2026-11-03', from: 'EUR', to: 'CAD', rate: '1.50' })

    expect(costRows('EUR', '2026-11-06').rows[0]?.worth).toEqual({
      amount: '150.00',
      currency: 'CAD',
      from: '2026-11-03',
    })
  })

  test('worth is in the home currency the ledger chose', () => {
    const { account, earn, rate, home, costRows } = setup()
    home('EUR')
    const chequing = account('chequing', 'bank', 'CAD')
    earn('100', chequing, '2026-11-02')
    rate({ date: '2026-11-02', from: 'CAD', to: 'EUR', rate: '0.69' })

    expect(costRows('CAD', '2026-11-06').rows[0]?.worth).toEqual({
      amount: '69.00',
      currency: 'EUR',
      from: null,
    })
  })

  test('a date that is no day is refused', () => {
    const { ledger } = setup()

    expect(heldCostRowsIn(ledger.db, { currency: 'EUR', date: '2026-13-01' })).toEqual({
      ok: false,
      failure: { code: 'DATE_INVALID', details: { date: '2026-13-01' } },
    })
  })

  test('a code that is no currency is refused', () => {
    const { ledger } = setup()

    expect(heldCostRowsIn(ledger.db, { currency: 'EURO', date: '2026-10-29' })).toEqual({
      ok: false,
      failure: { code: 'UNSUPPORTED_CURRENCY', details: { currency: 'EURO' } },
    })
  })

  test('asked after the costs with no write between, it reads no history or rates', () => {
    const { account, costs, costRows } = setup()
    account('cash:eur', 'cash', 'EUR', '130', '162.50')
    costs('2026-10-29')

    const ran = recorded(() => costRows('EUR', '2026-10-29'))
    expect(ran).toHaveLength(2)
    expect(ran[0]?.sql).toContain('settings')
    expect(ran[1]?.sql).toContain('total_changes()')
  })
})

describe('a currency’s day rates', () => {
  /** A fetched EUR rate on 3 November, and a typed one from home beside it: both their ids. */
  function fetchedThenTyped(made: ReturnType<typeof setup>) {
    const fetched = aRate({
      date: '2026-11-03',
      from: 'EUR',
      to: 'CAD',
      rate: '1.45',
      published: '2026-11-03',
      origin: SYSTEM,
    })
    made.rate(fetched)
    const { id } = ok(
      writeRate(made.ctx, { date: '2026-11-03', currency: 'EUR', rate: '0.7', fromHome: true }),
    )
    return { fetched: fetched.id, typed: id }
  }

  test('newest day first, read as one of home in the currency', () => {
    const { rate, dayRates } = setup()
    const older = aRate({ date: '2026-10-27', from: 'EUR', to: 'CAD', rate: '1.45' })
    rate(older)
    const newer = aRate({ date: '2026-11-03', from: 'EUR', to: 'CAD', rate: '1.5' })
    rate(newer)

    expect(dayRates('EUR')).toEqual({
      rates: [
        { id: newer.id, date: '2026-11-03', rate: '0.6667', typed: true },
        { id: older.id, date: '2026-10-27', rate: '0.6897', typed: true },
      ],
    })
  })

  test('a typed rate comes before a fetched one on the same day', () => {
    const { rate, dayRates } = setup()
    const fetched = aRate({
      date: '2026-11-03',
      from: 'EUR',
      to: 'CAD',
      rate: '1.45',
      published: '2026-11-03',
      origin: SYSTEM,
    })
    rate(fetched)
    const typed = aRate({ date: '2026-11-03', from: 'EUR', to: 'CAD', rate: '1.5' })
    rate(typed)

    expect(dayRates('EUR')).toEqual({
      rates: [
        { id: typed.id, date: '2026-11-03', rate: '0.6667', typed: true },
        { id: fetched.id, date: '2026-11-03', rate: '0.6897', typed: false },
      ],
    })
  })

  test('a rate stored from home reads as typed, not inverted', () => {
    const { rate, dayRates } = setup()
    rate(aRate({ date: '2026-11-03', from: 'CAD', to: 'EUR', rate: '0.7' }))

    expect(dayRates('EUR').rates[0]).toMatchObject({ rate: '0.7' })
  })

  test('only the rates between the currency and home are listed', () => {
    const { rate, dayRates } = setup()
    rate(aRate({ date: '2026-11-03', from: 'GBP', to: 'CAD', rate: '1.72' }))
    const eur = aRate({ date: '2026-11-03', from: 'EUR', to: 'CAD', rate: '1.45' })
    rate(eur)

    expect(dayRates('EUR')).toEqual({
      rates: [{ id: eur.id, date: '2026-11-03', rate: '0.6897', typed: true }],
    })
  })

  test("a rate into another home isn't listed", () => {
    const { rate, home, dayRates } = setup()
    home('EUR')
    rate(aRate({ date: '2026-11-03', from: 'GBP', to: 'CAD', rate: '1.72' }))

    expect(dayRates('GBP')).toEqual({ rates: [] })
  })

  test('a removed rate is not listed', () => {
    const { ledger, rate, dayRates } = setup()
    const typed = aRate({ date: '2026-11-03', from: 'EUR', to: 'CAD', rate: '1.45' })
    rate(typed)
    ok(applyLocal(ledger, [{ ...typed, deletedAt: NOW }], NOW))

    expect(dayRates('EUR')).toEqual({ rates: [] })
  })

  test('a code that is no currency is refused', () => {
    const { ledger } = setup()

    expect(dayRatesIn(ledger.db, { currency: 'EURO', date: '2026-12-31' })).toEqual({
      ok: false,
      failure: { code: 'UNSUPPORTED_CURRENCY', details: { currency: 'EURO' } },
    })
  })

  test('a date that is no day is refused', () => {
    const { ledger } = setup()

    expect(dayRatesIn(ledger.db, { currency: 'EUR', date: '2026-02-30' })).toEqual({
      ok: false,
      failure: { code: 'DATE_INVALID', details: { date: '2026-02-30' } },
    })
  })

  test('a day a spend had no rate for is a gap among the rates', () => {
    const { account, spend, dayRates } = setup()
    const eur = account('cash:eur', 'cash', 'EUR')
    spend('7.00', 'food', '2026-11-04', eur.id)

    expect(dayRates('EUR')).toEqual({
      rates: [{ id: 'gap-2026-11-04', date: '2026-11-04', from: null }],
    })
  })

  test('a day that borrowed a rate is a gap, beside the rate it took', () => {
    const { account, spend, rate, dayRates } = setup()
    const eur = account('cash:eur', 'cash', 'EUR')
    spend('7.00', 'food', '2026-11-04', eur.id)
    const typed = aRate({ date: '2026-11-03', from: 'EUR', to: 'CAD', rate: '1.45' })
    rate(typed)

    expect(dayRates('EUR')).toEqual({
      rates: [
        { id: 'gap-2026-11-04', date: '2026-11-04', from: '2026-11-03' },
        { id: typed.id, date: '2026-11-03', rate: '0.6897', typed: true },
      ],
    })
  })

  test('gaps sit among the rates newest day first, both ends of the list', () => {
    const { account, spend, rate, dayRates } = setup()
    const eur = account('cash:eur', 'cash', 'EUR')
    rate(aRate({ date: '2026-11-03', from: 'EUR', to: 'CAD', rate: '1.45' }))
    rate(aRate({ date: '2026-11-05', from: 'EUR', to: 'CAD', rate: '1.5' }))
    for (const day of ['2026-11-02', '2026-11-04', '2026-11-06']) {
      spend('7.00', 'food', day, eur.id)
    }

    const { rates } = dayRates('EUR')
    expect(rates.map((row) => row.date)).toEqual([
      '2026-11-06',
      '2026-11-05',
      '2026-11-04',
      '2026-11-03',
      '2026-11-02',
    ])
    expect(rates.map((row) => ('from' in row ? row.from : null))).toEqual([
      '2026-11-05',
      null,
      '2026-11-03',
      null,
      '2026-11-03',
    ])
  })

  test('two spends on one day with no rate make one gap', () => {
    const { account, spend, dayRates } = setup()
    const eur = account('cash:eur', 'cash', 'EUR')
    spend('7.00', 'food', '2026-11-04', eur.id)
    spend('7.00', 'books', '2026-11-04', eur.id)

    expect(dayRates('EUR')).toEqual({
      rates: [{ id: 'gap-2026-11-04', date: '2026-11-04', from: null }],
    })
  })

  test('a day with its own rate is no gap', () => {
    const { account, spend, rate, dayRates } = setup()
    const eur = account('cash:eur', 'cash', 'EUR')
    const typed = aRate({ date: '2026-11-04', from: 'EUR', to: 'CAD', rate: '1.45' })
    rate(typed)
    spend('7.00', 'food', '2026-11-04', eur.id)

    expect(dayRates('EUR')).toEqual({
      rates: [{ id: typed.id, date: '2026-11-04', rate: '0.6897', typed: true }],
    })
  })

  test('a day fetched at an estimate is no gap', () => {
    const { account, spend, rate, dayRates } = setup()
    const eur = account('cash:eur', 'cash', 'EUR')
    const fetched = aRate({
      date: '2026-11-04',
      from: 'EUR',
      to: 'CAD',
      rate: '1.45',
      published: '2026-11-04',
      origin: SYSTEM,
    })
    rate(fetched)
    spend('7.00', 'food', '2026-11-04', eur.id)

    expect(dayRates('EUR')).toEqual({
      rates: [{ id: fetched.id, date: '2026-11-04', rate: '0.6897', typed: false }],
    })
  })

  test('a spend at the pool’s cost needs no day of its own', () => {
    const { account, spend, dayRates } = setup()
    const eur = account('cash:eur', 'cash', 'EUR', '130', '162.50')
    spend('7.00', 'food', '2026-11-04', eur.id)

    expect(dayRates('EUR')).toEqual({ rates: [] })
  })

  test('a spend in another currency puts no gap under this one', () => {
    const { account, spend, dayRates } = setup()
    const gbp = account('cash:gbp', 'cash', 'GBP')
    spend('4.20', 'food', '2026-11-04', gbp.id)

    expect(dayRates('EUR')).toEqual({ rates: [] })
  })

  test('money I didn’t buy worth another day’s rate puts its arrival in the list', () => {
    const { account, earn, rate, dayRates } = setup()
    const eur = account('cash:eur', 'cash', 'EUR')
    earn('100.00', eur, '2026-11-02')
    const typed = aRate({ date: '2026-11-03', from: 'EUR', to: 'CAD', rate: '1.45' })
    rate(typed)

    expect(dayRates('EUR')).toEqual({
      rates: [
        { id: typed.id, date: '2026-11-03', rate: '0.6897', typed: true },
        { id: 'gap-2026-11-02', date: '2026-11-02', from: '2026-11-03' },
      ],
    })
  })

  test('money I didn’t buy with no rate anywhere puts its arrival in the list', () => {
    const { account, earn, dayRates } = setup()
    const eur = account('cash:eur', 'cash', 'EUR')
    earn('100.00', eur, '2026-11-02')

    expect(dayRates('EUR')).toEqual({
      rates: [{ id: 'gap-2026-11-02', date: '2026-11-02', from: null }],
    })
  })

  test('money I didn’t buy worth its own day’s rate puts nothing in the list', () => {
    const { account, earn, rate, dayRates } = setup()
    const eur = account('cash:eur', 'cash', 'EUR')
    earn('100.00', eur, '2026-11-02')
    const typed = aRate({ date: '2026-11-02', from: 'EUR', to: 'CAD', rate: '1.45' })
    rate(typed)

    expect(dayRates('EUR')).toEqual({
      rates: [{ id: typed.id, date: '2026-11-02', rate: '0.6897', typed: true }],
    })
  })

  test('money I didn’t buy that hasn’t arrived by the day asked is not held', () => {
    const { account, earn, rate, dayRates } = setup()
    const eur = account('cash:eur', 'cash', 'EUR')
    earn('100.00', eur, '2026-11-10')
    const typed = aRate({ date: '2026-11-03', from: 'EUR', to: 'CAD', rate: '1.45' })
    rate(typed)

    expect(dayRates('EUR', '2026-11-05')).toEqual({
      rates: [{ id: typed.id, date: '2026-11-03', rate: '0.6897', typed: true }],
    })
  })

  test('a gap names the currency whose rate is missing, not the spend’s', () => {
    const { account, earn, rate, exchange, spend, dayRates } = setup()
    const eur = account('cash:eur', 'cash', 'EUR')
    earn('100.00', eur, '2026-11-02')
    const typed = aRate({ date: '2026-11-03', from: 'EUR', to: 'CAD', rate: '1.45' })
    rate(typed)
    const jpy = account('cash:jpy', 'cash', 'JPY')
    exchange('2026-11-04', eur, '100.00', jpy, '15000')
    spend('1500', 'food', '2026-11-05', jpy.id)

    expect(dayRates('EUR')).toEqual({
      rates: [
        { id: typed.id, date: '2026-11-03', rate: '0.6897', typed: true },
        { id: 'gap-2026-11-02', date: '2026-11-02', from: '2026-11-03' },
      ],
    })
  })

  test('a spend in yen paid by borrowed euros puts no gap under the yen', () => {
    const { account, earn, rate, exchange, spend, dayRates } = setup()
    const eur = account('cash:eur', 'cash', 'EUR')
    earn('100.00', eur, '2026-11-02')
    rate(aRate({ date: '2026-11-03', from: 'EUR', to: 'CAD', rate: '1.45' }))
    const jpy = account('cash:jpy', 'cash', 'JPY')
    exchange('2026-11-04', eur, '100.00', jpy, '15000')
    spend('1500', 'food', '2026-11-05', jpy.id)

    expect(dayRates('JPY')).toEqual({ rates: [] })
  })

  test('asked after the costs with no write between, it reads no history or rates', () => {
    const { account, spend, costs, dayRates } = setup()
    const gbp = account('cash:gbp', 'cash', 'GBP')
    spend('4.20', 'food', '2026-10-29', gbp.id)
    costs('2026-10-29')

    const ran = recorded(() => dayRates('GBP'))
    expect(ran).toHaveLength(2)
    expect(ran[0]?.sql).toContain('settings')
    expect(ran[1]?.sql).toContain('total_changes()')
    expect(dayRates('GBP')).toEqual({
      rates: [{ id: 'gap-2026-10-29', date: '2026-10-29', from: null }],
    })
  })

  test('a change is written beside a fetched rate, which stays', () => {
    const made = setup()
    const { fetched, typed } = fetchedThenTyped(made)

    expect(made.dayRates('EUR')).toEqual({
      rates: [
        { id: typed, date: '2026-11-03', rate: '0.7', typed: true },
        { id: fetched, date: '2026-11-03', rate: '0.6897', typed: false },
      ],
    })
  })

  test('the week is converted at the typed rate, read from home', () => {
    const made = setup()
    fetchedThenTyped(made)
    const eur = made.account('cash:eur', 'cash', 'EUR')
    const id = made.spend('7.00', 'food', '2026-11-03', eur.id)

    expect(made.week('2026-11-02', '2026-11-08').spent[0]).toEqual({
      id,
      category: 'food',
      amount: '10.00',
      mark: 'mine',
      used: { date: '2026-11-03', currency: 'EUR', rate: '1.429' },
    })
  })
})

describe('the week shown and the week before, at ten years', { timeout: 120_000 }, () => {
  const temp = openTempLedger()
  afterAll(temp.dispose)
  const ledger = aLedgerOf(50_000, temp.ledger)
  /** Reports asks for both weeks after each load or change, together. */
  const weeks = [
    { start: '2026-10-26', end: '2026-11-01' },
    { start: '2026-10-19', end: '2026-10-25' },
  ]
  const week = (start: string, end: string) => ok(spendingIn(ledger.db, { start, end }))

  /** The home currency's one read, by its primary key, that each week's statement now follows. */
  const HOME = ['SEARCH settings USING INDEX sqlite_autoindex_settings_1 (id=?)']
  /** What a week's postings read, and the order it puts them in. */
  const WEEK = [
    'SEARCH transactions USING COVERING INDEX transactions_listed (date>? AND date<?)',
    'SEARCH postings USING INDEX sqlite_autoindex_postings_1 (transactionId=?)',
    'SEARCH accounts USING INDEX sqlite_autoindex_accounts_1 (id=?)',
    'USE TEMP B-TREE FOR LAST 2 TERMS OF ORDER BY',
  ]

  test('both weeks together take under 20 ms, and each reads the date index', () => {
    const ran = recorded(() => {
      for (const { start, end } of weeks) expect(week(start, end).spent.length).toBeGreaterThan(0)
    })
    const took = ran.reduce((sum, r) => sum + r.ms, 0)
    // Measured at about 1.2 ms together. Loose for a slow runner.
    expect(took).toBeLessThan(20)

    const plans = ran.map(({ sql, args }) =>
      ledger.db
        .prepare<unknown[], { detail: string }>(`EXPLAIN QUERY PLAN ${sql}`)
        .all(...args)
        .map((row) => row.detail),
    )
    expect(plans).toEqual([HOME, WEEK, HOME, WEEK])
  })
})

describe('a traveller’s two weeks, at ten years', { timeout: 120_000 }, () => {
  const temp = openTempLedger()
  afterAll(temp.dispose)
  const ledger = aLedgerOf(50_000, temp.ledger, 'traveller')
  /** Both weeks are in a trip, so each holds spends the week has to convert. */
  const weeks = [
    { start: '2026-10-26', end: '2026-11-01' },
    { start: '2026-10-19', end: '2026-10-25' },
  ]
  const week = (start: string, end: string) => ok(spendingIn(ledger.db, { start, end }))
  /** Both weeks, as the window's load asks them, each holding a spend in another currency. */
  const both = () => {
    for (const { start, end } of weeks) {
      expect(week(start, end).spent.some((s) => s.mark !== 'exact')).toBe(true)
    }
  }
  /** How long `run` takes in ms, all of it: recorded() would time only its SQL. */
  const msOf = (run: () => unknown) => {
    const began = performance.now()
    run()
    return performance.now() - began
  }
  const today = new Date(NOW).toISOString().slice(0, 10)
  /** Asks the day rates of `currency` on NOW's day, and checks that call answered some. */
  const hasRates = (currency: string) =>
    expect(ok(dayRatesIn(ledger.db, { currency, date: today })).rates.length).toBeGreaterThan(0)

  test('both weeks after a write take under 2,000 ms', () => {
    both()
    ok(applyLocal(ledger, [aRate()], NOW))
    const read = msOf(both)

    // Measured on a quiet laptop at about 180 ms after a write. Loose for a slow runner.
    expect(read).toBeLessThan(2_000)
  })

  test('both weeks with the reading kept take under half the read that made it', () => {
    ok(applyLocal(ledger, [aRate()], NOW))
    const read = msOf(both)
    const reused = msOf(both)

    // About 1 ms against 170 on a quiet laptop. Half the read, so a slow runner slows both sides.
    expect(reused).toBeLessThan(read / 2)
  })

  test('the day rates after a write take under 2,000 ms', () => {
    ok(applyLocal(ledger, [aRate()], NOW))
    const read = msOf(() => hasRates('USD'))

    // Measured on a quiet laptop at about 210 ms after a write. Loose for a slow runner.
    expect(read).toBeLessThan(2_000)
  })

  test('the day rates with the reading kept take under half the read that made it', () => {
    ok(applyLocal(ledger, [aRate()], NOW))
    const read = msOf(() => hasRates('USD'))
    const reused = msOf(() => hasRates('EUR'))

    // About 13 ms against 180 on a quiet laptop, 62 against 600 on CI's runner: the share holds.
    expect(reused).toBeLessThan(read / 2)
  })
})

describe('with no home currency', () => {
  test('a week read with no home has no currency', () => {
    const { account, home, spend, week } = setup()
    home('EUR')
    home(null)
    const purse = account('purse', 'cash', 'EUR')
    spend('10', 'food', '2026-10-29', purse.id)

    expect(week().currency).toBeNull()
  })

  test('every spend counts nothing, saying its own money, CAD first by its day', () => {
    const { account, home, spend, week } = setup()
    home(null)
    const wallet = account('wallet', 'cash', 'CAD')
    const purse = account('purse', 'cash', 'EUR')
    const cad = spend('4.50', 'food', '2026-10-28', wallet.id)
    const eur = spend('10', 'food', '2026-10-29', purse.id)

    expect(week().spent).toEqual([
      {
        id: cad,
        category: 'food',
        amount: '0.00',
        mark: 'exact',
        uncounted: { amount: '4.50', currency: 'CAD' },
      },
      {
        id: eur,
        category: 'food',
        amount: '0.00',
        mark: 'exact',
        uncounted: { amount: '10.00', currency: 'EUR' },
      },
    ])
  })

  test('a rate written for the spend before none was chosen converts nothing', () => {
    const { ctx, account, home, spend, week } = setup()
    const purse = account('purse', 'cash', 'EUR')
    const id = spend('10', 'food', '2026-10-29', purse.id)
    ok(writeRate(ctx, { date: '2026-10-29', currency: 'EUR', rate: '1.4' }))
    home(null)

    expect(week().spent).toEqual([
      {
        id,
        category: 'food',
        amount: '0.00',
        mark: 'exact',
        uncounted: { amount: '10.00', currency: 'EUR' },
      },
    ])
  })

  test('asking twice reads the setting and the week, and no history or rates', () => {
    const { account, home, spend, week } = setup()
    home(null)
    const purse = account('purse', 'cash', 'EUR')
    spend('10', 'food', '2026-10-29', purse.id)
    week()

    const ran = recorded(() => week())

    expect(ran).toHaveLength(2)
    expect(ran[0]?.sql).toContain('settings')
    expect(ran[1]?.sql).toContain('between')
  })

  test('an exchange costs nothing', () => {
    const { account, exchange, home, costs } = setup()
    home(null)
    const chequing = account('chequing', 'bank', 'CAD', '1000')
    const purse = account('cash:eur', 'cash', 'EUR')
    exchange('2026-10-26', chequing, '200.00', purse, '150.00')

    expect(costs('2026-10-27')).toEqual({ costs: [] })
  })

  test('an exchange has no cost rows', () => {
    const { account, exchange, home, costRows } = setup()
    home(null)
    const chequing = account('chequing', 'bank', 'CAD', '1000')
    const purse = account('cash:eur', 'cash', 'EUR')
    exchange('2026-10-26', chequing, '200.00', purse, '150.00')

    expect(costRows('EUR', '2026-10-27')).toEqual({ rows: [] })
  })

  test('a rate held for a day is not listed, and the day is not a gap', () => {
    const { home, dayRates, rate } = setup()
    rate({ date: '2026-10-29', from: 'EUR', to: 'CAD', rate: '0.7' })
    home(null)

    expect(dayRates('EUR')).toEqual({ rates: [] })
  })

  test('a code that is no currency is still refused before the home is read', () => {
    const { home, ledger } = setup()
    home(null)

    expect(dayRatesIn(ledger.db, { currency: 'XYZ', date: '2026-12-31' })).toEqual(
      failure('UNSUPPORTED_CURRENCY', { currency: 'XYZ' }),
    )
  })
})

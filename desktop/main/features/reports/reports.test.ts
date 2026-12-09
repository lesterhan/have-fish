import { randomUUID } from 'node:crypto'
import type { RateDoc, TransactionDoc } from '@have-fish/core/documents'
import { failure } from '@have-fish/core/outcome'
import { afterAll, describe, expect, test } from 'vitest'
import type { InputOf } from '../../../shared/commands'
import { contextFor, type Time } from '../../context'
import { applyLocal } from '../../ledger/apply'
import {
  aLedgerOf,
  anAccount,
  aRate,
  aSpend,
  MANUAL,
  NOW,
  ok,
  openTempLedger,
  recorded,
  SYSTEM,
  tempLedger,
  withHome,
} from '../../ledger/fixtures'
import { undoLast } from '../../undo/steps'
import { addAccount } from '../accounts/accounts'
import { chooseHome } from '../home/home'
import { removeRate, writeAllRates, writeRate } from '../rates/rates'
import { removeSpend, writeSpend } from '../spends/spends'
import { dayRatesIn, heldCostRowsIn, heldCostsIn, spendingIn } from './reports'

function setup() {
  const ledger = withHome(tempLedger())
  let now = NOW
  const clock: Time = { now: () => now, timeZone: () => 'UTC' }
  const ctx = contextFor({ ledger, announce: () => {}, time: clock })
  /** The clock stands at `date` for what the app writes next. */
  const on = (date: string) => {
    now = Date.parse(`${date}T12:00:00Z`)
  }
  /** A spend from `from` (the wallet when left out) to a category, or to an account of mine. */
  const spend = (
    amount: string,
    to: string | { account: string },
    date = '2026-10-29',
    from: string | null = null,
  ) =>
    ok(
      writeSpend(ctx, {
        amount,
        description: '',
        to: typeof to === 'string' ? { category: to } : to,
        from,
        date,
      }),
    ).id
  const week = (start = '2026-10-26', end = '2026-11-01') =>
    ok(spendingIn(ledger.db, { start, end }))
  /** Each spend as `category amount`, and `''` for unsorted. */
  const lines = (start?: string, end?: string) =>
    week(start, end).spent.map((s) => `${s.category} ${s.amount}`)
  /** An account the app makes, kept to `currency`, with `start` and its `cost` when given. */
  const account = (
    name: string,
    kind: InputOf<'account.add'>['kind'],
    currency: string,
    start = '',
    cost = '',
  ) => ({ id: ok(addAccount(ctx, { name, kind, currency, start, cost })).id, currency })
  /** The account every exchange here goes through, as the app writes one. */
  const via = anAccount({ path: 'equity:conversion', kind: 'conversion' })
  ok(applyLocal(ledger, [via], NOW))
  /** `paid` from `from` into `got` in `to` on `date`: the four postings an exchange has. */
  const exchange = (
    date: string,
    from: { id: string; currency: string },
    paid: string,
    to: { id: string; currency: string },
    got: string,
  ) => {
    const doc: TransactionDoc = {
      type: 'transaction',
      id: randomUUID(),
      date,
      description: 'Exchange',
      postings: [
        { accountId: from.id, amount: `-${paid}`, currency: from.currency },
        { accountId: via.id, amount: paid, currency: from.currency },
        { accountId: via.id, amount: `-${got}`, currency: to.currency },
        { accountId: to.id, amount: got, currency: to.currency },
      ],
      deletedAt: null,
      origin: MANUAL,
    }
    ok(applyLocal(ledger, [doc], NOW))
    return doc.id
  }
  /** A rate document: typed, unless it says it was fetched. */
  const rate = (fields: Partial<RateDoc>) => ok(applyLocal(ledger, [aRate(fields)], NOW))
  /** The home currency the ledger reads, chosen as Settings chooses it. */
  const home = (currency: string | null) => ok(chooseHome(ctx, { currency }))
  /** Income of `amount` into `to` on `date`: money I didn't buy. */
  const earn = (amount: string, to: { id: string }, date: string) =>
    ok(
      writeSpend(ctx, {
        amount,
        description: '',
        from: { income: 'gifts' },
        to: { account: to.id },
        date,
      }),
    ).id
  /** What each currency cost me on `date`. */
  const costs = (date: string) => ok(heldCostsIn(ledger.db, { date }))
  /** The arrivals `currency`'s cost on `date` comes from. */
  const costRows = (currency: string, date: string) =>
    ok(heldCostRowsIn(ledger.db, { currency, date }))
  /** The day rates on a day after every one these tests write. */
  const dayRates = (currency: string, date = '2026-12-31') =>
    ok(dayRatesIn(ledger.db, { currency, date }))
  return {
    ledger,
    ctx,
    spend,
    week,
    lines,
    account,
    exchange,
    rate,
    home,
    earn,
    costs,
    costRows,
    dayRates,
    on,
  }
}

/** A ledger with a card kept to `currency`, and ¥`amount` dinners from it, charged `charged`. */
function withCard(name = 'visa', currency = 'CAD', charged = '36.20', amount = '4000') {
  const made = setup()
  const card = ok(addAccount(made.ctx, { name, kind: 'card', currency })).id
  const dinner = (category = '', date = '2026-10-28') =>
    ok(
      writeSpend(made.ctx, {
        amount,
        currency: 'JPY',
        charged,
        description: 'Dinner',
        to: { category },
        from: card,
        date,
      }),
    ).id
  return { ...made, dinner }
}

describe('spendingIn', () => {
  test('nothing written: nothing spent, in the home currency', () => {
    const { week } = setup()
    expect(week()).toEqual({ currency: 'CAD', spent: [] })
  })

  test('each spend to a category, by its name without the root, oldest day first', () => {
    const { spend, week } = setup()
    const coffee = spend('4.50', 'food:coffee', '2026-10-29')
    const bus = spend('3.30', 'transport', '2026-10-27')

    expect(week().spent).toEqual([
      { id: bus, category: 'transport', amount: '3.30', mark: 'exact' },
      { id: coffee, category: 'food:coffee', amount: '4.50', mark: 'exact' },
    ])
  })

  test('unsorted is the empty category', () => {
    const { spend, lines } = setup()
    spend('9', '')
    expect(lines()).toEqual([' 9.00'])
  })

  test('both ends of the period are in it, and the days around it are not', () => {
    const { spend, lines } = setup()
    spend('1', 'a', '2026-10-25')
    spend('2', 'b', '2026-10-26')
    spend('3', 'c', '2026-11-01')
    spend('4', 'd', '2026-11-02')
    expect(lines()).toEqual(['b 2.00', 'c 3.00'])
    expect(lines('2026-10-29', '2026-10-29')).toEqual([])
  })

  test('transfers between my accounts, and starting balances, are not spending', () => {
    const { ctx, spend, lines } = setup()
    const chequing = ok(
      addAccount(ctx, { name: 'chequing', kind: 'bank', currency: 'CAD', start: '1000' }),
    ).id
    const cash = ok(addAccount(ctx, { name: 'cash', kind: 'cash', currency: null })).id
    spend('100', { account: cash }, '2026-10-29', chequing)
    spend('12', 'food', '2026-10-29', cash)

    expect(lines()).toEqual(['food 12.00'])
  })

  test('income is not spending', () => {
    const { ctx, ledger, lines } = setup()
    const chequing = ok(addAccount(ctx, { name: 'chequing', kind: 'bank', currency: 'CAD' })).id
    const salary = anAccount({ path: 'income:salary', kind: 'income' })
    ok(applyLocal(ledger, [salary, aSpend(salary.id, chequing, '2000.00')], NOW))

    expect(lines()).toEqual([])
  })

  test('a removed spend is gone from it', () => {
    const { ctx, spend, lines } = setup()
    const id = spend('5', 'food')
    spend('6', 'fun')
    ok(removeSpend(ctx, { id }))
    expect(lines()).toEqual(['fun 6.00'])
  })

  test('four postings that are no conversion count each category', () => {
    const { ledger, lines } = setup()
    const wallet = anAccount()
    const food = anAccount({ path: 'expenses:food', kind: 'category' })
    const fun = anAccount({ path: 'expenses:fun', kind: 'category' })
    const split = aSpend(wallet.id, food.id, '4.50', {
      postings: [
        { accountId: food.id, amount: '2.00', currency: 'CAD' },
        { accountId: fun.id, amount: '2.50', currency: 'CAD' },
        { accountId: wallet.id, amount: '-2.00', currency: 'CAD' },
        { accountId: wallet.id, amount: '-2.50', currency: 'CAD' },
      ],
    })
    ok(applyLocal(ledger, [wallet, food, fun, split], NOW))

    expect(lines()).toEqual(['food 2.00', 'fun 2.50'])
  })

  test.each([
    ['2026-02-30', '2026-03-01', '2026-02-30'],
    ['2026-10-26', 'next week', 'next week'],
    ['2026-11-01', '2026-10-26', '2026-10-26'],
  ])('a period from %s to %s is refused, naming %s', (start, end, date) => {
    const { ledger } = setup()
    expect(spendingIn(ledger.db, { start, end })).toEqual({
      ok: false,
      failure: { code: 'DATE_INVALID', details: { date } },
    })
  })
})

describe("money I didn't buy", () => {
  /** The spend `id` among the week's from Monday 2 November, as Reports lists it. */
  const spentById = (made: ReturnType<typeof setup>, id: string) =>
    made.week('2026-11-02', '2026-11-08').spent.find((s) => s.id === id)

  /** Income of 100 EUR on 2 November, typed rates for that day and the next, a spend on the 6th. */
  const incomeRated = () => {
    const made = setup()
    const purse = made.account('purse', 'cash', 'EUR')
    made.earn('100', purse, '2026-11-02')
    const arrivalRate = ok(
      writeRate(made.ctx, { date: '2026-11-02', currency: 'EUR', rate: '1.45' }),
    ).id
    ok(writeRate(made.ctx, { date: '2026-11-03', currency: 'EUR', rate: '1.50' }))
    const spent = made.spend('50', 'food', '2026-11-06', purse.id)
    return { made, arrivalRate, spent }
  }

  test('an income is worth its day’s rate on the spend it paid for', () => {
    const made = setup()
    const purse = made.account('purse', 'cash', 'EUR')
    made.earn('100', purse, '2026-11-02')
    made.rate({ date: '2026-11-02', from: 'EUR', to: 'CAD', rate: '1.45' })
    made.rate({ date: '2026-11-06', from: 'EUR', to: 'CAD', rate: '1.50' })
    const id = made.spend('50', 'food', '2026-11-06', purse.id)

    expect(spentById(made, id)).toEqual({
      id,
      category: 'food',
      amount: '72.50',
      mark: 'cost',
      used: { date: '2026-11-06', currency: 'EUR', rate: '1.45' },
    })
  })

  test('removing the arrival’s day’s rate makes its worth borrow the next day’s', () => {
    const { made, arrivalRate, spent } = incomeRated()

    ok(removeRate(made.ctx, { id: arrivalRate }))

    expect(spentById(made, spent)).toEqual({
      id: spent,
      category: 'food',
      amount: '75.00',
      mark: 'borrowed',
      guess: {
        date: '2026-11-02',
        currency: 'EUR',
        from: { date: '2026-11-03', rate: '1.5' },
        came: true,
      },
    })
  })

  test('removing the arrival’s day’s rate moves the currency’s cost', () => {
    const { made, arrivalRate } = incomeRated()
    expect(made.costs('2026-11-06')).toEqual({ costs: [{ currency: 'EUR', rate: '0.6897' }] })

    ok(removeRate(made.ctx, { id: arrivalRate }))

    expect(made.costs('2026-11-06')).toEqual({
      costs: [{ currency: 'EUR', rate: '0.6667', borrowed: true }],
    })
  })

  test('undoing that removal puts the arrival’s worth back at its day’s rate', () => {
    const { made, arrivalRate, spent } = incomeRated()
    ok(removeRate(made.ctx, { id: arrivalRate }))

    ok(undoLast(made.ctx))

    expect(spentById(made, spent)).toEqual({
      id: spent,
      category: 'food',
      amount: '72.50',
      mark: 'cost',
      used: { date: '2026-11-06', currency: 'EUR', rate: '1.45' },
    })
  })

  test('a fetched rate on the arrival’s day is its worth, unmarked', () => {
    const made = setup()
    const purse = made.account('purse', 'cash', 'EUR')
    made.earn('100', purse, '2026-11-02')
    made.rate({
      date: '2026-11-02',
      from: 'EUR',
      to: 'CAD',
      rate: '1.40',
      origin: SYSTEM,
      published: '2026-11-02',
    })
    const id = made.spend('50', 'food', '2026-11-06', purse.id)

    expect(spentById(made, id)).toEqual({
      id,
      category: 'food',
      amount: '70.00',
      mark: 'cost',
      used: { date: '2026-11-06', currency: 'EUR', rate: '1.4' },
    })
  })

  test('a typed rate beats the fetched one on the arrival’s day', () => {
    const made = setup()
    const purse = made.account('purse', 'cash', 'EUR')
    made.earn('100', purse, '2026-11-02')
    made.rate({
      date: '2026-11-02',
      from: 'EUR',
      to: 'CAD',
      rate: '1.40',
      origin: SYSTEM,
      published: '2026-11-02',
    })
    made.rate({ date: '2026-11-02', from: 'EUR', to: 'CAD', rate: '1.45' })
    const id = made.spend('50', 'food', '2026-11-06', purse.id)

    expect(spentById(made, id)).toEqual({
      id,
      category: 'food',
      amount: '72.50',
      mark: 'cost',
      used: { date: '2026-11-06', currency: 'EUR', rate: '1.45' },
    })
  })

  test('a purchase weighs the average beside income, by what each holds', () => {
    const made = setup()
    const purse = made.account('purse', 'cash', 'EUR')
    const chequing = made.account('chequing', 'bank', 'CAD', '1000')
    made.earn('100', purse, '2026-11-02')
    made.rate({ date: '2026-11-02', from: 'EUR', to: 'CAD', rate: '1.45' })
    made.exchange('2026-11-03', chequing, '200.00', purse, '150.00')
    const id = made.spend('50', 'food', '2026-11-06', purse.id)

    expect(spentById(made, id)).toEqual({
      id,
      category: 'food',
      amount: '69.00',
      mark: 'cost',
      used: { date: '2026-11-06', currency: 'EUR', rate: '1.38' },
    })
  })

  test('an arrival with no rate borrows the nearest, and the spend names its day', () => {
    const made = setup()
    const purse = made.account('purse', 'cash', 'EUR')
    made.earn('100', purse, '2026-11-02')
    made.rate({ date: '2026-11-03', from: 'EUR', to: 'CAD', rate: '1.50' })
    const id = made.spend('50', 'food', '2026-11-06', purse.id)

    expect(spentById(made, id)).toEqual({
      id,
      category: 'food',
      amount: '75.00',
      mark: 'borrowed',
      guess: {
        date: '2026-11-02',
        currency: 'EUR',
        from: { date: '2026-11-03', rate: '1.5' },
        came: true,
      },
    })
  })

  test('using the nearest writes the arrival’s day, and the mark goes', () => {
    const made = setup()
    const purse = made.account('purse', 'cash', 'EUR')
    made.earn('100', purse, '2026-11-02')
    made.rate({ date: '2026-11-03', from: 'EUR', to: 'CAD', rate: '1.50' })
    const id = made.spend('50', 'food', '2026-11-06', purse.id)
    ok(
      writeAllRates(made.ctx, {
        rates: [{ date: '2026-11-02', currency: 'EUR', rate: '1.5' }],
      }),
    )

    expect(spentById(made, id)).toEqual({
      id,
      category: 'food',
      amount: '75.00',
      mark: 'cost',
      used: { date: '2026-11-06', currency: 'EUR', rate: '1.5' },
    })
  })

  test('a bought arrival blends in, and the average stays borrowed', () => {
    const made = setup()
    const purse = made.account('purse', 'cash', 'EUR')
    const chequing = made.account('chequing', 'bank', 'CAD', '1000')
    made.earn('100', purse, '2026-11-02')
    made.rate({ date: '2026-11-03', from: 'EUR', to: 'CAD', rate: '1.50' })
    made.exchange('2026-11-04', chequing, '200.00', purse, '150.00')
    const id = made.spend('50', 'food', '2026-11-06', purse.id)

    expect(spentById(made, id)).toEqual({
      id,
      category: 'food',
      amount: '70.00',
      mark: 'borrowed',
      guess: {
        date: '2026-11-02',
        currency: 'EUR',
        from: { date: '2026-11-03', rate: '1.5' },
        came: true,
      },
    })
  })

  test('a purchase starts the average over, and the spend is unmarked', () => {
    const made = setup()
    const purse = made.account('purse', 'cash', 'EUR')
    const chequing = made.account('chequing', 'bank', 'CAD', '1000')
    made.earn('100', purse, '2026-11-02')
    made.rate({ date: '2026-11-03', from: 'EUR', to: 'CAD', rate: '1.50' })
    made.spend('100', 'food', '2026-11-03', purse.id)
    made.exchange('2026-11-04', chequing, '200.00', purse, '150.00')
    const id = made.spend('15', 'food', '2026-11-06', purse.id)

    expect(spentById(made, id)).toEqual({
      id,
      category: 'food',
      amount: '20.00',
      mark: 'cost',
      used: { date: '2026-11-06', currency: 'EUR', rate: '1.333' },
    })
  })

  test('with no rate on any day the spend is missing, as before', () => {
    const made = setup()
    const purse = made.account('purse', 'cash', 'EUR')
    made.earn('100', purse, '2026-11-02')
    const id = made.spend('50', 'food', '2026-11-06', purse.id)

    expect(spentById(made, id)).toEqual({
      id,
      category: 'food',
      amount: '0.00',
      mark: 'missing',
      guess: { date: '2026-11-02', currency: 'EUR', from: null, came: true },
      uncounted: { amount: '50.00', currency: 'EUR' },
    })
  })

  test('money I didn’t buy with no day’s rate asks for the day it came', () => {
    const made = setup()
    const suica = made.account('suica', 'cash', 'JPY')
    made.earn('10000', suica, '2025-12-09')
    const id = made.spend('1500', 'food', '2026-12-08', suica.id)

    expect(made.week('2026-12-07', '2026-12-13').spent).toEqual([
      {
        id,
        category: 'food',
        amount: '0.00',
        mark: 'missing',
        guess: { date: '2025-12-09', currency: 'JPY', from: null, came: true },
        uncounted: { amount: '1500.00', currency: 'JPY' },
      },
    ])
  })

  test('a rate typed after the money came is borrowed by it, and the line says which day', () => {
    const made = setup()
    const suica = made.account('suica', 'cash', 'JPY')
    made.earn('10000', suica, '2025-12-09')
    made.rate({ date: '2026-12-08', from: 'JPY', to: 'CAD', rate: '0.0091' })
    const id = made.spend('1500', 'food', '2026-12-08', suica.id)

    expect(made.week('2026-12-07', '2026-12-13').spent).toEqual([
      {
        id,
        category: 'food',
        amount: '13.65',
        mark: 'borrowed',
        guess: {
          date: '2025-12-09',
          currency: 'JPY',
          from: { date: '2026-12-08', rate: '0.0091' },
          came: true,
        },
      },
    ])
  })

  test('the day rates show one gap, on the day the money came', () => {
    const made = setup()
    const suica = made.account('suica', 'cash', 'JPY')
    made.earn('10000', suica, '2025-12-09')
    made.spend('1500', 'food', '2026-12-08', suica.id)

    expect(made.dayRates('JPY', '2026-12-08')).toEqual({
      rates: [{ id: 'gap-2025-12-09', date: '2025-12-09', from: null }],
    })
  })

  test('changing the arrival’s day rate moves the spend’s figure', () => {
    const made = setup()
    const purse = made.account('purse', 'cash', 'EUR')
    ok(writeRate(made.ctx, { date: '2026-11-02', currency: 'EUR', rate: '1.45' }))
    made.earn('100', purse, '2026-11-02')
    const id = made.spend('50', 'food', '2026-11-06', purse.id)
    expect(spentById(made, id)).toEqual({
      id,
      category: 'food',
      amount: '72.50',
      mark: 'cost',
      used: { date: '2026-11-06', currency: 'EUR', rate: '1.45' },
    })

    ok(writeRate(made.ctx, { date: '2026-11-02', currency: 'EUR', rate: '0.8', fromHome: true }))

    expect(spentById(made, id)).toEqual({
      id,
      category: 'food',
      amount: '62.50',
      mark: 'cost',
      used: { date: '2026-11-06', currency: 'EUR', rate: '1.25' },
    })
  })

  test('yen bought with borrowed euros name the euros’ day in the guess', () => {
    const made = setup()
    const purse = made.account('purse', 'cash', 'EUR')
    const yen = made.account('yen', 'cash', 'JPY')
    made.earn('100', purse, '2026-11-02')
    made.rate({ date: '2026-11-03', from: 'EUR', to: 'CAD', rate: '1.50' })
    made.exchange('2026-11-03', purse, '100.00', yen, '16000')
    const id = made.spend('1600', 'food', '2026-11-06', yen.id)

    expect(spentById(made, id)).toEqual({
      id,
      category: 'food',
      amount: '15.00',
      mark: 'borrowed',
      guess: {
        date: '2026-11-02',
        currency: 'EUR',
        from: { date: '2026-11-03', rate: '1.5' },
        came: true,
      },
    })
  })

  test('an income’s worth ends with the income, and the next spend reads its day', () => {
    const made = setup()
    const purse = made.account('purse', 'cash', 'EUR')
    made.earn('100', purse, '2026-11-02')
    made.rate({ date: '2026-11-02', from: 'EUR', to: 'CAD', rate: '1.45' })
    const gone = made.spend('100', 'food', '2026-11-03', purse.id)
    made.rate({ date: '2026-11-06', from: 'EUR', to: 'CAD', rate: '1.50' })
    const later = made.spend('50', 'food', '2026-11-06', purse.id)

    expect(spentById(made, gone)).toEqual({
      id: gone,
      category: 'food',
      amount: '145.00',
      mark: 'cost',
      used: { date: '2026-11-03', currency: 'EUR', rate: '1.45' },
    })
    expect(spentById(made, later)).toEqual({
      id: later,
      category: 'food',
      amount: '75.00',
      mark: 'mine',
      used: { date: '2026-11-06', currency: 'EUR', rate: '1.5' },
    })
  })

  test('a refund that only paid a card’s debt doesn’t price a later spend', () => {
    const made = setup()
    const card = made.account('visa-gbp', 'card', 'GBP')
    made.spend('100', 'food', '2026-03-01', card.id)
    const food = anAccount({ path: 'expenses:food', kind: 'category' })
    const refund = aSpend(food.id, card.id, '10.00', {
      date: '2026-03-02',
      postings: [
        { accountId: card.id, amount: '10.00', currency: 'GBP' },
        { accountId: food.id, amount: '-10.00', currency: 'GBP' },
      ],
    })
    ok(applyLocal(made.ledger, [food, refund], NOW))
    made.rate({ date: '2026-03-02', from: 'GBP', to: 'CAD', rate: '1.72' })
    made.rate({ date: '2026-11-06', from: 'GBP', to: 'CAD', rate: '1.80' })
    const id = made.spend('50', 'food', '2026-11-06', card.id)

    expect(spentById(made, id)).toEqual({
      id,
      category: 'food',
      amount: '90.00',
      mark: 'mine',
      used: { date: '2026-11-06', currency: 'GBP', rate: '1.8' },
    })
  })
})

describe('in the home currency the ledger chose', () => {
  test('a spend in the home currency counts as it is, exact', () => {
    const { account, spend, week, home } = setup()
    home('EUR')
    const purse = account('purse', 'cash', 'EUR')
    const id = spend('10', 'food', '2026-10-29', purse.id)

    expect(week()).toEqual({
      currency: 'EUR',
      spent: [{ id, category: 'food', amount: '10.00', mark: 'exact' }],
    })
  })

  test('a CAD spend with no rate counts nothing, into a home of EUR', () => {
    const { account, spend, week, home } = setup()
    home('EUR')
    const wallet = account('wallet', 'cash', 'CAD')
    const id = spend('4.50', 'food', '2026-10-29', wallet.id)

    expect(week().spent).toEqual([
      {
        id,
        category: 'food',
        amount: '0.00',
        mark: 'missing',
        guess: { date: '2026-10-29', currency: 'CAD', from: null },
        uncounted: { amount: '4.50', currency: 'CAD' },
      },
    ])
  })

  test('a rate I typed for the CAD spend counts it at that rate', () => {
    const { account, ctx, spend, week, home } = setup()
    home('EUR')
    const wallet = account('wallet', 'cash', 'CAD')
    const id = spend('4.50', 'food', '2026-10-29', wallet.id)
    ok(writeRate(ctx, { date: '2026-10-29', currency: 'CAD', rate: '0.68' }))

    expect(week().spent).toEqual([
      {
        id,
        category: 'food',
        amount: '3.06',
        mark: 'mine',
        used: { date: '2026-10-29', currency: 'CAD', rate: '0.68' },
      },
    ])
  })

  test('with CAD as the home, a EUR spend with no rate counts nothing', () => {
    const { account, spend, week } = setup()
    const purse = account('purse', 'cash', 'EUR')
    const id = spend('10', 'food', '2026-10-29', purse.id)

    expect(week().spent).toEqual([
      {
        id,
        category: 'food',
        amount: '0.00',
        mark: 'missing',
        guess: { date: '2026-10-29', currency: 'EUR', from: null },
        uncounted: { amount: '10.00', currency: 'EUR' },
      },
    ])
  })

  test('a spend from a wallet bought with EUR counts what it cost', () => {
    const { account, exchange, spend, week, home } = setup()
    home('EUR')
    const purse = account('purse', 'cash', 'EUR')
    const yen = account('yen', 'cash', 'JPY')
    exchange('2026-10-26', purse, '100.00', yen, '15000.00')
    const id = spend('1500', 'food', '2026-10-29', yen.id)

    expect(week().spent).toEqual([
      {
        id,
        category: 'food',
        amount: '10.00',
        mark: 'cost',
        used: { date: '2026-10-29', currency: 'JPY', rate: '0.006667' },
      },
    ])
  })

  test('a history that spent all of one purchase prices the next spend at the second', () => {
    const { account, exchange, spend, week, home } = setup()
    home('EUR')
    const purse = account('purse', 'cash', 'EUR')
    const wallet = account('wallet', 'cash', 'CAD')
    exchange('2026-10-24', purse, '70.00', wallet, '100.00')
    spend('100', 'food', '2026-10-25', wallet.id)
    exchange('2026-10-26', purse, '60.00', wallet, '100.00')
    const id = spend('10', 'food', '2026-10-29', wallet.id)

    expect(week().spent).toEqual([
      {
        id,
        category: 'food',
        amount: '6.00',
        mark: 'cost',
        used: { date: '2026-10-29', currency: 'CAD', rate: '0.6' },
      },
    ])
  })

  test('a week read under CAD is read again under EUR, not from the reading it kept', () => {
    const { account, spend, week, home } = setup()
    const purse = account('purse', 'cash', 'EUR')
    const id = spend('10', 'food', '2026-10-29', purse.id)
    expect(week().spent[0]?.mark).toBe('missing')

    home('EUR')

    expect(week()).toEqual({
      currency: 'EUR',
      spent: [{ id, category: 'food', amount: '10.00', mark: 'exact' }],
    })
  })
})

describe('a yen dinner my card was charged for', () => {
  test('charged 36.20 CAD, to no category: unsorted counts the 36.20', () => {
    const { dinner, week } = withCard()
    const id = dinner()
    expect(week().spent).toEqual([{ id, category: '', amount: '36.20', mark: 'exact' }])
  })

  test('to food: food counts the 36.20', () => {
    const { dinner, week } = withCard()
    const id = dinner('food')
    expect(week().spent).toEqual([{ id, category: 'food', amount: '36.20', mark: 'exact' }])
  })

  test('between two CAD spends, oldest day first: it sits between them', () => {
    const { dinner, spend, week } = withCard()
    spend('4.50', 'food', '2026-10-27')
    dinner('food', '2026-10-28')
    spend('12.00', 'food', '2026-10-29')
    expect(week().spent.map((s) => s.amount)).toEqual(['4.50', '36.20', '12.00'])
  })

  test('a card kept to USD converts its 27.00 leg: the 4,000 JPY dinner is 37.26, marked estimate', () => {
    const { dinner, rate, week } = withCard('amex', 'USD', '27.00')
    rate({
      date: '2026-10-28',
      from: 'USD',
      to: 'CAD',
      rate: '1.38',
      published: '2026-10-28',
      origin: SYSTEM,
    })
    const id = dinner('food')

    expect(week().spent).toEqual([
      {
        id,
        category: 'food',
        amount: '37.26',
        mark: 'estimate',
        used: { date: '2026-10-28', currency: 'USD', rate: '1.38' },
      },
    ])
  })

  test('the week before counts it at its charge too', () => {
    const { dinner, week } = withCard()
    const id = dinner('', '2026-10-21')
    expect(week('2026-10-19', '2026-10-25').spent).toEqual([
      { id, category: '', amount: '36.20', mark: 'exact' },
    ])
  })
})

describe('a spend waiting for its charge', () => {
  test('its yen counts at the day’s typed rate, marked mine', () => {
    const { rate, week, dinner } = withCard('visa', 'CAD', '', '8400')
    const id = dinner('food', '2026-10-29')
    rate({ date: '2026-10-29', from: 'CAD', to: 'JPY', rate: '110' })

    expect(week().spent).toEqual([
      {
        id,
        category: 'food',
        amount: '76.36',
        mark: 'mine',
        used: { date: '2026-10-29', currency: 'JPY', rate: '0.009091' },
      },
    ])
  })

  test('with no rate on any day: 0.00, marked missing, never 0.00 exact', () => {
    const { week, dinner } = withCard('visa', 'CAD', '', '8400')
    const id = dinner('food', '2026-10-29')

    expect(week().spent).toEqual([
      {
        id,
        category: 'food',
        amount: '0.00',
        mark: 'missing',
        guess: { date: '2026-10-29', currency: 'JPY', from: null },
        uncounted: { amount: '8400.00', currency: 'JPY' },
      },
    ])
  })
})

describe('a spend in another currency', () => {
  test('the week’s exchange prices it: 200.00 CAD into 150.00 EUR makes 15.00 EUR cost 20.00', () => {
    const { account, exchange, spend, week } = setup()
    const chequing = account('chequing', 'bank', 'CAD', '1000')
    const wallet = account('cash:eur', 'cash', 'EUR')
    exchange('2026-10-26', chequing, '200.00', wallet, '150.00')
    const id = spend('15', 'food', '2026-10-27', wallet.id)

    expect(week().spent).toEqual([
      {
        id,
        category: 'food',
        amount: '20.00',
        mark: 'cost',
        used: { date: '2026-10-27', currency: 'EUR', rate: '1.333' },
      },
    ])
  })

  test('an exchange before the week prices it too: 150.00 EUR from January still costs 20.00', () => {
    const { account, exchange, spend, week } = setup()
    const wallet = account('cash:eur', 'cash', 'EUR')
    exchange('2026-01-05', account('chequing', 'bank', 'CAD', '1000'), '200.00', wallet, '150.00')
    const id = spend('15', 'food', '2026-10-27', wallet.id)

    expect(week().spent).toEqual([
      {
        id,
        category: 'food',
        amount: '20.00',
        mark: 'cost',
        used: { date: '2026-10-27', currency: 'EUR', rate: '1.333' },
      },
    ])
  })

  test('a typed rate on its day: 10.00 EUR at 1.45 is 14.50, marked mine', () => {
    const { account, rate, spend, week } = setup()
    const wallet = account('cash:eur', 'cash', 'EUR', '10')
    rate({ date: '2026-10-27', from: 'EUR', to: 'CAD', rate: '1.45' })
    const id = spend('10', 'food', '2026-10-27', wallet.id)

    expect(week().spent).toEqual([
      {
        id,
        category: 'food',
        amount: '14.50',
        mark: 'mine',
        used: { date: '2026-10-27', currency: 'EUR', rate: '1.45' },
      },
    ])
  })

  test('a fetched rate on its day: 10.00 EUR at 1.46 is 14.60, marked estimate', () => {
    const { account, rate, spend, week } = setup()
    const wallet = account('cash:eur', 'cash', 'EUR', '10')
    rate({
      date: '2026-10-27',
      from: 'EUR',
      to: 'CAD',
      rate: '1.46',
      published: '2026-10-27',
      origin: SYSTEM,
    })
    const id = spend('10', 'food', '2026-10-27', wallet.id)

    expect(week().spent).toEqual([
      {
        id,
        category: 'food',
        amount: '14.60',
        mark: 'estimate',
        used: { date: '2026-10-27', currency: 'EUR', rate: '1.46' },
      },
    ])
  })

  test('a rate from another day is borrowed: 10.00 EUR at 1.40 is 14.00, marked borrowed', () => {
    const { account, rate, spend, week } = setup()
    const wallet = account('cash:eur', 'cash', 'EUR', '10')
    rate({ date: '2026-10-20', from: 'EUR', to: 'CAD', rate: '1.40' })
    const id = spend('10', 'food', '2026-10-27', wallet.id)

    expect(week().spent).toEqual([
      {
        id,
        category: 'food',
        amount: '14.00',
        mark: 'borrowed',
        guess: { date: '2026-10-27', currency: 'EUR', from: { date: '2026-10-20', rate: '1.4' } },
      },
    ])
  })

  test('a rate typed the other way round is flipped: 10.00 EUR at 1.429 is 14.29, marked borrowed', () => {
    const { account, rate, spend, week } = setup()
    const wallet = account('cash:eur', 'cash', 'EUR')
    rate({ date: '2026-10-20', from: 'CAD', to: 'EUR', rate: '0.7' })
    const id = spend('10', 'food', '2026-10-27', wallet.id)

    expect(week().spent).toEqual([
      {
        id,
        category: 'food',
        amount: '14.29',
        mark: 'borrowed',
        guess: { date: '2026-10-27', currency: 'EUR', from: { date: '2026-10-20', rate: '1.429' } },
      },
    ])
  })

  test('no rate at all: 15.00 JPY counts 0.00, marked missing', () => {
    const { account, spend, week } = setup()
    const wallet = account('cash:jpy', 'cash', 'JPY')
    const id = spend('15', 'food', '2026-10-27', wallet.id)

    expect(week().spent).toEqual([
      {
        id,
        category: 'food',
        amount: '0.00',
        mark: 'missing',
        guess: { date: '2026-10-27', currency: 'JPY', from: null },
        uncounted: { amount: '15.00', currency: 'JPY' },
      },
    ])
  })

  test('a currency bought with another: 46.00 EUR carried from 200.00 CAD through USD is 66.67', () => {
    const { account, exchange, spend, week } = setup()
    const dollars = account('cash:usd', 'cash', 'USD')
    const wallet = account('cash:eur', 'cash', 'EUR')
    exchange('2026-01-05', account('chequing', 'bank', 'CAD', '1000'), '200.00', dollars, '150.00')
    exchange('2026-10-20', dollars, '100.00', wallet, '92.00')
    const id = spend('46', 'food', '2026-10-27', wallet.id)

    expect(week().spent).toEqual([
      {
        id,
        category: 'food',
        amount: '66.67',
        mark: 'cost',
        used: { date: '2026-10-27', currency: 'EUR', rate: '1.449' },
      },
    ])
  })

  test('a spend with no rate: the answer holds its currency and its spends, and nothing else', () => {
    const { account, spend, week } = setup()
    const wallet = account('cash:eur', 'cash', 'EUR', '15')
    spend('15', 'food', '2026-10-27', wallet.id)

    expect(Object.keys(week())).toEqual(['currency', 'spent'])
  })

  test('asked again with no write between: the home, the week’s statement and the count, and no history or rates', () => {
    const { account, exchange, spend, week } = setup()
    const chequing = account('chequing', 'bank', 'CAD', '1000')
    const wallet = account('cash:eur', 'cash', 'EUR')
    exchange('2026-10-26', chequing, '200.00', wallet, '150.00')
    spend('15', 'food', '2026-10-27', wallet.id)
    week()

    const ran = recorded(() => week())

    expect(ran).toHaveLength(3)
    expect(ran[0]?.sql).toContain('settings')
    expect(ran[1]?.sql).toContain('between')
    expect(ran[2]?.sql).toContain('total_changes()')
  })

  test('a write drops the reading: the same week reads missing, then the exchange’s cost', () => {
    const { account, exchange, spend, week } = setup()
    const chequing = account('chequing', 'bank', 'CAD', '1000')
    const wallet = account('cash:eur', 'cash', 'EUR', '15')
    const id = spend('15', 'food', '2026-10-27', wallet.id)
    expect(week().spent).toEqual([
      {
        id,
        category: 'food',
        amount: '0.00',
        mark: 'missing',
        guess: { date: '2026-10-27', currency: 'EUR', from: null },
        uncounted: { amount: '15.00', currency: 'EUR' },
      },
    ])

    exchange('2026-10-26', chequing, '200.00', wallet, '150.00')

    expect(week().spent).toEqual([
      {
        id,
        category: 'food',
        amount: '20.00',
        mark: 'cost',
        used: { date: '2026-10-27', currency: 'EUR', rate: '1.333' },
      },
    ])
  })
})

describe('the rates a spend used', () => {
  /** The spend `id` in the week of Monday 26 October, as Reports answers it. */
  const spendById = (made: ReturnType<typeof setup>, id: string) =>
    made.week().spent.find((s) => s.id === id)

  test('a rate I typed on its day is the rate it used', () => {
    const { account, rate, spend, week } = setup()
    const wallet = account('suica', 'cash', 'JPY')
    rate({ date: '2026-10-29', from: 'JPY', to: 'CAD', rate: '0.0091' })
    const id = spend('1500', 'food', '2026-10-29', wallet.id)

    expect(week().spent).toEqual([
      {
        id,
        category: 'food',
        amount: '13.65',
        mark: 'mine',
        used: { date: '2026-10-29', currency: 'JPY', rate: '0.0091' },
      },
    ])
  })

  test('a fetched rate on its day is the rate it used', () => {
    const { account, rate, spend, week } = setup()
    const wallet = account('suica', 'cash', 'JPY')
    rate({
      date: '2026-10-29',
      from: 'JPY',
      to: 'CAD',
      rate: '0.0092',
      published: '2026-10-29',
      origin: SYSTEM,
    })
    const id = spend('1500', 'food', '2026-10-29', wallet.id)

    expect(week().spent).toEqual([
      {
        id,
        category: 'food',
        amount: '13.80',
        mark: 'estimate',
        used: { date: '2026-10-29', currency: 'JPY', rate: '0.0092' },
      },
    ])
  })

  test('a spend from a wallet bought with CAD takes the cost rate it used', () => {
    const { account, exchange, spend, week } = setup()
    const chequing = account('chequing', 'bank', 'CAD', '1000')
    const yen = account('yen', 'cash', 'JPY')
    exchange('2026-10-26', chequing, '200.00', yen, '22000.00')
    const id = spend('1500', 'food', '2026-10-29', yen.id)

    expect(week().spent).toEqual([
      {
        id,
        category: 'food',
        amount: '13.64',
        mark: 'cost',
        used: { date: '2026-10-29', currency: 'JPY', rate: '0.009091' },
      },
    ])
  })

  test('a plain, a borrowed, a missing and a home-less spend have no used', () => {
    const made = withCard()
    const wallet = made.account('wallet', 'cash', 'CAD', '100')
    const plain = made.spend('20.00', 'food', '2026-10-29', wallet.id)
    made.rate({ date: '2026-10-20', from: 'EUR', to: 'CAD', rate: '1.40' })
    const purse = made.account('purse', 'cash', 'EUR')
    const borrowed = made.spend('10.00', 'fun', '2026-10-29', purse.id)
    const suica = made.account('suica', 'cash', 'JPY')
    const missing = made.spend('1500', 'fun', '2026-10-29', suica.id)
    const dinner = made.dinner('food', '2026-10-28')

    expect(spendById(made, dinner)).toMatchObject({ mark: 'exact' })
    expect(spendById(made, plain)).toMatchObject({ mark: 'exact' })
    expect(spendById(made, borrowed)).toMatchObject({ mark: 'borrowed' })
    expect(spendById(made, missing)).toMatchObject({ mark: 'missing' })
    for (const id of [dinner, plain, borrowed, missing]) {
      expect(spendById(made, id)?.used).toBeUndefined()
    }

    made.home(null)
    const noHome = made.week().spent
    expect(noHome.length).toBeGreaterThan(0)
    expect(noHome.every((s) => s.used === undefined)).toBe(true)
  })
})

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

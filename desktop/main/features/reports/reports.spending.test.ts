// The reports feature: the week report — spending, income, home and foreign currencies, card charges, and the rates a spend used.

import { describe, expect, test } from 'vitest'
import { applyLocal } from '../../ledger/apply'
import { anAccount, aSpend, NOW, ok, recorded, SYSTEM } from '../../ledger/fixtures'
import { undoLast } from '../../undo/steps'
import { addAccount } from '../accounts/accounts'
import { removeRate, writeAllRates, writeRate } from '../rates/rates'
import { removeSpend, writeSpend } from '../spends/spends'
import { spendingIn } from './reports'
import { setup } from './reports.fixtures'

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

  test('with no rate on any day the spend is missing, and names the day the money came', () => {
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

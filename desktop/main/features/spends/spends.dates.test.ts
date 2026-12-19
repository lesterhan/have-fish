// The spends feature: a spend on another day, the moving day, and the transaction list.

import { describe, expect, test } from 'vitest'
import { applyLocal } from '../../ledger/apply'
import { anAccount, aSpend, NOW, ok, tempLedger, tombstoneOf } from '../../ledger/fixtures'
import { getDocument } from '../../ledger/store'
import { redoLast, undoLast } from '../../undo/steps'
import { editSpend, writeSpend } from './spends'
import { count, LATE, setup, spendOf } from './spends.fixtures'
import { listTransactions } from './transactions'

describe('a spend from another day', () => {
  test('saved on the day I set, whatever day it is', () => {
    const { ledger, ctx } = setup()

    const { id } = ok(
      writeSpend(ctx, { amount: '4.50', description: 'Coffee', date: '2026-10-27' }),
    )

    expect(spendOf(ledger, id).date).toBe('2026-10-27')
  })

  test('none set, or left empty: today where I am', () => {
    const { ledger, ctx } = setup()

    const none = ok(writeSpend(ctx, { amount: '4.50', description: 'Coffee' }))
    const empty = ok(writeSpend(ctx, { amount: '4.50', description: 'Tea', date: '' }))

    expect(spendOf(ledger, none.id).date).toBe('2026-10-29')
    expect(spendOf(ledger, empty.id).date).toBe('2026-10-29')
  })

  test('a day ahead is fine: a bill I already know about', () => {
    const { ledger, ctx } = setup()

    const { id } = ok(writeSpend(ctx, { amount: '80', description: 'Rent', date: '2026-11-01' }))

    expect(spendOf(ledger, id).date).toBe('2026-11-01')
  })

  test('sorts into place in the list: by its day, then newest made first', () => {
    const { ledger, ctx, clock } = setup()
    ok(writeSpend(ctx, { amount: '4.50', description: 'Coffee' }))
    clock.at += 60_000
    ok(writeSpend(ctx, { amount: '12', description: 'Lunch', date: '2026-10-28' }))
    clock.at += 60_000
    ok(writeSpend(ctx, { amount: '3', description: 'Tea', date: '2026-10-28' }))

    expect(listTransactions(ledger.db).map((t) => [t.description, t.date])).toEqual([
      ['Coffee', '2026-10-29'],
      ['Tea', '2026-10-28'],
      ['Lunch', '2026-10-28'],
    ])
  })

  test.each(['2026-02-30', '2026-13-01', '27/10/2026', 'yesterday', ' ', '2026-1-1'])(
    '%j is not a day: refused, and nothing is saved or remembered',
    (date) => {
      const { ledger, ctx, announced } = setup()

      const outcome = writeSpend(ctx, { amount: '4.50', description: 'Coffee', date })

      expect(outcome).toEqual({ ok: false, failure: { code: 'DATE_INVALID', details: { date } } })
      expect(count(ledger, 'transactions')).toBe(0)
      expect(count(ledger, 'accounts')).toBe(0)
      ctx.flush()
      expect(announced).toEqual([])
      expect(ctx.machine.lastFrom()).toBeNull()
    },
  )

  test('an amount that is wrong too is said first, as the field before it', () => {
    const { ctx } = setup()

    const outcome = writeSpend(ctx, { amount: 'abc', description: 'Coffee', date: 'nope' })

    expect(outcome).toMatchObject({ ok: false, failure: { code: 'AMOUNT_INVALID' } })
  })
})
describe('moving a spend to another day', () => {
  function written() {
    const setup_ = setup()
    const { id } = ok(writeSpend(setup_.ctx, { amount: '4.50', description: 'Coffee' }))
    const before = getDocument(setup_.ledger.db, 'transaction', id)
    if (before === null) throw new Error('not written')
    setup_.ctx.flush()
    setup_.announced.length = 0
    return { ...setup_, id, before }
  }

  test('only the date changes', () => {
    const { ledger, ctx, id, before } = written()

    ok(editSpend(ctx, { id, amount: '4.50', description: 'Coffee', date: '2026-10-25' }))

    expect(spendOf(ledger, id)).toEqual({ ...before.doc, date: '2026-10-25' })
  })

  test('left out, or the same day: the date stays', () => {
    const { ledger, ctx, announced, id, before } = written()

    ok(editSpend(ctx, { id, amount: '4.50', description: 'Coffee', date: before.doc.date }))
    expect(getDocument(ledger.db, 'transaction', id)).toEqual(before)
    ctx.flush()
    expect(announced).toEqual([])

    ok(editSpend(ctx, { id, amount: '5', description: 'Coffee' }))
    expect(spendOf(ledger, id).date).toBe(before.doc.date)
  })

  test('it sorts into its new place in the list', () => {
    const { ledger, ctx, clock, id } = written()
    clock.at += 60_000
    const tea = ok(writeSpend(ctx, { amount: '3', description: 'Tea' }))
    expect(listTransactions(ledger.db).map((t) => t.id)).toEqual([tea.id, id])

    ok(editSpend(ctx, { id, amount: '4.50', description: 'Coffee', date: '2026-10-30' }))

    expect(listTransactions(ledger.db).map((t) => t.id)).toEqual([id, tea.id])
  })

  test('undo puts it back on its day; redo moves it again', () => {
    const { ledger, ctx, id, before } = written()
    ok(editSpend(ctx, { id, amount: '4.50', description: 'Coffee', date: '2026-10-25' }))

    ok(undoLast(ctx))
    expect(spendOf(ledger, id).date).toBe(before.doc.date)
    ok(redoLast(ctx))
    expect(spendOf(ledger, id).date).toBe('2026-10-25')
  })

  test.each(['', '2026-02-30', 'monday'])('%j is not a day: refused, and it stays', (date) => {
    const { ledger, ctx, announced, id, before } = written()

    expect(editSpend(ctx, { id, amount: '5', description: 'Tea', date })).toEqual({
      ok: false,
      failure: { code: 'DATE_INVALID', details: { date } },
    })
    expect(getDocument(ledger.db, 'transaction', id)).toEqual(before)
    ctx.flush()
    expect(announced).toEqual([])
  })
})
describe('listTransactions', () => {
  test('lists nothing in a new ledger', () => {
    expect(listTransactions(tempLedger().db)).toEqual([])
  })

  test('newest first, each with what it spent', () => {
    const { ledger, ctx, clock } = setup()
    const coffee = ok(writeSpend(ctx, { amount: '4.50', description: 'Coffee' }))
    clock.at += 60_000
    const lunch = ok(writeSpend(ctx, { amount: '12', description: 'Lunch' }))

    expect(listTransactions(ledger.db)).toEqual([
      {
        id: lunch.id,
        date: '2026-10-29',
        description: 'Lunch',
        shape: 'spend',
        amounts: [{ amount: '12.00', currency: 'CAD' }],
        simple: { amount: '12.00', currency: 'CAD' },
        from: 'cash',
        to: 'unsorted',
        fromPath: 'assets:cash',
        toPath: 'expenses:unsorted',
        legs: [
          { amount: '12.00', currency: 'CAD', path: 'expenses:unsorted' },
          { amount: '-12.00', currency: 'CAD', path: 'assets:cash' },
        ],
        origin: {
          source: 'manual',
          at: LATE + 60_000,
          here: true,
          file: null,
          line: null,
        },
      },
      {
        id: coffee.id,
        date: '2026-10-29',
        description: 'Coffee',
        shape: 'spend',
        amounts: [{ amount: '4.50', currency: 'CAD' }],
        simple: { amount: '4.50', currency: 'CAD' },
        from: 'cash',
        to: 'unsorted',
        fromPath: 'assets:cash',
        toPath: 'expenses:unsorted',
        legs: [
          { amount: '4.50', currency: 'CAD', path: 'expenses:unsorted' },
          { amount: '-4.50', currency: 'CAD', path: 'assets:cash' },
        ],
        origin: { source: 'manual', at: LATE, here: true, file: null, line: null },
      },
    ])
  })

  test('by date first: a later day lists above one written after it', () => {
    const ledger = tempLedger()
    const cash = anAccount()
    const food = anAccount({ path: 'expenses:food', kind: 'category' })
    const today = aSpend(cash.id, food.id, '1.00', { date: '2026-10-29' })
    const yesterday = aSpend(cash.id, food.id, '2.00', {
      date: '2026-10-28',
      origin: { ...today.origin, createdAt: NOW + 1 },
    })
    ok(applyLocal(ledger, [cash, food, today, yesterday], NOW))

    expect(listTransactions(ledger.db).map((t) => t.id)).toEqual([today.id, yesterday.id])
  })

  test('leaves out a deleted transaction', () => {
    const ledger = tempLedger()
    const cash = anAccount()
    const food = anAccount({ path: 'expenses:food', kind: 'category' })
    const kept = aSpend(cash.id, food.id)
    const gone = aSpend(cash.id, food.id)
    ok(applyLocal(ledger, [cash, food, kept, gone], NOW))
    ok(applyLocal(ledger, [tombstoneOf(gone)], NOW))

    expect(listTransactions(ledger.db).map((t) => t.id)).toEqual([kept.id])
  })

  test('a spend paid in another currency lists its own amount, and what paid for it', () => {
    const ledger = tempLedger()
    const cash = anAccount()
    const food = anAccount({ path: 'expenses:food', kind: 'category' })
    const fx = anAccount({ path: 'equity:conversion', kind: 'conversion' })
    const ramen = aSpend(cash.id, food.id, '10.00', {
      postings: [
        { accountId: cash.id, amount: '-10.00', currency: 'CAD' },
        { accountId: fx.id, amount: '10.00', currency: 'CAD' },
        { accountId: fx.id, amount: '-1100', currency: 'JPY' },
        { accountId: food.id, amount: '1100', currency: 'JPY' },
      ],
    })
    ok(applyLocal(ledger, [cash, food, fx, ramen], NOW))

    expect(listTransactions(ledger.db)[0]).toMatchObject({
      shape: 'converted',
      amounts: [
        { amount: '10.00', currency: 'CAD' },
        { amount: '1100.00', currency: 'JPY' },
      ],
      simple: { amount: '1100.00', currency: 'JPY' },
      charged: { amount: '10.00', currency: 'CAD' },
      from: 'cash',
    })
  })

  test('a split in one currency shows its total, and has no one amount', () => {
    const ledger = tempLedger()
    const cash = anAccount()
    const food = anAccount({ path: 'expenses:food', kind: 'category' })
    const fun = anAccount({ path: 'expenses:fun', kind: 'category' })
    const split = aSpend(cash.id, food.id, '10.00', {
      postings: [
        { accountId: cash.id, amount: '-10.00', currency: 'CAD' },
        { accountId: food.id, amount: '6.00', currency: 'CAD' },
        { accountId: fun.id, amount: '4.00', currency: 'CAD' },
      ],
    })
    ok(applyLocal(ledger, [cash, food, fun, split], NOW))

    expect(listTransactions(ledger.db)[0]).toMatchObject({
      amounts: [{ amount: '10.00', currency: 'CAD' }],
      simple: null,
      from: null,
    })
  })

  test('a spend lists the account it came out of by name, whichever leg is first', () => {
    const ledger = tempLedger()
    const visa = anAccount({ path: 'liabilities:visa', kind: 'card' })
    const food = anAccount({ path: 'expenses:food', kind: 'category' })
    const dinner = aSpend(visa.id, food.id, '30.00', {
      postings: [
        { accountId: visa.id, amount: '-30.00', currency: 'CAD' },
        { accountId: food.id, amount: '30.00', currency: 'CAD' },
      ],
    })
    ok(applyLocal(ledger, [visa, food, dinner], NOW))

    expect(listTransactions(ledger.db)[0]?.from).toBe('visa')
  })

  test('a transaction that moved nothing lists with no amounts', () => {
    const ledger = tempLedger()
    const cash = anAccount()
    const food = anAccount({ path: 'expenses:food', kind: 'category' })
    ok(applyLocal(ledger, [cash, food, aSpend(cash.id, food.id, '0.00')], NOW))

    expect(listTransactions(ledger.db)[0]).toMatchObject({ amounts: [], simple: null, from: null })
  })
})

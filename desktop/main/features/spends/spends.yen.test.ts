// The spends feature: a spend in yen.

import { describe, expect, test } from 'vitest'
import type { Context } from '../../context'
import type { Ledger } from '../../db/ledger'
import { applyLocal } from '../../ledger/apply'
import { anAccount, aSpend, NOW, ok, tempLedger } from '../../ledger/fixtures'
import { getDocument } from '../../ledger/store'
import { redoLast, undoLast } from '../../undo/steps'
import { addAccount, listAccounts } from '../accounts/accounts'
import { editSpend, writeSpend } from './spends'
import { accountAt, setup, spendOf } from './spends.fixtures'
import { listTransactions } from './transactions'

describe('a yen spend a card kept to CAD paid', () => {
  /** Dinner in Tokyo: ¥4,000, which the card was charged 36.20 for. */
  const DINNER = {
    amount: '4000',
    currency: 'JPY',
    charged: '36.20',
    description: 'Dinner',
    to: { category: 'food' },
  }

  /** A ledger with visa, a card kept to CAD. */
  function withVisa() {
    const setup_ = setup()
    const visa = ok(addAccount(setup_.ctx, { name: 'visa', kind: 'card', currency: 'CAD' }))
    return { ...setup_, visa }
  }

  test('is written through the conversion account, balanced in each currency', () => {
    const { ledger, ctx, visa } = withVisa()

    const { id } = ok(writeSpend(ctx, { ...DINNER, from: visa.id }))

    const food = accountAt(ledger, 'expenses:food')
    const fx = accountAt(ledger, 'equity:conversion')
    expect(spendOf(ledger, id).postings).toEqual([
      { accountId: food.id, amount: '4000.00', currency: 'JPY' },
      { accountId: fx.id, amount: '-4000.00', currency: 'JPY' },
      { accountId: fx.id, amount: '36.20', currency: 'CAD' },
      { accountId: visa.id, amount: '-36.20', currency: 'CAD' },
    ])
  })

  test('makes the conversion account, as the app', () => {
    const { ledger, ctx, visa } = withVisa()

    ok(writeSpend(ctx, { ...DINNER, from: visa.id }))

    expect(accountAt(ledger, 'equity:conversion')).toMatchObject({
      kind: 'conversion',
      currency: null,
      origin: { source: 'system' },
    })
  })

  test('a second one goes through the same conversion account', () => {
    const { ledger, ctx, visa } = withVisa()

    const first = ok(writeSpend(ctx, { ...DINNER, from: visa.id }))
    const second = ok(writeSpend(ctx, { ...DINNER, description: 'Ramen', from: visa.id }))

    const fx = accountAt(ledger, 'equity:conversion')
    for (const { id } of [first, second]) {
      expect(spendOf(ledger, id).postings.filter((p) => p.accountId === fx.id)).toHaveLength(2)
    }
  })

  test('the card owes the dollars it was charged, and only those', () => {
    const { ledger, ctx, visa } = withVisa()

    ok(writeSpend(ctx, { ...DINNER, from: visa.id }))

    expect(listAccounts(ledger.db).find((a) => a.id === visa.id)?.balance).toEqual([
      { amount: '-36.20', currency: 'CAD' },
    ])
  })

  test('the card that paid is the one the next spend comes from', () => {
    const { ctx, visa } = withVisa()
    expect(ctx.machine.lastFrom()).not.toBe(visa.id)

    ok(writeSpend(ctx, { ...DINNER, from: visa.id }))

    expect(ctx.machine.lastFrom()).toBe(visa.id)
  })

  test('a charge that is not an amount is refused', () => {
    const { ledger, ctx, visa } = withVisa()

    expect(writeSpend(ctx, { ...DINNER, charged: 'abc', from: visa.id })).toEqual({
      ok: false,
      failure: { code: 'CHARGED_INVALID', details: { charged: 'abc' } },
    })
    expect(listTransactions(ledger.db)).toEqual([])
  })

  test('a charge of nothing is refused', () => {
    const { ledger, ctx, visa } = withVisa()

    expect(writeSpend(ctx, { ...DINNER, charged: '0', from: visa.id })).toEqual({
      ok: false,
      failure: { code: 'CHARGED_INVALID', details: { charged: '0' } },
    })
    expect(listTransactions(ledger.db)).toEqual([])
  })

  test('a charge is checked in the card’s currency: a yen card has no cents', () => {
    const { ctx } = setup()
    const card = ok(addAccount(ctx, { name: 'jcb', kind: 'card', currency: 'JPY' }))
    const input = { amount: '20', currency: 'CAD', charged: '1500.50', description: 'Taxi' }

    expect(writeSpend(ctx, { ...input, from: card.id })).toEqual({
      ok: false,
      failure: { code: 'CHARGED_INVALID', details: { charged: '1500.50' } },
    })
  })

  test('a charge from the wallet, which holds any currency, is refused and nothing saved', () => {
    const { ledger, ctx } = setup()

    expect(writeSpend(ctx, DINNER)).toEqual({
      ok: false,
      failure: { code: 'CHARGED_INVALID', details: { charged: '36.20' } },
    })
    expect(listTransactions(ledger.db)).toEqual([])
  })

  test('a charge for a spend in the card’s own currency is refused', () => {
    const { ctx, visa } = withVisa()
    const input = { amount: '36.20', charged: '36.20', description: 'Dinner', from: visa.id }

    expect(writeSpend(ctx, input)).toEqual({
      ok: false,
      failure: { code: 'CHARGED_INVALID', details: { charged: '36.20' } },
    })
  })

  test('yen moved from the card to an account of mine is still refused as locked', () => {
    const { ctx, visa } = withVisa()
    const cash = ok(addAccount(ctx, { name: 'cash', kind: 'cash', currency: null }))
    const input = { amount: '4000', currency: 'JPY', description: 'Cash out' }

    expect(writeSpend(ctx, { ...input, from: visa.id, to: { account: cash.id } })).toEqual({
      ok: false,
      failure: {
        code: 'ACCOUNT_CURRENCY_LOCKED',
        details: { accountId: visa.id, currency: 'JPY', locked: 'CAD' },
      },
    })
  })

  test('an amount that is not one is said before the missing charge', () => {
    const { ctx, visa } = withVisa()
    const input = { amount: 'abc', currency: 'JPY', description: 'Dinner', from: visa.id }

    expect(writeSpend(ctx, input)).toEqual({
      ok: false,
      failure: { code: 'AMOUNT_INVALID', details: { amount: 'abc' } },
    })
  })

  test('undo takes the whole of it back', () => {
    const { ledger, ctx, visa } = withVisa()
    ok(writeSpend(ctx, { ...DINNER, from: visa.id }))
    expect(listTransactions(ledger.db)).toHaveLength(1)

    ok(undoLast(ctx))

    expect(listTransactions(ledger.db)).toEqual([])
  })

  test('lists as the yen it cost, with the dollars charged for it', () => {
    const { ledger, ctx, visa } = withVisa()

    ok(writeSpend(ctx, { ...DINNER, from: visa.id }))

    expect(listTransactions(ledger.db)[0]).toMatchObject({
      shape: 'converted',
      simple: { amount: '4000.00', currency: 'JPY' },
      charged: { amount: '36.20', currency: 'CAD' },
      from: 'visa',
      to: 'food',
      fromPath: 'liabilities:visa',
      toPath: 'expenses:food',
    })
  })

  test('a spend in the card’s own currency lists with no charge', () => {
    const { ledger, ctx, visa } = withVisa()

    ok(writeSpend(ctx, { amount: '36.20', description: 'Dinner', from: visa.id }))

    expect(listTransactions(ledger.db)[0]).not.toHaveProperty('charged')
  })

  describe('a charge left to wait', () => {
    /** ¥8,400 from visa to food, its charge `charged` or left for the statement; its id. */
    function waitingLunch(ctx: Context, visa: string, charged?: string): string {
      return ok(
        writeSpend(ctx, {
          amount: '8400',
          currency: 'JPY',
          description: 'Lunch',
          from: visa,
          to: { category: 'food' },
          ...(charged === undefined ? {} : { charged }),
        }),
      ).id
    }

    test('a charge left empty waits: the yen at zero in CAD, through the conversion account', () => {
      const { ledger, ctx, visa } = withVisa()

      const id = waitingLunch(ctx, visa.id)

      expect(postingLines(ledger, id)).toEqual([
        'food 8400.00 JPY',
        'conversion -8400.00 JPY',
        'conversion 0.00 CAD',
        'visa 0.00 CAD',
      ])
    })

    test.each(['', '   '])('a charge of %j waits, on the same four postings', (charged) => {
      const { ledger, ctx, visa } = withVisa()

      const id = waitingLunch(ctx, visa.id, charged)

      expect(postingLines(ledger, id)).toEqual([
        'food 8400.00 JPY',
        'conversion -8400.00 JPY',
        'conversion 0.00 CAD',
        'visa 0.00 CAD',
      ])
    })

    test('a waiting spend makes the conversion account in its batch, as the app', () => {
      const { ledger, ctx, visa } = withVisa()

      waitingLunch(ctx, visa.id)

      expect(accountAt(ledger, 'equity:conversion')).toMatchObject({
        kind: 'conversion',
        currency: null,
        origin: { source: 'system' },
      })
    })

    test('a waiting spend remembers the card that paid, for the next line', () => {
      const { ctx, visa } = withVisa()

      waitingLunch(ctx, visa.id)

      expect(ctx.machine.lastFrom()).toBe(visa.id)
    })

    test('a waiting spend lists the yen it was, with its zero CAD charge', () => {
      const { ledger, ctx, visa } = withVisa()
      const id = waitingLunch(ctx, visa.id)

      const [row] = listTransactions(ledger.db)
      expect(row?.id).toBe(id)
      expect(row).toMatchObject({
        shape: 'awaiting',
        simple: { amount: '8400.00', currency: 'JPY' },
        charged: { amount: '0.00', currency: 'CAD' },
        from: 'visa',
        to: 'food',
      })
    })

    test('the charge fills the four postings, each in its place', () => {
      const { ledger, ctx, visa } = withVisa()
      const id = waitingLunch(ctx, visa.id)

      ok(editSpend(ctx, { id, amount: '8400', description: 'Lunch', charged: '76.30' }))

      expect(postingLines(ledger, id)).toEqual([
        'food 8400.00 JPY',
        'conversion -8400.00 JPY',
        'conversion 76.30 CAD',
        'visa -76.30 CAD',
      ])
    })

    test('a waiting spend saved as it was keeps its version and adds no step', () => {
      const { ledger, ctx, visa } = withVisa()
      const id = waitingLunch(ctx, visa.id)
      const before = getDocument(ledger.db, 'transaction', id)
      const step = ctx.history.nextUndo()

      expect(editSpend(ctx, { id, amount: '8400', description: 'Lunch' })).toEqual({
        ok: true,
        value: { id },
      })

      expect(getDocument(ledger.db, 'transaction', id)?.version).toEqual(before?.version)
      expect(ctx.history.nextUndo()).toBe(step)
    })

    test('a new yen amount keeps it waiting: the CAD pair stays at zero', () => {
      const { ledger, ctx, visa } = withVisa()
      const id = waitingLunch(ctx, visa.id)

      ok(editSpend(ctx, { id, amount: '9000', description: 'Lunch' }))

      expect(postingLines(ledger, id)).toEqual([
        'food 9000.00 JPY',
        'conversion -9000.00 JPY',
        'conversion 0.00 CAD',
        'visa 0.00 CAD',
      ])
    })

    test('an amount in the card’s own currency makes it a plain spend again', () => {
      const { ledger, ctx, visa } = withVisa()
      const id = waitingLunch(ctx, visa.id)

      ok(editSpend(ctx, { id, amount: '20', currency: 'CAD', description: 'Lunch' }))

      expect(postingLines(ledger, id)).toEqual(['food 20.00 CAD', 'visa -20.00 CAD'])
    })

    test('a waiting spend can’t be refiled onto an account of mine', () => {
      const { ctx, visa } = withVisa()
      const id = waitingLunch(ctx, visa.id)
      const cash = ok(addAccount(ctx, { name: 'cash', kind: 'cash', currency: null }))

      expect(
        editSpend(ctx, { id, amount: '8400', description: 'Lunch', to: { account: cash.id } }),
      ).toEqual({ ok: false, failure: { code: 'TRANSACTION_NOT_SIMPLE', details: { id } } })
    })

    test('undo takes the charge back to waiting', () => {
      const { ledger, ctx, visa } = withVisa()
      const id = waitingLunch(ctx, visa.id)
      ok(editSpend(ctx, { id, amount: '8400', description: 'Lunch', charged: '76.30' }))

      ok(undoLast(ctx))

      expect(postingLines(ledger, id)).toEqual([
        'food 8400.00 JPY',
        'conversion -8400.00 JPY',
        'conversion 0.00 CAD',
        'visa 0.00 CAD',
      ])
    })
  })

  /** The dinner, written from visa, and its document as it was just after. */
  function dinner() {
    const withCard = withVisa()
    const { id } = ok(writeSpend(withCard.ctx, { ...DINNER, from: withCard.visa.id }))
    const before = getDocument(withCard.ledger.db, 'transaction', id)
    if (before === null) throw new Error('not written')
    return { ...withCard, id, before }
  }

  /** A converted dinner as sync or an import puts it: from visa, kept to `currency`, in order. */
  type Leg = ['visa' | 'conversion' | 'food', string, string]
  function putDinner(currency: string | null, legs: Leg[]) {
    const ledger = tempLedger()
    const visa = anAccount({ path: 'liabilities:visa', kind: 'card', currency })
    const fx = anAccount({ path: 'equity:conversion', kind: 'conversion' })
    const food = anAccount({ path: 'expenses:food', kind: 'category' })
    const ids = { visa: visa.id, conversion: fx.id, food: food.id }
    const spend = {
      ...aSpend(visa.id, food.id),
      description: 'Dinner',
      postings: legs.map(([name, amount, code]) => ({
        accountId: ids[name],
        amount,
        currency: code,
      })),
    }
    ok(applyLocal(ledger, [visa, fx, food, spend], NOW))
    return { ledger, ctx: setup(ledger).ctx, id: spend.id }
  }

  test('refiled, only its yen moves to the new category; the conversion and the card stay', () => {
    const { ledger, ctx, id, before } = dinner()

    ok(editSpend(ctx, { id, amount: '4000', description: 'Dinner', to: { category: 'drinks' } }))

    const drinks = accountAt(ledger, 'expenses:drinks')
    const [yen, ...rest] = before.doc.postings
    expect(spendOf(ledger, id).postings).toEqual([{ ...yen, accountId: drinks.id }, ...rest])
  })

  test('a new description and day change, and its postings stay as they were', () => {
    const { ledger, ctx, id, before } = dinner()
    const input = { id, amount: '4000', description: 'Dinner, Shinjuku', date: '2026-10-28' }

    ok(editSpend(ctx, input))

    const after = spendOf(ledger, id)
    expect([after.description, after.date]).toEqual(['Dinner, Shinjuku', '2026-10-28'])
    expect(after.postings).toEqual(before.doc.postings)
  })

  /** The dinner's postings, in order, as account, amount and currency. */
  function postingLines(ledger: Ledger, id: string) {
    const food = accountAt(ledger, 'expenses:food')
    const fx = accountAt(ledger, 'equity:conversion')
    const visa = accountAt(ledger, 'liabilities:visa')
    const names = new Map([food, fx, visa].map((a) => [a.id, a.path.split(':')[1]]))
    return spendOf(ledger, id).postings.map(
      (p) => `${names.get(p.accountId) ?? p.accountId} ${p.amount} ${p.currency}`,
    )
  }

  test('a new amount: the yen change, and the card still owes what it was charged', () => {
    const { ledger, ctx, id } = dinner()

    ok(editSpend(ctx, { id, amount: '4500', description: 'Dinner' }))

    expect(postingLines(ledger, id)).toEqual([
      'food 4500.00 JPY',
      'conversion -4500.00 JPY',
      'conversion 36.20 CAD',
      'visa -36.20 CAD',
    ])
  })

  test('a new charge: the card owes it, and the yen stay', () => {
    const { ledger, ctx, id } = dinner()

    ok(editSpend(ctx, { id, amount: '4000', description: 'Dinner', charged: '38.10' }))

    expect(postingLines(ledger, id)).toEqual([
      'food 4000.00 JPY',
      'conversion -4000.00 JPY',
      'conversion 38.10 CAD',
      'visa -38.10 CAD',
    ])
  })

  test('an amount in the card’s own currency: a plain spend from the card, the conversion gone', () => {
    const { ledger, ctx, id } = dinner()

    ok(editSpend(ctx, { id, amount: '40', currency: 'CAD', description: 'Dinner' }))

    expect(postingLines(ledger, id)).toEqual(['food 40.00 CAD', 'visa -40.00 CAD'])
  })

  test('made plain, it lists as a spend with no charge', () => {
    const { ledger, ctx, id } = dinner()

    ok(editSpend(ctx, { id, amount: '40', currency: 'CAD', description: 'Dinner' }))

    const [row] = listTransactions(ledger.db)
    expect(row?.shape).toBe('spend')
    expect(row).not.toHaveProperty('charged')
  })

  test('from a card kept to no currency, its leg says what it paid in: 40 CAD makes it plain', () => {
    const { ledger, ctx, id } = putDinner(null, [
      ['food', '4000.00', 'JPY'],
      ['conversion', '-4000.00', 'JPY'],
      ['conversion', '36.20', 'CAD'],
      ['visa', '-36.20', 'CAD'],
    ])

    ok(editSpend(ctx, { id, amount: '40', currency: 'CAD', description: 'Dinner' }))

    expect(postingLines(ledger, id)).toEqual(['food 40.00 CAD', 'visa -40.00 CAD'])
  })

  test('from a card kept to USD, 40 CAD is still converted from the 27.00 it paid', () => {
    const { ledger, ctx, id } = putDinner('USD', [
      ['food', '4000.00', 'JPY'],
      ['conversion', '-4000.00', 'JPY'],
      ['conversion', '27.00', 'USD'],
      ['visa', '-27.00', 'USD'],
    ])

    ok(editSpend(ctx, { id, amount: '40', currency: 'CAD', description: 'Dinner' }))

    expect(postingLines(ledger, id)).toEqual([
      'food 40.00 CAD',
      'conversion -40.00 CAD',
      'conversion 27.00 USD',
      'visa -27.00 USD',
    ])
  })

  test('an amount in a third currency: converted from the same charge', () => {
    const { ledger, ctx, id } = dinner()

    ok(editSpend(ctx, { id, amount: '30', currency: 'EUR', description: 'Dinner' }))

    expect(postingLines(ledger, id)).toEqual([
      'food 30.00 EUR',
      'conversion -30.00 EUR',
      'conversion 36.20 CAD',
      'visa -36.20 CAD',
    ])
  })

  test('a new amount and a new charge in one edit: both change', () => {
    const { ledger, ctx, id } = dinner()

    ok(editSpend(ctx, { id, amount: '4500', description: 'Dinner', charged: '38.10' }))

    expect(postingLines(ledger, id)).toEqual([
      'food 4500.00 JPY',
      'conversion -4500.00 JPY',
      'conversion 38.10 CAD',
      'visa -38.10 CAD',
    ])
  })

  test('a new amount and a new category in one edit: the yen move there', () => {
    const { ledger, ctx, id } = dinner()

    ok(editSpend(ctx, { id, amount: '4500', description: 'Dinner', to: { category: 'drinks' } }))

    const drinks = accountAt(ledger, 'expenses:drinks')
    expect(spendOf(ledger, id).postings[0]).toEqual({
      accountId: drinks.id,
      amount: '4500.00',
      currency: 'JPY',
    })
  })

  test('made plain and refiled in one edit: the dollars go to the new category', () => {
    const { ledger, ctx, id } = dinner()
    const input = { id, amount: '40', currency: 'CAD', description: 'Dinner' }

    ok(editSpend(ctx, { ...input, to: { category: 'drinks' } }))

    const drinks = accountAt(ledger, 'expenses:drinks')
    const visa = accountAt(ledger, 'liabilities:visa')
    expect(spendOf(ledger, id).postings).toEqual([
      { accountId: drinks.id, amount: '40.00', currency: 'CAD' },
      { accountId: visa.id, amount: '-40.00', currency: 'CAD' },
    ])
  })

  test('postings written card first keep their places through a new amount', () => {
    const { ledger, ctx, id } = putDinner('CAD', [
      ['visa', '-36.20', 'CAD'],
      ['conversion', '36.20', 'CAD'],
      ['conversion', '-4000.00', 'JPY'],
      ['food', '4000.00', 'JPY'],
    ])

    ok(editSpend(ctx, { id, amount: '4500', description: 'Dinner' }))

    expect(postingLines(ledger, id)).toEqual([
      'visa -36.20 CAD',
      'conversion 36.20 CAD',
      'conversion -4500.00 JPY',
      'food 4500.00 JPY',
    ])
  })

  test.each([
    ['a new amount', { amount: '4500' }],
    ['a new charge', { amount: '4000', charged: '38.10' }],
    ['made plain', { amount: '40', currency: 'CAD' }],
    ['a third currency', { amount: '30', currency: 'EUR' }],
  ])('%s, then undo: its postings are as they were', (_, change) => {
    const { ledger, ctx, id, before } = dinner()
    ok(editSpend(ctx, { id, description: 'Dinner', ...change }))
    expect(spendOf(ledger, id).postings).not.toEqual(before.doc.postings)

    ok(undoLast(ctx))

    expect(spendOf(ledger, id).postings).toEqual(before.doc.postings)
  })

  test('made plain, undone, then redone: two postings again', () => {
    const { ledger, ctx, id } = dinner()
    ok(editSpend(ctx, { id, amount: '40', currency: 'CAD', description: 'Dinner' }))
    ok(undoLast(ctx))
    expect(postingLines(ledger, id)).toHaveLength(4)

    ok(redoLast(ctx))

    expect(postingLines(ledger, id)).toEqual(['food 40.00 CAD', 'visa -40.00 CAD'])
  })

  test('a new charge that is not an amount is refused', () => {
    const { ctx, id } = dinner()

    expect(editSpend(ctx, { id, amount: '4000', description: 'Dinner', charged: 'abc' })).toEqual({
      ok: false,
      failure: { code: 'CHARGED_INVALID', details: { charged: 'abc' } },
    })
  })

  test('a new charge left empty is refused', () => {
    const { ctx, id } = dinner()

    expect(editSpend(ctx, { id, amount: '4000', description: 'Dinner', charged: '' })).toEqual({
      ok: false,
      failure: { code: 'CHARGED_INVALID', details: { charged: '' } },
    })
  })

  test('a new charge of nothing is refused', () => {
    const { ctx, id } = dinner()

    expect(editSpend(ctx, { id, amount: '4000', description: 'Dinner', charged: '0' })).toEqual({
      ok: false,
      failure: { code: 'CHARGED_INVALID', details: { charged: '0' } },
    })
  })

  test('a new charge below nothing is refused', () => {
    const { ctx, id } = dinner()

    expect(
      editSpend(ctx, { id, amount: '4000', description: 'Dinner', charged: '-38.10' }),
    ).toEqual({
      ok: false,
      failure: { code: 'CHARGED_INVALID', details: { charged: '-38.10' } },
    })
  })

  test('a new charge past the cent is rounded, as a typed amount is', () => {
    const { ledger, ctx, id } = dinner()

    ok(editSpend(ctx, { id, amount: '4000', description: 'Dinner', charged: '36.205' }))

    expect(postingLines(ledger, id)).toEqual([
      'food 4000.00 JPY',
      'conversion -4000.00 JPY',
      'conversion 36.21 CAD',
      'visa -36.21 CAD',
    ])
  })

  test('a new charge with its code typed after it is refused', () => {
    const { ctx, id } = dinner()

    expect(
      editSpend(ctx, { id, amount: '4000', description: 'Dinner', charged: '38.10 cad' }),
    ).toEqual({
      ok: false,
      failure: { code: 'CHARGED_INVALID', details: { charged: '38.10 cad' } },
    })
  })

  test('a refused charge leaves its document and version as they were', () => {
    const { ledger, ctx, id, before } = dinner()

    expect(editSpend(ctx, { id, amount: '4500', description: 'Dinner', charged: 'abc' }).ok).toBe(
      false,
    )

    expect(getDocument(ledger.db, 'transaction', id)).toEqual(before)
  })

  test('a charge on a spend that converts nothing is refused', () => {
    const { ctx, visa } = withVisa()
    const { id } = ok(writeSpend(ctx, { amount: '4.50', description: 'Coffee', from: visa.id }))

    expect(editSpend(ctx, { id, amount: '4.50', description: 'Coffee', charged: '5' })).toEqual({
      ok: false,
      failure: { code: 'CHARGED_INVALID', details: { charged: '5' } },
    })
  })

  test('a charge with an amount that makes it plain is refused', () => {
    const { ctx, id } = dinner()
    const input = { id, amount: '40', currency: 'CAD', description: 'Dinner', charged: '38.10' }

    expect(editSpend(ctx, input)).toEqual({
      ok: false,
      failure: { code: 'CHARGED_INVALID', details: { charged: '38.10' } },
    })
  })

  test('an amount that is not one is said before a charge that is not one', () => {
    const { ctx, id } = dinner()

    expect(editSpend(ctx, { id, amount: 'abc', description: 'Dinner', charged: 'abc' })).toEqual({
      ok: false,
      failure: { code: 'AMOUNT_INVALID', details: { amount: 'abc' } },
    })
  })

  test('a charge typed as it was saved writes no version', () => {
    const { ledger, ctx, id, before } = dinner()

    expect(editSpend(ctx, { id, amount: '4000', description: 'Dinner', charged: '36.2' })).toEqual({
      ok: true,
      value: { id },
    })

    expect(getDocument(ledger.db, 'transaction', id)?.version).toEqual(before.version)
  })

  test('a charge typed as it was saved adds no undo step', () => {
    const { ctx, id } = dinner()
    const step = ctx.history.nextUndo()

    ok(editSpend(ctx, { id, amount: '4000', description: 'Dinner', charged: '36.2' }))

    expect(ctx.history.nextUndo()).toBe(step)
  })

  test('saved as it was, it writes nothing and adds no undo step', () => {
    const { ledger, ctx, id, before } = dinner()
    const step = ctx.history.nextUndo()

    expect(editSpend(ctx, { id, amount: '4000', description: 'Dinner' })).toEqual({
      ok: true,
      value: { id },
    })

    expect(getDocument(ledger.db, 'transaction', id)?.version).toEqual(before.version)
    expect(ctx.history.nextUndo()).toBe(step)
  })

  test('refiled onto an account of mine, it is refused and stays as it was', () => {
    const { ledger, ctx, id, before } = dinner()
    const cash = ok(addAccount(ctx, { name: 'cash', kind: 'cash', currency: null }))
    const input = { id, amount: '4000', description: 'Dinner', to: { account: cash.id } }

    expect(editSpend(ctx, input)).toEqual({
      ok: false,
      failure: { code: 'TRANSACTION_NOT_SIMPLE', details: { id } },
    })
    expect(spendOf(ledger, id)).toEqual(before.doc)
  })
})

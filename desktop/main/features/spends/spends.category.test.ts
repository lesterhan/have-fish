// The spends feature: a spend's category, and changing it.

import { describe, expect, test } from 'vitest'
import { ok } from '../../ledger/fixtures'
import { getDocument } from '../../ledger/store'
import { redoLast, undoLast } from '../../undo/steps'
import { addAccount } from '../accounts/accounts'
import { listPaths } from '../paths/paths'
import { editSpend, removeSpend, writeSpend } from './spends'
import { accountAt, count, setup, spendOf } from './spends.fixtures'
import { listTransactions } from './transactions'

const RULE = '00000000-0000-4000-8000-0000000000f1'

describe('a spend’s category', () => {
  test('one I have never used is made, as mine, in the same batch as the spend', () => {
    const { ledger, ctx, announced } = setup()

    const { id } = ok(
      writeSpend(ctx, { amount: '12', description: 'Lunch', to: { category: 'food' } }),
    )

    const food = accountAt(ledger, 'expenses:food')
    expect(food).toMatchObject({ kind: 'category', currency: null, origin: { source: 'manual' } })
    expect(spendOf(ledger, id).postings[0]?.accountId).toBe(food.id)
    expect(listTransactions(ledger.db)[0]?.to).toBe('food')
    ctx.flush()
    expect(announced.at(-1)?.map((c) => c.type)).toEqual(['account', 'account', 'transaction'])
  })

  test('one I have used is used again, whatever its case', () => {
    const { ledger, ctx } = setup()
    ok(writeSpend(ctx, { amount: '12', description: 'Lunch', to: { category: 'food' } }))

    const { id } = ok(
      writeSpend(ctx, { amount: '3', description: 'Tea', to: { category: ' FOOD ' } }),
    )

    expect(spendOf(ledger, id).postings[0]?.accountId).toBe(accountAt(ledger, 'expenses:food').id)
    expect(count(ledger, "accounts WHERE kind = 'category'")).toBe(1)
  })

  test('a colon nests it, as I typed it', () => {
    const { ledger, ctx } = setup()

    ok(writeSpend(ctx, { amount: '4.50', description: 'Coffee', to: { category: 'food:coffee' } }))

    expect(accountAt(ledger, 'expenses:food:coffee').kind).toBe('category')
    expect(listTransactions(ledger.db)[0]?.to).toBe('food:coffee')
  })

  test('none is unsorted', () => {
    const { ledger, ctx } = setup()

    ok(writeSpend(ctx, { amount: '4.50', description: 'Coffee', to: { category: '  ' } }))

    expect(listTransactions(ledger.db)[0]?.to).toBe('unsorted')
  })

  test('a name with an empty part is refused by the ledger, and nothing is made', () => {
    const { ledger, ctx } = setup()

    expect(writeSpend(ctx, { amount: '1', description: 'x', to: { category: 'food::x' } })).toEqual(
      {
        ok: false,
        failure: { code: 'PATH_INVALID', details: { path: 'expenses:food::x' } },
      },
    )
    expect(count(ledger, 'accounts')).toBe(0)
  })

  test('undo takes the spend back and leaves the category, which nothing then uses', () => {
    const { ledger, ctx } = setup()
    ok(writeSpend(ctx, { amount: '12', description: 'Lunch', to: { category: 'food' } }))

    ok(undoLast(ctx))

    expect(accountAt(ledger, 'expenses:food').deletedAt).toBeNull()
    expect(listPaths(ledger.db).find((p) => p.path === 'expenses:food')?.lastUsed).toBeNull()
  })
})
describe('changing a spend’s category', () => {
  test('moves it, to a new one or one I have', () => {
    const { ledger, ctx } = setup()
    const { id } = ok(writeSpend(ctx, { amount: '12', description: 'Lunch' }))

    ok(editSpend(ctx, { id, amount: '12', description: 'Lunch', to: { category: 'food' } }))

    const food = accountAt(ledger, 'expenses:food')
    expect(spendOf(ledger, id).postings).toEqual([
      { accountId: food.id, amount: '12.00', currency: 'CAD' },
      { accountId: accountAt(ledger, 'assets:cash').id, amount: '-12.00', currency: 'CAD' },
    ])
    expect(listTransactions(ledger.db)[0]?.to).toBe('food')
  })

  test('undo puts it back where it was; redo moves it again', () => {
    const { ledger, ctx } = setup()
    const { id } = ok(
      writeSpend(ctx, { amount: '12', description: 'Lunch', to: { category: 'food' } }),
    )
    ok(editSpend(ctx, { id, amount: '12', description: 'Lunch', to: { category: 'fun' } }))

    ok(undoLast(ctx))
    expect(listTransactions(ledger.db)[0]?.to).toBe('food')
    ok(redoLast(ctx))
    expect(listTransactions(ledger.db)[0]?.to).toBe('fun')
  })

  test('the same category, by another case, writes nothing', () => {
    const { ctx } = setup()
    const { id } = ok(
      writeSpend(ctx, { amount: '12', description: 'Lunch', to: { category: 'food' } }),
    )
    const step = ctx.history.nextUndo()

    ok(editSpend(ctx, { id, amount: '12', description: 'Lunch', to: { category: 'Food' } }))

    expect(ctx.history.nextUndo()).toBe(step)
  })

  test('left out, it stays as it was', () => {
    const { ledger, ctx } = setup()
    const { id } = ok(
      writeSpend(ctx, { amount: '12', description: 'Lunch', to: { category: 'food' } }),
    )

    ok(editSpend(ctx, { id, amount: '13', description: 'Lunch' }))

    expect(listTransactions(ledger.db)[0]).toMatchObject({
      to: 'food',
      simple: { amount: '13.00' },
    })
  })

  test('a starting balance has no category to change: its accounts stay', () => {
    const { ledger, ctx } = setup()
    const { id: bank } = ok(
      addAccount(ctx, { name: 'chequing', kind: 'bank', currency: 'CAD', start: '100' }),
    )
    const [start] = listTransactions(ledger.db)
    expect(start?.to).toBeNull()

    ok(
      editSpend(ctx, {
        id: start?.id ?? '',
        amount: '120',
        description: 'x',
        to: { category: 'food' },
      }),
    )

    expect(spendOf(ledger, start?.id ?? '').postings[0]).toEqual({
      accountId: bank,
      amount: '120.00',
      currency: 'CAD',
    })
    expect(count(ledger, "accounts WHERE path = 'expenses:food'")).toBe(0)
  })
})

describe('a rule’s mark on a spend', () => {
  function markedSpend() {
    const { ledger, ctx } = setup()
    const { id } = ok(
      writeSpend(ctx, { amount: '12', description: 'Lunch', to: { category: 'food' } }),
    )
    ok(ctx.apply([{ ...spendOf(ledger, id), ruleId: RULE }], ctx.now()))
    return { ledger, ctx, id }
  }

  test('a new category typed by hand clears it', () => {
    const { ledger, ctx, id } = markedSpend()

    ok(editSpend(ctx, { id, amount: '12', description: 'Lunch', to: { category: 'fun' } }))

    expect(spendOf(ledger, id).ruleId).toBeNull()
  })

  test('moving it to an account of mine clears it', () => {
    const { ledger, ctx, id } = markedSpend()
    const savings = ok(addAccount(ctx, { name: 'savings', kind: 'bank', currency: null })).id

    ok(editSpend(ctx, { id, amount: '12', description: 'Lunch', to: { account: savings } }))

    expect(spendOf(ledger, id).ruleId).toBeNull()
  })

  test('an edit that leaves the category keeps it', () => {
    const { ledger, ctx, id } = markedSpend()

    ok(editSpend(ctx, { id, amount: '13', description: 'Dinner' }))

    const spend = spendOf(ledger, id)
    expect(spend.postings[0]).toEqual({
      accountId: accountAt(ledger, 'expenses:food').id,
      amount: '13.00',
      currency: 'CAD',
    })
    expect(spend.ruleId).toBe(RULE)
  })

  test('the same category by another case keeps it', () => {
    const { ledger, ctx, id } = markedSpend()

    ok(editSpend(ctx, { id, amount: '13', description: 'Lunch', to: { category: 'Food' } }))

    const spend = spendOf(ledger, id)
    expect(spend.postings[0]).toEqual({
      accountId: accountAt(ledger, 'expenses:food').id,
      amount: '13.00',
      currency: 'CAD',
    })
    expect(spend.ruleId).toBe(RULE)
  })

  test('undo brings it back with the category, and redo clears it again', () => {
    const { ledger, ctx, id } = markedSpend()
    ok(editSpend(ctx, { id, amount: '12', description: 'Lunch', to: { category: 'fun' } }))

    ok(undoLast(ctx))
    expect(spendOf(ledger, id).ruleId).toBe(RULE)
    expect(listTransactions(ledger.db)[0]?.to).toBe('food')

    ok(redoLast(ctx))
    expect(spendOf(ledger, id).ruleId).toBeNull()
    expect(listTransactions(ledger.db)[0]?.to).toBe('fun')
  })

  test('removing the spend keeps it on the tombstone', () => {
    const { ledger, ctx, id } = markedSpend()

    ok(removeSpend(ctx, { id }))

    const doc = getDocument(ledger.db, 'transaction', id)?.doc
    expect(doc?.deletedAt).not.toBeNull()
    expect(doc?.ruleId).toBe(RULE)
  })
})

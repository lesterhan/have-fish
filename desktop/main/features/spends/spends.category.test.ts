// The spends feature: a spend's category, and changing it; income's source, and changing it.

import { describe, expect, test } from 'vitest'
import { applyLocal } from '../../ledger/apply'
import { anAccount, aSpend, NOW, ok, tempLedger } from '../../ledger/fixtures'
import { getDocument } from '../../ledger/store'
import { redoLast, undoLast } from '../../undo/steps'
import { addAccount } from '../accounts/accounts'
import { listPaths } from '../paths/paths'
import { editSpend, removeSpend, writeSpend } from './spends'
import { accountAt, count, setup, spendOf } from './spends.fixtures'
import { listTransactions } from './transactions'

const RULE = '00000000-0000-4000-8000-0000000000f1'

/** 2,000 into chequing from income:unsorted, unless another source is named. */
function incomeRow(from = 'unsorted') {
  const env = setup()
  const chequing = ok(addAccount(env.ctx, { name: 'chequing', kind: 'bank', currency: 'CAD' })).id
  const { id } = ok(
    writeSpend(env.ctx, {
      amount: '2000',
      description: 'Pay',
      from: { income: from },
      to: { account: chequing },
    }),
  )
  return { ...env, id, chequing }
}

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
describe('changing where income came from', () => {
  test('an income row edited to salary comes from salary, and unsorted holds none of it', () => {
    const { ledger, ctx, id, chequing } = incomeRow()
    const written = listTransactions(ledger.db)[0]
    const unsorted = accountAt(ledger, 'income:unsorted')

    ok(editSpend(ctx, { id, amount: '2000', description: 'Pay', from: { income: 'salary' } }))

    const salary = accountAt(ledger, 'income:salary')
    expect(spendOf(ledger, id).postings).toEqual([
      { accountId: chequing, amount: '2000.00', currency: 'CAD' },
      { accountId: salary.id, amount: '-2000.00', currency: 'CAD' },
    ])
    expect(
      ledger.db
        .prepare('SELECT count(*) FROM postings WHERE accountId = ?')
        .pluck()
        .get(unsorted.id),
    ).toBe(0)
    expect(listTransactions(ledger.db)[0]).toMatchObject({
      from: 'salary',
      date: written?.date,
      description: written?.description,
      origin: written?.origin,
    })
  })

  test('an income source named for the first time is made by the edit', () => {
    const { ledger, ctx, id } = incomeRow()

    ok(editSpend(ctx, { id, amount: '2000', description: 'Pay', from: { income: 'salary' } }))

    expect(accountAt(ledger, 'income:salary')).toMatchObject({
      path: 'income:salary',
      kind: 'income',
      currency: null,
      origin: { source: 'manual' },
    })
  })

  test('an income source I already have is used again', () => {
    const { ledger, ctx, id, chequing } = incomeRow()
    ok(
      writeSpend(ctx, {
        amount: '2000',
        description: 'Pay',
        from: { income: 'salary' },
        to: { account: chequing },
      }),
    )

    ok(editSpend(ctx, { id, amount: '2000', description: 'Pay', from: { income: 'salary' } }))

    const salary = accountAt(ledger, 'income:salary')
    expect(count(ledger, "accounts WHERE kind = 'income'")).toBe(2)
    expect(spendOf(ledger, id).postings[1]).toEqual({
      accountId: salary.id,
      amount: '-2000.00',
      currency: 'CAD',
    })
  })

  test('the source by another case writes nothing', () => {
    const { ledger, ctx, id } = incomeRow()
    const before = getDocument(ledger.db, 'transaction', id)
    const step = ctx.history.nextUndo()

    ok(editSpend(ctx, { id, amount: '2000', description: 'Pay', from: { income: 'Unsorted' } }))

    expect(ctx.history.nextUndo()).toBe(step)
    expect(getDocument(ledger.db, 'transaction', id)).toEqual(before)
  })

  test('undo returns an income row to unsorted, and redo moves it to salary', () => {
    const { ledger, ctx, id } = incomeRow()
    ok(editSpend(ctx, { id, amount: '2000', description: 'Pay', from: { income: 'salary' } }))

    ok(undoLast(ctx))
    expect(listTransactions(ledger.db)[0]?.from).toBe('unsorted')
    expect(spendOf(ledger, id).postings[1]?.accountId).toBe(accountAt(ledger, 'income:unsorted').id)

    ok(redoLast(ctx))
    expect(listTransactions(ledger.db)[0]?.from).toBe('salary')
  })

  test('a spend cannot take an income source', () => {
    const { ledger, ctx } = setup()
    const { id } = ok(
      writeSpend(ctx, { amount: '12', description: 'Lunch', to: { category: 'food' } }),
    )
    const before = spendOf(ledger, id)

    expect(
      editSpend(ctx, { id, amount: '12', description: 'Lunch', from: { income: 'salary' } }),
    ).toEqual({
      ok: false,
      failure: { code: 'TRANSACTION_NOT_SIMPLE', details: { id } },
    })
    expect(spendOf(ledger, id)).toEqual(before)
    expect(count(ledger, "accounts WHERE kind = 'income'")).toBe(0)
  })

  test('a transfer cannot take an income source', () => {
    const { ledger, ctx } = setup()
    const chequing = ok(addAccount(ctx, { name: 'chequing', kind: 'bank', currency: 'CAD' })).id
    const savings = ok(addAccount(ctx, { name: 'savings', kind: 'bank', currency: 'CAD' })).id
    const { id } = ok(
      writeSpend(ctx, {
        amount: '50',
        description: 'Save',
        from: chequing,
        to: { account: savings },
      }),
    )
    const before = spendOf(ledger, id)

    expect(
      editSpend(ctx, { id, amount: '50', description: 'Save', from: { income: 'salary' } }),
    ).toEqual({
      ok: false,
      failure: { code: 'TRANSACTION_NOT_SIMPLE', details: { id } },
    })
    expect(spendOf(ledger, id)).toEqual(before)
  })

  test('a refund cannot take an income source', () => {
    const ledger = tempLedger()
    const bank = anAccount({ path: 'assets:chequing', kind: 'bank' })
    const food = anAccount({ path: 'expenses:food', kind: 'category' })
    const refund = aSpend(food.id, bank.id, '5.00', {
      postings: [
        { accountId: bank.id, amount: '5.00', currency: 'CAD' },
        { accountId: food.id, amount: '-5.00', currency: 'CAD' },
      ],
    })
    ok(applyLocal(ledger, [bank, food, refund], NOW))
    const { ctx } = setup(ledger)

    expect(
      editSpend(ctx, {
        id: refund.id,
        amount: '5',
        description: 'Refund',
        from: { income: 'salary' },
      }),
    ).toEqual({
      ok: false,
      failure: { code: 'TRANSACTION_NOT_SIMPLE', details: { id: refund.id } },
    })
    expect(spendOf(ledger, refund.id).postings).toEqual(refund.postings)
    expect(count(ledger, "accounts WHERE kind = 'income'")).toBe(0)
  })

  test('an income source name with an empty part is refused, and the row stays', () => {
    const { ledger, ctx, id } = incomeRow()
    const before = spendOf(ledger, id)

    expect(
      editSpend(ctx, {
        id,
        amount: '2000',
        description: 'Pay',
        from: { income: 'pay::day' },
      }),
    ).toEqual({
      ok: false,
      failure: { code: 'PATH_INVALID', details: { path: 'income:pay::day' } },
    })
    expect(spendOf(ledger, id)).toEqual(before)
  })

  test('both ends of an income row move in one edit and one undo step', () => {
    const { ledger, ctx, id, chequing } = incomeRow()
    const savings = ok(addAccount(ctx, { name: 'savings', kind: 'bank', currency: 'CAD' })).id

    ok(
      editSpend(ctx, {
        id,
        amount: '2000',
        description: 'Pay',
        from: { income: 'salary' },
        to: { account: savings },
      }),
    )

    const salary = accountAt(ledger, 'income:salary')
    expect(spendOf(ledger, id).postings).toEqual([
      { accountId: savings, amount: '2000.00', currency: 'CAD' },
      { accountId: salary.id, amount: '-2000.00', currency: 'CAD' },
    ])

    ok(undoLast(ctx))
    expect(spendOf(ledger, id).postings).toEqual([
      { accountId: chequing, amount: '2000.00', currency: 'CAD' },
      { accountId: accountAt(ledger, 'income:unsorted').id, amount: '-2000.00', currency: 'CAD' },
    ])

    ok(redoLast(ctx))
    expect(listTransactions(ledger.db)[0]).toMatchObject({ from: 'salary', to: 'savings' })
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

  function markedIncome() {
    const { ledger, ctx, id } = incomeRow()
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

  test('changing the source clears the rule’s mark', () => {
    const { ledger, ctx, id } = markedIncome()

    ok(editSpend(ctx, { id, amount: '2000', description: 'Pay', from: { income: 'salary' } }))

    expect(spendOf(ledger, id).ruleId).toBeNull()
  })

  test('an edit of an income row’s amount keeps the rule’s mark', () => {
    const { ledger, ctx, id } = markedIncome()

    ok(editSpend(ctx, { id, amount: '2100', description: 'Pay' }))

    expect(spendOf(ledger, id).ruleId).toBe(RULE)
  })

  test('the same income source by another case keeps the rule’s mark', () => {
    const { ledger, ctx, id } = markedIncome()
    const before = getDocument(ledger.db, 'transaction', id)

    ok(editSpend(ctx, { id, amount: '2100', description: 'Pay', from: { income: 'Unsorted' } }))

    const row = spendOf(ledger, id)
    expect(getDocument(ledger.db, 'transaction', id)?.version).not.toEqual(before?.version)
    expect(row.postings[0]).toEqual({
      accountId: accountAt(ledger, 'assets:chequing').id,
      amount: '2100.00',
      currency: 'CAD',
    })
    expect(row.ruleId).toBe(RULE)
    expect(row.postings[1]?.accountId).toBe(accountAt(ledger, 'income:unsorted').id)
  })
})

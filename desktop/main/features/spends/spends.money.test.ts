// The spends feature: moving money between accounts, money coming in, finer amounts, typed codes, starting balances.

import type { AccountKind } from '@have-fish/core/account-kind'
import { failure } from '@have-fish/core/outcome'
import { describe, expect, test } from 'vitest'
import { loadClock } from '../../db/clock'
import type { Ledger } from '../../db/ledger'
import { ok, tempLedger, withHome } from '../../ledger/fixtures'
import { undoLast } from '../../undo/steps'
import { addAccount, listAccounts } from '../accounts/accounts'
import { chooseHome } from '../home/home'
import { listPaths } from '../paths/paths'
import { spendingIn } from '../reports/reports'
import { assumedFrom, editSpend, writeSpend } from './spends'
import { accountAt, count, setup, spendOf } from './spends.fixtures'
import { listTransactions } from './transactions'

/** The live paths of one kind. */
const pathsOf = (ledger: Ledger, kind: AccountKind) =>
  listPaths(ledger.db)
    .filter((p) => p.kind === kind)
    .map((p) => p.path)

describe('moving money between my accounts', () => {
  /** A bank account and the wallet, each holding any currency. */
  function twoAccounts() {
    const set = setup()
    const chequing = ok(addAccount(set.ctx, { name: 'chequing', kind: 'bank', currency: null }))
    ok(writeSpend(set.ctx, { amount: '4.50', description: 'Coffee', from: chequing.id }))
    const wallet = ok(addAccount(set.ctx, { name: 'wallet', kind: 'cash', currency: null }))
    return { ...set, chequing: chequing.id, wallet: wallet.id }
  }

  test('100 from chequing to the wallet: one goes down, the other up, and no category', () => {
    const { ledger, ctx, chequing, wallet } = twoAccounts()
    const categories = count(ledger, "accounts WHERE kind = 'category'")

    const { id } = ok(
      writeSpend(ctx, {
        amount: '100',
        description: 'Cash out',
        from: chequing,
        to: { account: wallet },
      }),
    )

    expect(spendOf(ledger, id).postings).toEqual([
      { accountId: wallet, amount: '100.00', currency: 'CAD' },
      { accountId: chequing, amount: '-100.00', currency: 'CAD' },
    ])
    expect(count(ledger, "accounts WHERE kind = 'category'")).toBe(categories)
    expect(listTransactions(ledger.db)[0]).toMatchObject({ from: 'chequing', to: 'wallet' })
    expect(ctx.history.nextUndo()?.name).toEqual({ action: 'write', description: 'Cash out' })
  })

  test('paying off a card: what I owe on it goes down', () => {
    const { ledger, ctx, chequing } = twoAccounts()
    const visa = ok(addAccount(ctx, { name: 'visa', kind: 'card', currency: null, start: '300' }))

    const { id } = ok(
      writeSpend(ctx, {
        amount: '300',
        description: 'Pay visa',
        from: chequing,
        to: { account: visa.id },
      }),
    )

    expect(spendOf(ledger, id).postings[0]).toEqual({
      accountId: visa.id,
      amount: '300.00',
      currency: 'CAD',
    })
  })

  test('into an account kept to USD, from one that holds any, it moves USD', () => {
    const { ledger, ctx, chequing } = twoAccounts()
    const usd = ok(addAccount(ctx, { name: 'usd', kind: 'bank', currency: 'USD' }))

    const { id } = ok(
      writeSpend(ctx, { amount: '20', description: 'x', from: chequing, to: { account: usd.id } }),
    )

    expect(spendOf(ledger, id).postings.map((p) => p.currency)).toEqual(['USD', 'USD'])
  })

  test('to the account it comes from: refused, and nothing remembered', () => {
    const { ledger, ctx, chequing, wallet } = twoAccounts()
    ctx.machine.usedFrom(wallet)
    const step = ctx.history.nextUndo()

    expect(
      writeSpend(ctx, { amount: '1', description: 'x', from: chequing, to: { account: chequing } }),
    ).toEqual({
      ok: false,
      failure: { code: 'TRANSFER_TO_ITSELF', details: { accountId: chequing } },
    })
    // From left alone is the account used last, and that's the same check.
    expect(writeSpend(ctx, { amount: '1', description: 'x', to: { account: wallet } })).toEqual({
      ok: false,
      failure: { code: 'TRANSFER_TO_ITSELF', details: { accountId: wallet } },
    })
    expect(listTransactions(ledger.db)).toHaveLength(1)
    expect(ctx.machine.lastFrom()).toBe(wallet)
    expect(ctx.history.nextUndo()).toBe(step)
  })

  test.each([
    ['a category', (ledger: Ledger) => accountAt(ledger, 'expenses:unsorted').id],
    ['an account the file does not hold', () => '7d1c2f3e-4a5b-4c6d-8e7f-9a0b1c2d3e4f'],
  ])('%s is not an account to move money to', (_, idIn) => {
    const { ledger, ctx, chequing } = twoAccounts()
    const id = idIn(ledger)

    expect(
      writeSpend(ctx, { amount: '1', description: 'x', from: chequing, to: { account: id } }),
    ).toEqual({ ok: false, failure: { code: 'ACCOUNT_NOT_FOUND', details: { accountId: id } } })
  })

  test('nor is an account taken back', () => {
    const { ctx, chequing } = twoAccounts()
    const visa = ok(addAccount(ctx, { name: 'visa', kind: 'card', currency: null }))
    ok(undoLast(ctx))

    expect(
      writeSpend(ctx, { amount: '1', description: 'x', from: chequing, to: { account: visa.id } }),
    ).toEqual({ ok: false, failure: { code: 'ACCOUNT_DELETED', details: { accountId: visa.id } } })
  })

  test('a spend changed into a transfer, and back into a spend; undo walks it back', () => {
    const { ledger, ctx, chequing, wallet } = twoAccounts()
    const [coffee] = listTransactions(ledger.db)
    const id = coffee?.id ?? ''

    ok(editSpend(ctx, { id, amount: '4.50', description: 'Coffee', to: { account: wallet } }))
    expect(spendOf(ledger, id).postings.map((p) => p.accountId)).toEqual([wallet, chequing])
    expect(listTransactions(ledger.db)[0]?.to).toBe('wallet')

    ok(editSpend(ctx, { id, amount: '4.50', description: 'Coffee', to: { category: 'food' } }))
    expect(listTransactions(ledger.db)[0]?.to).toBe('food')

    ok(undoLast(ctx))
    expect(listTransactions(ledger.db)[0]?.to).toBe('wallet')
    ok(undoLast(ctx))
    expect(listTransactions(ledger.db)[0]?.to).toBe('unsorted')
  })

  test('changed to go to the account it comes from: refused, and it stays', () => {
    const { ledger, ctx, chequing } = twoAccounts()
    const id = listTransactions(ledger.db)[0]?.id ?? ''

    expect(
      editSpend(ctx, { id, amount: '4.50', description: 'Coffee', to: { account: chequing } }),
    ).toEqual({
      ok: false,
      failure: { code: 'TRANSFER_TO_ITSELF', details: { accountId: chequing } },
    })
    expect(listTransactions(ledger.db)[0]?.to).toBe('unsorted')
  })

  test('a starting balance still can’t be sent elsewhere', () => {
    const { ledger, ctx, wallet } = twoAccounts()
    ok(addAccount(ctx, { name: 'savings', kind: 'bank', currency: null, start: '50' }))
    const start = listTransactions(ledger.db).find((t) => t.description === 'Starting balance')
    const before = spendOf(ledger, start?.id ?? '').postings

    ok(
      editSpend(ctx, {
        id: start?.id ?? '',
        amount: '50',
        description: 'Starting balance',
        to: { account: wallet },
      }),
    )

    expect(spendOf(ledger, start?.id ?? '').postings).toEqual(before)
  })
})
describe('money coming in', () => {
  /** Chequing, kept to CAD, and the ids of what's written into it. */
  function withChequing() {
    const env = setup()
    const chequing = ok(addAccount(env.ctx, { name: 'chequing', kind: 'bank', currency: 'CAD' })).id
    return { ...env, chequing }
  }

  test('from an income source into chequing: chequing gains it, and the source is income', () => {
    const { ledger, ctx, chequing } = withChequing()

    const { id } = ok(
      writeSpend(ctx, {
        amount: '2000',
        description: 'Pay',
        from: { income: 'salary' },
        to: { account: chequing },
      }),
    )

    const salary = accountAt(ledger, 'income:salary')
    expect(salary).toMatchObject({ kind: 'income', currency: null, origin: { source: 'manual' } })
    expect(spendOf(ledger, id).postings).toEqual([
      { accountId: chequing, amount: '2000.00', currency: 'CAD' },
      { accountId: salary.id, amount: '-2000.00', currency: 'CAD' },
    ])
    expect(listAccounts(ledger.db).find((a) => a.id === chequing)?.balance).toEqual([
      { amount: '2000.00', currency: 'CAD' },
    ])
  })

  test('the source named again, whatever its case, is the same one', () => {
    const { ledger, ctx, chequing } = withChequing()
    const pay = (income: string) =>
      ok(
        writeSpend(ctx, {
          amount: '1',
          description: '',
          from: { income },
          to: { account: chequing },
        }),
      )
    pay('salary')
    pay(' Salary ')

    expect(pathsOf(ledger, 'income')).toEqual(['income:salary'])
  })

  test('income is never a category, nor a category income', () => {
    const { ledger, ctx, chequing } = withChequing()
    ok(writeSpend(ctx, { amount: '1', description: '', to: { category: 'food' } }))
    ok(
      writeSpend(ctx, {
        amount: '1',
        description: '',
        from: { income: 'salary' },
        to: { account: chequing },
      }),
    )

    expect(pathsOf(ledger, 'category')).toEqual(['expenses:food'])
    expect(pathsOf(ledger, 'income')).toEqual(['income:salary'])
  })

  test.each([
    ['a category', { category: 'food' }],
    ['nothing, which is unsorted', { category: '' }],
  ])('into %s: refused, and nothing is written', (_, to) => {
    const { ledger, ctx } = withChequing()
    const before = count(ledger, 'accounts')

    const refused = writeSpend(ctx, { amount: '5', description: '', from: { income: 'gift' }, to })

    expect(refused).toMatchObject({ ok: false, failure: { code: 'INCOME_NOT_TO_ACCOUNT' } })
    expect(count(ledger, 'transactions')).toBe(0)
    expect(count(ledger, 'accounts')).toBe(before)
  })

  test('an income source is never the account used last', () => {
    const { ctx, chequing } = withChequing()
    const visa = ok(addAccount(ctx, { name: 'visa', kind: 'card', currency: 'CAD' })).id
    ok(writeSpend(ctx, { amount: '1', description: '', from: visa }))
    ok(
      writeSpend(ctx, {
        amount: '1',
        description: '',
        from: { income: 'salary' },
        to: { account: chequing },
      }),
    )

    expect(assumedFrom(ctx)).toEqual({ id: visa })
  })

  test('listed from the source to the account, and the account can be changed', () => {
    const { ledger, ctx, chequing } = withChequing()
    const savings = ok(addAccount(ctx, { name: 'savings', kind: 'bank', currency: 'CAD' })).id
    const { id } = ok(
      writeSpend(ctx, {
        amount: '20',
        description: 'Gift',
        from: { income: 'gifts' },
        to: { account: chequing },
      }),
    )
    expect(listTransactions(ledger.db)[0]).toMatchObject({ from: 'gifts', to: 'chequing' })

    ok(editSpend(ctx, { id, amount: '20', description: 'Gift', to: { account: savings } }))

    expect(listTransactions(ledger.db)[0]).toMatchObject({ from: 'gifts', to: 'savings' })
  })

  test('an edit sending it to a category is refused, and changes nothing', () => {
    const { ledger, ctx, chequing } = withChequing()
    const { id } = ok(
      writeSpend(ctx, {
        amount: '20',
        description: 'Gift',
        from: { income: 'gifts' },
        to: { account: chequing },
      }),
    )

    const refused = editSpend(ctx, {
      id,
      amount: '25',
      description: 'Gift',
      to: { category: 'food' },
    })

    expect(refused).toMatchObject({ ok: false, failure: { code: 'INCOME_NOT_TO_ACCOUNT' } })
    expect(spendOf(ledger, id).postings[0]).toMatchObject({ accountId: chequing, amount: '20.00' })
  })

  test('an income source with a name no account can have is refused', () => {
    const { ctx, chequing } = withChequing()
    const refused = writeSpend(ctx, {
      amount: '1',
      description: '',
      from: { income: 'pay::day' },
      to: { account: chequing },
    })
    expect(refused).toMatchObject({ ok: false, failure: { code: 'PATH_INVALID' } })
  })
})
describe('an amount finer than its currency', () => {
  /** A yen account, picked for the spend. */
  function inYen() {
    const s = setup()
    const yen = ok(addAccount(s.ctx, { name: 'yen', kind: 'cash', currency: 'JPY' }))
    return { ...s, yen: yen.id }
  }

  test('a spend of ¥1,500.50 is refused, naming the amount and the currency', () => {
    const { ctx, yen } = inYen()
    expect(writeSpend(ctx, { amount: '1500.50', description: 'Ramen', from: yen })).toEqual({
      ok: false,
      failure: { code: 'AMOUNT_TOO_PRECISE', details: { amount: '1500.50', currency: 'JPY' } },
    })
  })

  test('¥1,500 is written, and kept to two places as every amount is', () => {
    const { ledger, ctx, yen } = inYen()
    const { id } = ok(writeSpend(ctx, { amount: '1,500', description: 'Ramen', from: yen }))
    expect(spendOf(ledger, id).postings.map((p) => p.amount)).toEqual(['1500.00', '-1500.00'])
  })

  test("an edit to a yen spend can't add cents", () => {
    const { ctx, yen } = inYen()
    const { id } = ok(writeSpend(ctx, { amount: '1500', description: 'Ramen', from: yen }))
    const edited = editSpend(ctx, { id, amount: '1500.5', description: 'Ramen' })
    expect(edited.ok || edited.failure.code).toBe('AMOUNT_TOO_PRECISE')
  })

  test('cents are fine in a currency that has them', () => {
    const { ctx } = setup()
    expect(writeSpend(ctx, { amount: '1500.50', description: 'Dinner' }).ok).toBe(true)
  })
})
describe('a spend in the currency typed', () => {
  test('is written in that currency on both legs', () => {
    const { ledger, ctx } = setup()

    const { id } = ok(writeSpend(ctx, { amount: '1500', currency: 'JPY', description: 'Ramen' }))

    const wallet = accountAt(ledger, 'assets:cash')
    const unsorted = accountAt(ledger, 'expenses:unsorted')
    expect(spendOf(ledger, id).postings).toEqual([
      { accountId: unsorted.id, amount: '1500.00', currency: 'JPY' },
      { accountId: wallet.id, amount: '-1500.00', currency: 'JPY' },
    ])
  })

  test('the wallet holds dollars and yen side by side', () => {
    const { ledger, ctx } = setup()

    ok(writeSpend(ctx, { amount: '12', description: 'Lunch' }))
    ok(writeSpend(ctx, { amount: '1500', currency: 'JPY', description: 'Ramen' }))

    const wallet = listAccounts(ledger.db).find((a) => a.name === 'cash')
    expect(wallet?.balance).toEqual([
      { amount: '-12.00', currency: 'CAD' },
      { amount: '-1500.00', currency: 'JPY' },
    ])
  })

  test('a code typed wins over the one an account would pay in', () => {
    const { ledger, ctx } = setup()
    const wise = ok(addAccount(ctx, { name: 'wise', kind: 'bank', currency: null }))

    const cad = ok(writeSpend(ctx, { amount: '35', description: 'Museum', from: wise.id }))
    const eur = ok(
      writeSpend(ctx, { amount: '35', currency: 'EUR', description: 'Museum', from: wise.id }),
    )

    expect(spendOf(ledger, cad.id).postings.map((p) => p.currency)).toEqual(['CAD', 'CAD'])
    expect(spendOf(ledger, eur.id).postings.map((p) => p.currency)).toEqual(['EUR', 'EUR'])
  })

  test('a code the ledger does not know is refused, and makes no account', () => {
    const { ledger, ctx } = setup()

    expect(writeSpend(ctx, { amount: '1500', currency: 'YEN', description: 'Ramen' })).toEqual({
      ok: false,
      failure: { code: 'UNSUPPORTED_CURRENCY', details: { currency: 'YEN' } },
    })
    expect(count(ledger, 'accounts')).toBe(0)
  })

  test('a code is taken as sent, never put in capitals', () => {
    const { ctx } = setup()

    expect(writeSpend(ctx, { amount: '1500', currency: 'jpy', description: 'Ramen' })).toEqual({
      ok: false,
      failure: { code: 'UNSUPPORTED_CURRENCY', details: { currency: 'jpy' } },
    })
  })

  test('an amount that is not one is said before the code', () => {
    const { ctx } = setup()

    expect(writeSpend(ctx, { amount: 'abc', currency: 'YEN', description: '' })).toEqual({
      ok: false,
      failure: { code: 'AMOUNT_INVALID', details: { amount: 'abc' } },
    })
  })

  test('a code that is no currency is said before a day that is no day', () => {
    const { ctx } = setup()

    expect(
      writeSpend(ctx, { amount: '1500', currency: 'YEN', description: 'Ramen', date: 'soon' }),
    ).toEqual({
      ok: false,
      failure: { code: 'UNSUPPORTED_CURRENCY', details: { currency: 'YEN' } },
    })
  })

  test('yen with cents are refused', () => {
    const { ctx } = setup()

    expect(writeSpend(ctx, { amount: '1500.50', currency: 'JPY', description: 'Ramen' })).toEqual({
      ok: false,
      failure: { code: 'AMOUNT_TOO_PRECISE', details: { amount: '1500.50', currency: 'JPY' } },
    })
  })
})
describe('a starting balance that cost me', () => {
  /** A bank kept to EUR, started at 200 with a cost of 300: its start, as the app writes it. */
  function wiseEur() {
    const s = setup()
    ok(
      addAccount(s.ctx, {
        name: 'wise:eur',
        kind: 'bank',
        currency: 'EUR',
        start: '200',
        cost: '300',
      }),
    )
    const start = listTransactions(s.ledger.db)[0]
    return { ...s, id: start?.id ?? '', start }
  }

  test('is listed with its amount in euros and what it cost in dollars', () => {
    const { start } = wiseEur()

    expect(start).toMatchObject({
      shape: 'start',
      simple: { amount: '200.00', currency: 'EUR' },
      cost: { amount: '300.00', currency: 'CAD' },
    })
  })

  test('a start with no cost is listed with no cost', () => {
    const { ledger, ctx } = setup()
    ok(addAccount(ctx, { name: 'wise:eur', kind: 'bank', currency: 'EUR', start: '200' }))

    expect(listTransactions(ledger.db)[0]).toMatchObject({ shape: 'start' })
    expect(listTransactions(ledger.db)[0]).not.toHaveProperty('cost')
  })

  test('is not spending: its week reports nothing spent and nothing in other currencies', () => {
    const { ledger } = wiseEur()

    expect(ok(spendingIn(ledger.db, { start: '2026-10-26', end: '2026-11-01' }))).toMatchObject({
      spent: [],
    })
  })

  test('its words change and its four postings stay as written', () => {
    const { ledger, ctx, id } = wiseEur()
    const postings = spendOf(ledger, id).postings

    ok(editSpend(ctx, { id, amount: '200', description: 'Wise' }))

    expect(spendOf(ledger, id)).toMatchObject({ description: 'Wise', postings })
  })

  test('its day changes and its four postings stay as written', () => {
    const { ledger, ctx, id } = wiseEur()
    const postings = spendOf(ledger, id).postings

    ok(editSpend(ctx, { id, amount: '200', description: '', date: '2026-10-28' }))

    expect(spendOf(ledger, id)).toMatchObject({ date: '2026-10-28', postings })
  })

  test('a new amount is refused, and its four postings stay as written', () => {
    const { ledger, ctx, id } = wiseEur()

    expect(editSpend(ctx, { id, amount: '250', description: '' })).toEqual({
      ok: false,
      failure: { code: 'TRANSACTION_NOT_SIMPLE', details: { id } },
    })
    expect(spendOf(ledger, id).postings).toHaveLength(4)
  })

  test('a new currency is refused, and its four postings stay as written', () => {
    const { ledger, ctx, id } = wiseEur()

    expect(editSpend(ctx, { id, amount: '200', currency: 'CAD', description: '' })).toEqual({
      ok: false,
      failure: { code: 'TRANSACTION_NOT_SIMPLE', details: { id } },
    })
    expect(spendOf(ledger, id).postings).toHaveLength(4)
  })

  test('a To is ignored, as for every start, and its four postings stay as written', () => {
    const { ledger, ctx, id } = wiseEur()
    const postings = spendOf(ledger, id).postings
    const { id: chequing } = ok(
      addAccount(ctx, { name: 'chequing', kind: 'bank', currency: 'CAD' }),
    )

    ok(editSpend(ctx, { id, amount: '200', description: '', to: { account: chequing } }))

    expect(spendOf(ledger, id).postings).toEqual(postings)
  })
})
describe('a spend with no code typed', () => {
  test('a bare amount is in the home currency the ledger chose', () => {
    const { ledger, ctx } = setup(withHome(tempLedger(), 'EUR'))

    const { id } = ok(writeSpend(ctx, { amount: '4.50', description: 'Coffee' }))

    expect(spendOf(ledger, id).postings.map((p) => p.currency)).toEqual(['EUR', 'EUR'])
  })

  test('with no home currency, a bare amount is refused, and nothing is written', () => {
    const { ledger, ctx, announced } = setup(tempLedger())

    expect(writeSpend(ctx, { amount: '4.50', description: 'Coffee' })).toEqual(
      failure('CURRENCY_MISSING'),
    )
    expect(count(ledger, 'transactions')).toBe(0)
    expect(count(ledger, 'accounts')).toBe(0)
    expect(loadClock(ledger.db)).toEqual({ wallMs: 0, counter: 0 })
    ctx.flush()
    expect(announced).toEqual([])
    expect(ctx.history.nextUndo()).toBeUndefined()
  })

  test('from a cash account at Any with no home, refused, and nothing remembered', () => {
    const { ctx } = setup(tempLedger())
    const cash = ok(addAccount(ctx, { name: 'cash', kind: 'cash', currency: null }))

    expect(writeSpend(ctx, { amount: '4.50', description: 'Coffee', from: cash.id })).toEqual(
      failure('CURRENCY_MISSING'),
    )
    expect(ctx.machine.lastFrom()).toBeNull()
  })

  test('income into an account at Any with no home, refused, and no source made', () => {
    const { ledger, ctx } = setup(tempLedger())
    const wise = ok(addAccount(ctx, { name: 'wise', kind: 'bank', currency: null }))

    expect(
      writeSpend(ctx, {
        amount: '2000',
        description: 'Pay',
        from: { income: 'salary' },
        to: { account: wise.id },
      }),
    ).toEqual(failure('CURRENCY_MISSING'))
    expect(count(ledger, "accounts WHERE kind = 'income'")).toBe(0)
  })

  test('between two accounts at Any with no home, refused', () => {
    const { ctx } = setup(tempLedger())
    const chequing = ok(addAccount(ctx, { name: 'chequing', kind: 'bank', currency: null }))
    const wallet = ok(addAccount(ctx, { name: 'wallet', kind: 'cash', currency: null }))

    expect(
      writeSpend(ctx, {
        amount: '100',
        description: 'Cash out',
        from: chequing.id,
        to: { account: wallet.id },
      }),
    ).toEqual(failure('CURRENCY_MISSING'))
  })

  test('with no home, a code typed is written in it', () => {
    const { ledger, ctx } = setup(tempLedger())

    const { id } = ok(writeSpend(ctx, { amount: '1500', currency: 'JPY', description: 'Ramen' }))

    expect(spendOf(ledger, id).postings.map((p) => p.currency)).toEqual(['JPY', 'JPY'])
  })

  test('with no home, an account kept to USD pays in USD', () => {
    const { ledger, ctx } = setup(tempLedger())
    const usd = ok(addAccount(ctx, { name: 'usd', kind: 'card', currency: 'USD' }))

    const { id } = ok(writeSpend(ctx, { amount: '5', description: 'Gum', from: usd.id }))

    expect(spendOf(ledger, id).postings.map((p) => p.currency)).toEqual(['USD', 'USD'])
  })

  test('with no home, money into an account kept to USD from one at Any moves USD', () => {
    const { ledger, ctx } = setup(tempLedger())
    const chequing = ok(addAccount(ctx, { name: 'chequing', kind: 'bank', currency: null }))
    const usd = ok(addAccount(ctx, { name: 'usd', kind: 'bank', currency: 'USD' }))

    const { id } = ok(
      writeSpend(ctx, {
        amount: '20',
        description: 'Top up',
        from: chequing.id,
        to: { account: usd.id },
      }),
    )

    expect(spendOf(ledger, id).postings.map((p) => p.currency)).toEqual(['USD', 'USD'])
  })

  test('a home chosen after a refusal is read at the next write', () => {
    const { ledger, ctx } = setup(tempLedger())
    const bare = { amount: '4.50', description: 'Coffee' }

    expect(writeSpend(ctx, bare)).toEqual(failure('CURRENCY_MISSING'))
    ok(chooseHome(ctx, { currency: 'EUR' }))

    const { id } = ok(writeSpend(ctx, bare))
    expect(spendOf(ledger, id).postings.map((p) => p.currency)).toEqual(['EUR', 'EUR'])
  })

  test('None chosen refuses a bare amount, as a ledger that never chose one', () => {
    const { ctx } = setup()
    ok(chooseHome(ctx, { currency: null }))

    expect(writeSpend(ctx, { amount: '4.50', description: 'Tea' })).toEqual(
      failure('CURRENCY_MISSING'),
    )
  })
})

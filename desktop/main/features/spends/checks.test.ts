import { randomUUID } from 'node:crypto'
import { calendarDateAt } from '@have-fish/core/calendar-date'
import type { AccountDoc } from '@have-fish/core/documents'
import { describe, expect, test } from 'vitest'
import { type Context, contextFor } from '../../context'
import type { Ledger } from '../../db/ledger'
import { applyLocal } from '../../ledger/apply'
import { balanceCheckId } from '../../ledger/balance-check-id'
import { anAccount, aSpend, NOW, ok, tempLedger, withHome } from '../../ledger/fixtures'
import { getDocument } from '../../ledger/store'
import { nextSteps, redoLast, undoLast } from '../../undo/steps'
import { checksOn, removeCheck, writeCheck } from './checks'
import { removeSpend } from './spends'

/** A clock whose zone can be moved, as `(today)` needs. */
type Clock = { at: number; zone: string; now: () => number; timeZone: () => string }

function setup(options: { start?: string; lunch?: string } = {}) {
  const ledger = withHome(tempLedger())
  const clock: Clock = {
    at: NOW,
    zone: 'UTC',
    now: () => clock.at,
    timeZone: () => clock.zone,
  }
  const ctx = contextFor({ ledger, announce: () => {}, time: clock })
  const chequing = anAccount({ path: 'assets:chequing', kind: 'bank' })
  const visa = anAccount({ path: 'liabilities:visa', kind: 'card' })
  const food = anAccount({ path: 'expenses:food', kind: 'category' })
  const opening = anAccount({ path: 'equity:opening', kind: 'opening' })
  ok(applyLocal(ledger, [chequing, visa, food, opening], NOW))

  /** Applies one spend on `date`, in `currency` (aSpend's own is CAD). */
  const spendOn = (from: string, to: string, amount: string, date: string, currency = 'CAD') => {
    const doc = aSpend(from, to, amount, {
      date,
      ...(currency === 'CAD'
        ? {}
        : {
            postings: [
              { accountId: from, amount: `-${amount}`, currency },
              { accountId: to, amount, currency },
            ],
          }),
    })
    ok(applyLocal(ledger, [doc], clock.at))
    return doc.id
  }

  const start = options.start ?? '1264.56'
  if (start !== '') spendOn(opening.id, chequing.id, start, '2026-10-01')
  const lunch = options.lunch ?? '30.00'
  if (lunch !== '') spendOn(chequing.id, food.id, lunch, '2026-10-31')
  return { ledger, ctx, clock, chequing, visa, food, opening, spendOn }
}

/** A check of `amount` on 2026-10-31, written through writeCheck. */
function checkOn(ctx: Context, accountId: string, amount = '1,234.56') {
  return ok(writeCheck(ctx, { accountId, date: '2026-10-31', amount }))
}

/** Applies wise, writes its check, then adds a child under it or locks it to USD. */
function wiseChecked(ledger: Ledger, ctx: Context, amount: string, then: 'child' | 'locked') {
  const wise = anAccount({ path: 'assets:wise', kind: 'bank' })
  ok(applyLocal(ledger, [wise], NOW))
  const check = checkOn(ctx, wise.id, amount)
  const child = anAccount({ path: 'assets:wise:cad', kind: 'bank' })
  ok(applyLocal(ledger, then === 'child' ? [child] : [{ ...wise, currency: 'USD' }], NOW))
  return { wise, check }
}

const count = (ledger: Ledger, table: string) =>
  ledger.db.prepare(`SELECT count(*) FROM ${table}`).pluck().get()

describe('writing a balance check', () => {
  test('writes the document from the statement figure', () => {
    const { ledger, ctx, chequing } = setup()
    const id = balanceCheckId({
      accountId: chequing.id,
      date: '2026-10-31',
      currency: 'CAD',
    })
    expect(
      ok(writeCheck(ctx, { accountId: chequing.id, date: '2026-10-31', amount: '1,234.56' })),
    ).toMatchObject({ id, date: '2026-10-31', path: 'assets:chequing' })
    expect(getDocument(ledger.db, 'balanceCheck', id)?.doc).toEqual({
      type: 'balanceCheck',
      id,
      accountId: chequing.id,
      date: '2026-10-31',
      amount: '1234.56',
      currency: 'CAD',
      deletedAt: null,
      origin: { source: 'manual', createdAt: NOW, deviceId: ledger.meta.deviceId },
    })
  })

  test('answers with the check as the list reads it', () => {
    const { ctx, chequing } = setup()
    expect(
      ok(writeCheck(ctx, { accountId: chequing.id, date: '2026-10-31', amount: '1,234.56' })),
    ).toEqual({
      id: balanceCheckId({ accountId: chequing.id, date: '2026-10-31', currency: 'CAD' }),
      accountId: chequing.id,
      date: '2026-10-31',
      path: 'assets:chequing',
      amount: '1234.56',
      currency: 'CAD',
      held: '1234.56',
      off: null,
    })
  })

  test('says how far short the ledger is', () => {
    const { ctx, chequing } = setup({ lunch: '60.00' })
    expect(
      ok(writeCheck(ctx, { accountId: chequing.id, date: '2026-10-31', amount: '1,234.56' })),
    ).toMatchObject({ held: '1204.56', off: '30.00' })
  })

  test('says how far over the ledger is, never below zero', () => {
    const { ctx, chequing } = setup({ start: '1294.56' })
    expect(
      ok(writeCheck(ctx, { accountId: chequing.id, date: '2026-10-31', amount: '1,234.56' })),
    ).toMatchObject({ held: '1264.56', off: '30.00' })
  })

  test('runs again on a later spend on or before its day, writing nothing', () => {
    const { ledger, ctx, chequing, food, spendOn } = setup()
    const answer = ok(
      writeCheck(ctx, { accountId: chequing.id, date: '2026-10-31', amount: '1,234.56' }),
    )
    const version = getDocument(ledger.db, 'balanceCheck', answer.id)?.version
    spendOn(chequing.id, food.id, '30.00', '2026-10-15')
    expect(checksOn(ledger.db, ['2026-10-31'])).toMatchObject([{ held: '1204.56', off: '30.00' }])
    expect(getDocument(ledger.db, 'balanceCheck', answer.id)?.version).toEqual(version)
  })

  test('ignores a spend after the day', () => {
    const { ledger, ctx, chequing, food, spendOn } = setup()
    ok(writeCheck(ctx, { accountId: chequing.id, date: '2026-10-31', amount: '1,234.56' }))
    spendOn(chequing.id, food.id, '50.00', '2026-11-01')
    expect(checksOn(ledger.db, ['2026-10-31'])).toMatchObject([{ held: '1234.56', off: null }])
  })

  test('counts a spend on the day itself', () => {
    const { ledger, ctx, chequing, food, spendOn } = setup()
    ok(writeCheck(ctx, { accountId: chequing.id, date: '2026-10-31', amount: '1,234.56' }))
    spendOn(chequing.id, food.id, '10.00', '2026-10-31')
    expect(checksOn(ledger.db, ['2026-10-31'])).toMatchObject([{ held: '1224.56' }])
  })

  test('sums from the start on a day with more after it than before', () => {
    const { ledger, ctx, chequing, food, spendOn } = setup()
    spendOn(chequing.id, food.id, '10.00', '2026-10-01')
    spendOn(chequing.id, food.id, '5.00', '2026-10-15')
    spendOn(chequing.id, food.id, '5.00', '2026-10-20')
    ok(writeCheck(ctx, { accountId: chequing.id, date: '2026-10-01', amount: '1,254.56' }))
    expect(checksOn(ledger.db, ['2026-10-01'])).toMatchObject([{ held: '1254.56', off: null }])
  })

  test('a removed spend stops counting', () => {
    const { ledger, ctx, chequing, food, spendOn } = setup()
    ok(writeCheck(ctx, { accountId: chequing.id, date: '2026-10-31', amount: '1,234.56' }))
    const gone = spendOn(chequing.id, food.id, '30.00', '2026-10-15')
    ok(removeSpend(ctx, { id: gone }))
    expect(checksOn(ledger.db, ['2026-10-31'])).toMatchObject([{ held: '1234.56', off: null }])
  })

  test('counts only the check currency', () => {
    const { ledger, ctx, chequing, opening, spendOn } = setup()
    spendOn(opening.id, chequing.id, '100.00', '2026-10-05', 'EUR')
    ok(writeCheck(ctx, { accountId: chequing.id, date: '2026-10-31', amount: '1,234.56' }))
    expect(checksOn(ledger.db, ['2026-10-31'])).toMatchObject([{ held: '1234.56' }])
  })

  test('counts only the check currency after its day', () => {
    const { ledger, ctx, chequing, opening, spendOn } = setup()
    spendOn(opening.id, chequing.id, '100.00', '2026-11-05', 'EUR')
    ok(writeCheck(ctx, { accountId: chequing.id, date: '2026-10-31', amount: '1,234.56' }))
    expect(checksOn(ledger.db, ['2026-10-31'])).toMatchObject([{ held: '1234.56', off: null }])
  })

  test('counts only the check currency on a day with more after it than before', () => {
    const { ledger, ctx, chequing, food, opening, spendOn } = setup()
    spendOn(chequing.id, food.id, '10.00', '2026-10-01')
    spendOn(chequing.id, food.id, '5.00', '2026-10-15')
    spendOn(chequing.id, food.id, '5.00', '2026-10-20')
    spendOn(opening.id, chequing.id, '100.00', '2026-10-01', 'EUR')
    spendOn(chequing.id, food.id, '5.00', '2026-10-25')
    ok(writeCheck(ctx, { accountId: chequing.id, date: '2026-10-01', amount: '1,254.56' }))
    expect(checksOn(ledger.db, ['2026-10-01'])).toMatchObject([{ held: '1254.56', off: null }])
  })

  test('never counts a sub-account of the check account', () => {
    const { ledger, ctx, chequing, opening, spendOn } = setup()
    const sub = anAccount({ path: 'assets:chequing:sub', kind: 'bank' })
    ok(applyLocal(ledger, [sub], NOW))
    spendOn(opening.id, sub.id, '500.00', '2026-10-05')
    ok(writeCheck(ctx, { accountId: chequing.id, date: '2026-10-31', amount: '1,234.56' }))
    expect(checksOn(ledger.db, ['2026-10-31'])).toMatchObject([{ held: '1234.56' }])
  })

  test('keeps the ledger sign on a card owing', () => {
    const { ledger, ctx, visa, food, spendOn } = setup()
    spendOn(visa.id, food.id, '30.00', '2026-10-31')
    const answer = ok(writeCheck(ctx, { accountId: visa.id, date: '2026-10-31', amount: '-30' }))
    expect(getDocument(ledger.db, 'balanceCheck', answer.id)?.doc.amount).toBe('-30.00')
    expect(answer).toMatchObject({ held: '-30.00', off: null })
  })

  test('writes zero for an empty account checked at zero', () => {
    const { ledger, ctx } = setup()
    const savings = anAccount({ path: 'assets:savings', kind: 'bank' })
    ok(applyLocal(ledger, [savings], NOW))
    const answer = ok(writeCheck(ctx, { accountId: savings.id, date: '2026-10-31', amount: '0' }))
    expect(getDocument(ledger.db, 'balanceCheck', answer.id)?.doc.amount).toBe('0.00')
    expect(answer).toMatchObject({ held: '0.00', off: null })
  })

  test('uses the ledger home currency when none is typed', () => {
    const { ledger, ctx, chequing } = setup()
    const answer = ok(
      writeCheck(ctx, { accountId: chequing.id, date: '2026-10-31', amount: '1,234.56' }),
    )
    expect(getDocument(ledger.db, 'balanceCheck', answer.id)?.doc).toMatchObject({
      currency: 'CAD',
    })
  })

  test('uses an account own currency before the home one', () => {
    const { ledger, ctx } = setup()
    const wise = anAccount({ path: 'assets:wise', kind: 'bank', currency: 'USD' })
    ok(applyLocal(ledger, [wise], NOW))
    const answer = ok(writeCheck(ctx, { accountId: wise.id, date: '2026-10-31', amount: '100' }))
    expect(getDocument(ledger.db, 'balanceCheck', answer.id)?.doc).toMatchObject({
      currency: 'USD',
    })
  })

  test('takes a code typed after the amount', () => {
    const { ledger, ctx, chequing } = setup()
    const answer = ok(
      writeCheck(ctx, { accountId: chequing.id, date: '2026-10-31', amount: '100 usd' }),
    )
    expect(getDocument(ledger.db, 'balanceCheck', answer.id)?.doc).toMatchObject({
      currency: 'USD',
    })
  })

  test('refuses a check with no currency at all', () => {
    const ledger = tempLedger()
    const chequing = anAccount({ path: 'assets:chequing', kind: 'bank' })
    ok(applyLocal(ledger, [chequing], NOW))
    const ctx = contextFor({
      ledger,
      announce: () => {},
      time: { now: () => NOW, timeZone: () => 'UTC' },
    })
    expect(writeCheck(ctx, { accountId: chequing.id, date: '2026-10-31', amount: '100' })).toEqual({
      ok: false,
      failure: { code: 'CURRENCY_MISSING', details: undefined },
    })
    expect(count(ledger, 'balanceChecks')).toBe(0)
  })

  test('refuses an amount that is not a number, writing nothing and no step', () => {
    const { ledger, ctx, chequing } = setup()
    expect(writeCheck(ctx, { accountId: chequing.id, date: '2026-10-31', amount: 'abc' })).toEqual({
      ok: false,
      failure: { code: 'AMOUNT_INVALID', details: { amount: 'abc' } },
    })
    expect(count(ledger, 'balanceChecks')).toBe(0)
    expect(nextSteps(ctx).undo).toBeNull()
  })

  test('refuses a code that is no currency', () => {
    const { ctx, chequing } = setup()
    expect(
      writeCheck(ctx, { accountId: chequing.id, date: '2026-10-31', amount: '10 XYZ' }),
    ).toEqual({
      ok: false,
      failure: { code: 'UNSUPPORTED_CURRENCY', details: { currency: 'XYZ' } },
    })
  })

  test('refuses cents in a currency that has none', () => {
    const { ctx, chequing } = setup()
    expect(
      writeCheck(ctx, { accountId: chequing.id, date: '2026-10-31', amount: '1500.5 JPY' }),
    ).toEqual({
      ok: false,
      failure: {
        code: 'AMOUNT_TOO_PRECISE',
        details: { amount: '1500.5 JPY', currency: 'JPY' },
      },
    })
  })

  test('refuses another currency than the account is kept to', () => {
    const { ledger, ctx } = setup()
    const wise = anAccount({ path: 'assets:wise', kind: 'bank', currency: 'USD' })
    ok(applyLocal(ledger, [wise], NOW))
    expect(writeCheck(ctx, { accountId: wise.id, date: '2026-10-31', amount: '10 CAD' })).toEqual({
      ok: false,
      failure: {
        code: 'ACCOUNT_CURRENCY_LOCKED',
        details: { accountId: wise.id, currency: 'CAD', locked: 'USD' },
      },
    })
  })

  test('dates an empty day today where I am', () => {
    const { ctx, clock, chequing } = setup()
    const today = ok(writeCheck(ctx, { accountId: chequing.id, amount: '0' }))
    expect(today.date).toBe(calendarDateAt(NOW, 'UTC'))
    clock.zone = 'Pacific/Kiritimati'
    clock.at = Date.UTC(2026, 9, 29, 23, 30)
    const next = ok(writeCheck(ctx, { accountId: chequing.id, amount: '0' }))
    expect(next.date).toBe('2026-10-30')
  })

  test('refuses a day the calendar lacks', () => {
    const { ctx, chequing } = setup()
    expect(writeCheck(ctx, { accountId: chequing.id, date: '2026-02-30', amount: '0' })).toEqual({
      ok: false,
      failure: { code: 'DATE_INVALID', details: { date: '2026-02-30' } },
    })
  })

  test('refuses an account that is not in the ledger', () => {
    const { ctx } = setup()
    const accountId = randomUUID()
    expect(writeCheck(ctx, { accountId, date: '2026-10-31', amount: '0' })).toEqual({
      ok: false,
      failure: { code: 'ACCOUNT_NOT_FOUND', details: { accountId } },
    })
  })

  test('refuses a removed account', () => {
    const { ledger, ctx } = setup()
    const gone = anAccount({ path: 'assets:gone', kind: 'bank' })
    ok(applyLocal(ledger, [gone], NOW))
    ok(applyLocal(ledger, [{ ...gone, deletedAt: NOW }], NOW))
    expect(writeCheck(ctx, { accountId: gone.id, date: '2026-10-31', amount: '0' })).toEqual({
      ok: false,
      failure: { code: 'ACCOUNT_DELETED', details: { accountId: gone.id } },
    })
  })

  test('refuses a parent with no postings of its own', () => {
    const { ledger, ctx } = setup()
    const wise = anAccount({ path: 'assets:wise', kind: 'bank' })
    const child = anAccount({ path: 'assets:wise:cad', kind: 'bank' })
    ok(applyLocal(ledger, [wise, child], NOW))
    expect(writeCheck(ctx, { accountId: wise.id, date: '2026-10-31', amount: '0' })).toEqual({
      ok: false,
      failure: { code: 'BALANCE_CHECK_PARENT_EMPTY', details: { accountId: wise.id } },
    })
    expect(
      getDocument(
        ledger.db,
        'balanceCheck',
        balanceCheckId({ accountId: wise.id, date: '2026-10-31', currency: 'CAD' }),
      ),
    ).toBeNull()
  })

  test('writes the same account, day and currency again as a new version, keeping its origin', () => {
    const { ledger, ctx, clock, chequing } = setup()
    const first = ok(
      writeCheck(ctx, { accountId: chequing.id, date: '2026-10-31', amount: '1,234.56' }),
    )
    clock.at += 60_000
    const second = ok(
      writeCheck(ctx, { accountId: chequing.id, date: '2026-10-31', amount: '1200' }),
    )
    expect(second.id).toBe(first.id)
    const stored = getDocument(ledger.db, 'balanceCheck', first.id)
    expect(stored?.doc.amount).toBe('1200.00')
    expect(stored?.doc.origin.createdAt).toBe(NOW)
    expect(count(ledger, 'balanceChecks')).toBe(1)
    expect(checksOn(ledger.db, ['2026-10-31'])).toHaveLength(1)
  })

  test('undo takes a check off its day, and redo puts it back', () => {
    const { ledger, ctx, chequing } = setup()
    const answer = ok(
      writeCheck(ctx, { accountId: chequing.id, date: '2026-10-31', amount: '1,234.56' }),
    )
    expect(nextSteps(ctx)).toEqual({
      undo: { action: 'checkBalance', name: 'chequing', date: '2026-10-31' },
      redo: null,
    })
    ok(undoLast(ctx))
    expect(getDocument(ledger.db, 'balanceCheck', answer.id)?.doc.deletedAt).not.toBeNull()
    expect(checksOn(ledger.db, ['2026-10-31'])).toEqual([])
    ok(redoLast(ctx))
    expect(checksOn(ledger.db, ['2026-10-31'])).toMatchObject([{ amount: '1234.56' }])
  })

  test('undoing a rewrite restores the check it replaced, not removes it', () => {
    const { ledger, ctx, clock, chequing } = setup()
    ok(writeCheck(ctx, { accountId: chequing.id, date: '2026-10-31', amount: '1,234.56' }))
    clock.at += 60_000
    const answer = ok(
      writeCheck(ctx, { accountId: chequing.id, date: '2026-10-31', amount: '1200' }),
    )
    ok(undoLast(ctx))
    expect(getDocument(ledger.db, 'balanceCheck', answer.id)?.doc).toMatchObject({
      amount: '1234.56',
      deletedAt: null,
    })
  })

  test('leaves out a check on a removed account', () => {
    const { ledger, ctx } = setup()
    const savings = anAccount({ path: 'assets:savings', kind: 'bank' })
    ok(applyLocal(ledger, [savings], NOW))
    ok(writeCheck(ctx, { accountId: savings.id, date: '2026-10-31', amount: '0' }))
    const gone: AccountDoc = { ...savings, deletedAt: NOW }
    ok(applyLocal(ledger, [gone], NOW))
    expect(checksOn(ledger.db, ['2026-10-31'])).toEqual([])
  })

  test('orders checks newest day first, then path, then currency', () => {
    const { ledger, ctx, chequing, visa } = setup()
    ok(writeCheck(ctx, { accountId: visa.id, date: '2026-10-31', amount: '0' }))
    ok(writeCheck(ctx, { accountId: chequing.id, date: '2026-10-31', amount: '0 EUR' }))
    ok(writeCheck(ctx, { accountId: chequing.id, date: '2026-10-31', amount: '0' }))
    ok(writeCheck(ctx, { accountId: chequing.id, date: '2026-10-30', amount: '0' }))
    expect(
      checksOn(ledger.db, ['2026-10-31', '2026-10-30']).map((c) => [c.date, c.path, c.currency]),
    ).toEqual([
      ['2026-10-31', 'assets:chequing', 'CAD'],
      ['2026-10-31', 'assets:chequing', 'EUR'],
      ['2026-10-31', 'liabilities:visa', 'CAD'],
      ['2026-10-30', 'assets:chequing', 'CAD'],
    ])
  })

  test('leaves out a check on a day not asked for', () => {
    const { ledger, ctx, chequing } = setup()
    ok(writeCheck(ctx, { accountId: chequing.id, date: '2026-10-20', amount: '0' }))
    expect(checksOn(ledger.db, ['2026-10-31'])).toEqual([])
  })
})

describe('removing or changing a balance check', () => {
  test('removing a check marks it deleted and takes it off its day', () => {
    const { ledger, ctx, clock, chequing } = setup()
    const check = checkOn(ctx, chequing.id)
    clock.at += 60_000
    expect(ok(removeCheck(ctx, { id: check.id }))).toEqual({ id: check.id })
    expect(checksOn(ledger.db, ['2026-10-31'])).toEqual([])
    expect(getDocument(ledger.db, 'balanceCheck', check.id)?.doc).toMatchObject({
      deletedAt: clock.at,
      amount: '1234.56',
      currency: 'CAD',
      origin: { createdAt: NOW },
    })
  })

  test('removing a check records one undo step named for the account and day', () => {
    const { ctx, chequing } = setup()
    const check = checkOn(ctx, chequing.id)
    ok(removeCheck(ctx, { id: check.id }))
    expect(nextSteps(ctx).undo).toEqual({
      action: 'removeCheck',
      name: 'chequing',
      date: '2026-10-31',
    })
  })

  test('undoing a removal brings the check back and redo removes it again', () => {
    const { ledger, ctx, chequing } = setup()
    const check = checkOn(ctx, chequing.id)
    ok(removeCheck(ctx, { id: check.id }))
    ok(undoLast(ctx))
    expect(checksOn(ledger.db, ['2026-10-31'])).toMatchObject([{ amount: '1234.56', off: null }])
    ok(redoLast(ctx))
    expect(checksOn(ledger.db, ['2026-10-31'])).toEqual([])
  })

  test('refuses to remove a check that is not there, adding no step', () => {
    const { ctx } = setup()
    const id = randomUUID()
    expect(removeCheck(ctx, { id })).toEqual({
      ok: false,
      failure: { code: 'BALANCE_CHECK_NOT_FOUND', details: { id } },
    })
    expect(nextSteps(ctx).undo).toBeNull()
  })

  test('refuses a second removal while keeping the first step', () => {
    const { ctx, chequing } = setup()
    const check = checkOn(ctx, chequing.id)
    ok(removeCheck(ctx, { id: check.id }))
    const first = nextSteps(ctx).undo
    expect(removeCheck(ctx, { id: check.id })).toEqual({
      ok: false,
      failure: { code: 'BALANCE_CHECK_NOT_FOUND', details: { id: check.id } },
    })
    expect(nextSteps(ctx).undo).toEqual(first)
  })

  test('writing a removed check again makes a new version and undo puts the tombstone back', () => {
    const { ledger, ctx, clock, chequing } = setup()
    const check = checkOn(ctx, chequing.id)
    ok(removeCheck(ctx, { id: check.id }))
    clock.at += 60_000
    const again = ok(
      writeCheck(ctx, { accountId: chequing.id, date: '2026-10-31', amount: '1,200' }),
    )
    expect(again.id).toBe(check.id)
    expect(again.amount).toBe('1200.00')
    expect(getDocument(ledger.db, 'balanceCheck', check.id)?.doc.origin.createdAt).toBe(NOW)
    expect(nextSteps(ctx).undo).toEqual({
      action: 'checkBalance',
      name: 'chequing',
      date: '2026-10-31',
    })
    ok(undoLast(ctx))
    expect(checksOn(ledger.db, ['2026-10-31'])).toEqual([])
    ok(redoLast(ctx))
    expect(checksOn(ledger.db, ['2026-10-31'])).toMatchObject([{ amount: '1200.00' }])
  })

  test('changes the amount of a check whose account has since gained accounts under it', () => {
    const { ledger, ctx } = setup()
    const { wise, check } = wiseChecked(ledger, ctx, '0', 'child')
    const changed = ok(writeCheck(ctx, { accountId: wise.id, date: '2026-10-31', amount: '5' }))
    expect(changed.id).toBe(check.id)
    expect(changed.amount).toBe('5.00')
  })

  test('removes a check whose account has since gained accounts under it', () => {
    const { ledger, ctx } = setup()
    const { check } = wiseChecked(ledger, ctx, '0', 'child')
    expect(ok(removeCheck(ctx, { id: check.id }))).toEqual({ id: check.id })
    expect(checksOn(ledger.db, ['2026-10-31']).filter((c) => c.path === 'assets:wise')).toEqual([])
  })

  test('writing a removed check again on a parent account is refused as a new check', () => {
    const { ledger, ctx } = setup()
    const { wise, check } = wiseChecked(ledger, ctx, '0', 'child')
    ok(removeCheck(ctx, { id: check.id }))
    expect(writeCheck(ctx, { accountId: wise.id, date: '2026-10-31', amount: '3' })).toEqual({
      ok: false,
      failure: { code: 'BALANCE_CHECK_PARENT_EMPTY', details: { accountId: wise.id } },
    })
    expect(checksOn(ledger.db, ['2026-10-31']).filter((c) => c.path === 'assets:wise')).toEqual([])
    expect(nextSteps(ctx).undo).toEqual({
      action: 'removeCheck',
      name: 'wise',
      date: '2026-10-31',
    })
  })

  test('undoing or redoing the removal of a parent account’s check is never refused', () => {
    const { ledger, ctx } = setup()
    const { check } = wiseChecked(ledger, ctx, '0', 'child')
    ok(removeCheck(ctx, { id: check.id }))
    ok(undoLast(ctx))
    expect(
      checksOn(ledger.db, ['2026-10-31']).filter((c) => c.path === 'assets:wise'),
    ).toMatchObject([{ id: check.id }])
    ok(redoLast(ctx))
    expect(checksOn(ledger.db, ['2026-10-31']).filter((c) => c.path === 'assets:wise')).toEqual([])
  })

  test('refuses to change a check on an account locked since, keeping its amount', () => {
    const { ledger, ctx } = setup()
    const { wise, check } = wiseChecked(ledger, ctx, '10 CAD', 'locked')
    expect(writeCheck(ctx, { accountId: wise.id, date: '2026-10-31', amount: '12 CAD' })).toEqual({
      ok: false,
      failure: {
        code: 'ACCOUNT_CURRENCY_LOCKED',
        details: { accountId: wise.id, currency: 'CAD', locked: 'USD' },
      },
    })
    expect(getDocument(ledger.db, 'balanceCheck', check.id)?.doc.amount).toBe('10.00')
  })

  test('removes a check on an account locked since', () => {
    const { ledger, ctx } = setup()
    const { check } = wiseChecked(ledger, ctx, '10 CAD', 'locked')
    expect(ok(removeCheck(ctx, { id: check.id }))).toEqual({ id: check.id })
    expect(checksOn(ledger.db, ['2026-10-31']).filter((c) => c.path === 'assets:wise')).toEqual([])
  })
})

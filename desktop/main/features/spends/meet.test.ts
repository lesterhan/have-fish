import { describe, expect, test } from 'vitest'
import type { Context } from '../../context'
import { applyLocal } from '../../ledger/apply'
import { anAccount, NOW, ok } from '../../ledger/fixtures'
import { startsOf } from '../../ledger/starts'
import { getDocument } from '../../ledger/store'
import { nextSteps, redoLast, undoLast } from '../../undo/steps'
import { addAccount } from '../accounts/accounts'
import { checksOn, removeCheck } from './checks'
import { checkOn, setup } from './checks.fixtures'
import { meetCheck } from './meet'
import { removeSpend } from './spends'

/** The input the window sends for the check as checksOn lists it now. */
function asShown(ctx: Context, id: string) {
  const stored = getDocument(ctx.ledger.db, 'balanceCheck', id)
  if (stored === null) throw new Error('no check')
  const listed = checksOn(ctx.ledger.db, [stored.doc.date]).find((c) => c.id === id)
  if (listed === undefined) throw new Error('no listed check')
  return { id: listed.id, amount: listed.amount, held: listed.held }
}

const count = (ledger: Context['ledger'], table: string) =>
  ledger.db.prepare(`SELECT count(*) FROM ${table}`).pluck().get()

/** The meet scenario: start 1234.56 on 2026-12-31, 200.00 of spends, a check on that day. */
function aMeet() {
  const made = setup({ start: '', lunch: '' })
  const startId = made.spendOn(made.opening.id, made.chequing.id, '1234.56', '2026-12-31')
  made.spendOn(made.chequing.id, made.food.id, '150.00', '2026-01-03')
  made.spendOn(made.chequing.id, made.food.id, '50.00', '2026-06-30')
  const check = checkOn(made.ctx, made.chequing.id, '1,234.56', '2026-12-31')
  return { ...made, startId, check }
}

describe('making a start meet a balance check', () => {
  test('meets a failing check by moving and raising the start before the oldest row', () => {
    const { ctx, chequing, food, opening, spendOn } = setup({ start: '', lunch: '' })
    spendOn(opening.id, chequing.id, '1234.56', '2026-12-31')
    spendOn(chequing.id, food.id, '150.00', '2026-01-03')
    spendOn(chequing.id, food.id, '50.00', '2026-06-30')
    const check = checkOn(ctx, chequing.id, '1,234.56', '2026-12-31')
    expect(check.off).toBe('200.00')

    expect(ok(meetCheck(ctx, asShown(ctx, check.id)))).toEqual({
      met: {
        path: 'assets:chequing',
        currency: 'CAD',
        before: { amount: '1234.56', date: '2026-12-31' },
        after: { amount: '1434.56', date: '2026-01-02' },
      },
    })
    expect(checksOn(ctx.ledger.db, ['2026-12-31']).find((c) => c.id === check.id)?.off).toBeNull()
  })

  test('keeps the start the same transaction at a new version, with its description and origin', () => {
    const { ctx, ledger, startId, check } = aMeet()
    const before = getDocument(ledger.db, 'transaction', startId)
    if (before === null) throw new Error('no start')

    ok(meetCheck(ctx, asShown(ctx, check.id)))

    const after = getDocument(ledger.db, 'transaction', startId)
    expect(after?.doc.id).toBe(startId)
    expect(after?.version).not.toEqual(before.version)
    expect(after?.doc.description).toBe(before.doc.description)
    expect(after?.doc.origin).toEqual(before.doc.origin)
    expect(after?.doc.ruleId).toBe(before.doc.ruleId)
    expect(ctx.history.nextUndo()?.name).toEqual({
      action: 'meetCheck',
      name: 'chequing',
      date: '2026-12-31',
    })
  })

  test('does nothing for a check that already passes', () => {
    const { ctx, ledger, startId, check } = aMeet()
    ok(meetCheck(ctx, asShown(ctx, check.id)))
    const version = getDocument(ledger.db, 'transaction', startId)?.version
    const step = ctx.history.nextUndo()

    expect(ok(meetCheck(ctx, asShown(ctx, check.id)))).toEqual({ met: null })
    expect(getDocument(ledger.db, 'transaction', startId)?.version).toEqual(version)
    expect(ctx.history.nextUndo()).toBe(step)
  })

  test('refuses a stale held figure without writing, so the gap is not added twice', () => {
    const { ctx, ledger, startId, check } = aMeet()
    const input = asShown(ctx, check.id)
    ok(meetCheck(ctx, input))
    const version = getDocument(ledger.db, 'transaction', startId)?.version
    const step = ctx.history.nextUndo()

    expect(meetCheck(ctx, input)).toEqual({
      ok: false,
      failure: { code: 'BALANCE_CHECK_CHANGED', details: { id: check.id } },
    })
    expect(getDocument(ledger.db, 'transaction', startId)?.version).toEqual(version)
    expect(ctx.history.nextUndo()).toBe(step)
  })

  test('refuses a stale amount when the check changed to another figure', () => {
    const { ctx, ledger, chequing, startId, check } = aMeet()
    const input = asShown(ctx, check.id)
    checkOn(ctx, chequing.id, '1,300.00', '2026-12-31')
    const version = getDocument(ledger.db, 'transaction', startId)?.version

    expect(meetCheck(ctx, input)).toEqual({
      ok: false,
      failure: { code: 'BALANCE_CHECK_CHANGED', details: { id: check.id } },
    })
    expect(getDocument(ledger.db, 'transaction', startId)?.version).toEqual(version)
  })

  test('refuses a check that was removed', () => {
    const { ctx, check } = aMeet()
    const input = asShown(ctx, check.id)
    ok(removeCheck(ctx, { id: check.id }))

    expect(meetCheck(ctx, input)).toEqual({
      ok: false,
      failure: { code: 'BALANCE_CHECK_NOT_FOUND', details: { id: check.id } },
    })
  })

  test('lowers a start when a came-in row sits before it', () => {
    const { ctx, chequing, food, opening, spendOn } = setup({ start: '', lunch: '' })
    spendOn(opening.id, chequing.id, '1234.56', '2026-10-31')
    spendOn(food.id, chequing.id, '300.00', '2026-09-01')
    const check = checkOn(ctx, chequing.id)

    expect(ok(meetCheck(ctx, asShown(ctx, check.id))).met?.after).toEqual({
      amount: '934.56',
      date: '2026-08-31',
    })
  })

  test('allows a bank start to go below zero when the numbers say so', () => {
    const { ctx, chequing, food, opening, spendOn } = setup({ start: '', lunch: '' })
    spendOn(opening.id, chequing.id, '1234.56', '2026-10-31')
    spendOn(food.id, chequing.id, '1500.00', '2026-09-01')
    const check = checkOn(ctx, chequing.id)

    expect(ok(meetCheck(ctx, asShown(ctx, check.id))).met?.after).toEqual({
      amount: '-265.44',
      date: '2026-08-31',
    })
  })

  test('keeps a card owing 500.00 and lowers what it owes', () => {
    const { ctx, visa, food, opening, spendOn } = setup({ start: '', lunch: '' })
    spendOn(visa.id, opening.id, '500.00', '2026-10-31')
    spendOn(visa.id, food.id, '120.00', '2026-03-01')
    const check = checkOn(ctx, visa.id, '-500')

    expect(ok(meetCheck(ctx, asShown(ctx, check.id))).met).toMatchObject({
      path: 'liabilities:visa',
      currency: 'CAD',
      before: { amount: '-500.00' },
      after: { amount: '-380.00', date: '2026-02-28' },
    })
  })

  test('removes a start that comes to zero', () => {
    const { ctx, chequing, food, opening, spendOn, ledger } = setup({ start: '', lunch: '' })
    const startId = spendOn(opening.id, chequing.id, '1234.56', '2026-10-31')
    spendOn(food.id, chequing.id, '1234.56', '2026-09-01')
    const check = checkOn(ctx, chequing.id, '1,234.56')

    const answer = ok(meetCheck(ctx, asShown(ctx, check.id)))
    expect(answer.met?.after).toBeNull()
    expect(getDocument(ledger.db, 'transaction', startId)?.doc.deletedAt).not.toBeNull()
    expect(checksOn(ledger.db, ['2026-10-31']).find((c) => c.id === check.id)?.off).toBeNull()
  })

  test('undoing a removed start brings the start and the check back', () => {
    const { ctx, chequing, food, opening, spendOn, ledger } = setup({ start: '', lunch: '' })
    const startId = spendOn(opening.id, chequing.id, '1234.56', '2026-10-31')
    spendOn(food.id, chequing.id, '1234.56', '2026-09-01')
    const check = checkOn(ctx, chequing.id, '1,234.56')
    ok(meetCheck(ctx, asShown(ctx, check.id)))

    ok(undoLast(ctx))

    const start = getDocument(ledger.db, 'transaction', startId)
    expect(start?.doc.deletedAt).toBeNull()
    expect(start?.doc.date).toBe('2026-10-31')
    expect(startsOf(ledger.db).get(chequing.id)).toMatchObject({
      cents: 123456,
      date: '2026-10-31',
    })
    expect(checksOn(ledger.db, ['2026-10-31']).find((c) => c.id === check.id)?.off).toBe('1234.56')
  })

  test('refuses a start that cost something in another currency', () => {
    const { ctx, food, spendOn, ledger } = setup({ start: '', lunch: '' })
    const euros = ok(
      addAccount(ctx, {
        name: 'euros',
        kind: 'bank',
        currency: 'EUR',
        start: '500',
        cost: '730',
      }),
    ).id
    spendOn(euros, food.id, '50.00', '2026-10-30', 'EUR')
    const check = checkOn(ctx, euros, '500 EUR')
    const written = count(ledger, 'transactions')
    const step = ctx.history.nextUndo()

    expect(meetCheck(ctx, asShown(ctx, check.id))).toEqual({
      ok: false,
      failure: { code: 'START_COSTED', details: { accountId: euros } },
    })
    expect(count(ledger, 'transactions')).toBe(written)
    expect(ctx.history.nextUndo()).toBe(step)
  })

  test('refuses a check on an account with no start', () => {
    const { ctx, visa, food, spendOn, ledger } = setup({ start: '', lunch: '' })
    spendOn(visa.id, food.id, '30.00', '2026-10-31')
    const check = checkOn(ctx, visa.id, '-50')
    const written = count(ledger, 'transactions')
    const step = ctx.history.nextUndo()

    expect(meetCheck(ctx, asShown(ctx, check.id))).toEqual({
      ok: false,
      failure: { code: 'START_MISSING', details: { accountId: visa.id, currency: 'CAD' } },
    })
    expect(count(ledger, 'transactions')).toBe(written)
    expect(ctx.history.nextUndo()).toBe(step)
  })

  test('refuses a check in another currency than the start, leaving the CAD start alone', () => {
    const { ctx, chequing, food, opening, spendOn, ledger } = setup({ start: '', lunch: '' })
    const startId = spendOn(opening.id, chequing.id, '1234.56', '2026-10-01')
    spendOn(food.id, chequing.id, '20.00', '2026-10-01', 'EUR')
    const check = checkOn(ctx, chequing.id, '50 EUR')
    const version = getDocument(ledger.db, 'transaction', startId)?.version
    const step = ctx.history.nextUndo()

    expect(meetCheck(ctx, asShown(ctx, check.id))).toEqual({
      ok: false,
      failure: { code: 'START_MISSING', details: { accountId: chequing.id, currency: 'EUR' } },
    })
    expect(getDocument(ledger.db, 'transaction', startId)?.version).toEqual(version)
    expect(ctx.history.nextUndo()).toBe(step)
  })

  test('works out a day-one start without counting it, then puts it on the check day', () => {
    const { ctx, chequing, opening, spendOn } = setup({ start: '', lunch: '' })
    spendOn(opening.id, chequing.id, '1234.56', '2026-11-01')
    const check = checkOn(ctx, chequing.id)
    expect(check.off).toBe('1234.56')

    expect(ok(meetCheck(ctx, asShown(ctx, check.id))).met?.after).toEqual({
      amount: '1234.56',
      date: '2026-10-31',
    })
  })

  test('keeps the day when the start is already before the oldest row', () => {
    const { ctx, chequing, food, opening, spendOn } = setup({ start: '', lunch: '' })
    spendOn(opening.id, chequing.id, '1000.00', '2026-01-01')
    spendOn(chequing.id, food.id, '100.00', '2026-03-01')
    const check = checkOn(ctx, chequing.id, '1,100')

    expect(ok(meetCheck(ctx, asShown(ctx, check.id))).met?.after).toEqual({
      amount: '1200.00',
      date: '2026-01-01',
    })
  })

  test('keeps the day with no other row when the start is on or before the check day', () => {
    const { ctx, chequing, opening, spendOn } = setup({ start: '', lunch: '' })
    spendOn(opening.id, chequing.id, '1000.00', '2026-09-01')
    const check = checkOn(ctx, chequing.id, '1,100')

    expect(ok(meetCheck(ctx, asShown(ctx, check.id))).met?.after).toEqual({
      amount: '1100.00',
      date: '2026-09-01',
    })
  })

  test('keeps the day when the only other row is after the check', () => {
    const { ctx, chequing, food, opening, spendOn } = setup({ start: '', lunch: '' })
    spendOn(opening.id, chequing.id, '1000.00', '2026-09-01')
    spendOn(chequing.id, food.id, '40.00', '2026-11-05')
    const check = checkOn(ctx, chequing.id, '1,100')

    expect(ok(meetCheck(ctx, asShown(ctx, check.id))).met?.after).toEqual({
      amount: '1100.00',
      date: '2026-09-01',
    })
  })

  test('moves the day no later than the check day when the oldest row is after it', () => {
    const { ctx, chequing, food, opening, spendOn } = setup({ start: '', lunch: '' })
    spendOn(opening.id, chequing.id, '500.00', '2026-11-10')
    spendOn(chequing.id, food.id, '40.00', '2026-11-05')
    const check = checkOn(ctx, chequing.id, '500')

    expect(ok(meetCheck(ctx, asShown(ctx, check.id))).met?.after).toEqual({
      amount: '500.00',
      date: '2026-10-31',
    })
  })

  test('leaves out rows in another currency when finding the oldest row', () => {
    const { ctx, chequing, food, opening, spendOn } = setup({ start: '', lunch: '' })
    spendOn(opening.id, chequing.id, '1234.56', '2026-12-31')
    spendOn(chequing.id, food.id, '150.00', '2026-01-03')
    spendOn(chequing.id, food.id, '50.00', '2026-06-30')
    spendOn(food.id, chequing.id, '20.00', '2025-06-01', 'EUR')
    const check = checkOn(ctx, chequing.id, '1,234.56', '2026-12-31')

    expect(ok(meetCheck(ctx, asShown(ctx, check.id))).met?.after?.date).toBe('2026-01-02')
  })

  test('leaves out a sub-account row when finding the oldest row', () => {
    const { ctx, chequing, food, opening, spendOn, ledger } = setup({ start: '', lunch: '' })
    spendOn(opening.id, chequing.id, '1234.56', '2026-12-31')
    spendOn(chequing.id, food.id, '150.00', '2026-01-03')
    spendOn(chequing.id, food.id, '50.00', '2026-06-30')
    const sub = anAccount({ path: 'assets:chequing:sub', kind: 'bank' })
    ok(applyLocal(ledger, [sub], NOW))
    spendOn(sub.id, food.id, '20.00', '2025-06-01')
    const check = checkOn(ctx, chequing.id, '1,234.56', '2026-12-31')

    expect(ok(meetCheck(ctx, asShown(ctx, check.id))).met?.after?.date).toBe('2026-01-02')
  })

  test('leaves out a removed row when finding the oldest row', () => {
    const { ctx, chequing, food, opening, spendOn } = setup({ start: '', lunch: '' })
    spendOn(opening.id, chequing.id, '1234.56', '2026-12-31')
    spendOn(chequing.id, food.id, '150.00', '2026-01-03')
    spendOn(chequing.id, food.id, '50.00', '2026-06-30')
    const old = spendOn(chequing.id, food.id, '20.00', '2025-06-01')
    ok(removeSpend(ctx, { id: old }))
    const check = checkOn(ctx, chequing.id, '1,234.56', '2026-12-31')

    expect(ok(meetCheck(ctx, asShown(ctx, check.id))).met?.after?.date).toBe('2026-01-02')
  })

  test('does not touch another check on the account', () => {
    const { ctx, ledger, chequing, food, opening, spendOn } = setup({ start: '', lunch: '' })
    spendOn(opening.id, chequing.id, '1234.56', '2026-12-31')
    spendOn(chequing.id, food.id, '150.00', '2026-01-03')
    spendOn(chequing.id, food.id, '50.00', '2026-06-30')
    const other = checkOn(ctx, chequing.id, '-200', '2026-06-30')
    expect(other.off).toBeNull()
    const otherVersion = getDocument(ledger.db, 'balanceCheck', other.id)?.version
    const check = checkOn(ctx, chequing.id, '1,234.56', '2026-12-31')

    ok(meetCheck(ctx, asShown(ctx, check.id)))

    expect(getDocument(ledger.db, 'balanceCheck', other.id)?.version).toEqual(otherVersion)
    expect(checksOn(ledger.db, ['2026-06-30']).find((c) => c.id === other.id)?.off).toBe('1434.56')
  })

  test('undoes one press in one step and redoes it', () => {
    const { ctx, ledger, chequing, check } = aMeet()
    ok(meetCheck(ctx, asShown(ctx, check.id)))
    expect(startsOf(ledger.db).get(chequing.id)).toMatchObject({
      cents: 143456,
      date: '2026-01-02',
    })

    ok(undoLast(ctx))
    expect(startsOf(ledger.db).get(chequing.id)).toMatchObject({
      cents: 123456,
      date: '2026-12-31',
    })
    expect(checksOn(ledger.db, ['2026-12-31']).find((c) => c.id === check.id)?.off).toBe('200.00')

    ok(redoLast(ctx))
    expect(startsOf(ledger.db).get(chequing.id)).toMatchObject({
      cents: 143456,
      date: '2026-01-02',
    })
    expect(checksOn(ledger.db, ['2026-12-31']).find((c) => c.id === check.id)?.off).toBeNull()
  })

  test('names the step and moves no list on undo', () => {
    const { ctx, check } = aMeet()
    ok(meetCheck(ctx, asShown(ctx, check.id)))

    expect(nextSteps(ctx).undo).toEqual({
      action: 'meetCheck',
      name: 'chequing',
      date: '2026-12-31',
    })
    expect(ok(undoLast(ctx))).toEqual({ spends: [], accounts: [] })
  })
})

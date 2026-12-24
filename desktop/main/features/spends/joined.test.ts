import type { TransactionDoc } from '@have-fish/core/documents'
import { describe, expect, test } from 'vitest'
import { applyLocal } from '../../ledger/apply'
import { anAccount, NOW, ok } from '../../ledger/fixtures'
import { aJoinedPair } from '../../ledger/imports.fixtures'
import { getDocument } from '../../ledger/store'
import { wentWithImport } from '../../ledger/transaction-rules'
import { applyKeeping, record, redoLast, undoLast } from '../../undo/steps'
import { setup as reportsSetup } from '../reports/reports.fixtures'
import { checkOn, setup } from './checks.fixtures'
import { meetCheck } from './meet'
import { editSpend, removeSpend } from './spends'

function addWisePair(made: ReturnType<typeof setup>, fields: Parameters<typeof aJoinedPair>[2]) {
  const wise = anAccount({ path: 'assets:wise', kind: 'bank' })
  ok(applyLocal(made.ledger, [wise], NOW))
  const pair = aJoinedPair(wise.id, made.chequing.id, fields)
  ok(applyLocal(made.ledger, [pair.impW, pair.W, pair.impC, pair.C], NOW))
  return { wise, ...pair }
}

function lateWhole() {
  const made = setup()
  const pair = addWisePair(made, { toDay: '2026-10-19' })
  return { ...made, ...pair }
}

function held(made: ReturnType<typeof setup>, accountId: string, date: string): string {
  return checkOn(made.ctx, accountId, '0', date).held
}

function earlyWhole() {
  const made = setup()
  made.spendOn(made.chequing.id, made.food.id, '5.00', '2026-10-05')
  made.spendOn(made.chequing.id, made.food.id, '5.00', '2026-10-06')
  const pair = addWisePair(made, { date: '2026-10-19', fromDay: '2026-10-16' })
  return { ...made, ...pair }
}

function withoutDay(doc: TransactionDoc): TransactionDoc {
  return {
    ...doc,
    postings: doc.postings.map((p) => {
      const copy = { ...p }
      delete copy.date
      return copy
    }),
  }
}

function aJoinUndone() {
  const made = setup()
  const wise = anAccount({ path: 'assets:wise', kind: 'bank' })
  ok(applyLocal(made.ledger, [wise], NOW))
  const { impW, W, impC, C } = aJoinedPair(wise.id, made.chequing.id, {
    toDay: '2026-10-19',
  })
  const before = withoutDay(W)
  ok(applyLocal(made.ledger, [impW, before], made.clock.at))
  const join = applyKeeping(made.ctx, [impC, W, C], made.clock.at, [impC, W, C])
  ok(join.applied)
  record(made.ctx, { action: 'edit', description: 'WISE PAYMENTS' }, join.changes)
  made.clock.at = NOW + 60_000
  ok(undoLast(made.ctx))
  return { ...made, wise, impW, W, impC, C }
}

describe('a balance check reads a posting’s own day', () => {
  test('a balance check sums a posting on its own day in the whole-balance branch', () => {
    const made = lateWhole()
    expect(held(made, made.chequing.id, '2026-10-17')).toBe('1264.56')
  })

  test('a balance check sums a posting on its own day in the sum-to-the-day branch', () => {
    const made = lateWhole()
    made.spendOn(made.chequing.id, made.food.id, '5.00', '2026-10-25')
    made.spendOn(made.chequing.id, made.food.id, '5.00', '2026-10-26')
    expect(held(made, made.chequing.id, '2026-10-17')).toBe('1264.56')
  })

  test('a balance check counts a posting on the day it arrives', () => {
    const made = lateWhole()
    expect(held(made, made.chequing.id, '2026-10-19')).toBe('1764.56')
  })

  test('a balance check leaves a posting out on the day it leaves', () => {
    const made = lateWhole()
    expect(held(made, made.chequing.id, '2026-10-16')).toBe('1264.56')
  })

  test('a balance check counts a dated posting only in its own currency', () => {
    const made = setup()
    addWisePair(made, { currency: 'EUR', toDay: '2026-10-19' })
    expect(held(made, made.chequing.id, '2026-10-17')).toBe('1264.56')
  })

  test('a balance check counts a posting moved before its transaction in the whole-balance branch', () => {
    const made = earlyWhole()
    expect(held(made, made.wise.id, '2026-10-17')).toBe('-500.00')
  })

  test('a balance check counts a posting moved before its transaction in the sum-to-the-day branch', () => {
    const made = setup()
    const pair = addWisePair(made, { date: '2026-10-19', fromDay: '2026-10-16' })
    expect(held({ ...made, ...pair }, pair.wise.id, '2026-10-17')).toBe('-500.00')
  })

  test('a balance check counts a posting moved before its transaction on both edge days', () => {
    const made = earlyWhole()
    expect(held(made, made.wise.id, '2026-10-16')).toBe('-500.00')
    expect(held(made, made.wise.id, '2026-10-19')).toBe('-500.00')
  })

  test('meeting a check reads the earliest day a posting moved money', () => {
    const made = setup({ start: '' })
    made.spendOn(made.opening.id, made.chequing.id, '100.00', '2026-10-20')
    const pair = addWisePair(made, { date: '2026-10-16', toDay: '2026-10-19' })
    const check = checkOn(made.ctx, made.chequing.id, '50.00', '2026-10-17')
    expect(check.held).toBe('0.00')
    const answer = ok(meetCheck(made.ctx, { id: check.id, amount: '50.00', held: '0.00' }))
    expect(answer.met?.after).toEqual({ amount: '50.00', date: '2026-10-17' })
    expect(pair.C.joinedInto).toBe(pair.W.id)
  })
})

describe('editing, deleting and undoing a joined transfer', () => {
  test('editing a joined transfer’s day drops a posting day made equal to it', () => {
    const made = lateWhole()
    ok(
      editSpend(made.ctx, {
        id: made.W.id,
        amount: '500.00',
        description: made.W.description,
        date: '2026-10-19',
      }),
    )
    const stored = getDocument(made.ledger.db, 'transaction', made.W.id)?.doc
    expect(stored?.date).toBe('2026-10-19')
    for (const posting of stored?.postings ?? []) expect(posting).not.toHaveProperty('date')
  })

  test('moving a dated posting to a category is refused with POSTING_DATE_NOT_MINE', () => {
    const made = lateWhole()
    const before = getDocument(made.ledger.db, 'transaction', made.W.id)
    expect(
      editSpend(made.ctx, {
        id: made.W.id,
        amount: '500.00',
        description: made.W.description,
        to: { category: 'food' },
      }),
    ).toEqual({
      ok: false,
      failure: {
        code: 'POSTING_DATE_NOT_MINE',
        details: { accountId: made.food.id },
      },
    })
    expect(getDocument(made.ledger.db, 'transaction', made.W.id)).toEqual(before)
  })

  test('deleting a transfer by hand leaves its joined row untouched', () => {
    const made = lateWhole()
    const before = getDocument(made.ledger.db, 'transaction', made.C.id)
    ok(removeSpend(made.ctx, { id: made.W.id }))
    expect(getDocument(made.ledger.db, 'transaction', made.C.id)).toEqual(before)
  })

  test('undoing a join drops joinedInto and makes the joined row held', () => {
    const { ledger, W, impC, C } = aJoinUndone()
    const storedC = getDocument(ledger.db, 'transaction', C.id)?.doc
    const storedImp = getDocument(ledger.db, 'import', impC.id)?.doc
    const storedW = getDocument(ledger.db, 'transaction', W.id)?.doc
    expect(storedC?.deletedAt).toBe(NOW + 60_000)
    expect(storedC).not.toHaveProperty('joinedInto')
    expect(storedImp?.deletedAt).toBe(NOW + 60_000)
    for (const posting of storedW?.postings ?? []) expect(posting).not.toHaveProperty('date')
    if (storedC === undefined || storedImp === undefined) throw new Error('missing stored rows')
    expect(wentWithImport(storedC, storedImp)).toBe(true)
  })

  test('redoing a join puts the joined row back against a live transfer', () => {
    const { ctx, ledger, W, impC, C } = aJoinUndone()
    ok(redoLast(ctx))
    const storedC = getDocument(ledger.db, 'transaction', C.id)?.doc
    const storedImp = getDocument(ledger.db, 'import', impC.id)?.doc
    const storedW = getDocument(ledger.db, 'transaction', W.id)?.doc
    expect(storedC?.joinedInto).toBe(W.id)
    expect(
      storedW?.postings.find((p) => p.accountId === (storedImp?.accountId ?? '')),
    ).toMatchObject({ date: '2026-10-19' })
    expect(storedImp?.deletedAt).toBeNull()
  })

  test('the costs of a currency keep reading the transaction’s day', () => {
    const made = reportsSetup()
    const chequing = anAccount({ path: 'assets:chequing', kind: 'bank', currency: 'CAD' })
    const cashEur = anAccount({ path: 'assets:cash:eur', kind: 'cash', currency: 'EUR' })
    ok(applyLocal(made.ledger, [chequing, cashEur], NOW))
    const exchangeId = made.exchange(
      '2026-10-26',
      { id: chequing.id, currency: 'CAD' },
      '200.00',
      { id: cashEur.id, currency: 'EUR' },
      '150.00',
    )
    const stored = getDocument(made.ledger.db, 'transaction', exchangeId)
    if (stored === null) throw new Error('no exchange')
    const dated = {
      ...stored.doc,
      postings: stored.doc.postings.map((p) =>
        p.accountId === cashEur.id ? { ...p, date: '2026-10-29' } : p,
      ),
    }
    ok(applyLocal(made.ledger, [dated], NOW))
    expect(made.costs('2026-10-28')).toEqual({
      costs: [{ currency: 'EUR', rate: '0.75' }],
    })
  })
})

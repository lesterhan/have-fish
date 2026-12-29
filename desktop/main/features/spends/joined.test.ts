import { DOCUMENT_TYPES, type ImportDoc, type TransactionDoc } from '@have-fish/core/documents'
import { describe, expect, test } from 'vitest'
import { applyLocal } from '../../ledger/apply'
import { anAccount, NOW, ok } from '../../ledger/fixtures'
import { aJoinedPair } from '../../ledger/imports.fixtures'
import { getDocument, liveAccountAt } from '../../ledger/store'
import { wentWithImport } from '../../ledger/transaction-rules'
import { applyKeeping, record, redoLast, undoLast } from '../../undo/steps'
import { removeImport } from '../imports/removal'
import { all, bytesOf, inputOf, written } from '../imports/statement.fixtures'
import { setup as reportsSetup } from '../reports/reports.fixtures'
import { checkOn, setup } from './checks.fixtures'
import { meetCheck } from './meet'
import { editSpend, removeSpend } from './spends'
import { listTransactions, transactionsWithIds } from './transactions'

const WISE_CSV = bytesOf('Date,Amount,Description\n2026-10-16,-500.00,GROCER')
const CHEQUING_CSV = bytesOf('Date,Amount,Description\n2026-10-19,500.00,GROCER')

function inBankWords(doc: TransactionDoc): TransactionDoc {
  return doc.origin.source === 'import' ? { ...doc, description: doc.origin.text } : doc
}

function addWisePair(made: ReturnType<typeof setup>, fields: Parameters<typeof aJoinedPair>[2]) {
  const wise = anAccount({ path: 'assets:wise', kind: 'bank' })
  ok(applyLocal(made.ledger, [wise], NOW))
  const pair = aJoinedPair(wise.id, made.chequing.id, fields)
  const W = inBankWords(pair.W)
  const impC = { ...pair.impC, hash: 'a'.repeat(64) }
  ok(applyLocal(made.ledger, [pair.impW, W, impC, pair.C], NOW))
  const storedW = getDocument(made.ledger.db, 'transaction', W.id)?.doc
  const storedC = getDocument(made.ledger.db, 'transaction', pair.C.id)?.doc
  if (storedW === undefined || storedC === undefined) throw new Error('missing joined pair')
  return { wise, impW: pair.impW, W: storedW, impC, C: storedC }
}

function lateWhole() {
  const made = setup()
  const pair = addWisePair(made, { toDay: '2026-10-19' })
  return { ...made, ...pair }
}

function sameDay() {
  const made = setup()
  const pair = addWisePair(made, { toDay: '2026-10-16' })
  return { ...made, ...pair }
}

function fromSide() {
  const made = setup()
  const pair = addWisePair(made, { date: '2026-10-19', fromDay: '2026-10-16' })
  return { ...made, ...pair }
}

function movedToVisa(made: ReturnType<typeof setup> & { W: TransactionDoc }) {
  made.clock.at = NOW + 60_000
  ok(
    editSpend(made.ctx, {
      id: made.W.id,
      amount: '500.00',
      description: 'GROCER',
      to: { account: made.visa.id },
    }),
  )
}

function chequingOut(made: ReturnType<typeof setup> & { impC: ImportDoc }) {
  const at = NOW + 30_000
  ok(applyLocal(made.ledger, [DOCUMENT_TYPES.import.tombstone(made.impC, at)], at))
}

function importedRow(
  made: ReturnType<typeof setup>,
  accountId: string,
  file: string,
  bytes: Uint8Array,
): { imp: ImportDoc; row: TransactionDoc } {
  const answer = written(made.ctx, inputOf(accountId, { file, bytes }))
  if (answer.id === null) throw new Error('expected an import id')
  const imp = getDocument(made.ledger.db, 'import', answer.id)?.doc
  const row = all(made.ledger).find(
    (doc) => doc.origin.source === 'import' && doc.origin.importId === answer.id,
  )
  if (imp === undefined || row === undefined) throw new Error('expected an imported row')
  return { imp, row }
}

function importedPair() {
  const made = setup()
  const wise = anAccount({ path: 'assets:wise', kind: 'bank', currency: 'CAD' })
  ok(applyLocal(made.ledger, [wise, { ...made.chequing, currency: 'CAD' }], NOW))
  const { imp: impW, row: W } = importedRow(made, wise.id, 'wise.csv', WISE_CSV)
  made.clock.at = NOW + 1_000
  const { imp: impC, row: C } = importedRow(made, made.chequing.id, 'chequing.csv', CHEQUING_CSV)
  const joinAt = NOW + 2_000
  const joinedW: TransactionDoc = {
    ...W,
    postings: [
      { accountId: wise.id, amount: '-500.00', currency: 'CAD' },
      {
        accountId: made.chequing.id,
        amount: '500.00',
        currency: 'CAD',
        date: '2026-10-19',
      },
    ],
  }
  const joinedC: TransactionDoc = {
    ...C,
    postings: [],
    deletedAt: joinAt,
    joinedInto: W.id,
  }
  ok(applyLocal(made.ledger, [joinedW, joinedC], joinAt))
  const storedW = getDocument(made.ledger.db, 'transaction', W.id)?.doc
  const storedC = getDocument(made.ledger.db, 'transaction', C.id)?.doc
  if (storedW === undefined || storedC === undefined) throw new Error('missing joined pair')
  return { ...made, wise, W: storedW, C: storedC, impW, impC }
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

function rowOf(made: ReturnType<typeof setup>, id: string) {
  const row = listTransactions(made.ledger.db).find((one) => one.id === id)
  if (row === undefined) throw new Error('row not listed')
  return row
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
    addWisePair(made, { date: '2026-10-16', toDay: '2026-10-19' })
    const check = checkOn(made.ctx, made.chequing.id, '50.00', '2026-10-17')
    expect(check.held).toBe('0.00')
    const answer = ok(meetCheck(made.ctx, { id: check.id, amount: '50.00', held: '0.00' }))
    expect(answer.met?.after).toEqual({ amount: '50.00', date: '2026-10-17' })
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

  test('renaming a joined transfer keeps its row joined on its bank’s day', () => {
    const made = lateWhole()
    const beforeC = getDocument(made.ledger.db, 'transaction', made.C.id)
    ok(editSpend(made.ctx, { id: made.W.id, amount: '500.00', description: 'Rent move' }))
    expect(getDocument(made.ledger.db, 'transaction', made.C.id)).toEqual(beforeC)
    const storedW = getDocument(made.ledger.db, 'transaction', made.W.id)?.doc
    expect(
      storedW?.postings.find((posting) => posting.accountId === made.chequing.id),
    ).toMatchObject({ date: '2026-10-19' })
    expect(storedW?.description).toBe('Rent move')
    expect(liveAccountAt(made.ledger.db, 'income:unsorted')).toBeUndefined()
  })

  test('moving the day of a transfer joined on that day keeps the arrival on its bank’s day', () => {
    const made = sameDay()
    ok(
      editSpend(made.ctx, {
        id: made.W.id,
        amount: '500.00',
        description: 'GROCER',
        date: '2026-10-15',
      }),
    )
    const storedW = getDocument(made.ledger.db, 'transaction', made.W.id)?.doc
    expect(storedW?.date).toBe('2026-10-15')
    expect(
      storedW?.postings.find((posting) => posting.accountId === made.chequing.id),
    ).toMatchObject({ date: '2026-10-16' })
    expect(
      storedW?.postings.find((posting) => posting.accountId === made.wise.id),
    ).not.toHaveProperty('date')
  })

  test('a joined transfer whose day moved keeps the arrival’s balance', () => {
    const made = sameDay()
    ok(
      editSpend(made.ctx, {
        id: made.W.id,
        amount: '500.00',
        description: 'GROCER',
        date: '2026-10-15',
      }),
    )
    expect(held(made, made.chequing.id, '2026-10-15')).toBe('1264.56')
  })

  test('Ctrl+Z of a day moved puts the transfer back on one day', () => {
    const made = sameDay()
    const beforeC = getDocument(made.ledger.db, 'transaction', made.C.id)
    ok(
      editSpend(made.ctx, {
        id: made.W.id,
        amount: '500.00',
        description: 'GROCER',
        date: '2026-10-15',
      }),
    )
    made.clock.at = NOW + 60_000
    ok(undoLast(made.ctx))
    const storedW = getDocument(made.ledger.db, 'transaction', made.W.id)?.doc
    expect(storedW?.date).toBe('2026-10-16')
    for (const posting of storedW?.postings ?? []) expect(posting).not.toHaveProperty('date')
    expect(getDocument(made.ledger.db, 'transaction', made.C.id)).toEqual(beforeC)
  })

  test('a joined transfer’s new amount is refused with TRANSFER_JOINED and writes nothing', () => {
    const made = lateWhole()
    const beforeW = getDocument(made.ledger.db, 'transaction', made.W.id)
    const beforeC = getDocument(made.ledger.db, 'transaction', made.C.id)
    expect(made.ctx.history.nextUndo()).toBeUndefined()
    expect(editSpend(made.ctx, { id: made.W.id, amount: '600.00', description: 'GROCER' })).toEqual(
      {
        ok: false,
        failure: { code: 'TRANSFER_JOINED', details: { id: made.W.id } },
      },
    )
    expect(getDocument(made.ledger.db, 'transaction', made.W.id)).toEqual(beforeW)
    expect(getDocument(made.ledger.db, 'transaction', made.C.id)).toEqual(beforeC)
    expect(made.ctx.history.nextUndo()).toBeUndefined()
  })

  test('a joined transfer’s new currency is refused with TRANSFER_JOINED', () => {
    const made = lateWhole()
    expect(
      editSpend(made.ctx, {
        id: made.W.id,
        amount: '500.00',
        description: 'GROCER',
        currency: 'EUR',
      }),
    ).toEqual({
      ok: false,
      failure: { code: 'TRANSFER_JOINED', details: { id: made.W.id } },
    })
  })

  test('moving a joined transfer to another account of mine brings its row back as its own', () => {
    const made = lateWhole()
    movedToVisa(made)
    const storedW = getDocument(made.ledger.db, 'transaction', made.W.id)?.doc
    expect(storedW?.postings).toEqual([
      { accountId: made.wise.id, amount: '-500.00', currency: 'CAD' },
      { accountId: made.visa.id, amount: '500.00', currency: 'CAD' },
    ])
    for (const posting of storedW?.postings ?? []) expect(posting).not.toHaveProperty('date')
    const unsorted = liveAccountAt(made.ledger.db, 'income:unsorted')
    expect(getDocument(made.ledger.db, 'transaction', made.C.id)?.doc).toStrictEqual({
      type: 'transaction',
      id: made.C.id,
      date: '2026-10-19',
      description: 'GROCER',
      postings: [
        { accountId: made.chequing.id, amount: '500.00', currency: 'CAD' },
        { accountId: unsorted, amount: '-500.00', currency: 'CAD' },
      ],
      ruleId: null,
      deletedAt: null,
      origin: made.C.origin,
    })
  })

  test('a joined transfer moved to another account leaves each account as its bank says', () => {
    const made = lateWhole()
    movedToVisa(made)
    expect(held(made, made.chequing.id, '2026-10-17')).toBe('1264.56')
    expect(held(made, made.chequing.id, '2026-10-19')).toBe('1764.56')
    expect(held(made, made.visa.id, '2026-10-17')).toBe('500.00')
    expect(held(made, made.wise.id, '2026-10-17')).toBe('-500.00')
  })

  test('the row brought back makes income:unsorted when the ledger has none', () => {
    const made = lateWhole()
    expect(liveAccountAt(made.ledger.db, 'income:unsorted')).toBeUndefined()
    movedToVisa(made)
    const id = liveAccountAt(made.ledger.db, 'income:unsorted')
    expect(id).toBeDefined()
    if (id === undefined) throw new Error('missing unsorted income')
    expect(getDocument(made.ledger.db, 'account', id)?.doc).toMatchObject({
      kind: 'income',
      origin: { source: 'system' },
    })
    made.clock.at = NOW + 120_000
    ok(undoLast(made.ctx))
    expect(liveAccountAt(made.ledger.db, 'income:unsorted')).toBeDefined()
  })

  test('moving a joined transfer into a category brings its row back and drops the arrival day', () => {
    const made = lateWhole()
    ok(
      editSpend(made.ctx, {
        id: made.W.id,
        amount: '500.00',
        description: 'GROCER',
        to: { category: 'food' },
      }),
    )
    const storedW = getDocument(made.ledger.db, 'transaction', made.W.id)?.doc
    expect(storedW?.postings).toEqual([
      { accountId: made.wise.id, amount: '-500.00', currency: 'CAD' },
      { accountId: made.food.id, amount: '500.00', currency: 'CAD' },
    ])
    for (const posting of storedW?.postings ?? []) expect(posting).not.toHaveProperty('date')
    const unsorted = liveAccountAt(made.ledger.db, 'income:unsorted')
    expect(getDocument(made.ledger.db, 'transaction', made.C.id)?.doc).toMatchObject({
      date: '2026-10-19',
      description: 'GROCER',
      postings: [
        { accountId: made.chequing.id, amount: '500.00', currency: 'CAD' },
        { accountId: unsorted, amount: '-500.00', currency: 'CAD' },
      ],
      ruleId: null,
      deletedAt: null,
      origin: made.C.origin,
    })
  })

  test('a dated transfer with no row joined moved to a category is still refused with POSTING_DATE_NOT_MINE', () => {
    const made = setup()
    const wise = anAccount({ path: 'assets:wise', kind: 'bank' })
    ok(applyLocal(made.ledger, [wise], NOW))
    const pair = aJoinedPair(wise.id, made.chequing.id, { toDay: '2026-10-19' })
    const W = inBankWords(pair.W)
    ok(applyLocal(made.ledger, [pair.impW, W], NOW))
    const before = getDocument(made.ledger.db, 'transaction', W.id)
    expect(
      editSpend(made.ctx, {
        id: W.id,
        amount: '500.00',
        description: 'GROCER',
        to: { category: 'food' },
      }),
    ).toEqual({
      ok: false,
      failure: {
        code: 'POSTING_DATE_NOT_MINE',
        details: { accountId: made.food.id },
      },
    })
    expect(getDocument(made.ledger.db, 'transaction', W.id)).toEqual(before)
  })

  test('a new amount with a move off the row’s account is written, and the row comes back with the bank’s amount', () => {
    const made = lateWhole()
    ok(
      editSpend(made.ctx, {
        id: made.W.id,
        amount: '600.00',
        description: 'GROCER',
        to: { account: made.visa.id },
      }),
    )
    const storedW = getDocument(made.ledger.db, 'transaction', made.W.id)?.doc
    expect(storedW?.postings).toEqual([
      { accountId: made.wise.id, amount: '-600.00', currency: 'CAD' },
      { accountId: made.visa.id, amount: '600.00', currency: 'CAD' },
    ])
    const storedC = getDocument(made.ledger.db, 'transaction', made.C.id)?.doc
    const unsorted = liveAccountAt(made.ledger.db, 'income:unsorted')
    expect(storedC?.postings).toEqual([
      { accountId: made.chequing.id, amount: '500.00', currency: 'CAD' },
      { accountId: unsorted, amount: '-500.00', currency: 'CAD' },
    ])
  })

  test('moving To keeps a row joined on the From side, on its day', () => {
    const made = fromSide()
    const beforeC = getDocument(made.ledger.db, 'transaction', made.C.id)
    ok(
      editSpend(made.ctx, {
        id: made.W.id,
        amount: '500.00',
        description: 'GROCER',
        to: { account: made.visa.id },
      }),
    )
    expect(getDocument(made.ledger.db, 'transaction', made.C.id)).toEqual(beforeC)
    const storedW = getDocument(made.ledger.db, 'transaction', made.W.id)?.doc
    expect(storedW?.postings.find((posting) => posting.accountId === made.wise.id)).toMatchObject({
      date: '2026-10-16',
    })
    expect(
      storedW?.postings.find((posting) => posting.accountId === made.visa.id),
    ).not.toHaveProperty('date')
  })

  test('Ctrl+Z of the move puts the join back', () => {
    const made = lateWhole()
    const beforeW = getDocument(made.ledger.db, 'transaction', made.W.id)?.doc
    const beforeC = getDocument(made.ledger.db, 'transaction', made.C.id)?.doc
    movedToVisa(made)
    made.clock.at = NOW + 120_000
    ok(undoLast(made.ctx))
    expect(getDocument(made.ledger.db, 'transaction', made.W.id)?.doc).toEqual(beforeW)
    expect(getDocument(made.ledger.db, 'transaction', made.C.id)?.doc).toEqual(beforeC)
    expect(held(made, made.chequing.id, '2026-10-17')).toBe('1264.56')
  })

  test('redo of the move brings the row back again', () => {
    const made = lateWhole()
    movedToVisa(made)
    made.clock.at = NOW + 120_000
    ok(undoLast(made.ctx))
    made.clock.at = NOW + 180_000
    ok(redoLast(made.ctx))
    const storedC = getDocument(made.ledger.db, 'transaction', made.C.id)?.doc
    const unsorted = liveAccountAt(made.ledger.db, 'income:unsorted')
    expect(storedC?.deletedAt).toBeNull()
    expect(storedC?.postings).toEqual([
      { accountId: made.chequing.id, amount: '500.00', currency: 'CAD' },
      { accountId: unsorted, amount: '-500.00', currency: 'CAD' },
    ])
    const storedW = getDocument(made.ledger.db, 'transaction', made.W.id)?.doc
    expect(storedW?.postings.find((posting) => posting.accountId === made.visa.id)).toBeDefined()
  })

  test('moving a joined transfer back onto its row’s account doesn’t join it again', () => {
    const made = lateWhole()
    movedToVisa(made)
    made.clock.at = NOW + 120_000
    ok(
      editSpend(made.ctx, {
        id: made.W.id,
        amount: '500.00',
        description: 'GROCER',
        to: { account: made.chequing.id },
      }),
    )
    const storedW = getDocument(made.ledger.db, 'transaction', made.W.id)?.doc
    expect(storedW?.postings).toEqual([
      { accountId: made.wise.id, amount: '-500.00', currency: 'CAD' },
      { accountId: made.chequing.id, amount: '500.00', currency: 'CAD' },
    ])
    for (const posting of storedW?.postings ?? []) expect(posting).not.toHaveProperty('date')
    const storedC = getDocument(made.ledger.db, 'transaction', made.C.id)?.doc
    const unsorted = liveAccountAt(made.ledger.db, 'income:unsorted')
    expect(storedC).toStrictEqual({
      type: 'transaction',
      id: made.C.id,
      date: '2026-10-19',
      description: 'GROCER',
      postings: [
        { accountId: made.chequing.id, amount: '500.00', currency: 'CAD' },
        { accountId: unsorted, amount: '-500.00', currency: 'CAD' },
      ],
      ruleId: null,
      deletedAt: null,
      origin: made.C.origin,
    })
    const ids = listTransactions(made.ledger.db).map((row) => row.id)
    expect(ids).toContain(made.W.id)
    expect(ids).toContain(made.C.id)
    expect(held(made, made.chequing.id, '2026-10-15')).toBe('1264.56')
    expect(held(made, made.chequing.id, '2026-10-16')).toBe('1764.56')
    expect(held(made, made.chequing.id, '2026-10-18')).toBe('1764.56')
    expect(held(made, made.chequing.id, '2026-10-19')).toBe('2264.56')
    expect(held(made, made.wise.id, '2026-10-19')).toBe('-500.00')
    expect(held(made, made.visa.id, '2026-10-19')).toBe('0.00')
  })

  test('Ctrl+Z of the move back leaves chequing as its bank says', () => {
    const made = lateWhole()
    movedToVisa(made)
    made.clock.at = NOW + 120_000
    ok(
      editSpend(made.ctx, {
        id: made.W.id,
        amount: '500.00',
        description: 'GROCER',
        to: { account: made.chequing.id },
      }),
    )
    made.clock.at = NOW + 180_000
    ok(undoLast(made.ctx))
    expect(held(made, made.chequing.id, '2026-10-15')).toBe('1264.56')
    expect(held(made, made.chequing.id, '2026-10-16')).toBe('1264.56')
    expect(held(made, made.chequing.id, '2026-10-18')).toBe('1264.56')
    expect(held(made, made.chequing.id, '2026-10-19')).toBe('1764.56')
    expect(held(made, made.visa.id, '2026-10-19')).toBe('500.00')
  })

  test('removing the row’s file after a move takes the row brought back with it', () => {
    const made = lateWhole()
    movedToVisa(made)
    const removalAt = NOW + 120_000
    made.clock.at = removalAt
    ok(removeImport(made.ctx, { id: made.impC.id, changed: 0 }))
    const storedC = getDocument(made.ledger.db, 'transaction', made.C.id)?.doc
    expect(storedC).toMatchObject({ deletedAt: removalAt, postings: [] })
    expect(storedC).not.toHaveProperty('joinedInto')
    const storedW = getDocument(made.ledger.db, 'transaction', made.W.id)?.doc
    expect(storedW?.postings.find((posting) => posting.accountId === made.visa.id)).toBeDefined()
    expect(held(made, made.chequing.id, '2026-10-19')).toBe('1264.56')
  })

  test('removing the transfer’s file after a move brings nothing back', () => {
    const made = lateWhole()
    movedToVisa(made)
    made.clock.at = NOW + 120_000
    ok(removeImport(made.ctx, { id: made.impW.id, changed: 0 }))
    expect(getDocument(made.ledger.db, 'transaction', made.W.id)?.doc.deletedAt).toBe(NOW + 120_000)
    const storedC = getDocument(made.ledger.db, 'transaction', made.C.id)?.doc
    const unsorted = liveAccountAt(made.ledger.db, 'income:unsorted')
    expect(storedC?.deletedAt).toBeNull()
    expect(storedC?.postings).toEqual([
      { accountId: made.chequing.id, amount: '500.00', currency: 'CAD' },
      { accountId: unsorted, amount: '-500.00', currency: 'CAD' },
    ])
    expect(held(made, made.chequing.id, '2026-10-19')).toBe('1764.56')
    expect(held(made, made.wise.id, '2026-10-19')).toBe('0.00')
  })

  test('importing Wise’s file again after a move and its removal counts wise once', () => {
    const made = importedPair()
    movedToVisa(made)
    made.clock.at = NOW + 120_000
    ok(removeImport(made.ctx, { id: made.impW.id, changed: 0 }))
    made.clock.at = NOW + 180_000
    const again = written(made.ctx, inputOf(made.wise.id, { file: 'wise.csv', bytes: WISE_CSV }))
    expect(again.written).toBe(1)
    expect(held(made, made.wise.id, '2026-10-19')).toBe('-500.00')
    expect(held(made, made.chequing.id, '2026-10-19')).toBe('1764.56')
    expect(held(made, made.visa.id, '2026-10-19')).toBe('0.00')
  })

  test('Ctrl+Z of a joined transfer deleted by hand puts it back still joined', () => {
    const made = lateWhole()
    const beforeC = getDocument(made.ledger.db, 'transaction', made.C.id)
    ok(removeSpend(made.ctx, { id: made.W.id }))
    made.clock.at = NOW + 60_000
    ok(undoLast(made.ctx))
    const storedW = getDocument(made.ledger.db, 'transaction', made.W.id)?.doc
    expect(storedW?.deletedAt).toBeNull()
    expect(
      storedW?.postings.find((posting) => posting.accountId === made.chequing.id),
    ).toMatchObject({ date: '2026-10-19' })
    expect(getDocument(made.ledger.db, 'transaction', made.C.id)).toEqual(beforeC)
    expect(held(made, made.chequing.id, '2026-10-19')).toBe('1764.56')
  })

  test('an edit leaves a row the stored transfer no longer joins through as it is', () => {
    const made = lateWhole()
    const storedW = getDocument(made.ledger.db, 'transaction', made.W.id)?.doc
    if (storedW === undefined) throw new Error('missing W')
    const moved = {
      ...storedW,
      postings: storedW.postings.map((posting) =>
        posting.accountId === made.chequing.id ? { ...posting, accountId: made.visa.id } : posting,
      ),
    }
    ok(applyLocal(made.ledger, [moved], NOW + 60_000))
    made.clock.at = NOW + 60_000
    const beforeC = getDocument(made.ledger.db, 'transaction', made.C.id)
    ok(editSpend(made.ctx, { id: made.W.id, amount: '500.00', description: 'Rent move' }))
    expect(getDocument(made.ledger.db, 'transaction', made.C.id)).toEqual(beforeC)
    expect(getDocument(made.ledger.db, 'transaction', made.W.id)?.doc.description).toBe('Rent move')
  })

  test('moving To into a category while a row stays joined on the From side is refused', () => {
    const made = fromSide()
    const beforeW = getDocument(made.ledger.db, 'transaction', made.W.id)
    const beforeC = getDocument(made.ledger.db, 'transaction', made.C.id)
    expect(
      editSpend(made.ctx, {
        id: made.W.id,
        amount: '500.00',
        description: 'GROCER',
        to: { category: 'food' },
      }),
    ).toEqual({
      ok: false,
      failure: { code: 'TRANSFER_JOINED', details: { id: made.W.id } },
    })
    expect(getDocument(made.ledger.db, 'transaction', made.W.id)).toEqual(beforeW)
    expect(getDocument(made.ledger.db, 'transaction', made.C.id)).toEqual(beforeC)
  })

  test('a row whose file is out stays joined but gives the transfer no day', () => {
    const made = lateWhole()
    const beforeC = getDocument(made.ledger.db, 'transaction', made.C.id)
    chequingOut(made)
    made.clock.at = NOW + 60_000
    ok(editSpend(made.ctx, { id: made.W.id, amount: '500.00', description: 'Rent move' }))
    expect(getDocument(made.ledger.db, 'transaction', made.C.id)).toEqual(beforeC)
    const storedW = getDocument(made.ledger.db, 'transaction', made.W.id)?.doc
    for (const posting of storedW?.postings ?? []) expect(posting).not.toHaveProperty('date')
    expect(held(made, made.chequing.id, '2026-10-17')).toBe('1764.56')
  })

  test('moving a joined transfer whose row’s file is out leaves that row out with its file', () => {
    const made = importedPair()
    chequingOut(made)
    movedToVisa(made)
    const expectedC: TransactionDoc = { ...made.C, deletedAt: NOW + 30_000 }
    delete expectedC.joinedInto
    expect(getDocument(made.ledger.db, 'transaction', made.C.id)?.doc).toStrictEqual(expectedC)
    expect(held(made, made.chequing.id, '2026-10-19')).toBe('1264.56')
    expect(held(made, made.visa.id, '2026-10-19')).toBe('500.00')
    made.clock.at = NOW + 120_000
    const again = written(
      made.ctx,
      inputOf(made.chequing.id, { file: 'chequing.csv', bytes: CHEQUING_CSV }),
    )
    expect(again.written).toBe(1)
    expect(held(made, made.chequing.id, '2026-10-19')).toBe('1764.56')
    expect(held(made, made.wise.id, '2026-10-19')).toBe('-500.00')
  })

  test('a move that brings no row back makes no income:unsorted', () => {
    const made = lateWhole()
    chequingOut(made)
    movedToVisa(made)
    const storedC = getDocument(made.ledger.db, 'transaction', made.C.id)?.doc
    expect(storedC).not.toHaveProperty('joinedInto')
    expect(storedC?.deletedAt).toBe(NOW + 30_000)
    expect(liveAccountAt(made.ledger.db, 'income:unsorted')).toBeUndefined()
  })

  test('two rows joined on one account give the transfer the first one’s day by id', () => {
    const made = lateWhole()
    const second = aJoinedPair(made.wise.id, made.chequing.id, { toDay: '2026-10-20' })
    const secondC: TransactionDoc = {
      ...second.C,
      id: '00000000-0000-4000-8000-000000000000',
      joinedInto: made.W.id,
    }
    ok(applyLocal(made.ledger, [second.impC, secondC], NOW))
    const beforeC = getDocument(made.ledger.db, 'transaction', made.C.id)
    const beforeSecond = getDocument(made.ledger.db, 'transaction', secondC.id)
    ok(editSpend(made.ctx, { id: made.W.id, amount: '500.00', description: 'Rent move' }))
    const storedW = getDocument(made.ledger.db, 'transaction', made.W.id)?.doc
    expect(
      storedW?.postings.find((posting) => posting.accountId === made.chequing.id),
    ).toMatchObject({ date: '2026-10-20' })
    expect(getDocument(made.ledger.db, 'transaction', made.C.id)).toEqual(beforeC)
    expect(getDocument(made.ledger.db, 'transaction', secondC.id)).toEqual(beforeSecond)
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

describe('listing a joined transfer', () => {
  test("lists a joined transfer's joined account and the day that bank's file gives it", () => {
    const made = lateWhole()
    const W = rowOf(made, made.W.id)
    expect(W.joined).toEqual([{ path: 'assets:chequing', date: '2026-10-19' }])
    expect(W.date).toBe('2026-10-16')
  })

  test("lists a join on the transfer's own day with that day", () => {
    const made = sameDay()
    expect(rowOf(made, made.W.id).joined).toEqual([{ path: 'assets:chequing', date: '2026-10-16' }])
  })

  test('lists a join on the account money left with its day', () => {
    const made = fromSide()
    expect(rowOf(made, made.W.id).joined).toEqual([{ path: 'assets:wise', date: '2026-10-16' }])
  })

  test("leaves out joined when the joined row's import was taken out", () => {
    const made = lateWhole()
    chequingOut(made)
    expect(rowOf(made, made.W.id)).not.toHaveProperty('joined')
  })

  test('leaves out joined on a transfer with nothing joined beside one that has it', () => {
    const made = lateWhole()
    const other = made.spendOn(made.chequing.id, made.visa.id, '5.00', '2026-10-17')
    expect(rowOf(made, other)).not.toHaveProperty('joined')
    expect(rowOf(made, made.W.id)).toHaveProperty('joined')
  })

  test('lists a joined account under the name it has now', () => {
    const made = lateWhole()
    const at = NOW + 30_000
    ok(applyLocal(made.ledger, [{ ...made.chequing, path: 'assets:bank:everyday' }], at))
    expect(rowOf(made, made.W.id).joined).toEqual([
      { path: 'assets:bank:everyday', date: '2026-10-19' },
    ])
  })

  test('lists both rows joined on one account, ordered by id', () => {
    const made = lateWhole()
    const second = aJoinedPair(made.wise.id, made.chequing.id, { toDay: '2026-10-20' })
    const secondC: TransactionDoc = {
      ...second.C,
      id: '00000000-0000-4000-8000-000000000000',
      joinedInto: made.W.id,
    }
    ok(applyLocal(made.ledger, [second.impC, secondC], NOW))
    expect(rowOf(made, made.W.id).joined).toEqual([
      { path: 'assets:chequing', date: '2026-10-20' },
      { path: 'assets:chequing', date: '2026-10-19' },
    ])
  })

  test('lists joins on both accounts in path order', () => {
    const made = fromSide()
    const second = aJoinedPair(made.wise.id, made.chequing.id, { toDay: '2026-10-19' })
    const secondC: TransactionDoc = {
      ...second.C,
      id: 'ffffffff-ffff-4fff-8fff-ffffffffffff',
      joinedInto: made.W.id,
    }
    ok(applyLocal(made.ledger, [second.impC, secondC], NOW))
    expect(rowOf(made, made.W.id).joined).toEqual([
      { path: 'assets:chequing', date: '2026-10-19' },
      { path: 'assets:wise', date: '2026-10-16' },
    ])
  })

  test('leaves out joined after a move brings its bank row back', () => {
    const made = importedPair()
    expect(rowOf(made, made.W.id).joined).toEqual([{ path: 'assets:chequing', date: '2026-10-19' }])
    movedToVisa(made)
    expect(transactionsWithIds(made.ledger.db, [made.W.id])[0]).not.toHaveProperty('joined')
  })

  test('lists the join again after an undo of a hand removal', () => {
    const made = lateWhole()
    ok(removeSpend(made.ctx, { id: made.W.id }))
    made.clock.at = NOW + 60_000
    ok(undoLast(made.ctx))
    expect(rowOf(made, made.W.id).joined).toEqual([{ path: 'assets:chequing', date: '2026-10-19' }])
  })
})

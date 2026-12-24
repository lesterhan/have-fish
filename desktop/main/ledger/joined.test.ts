import { ACCOUNT_KINDS, isAddable, rootOf } from '@have-fish/core/account-kind'
import { type AccountDoc, DOCUMENT_TYPES, type TransactionDoc } from '@have-fish/core/documents'
import { describe, expect, test } from 'vitest'
import { heldOf } from '../features/imports/held'
import { applyLocal, applyReceived } from './apply'
import { anAccount, aSpend, aSpendIn, MANUAL, NOW, ok, tempLedger, tombstoneOf } from './fixtures'
import { aJoinedPair, anImport, importedFrom } from './imports.fixtures'
import { getDocument } from './store'
import { wentWithImport } from './transaction-rules'

const NIL = '00000000-0000-0000-0000-000000000000'
const OTHER_DEVICE = '0123456789abcdef'

function banks() {
  return {
    wise: anAccount({ path: 'assets:wise', kind: 'bank' }),
    chequing: anAccount({ path: 'assets:chequing', kind: 'bank' }),
  }
}

function withBanks() {
  const ledger = tempLedger()
  const { wise, chequing } = banks()
  ok(applyLocal(ledger, [wise, chequing], NOW))
  return { ledger, wise, chequing }
}

function forwardSetup() {
  const { ledger, wise, chequing } = withBanks()
  const impW = anImport({ accountId: wise.id })
  const W = aSpendIn('CAD', wise.id, chequing.id, '500.00', {
    origin: importedFrom(impW, 14),
  })
  ok(applyLocal(ledger, [impW, W], NOW))
  ok(
    applyLocal(
      ledger,
      [tombstoneOf(W, NOW + 1), DOCUMENT_TYPES.import.tombstone(impW, NOW + 1)],
      NOW + 1,
    ),
  )
  const impC = anImport({ accountId: chequing.id })
  const C = aSpendIn('CAD', wise.id, chequing.id, '500.00', {
    date: '2026-10-19',
    description: 'WISE PAYMENTS',
    origin: importedFrom(impC, 31),
  })
  ok(applyLocal(ledger, [impC, C], NOW + 1))
  const imp2 = anImport({ accountId: wise.id })
  const Cdated: TransactionDoc = {
    ...C,
    postings: C.postings.map((p) => (p.accountId === wise.id ? { ...p, date: '2026-10-16' } : p)),
  }
  const Wnext: TransactionDoc = {
    ...W,
    postings: [],
    deletedAt: NOW + 2,
    joinedInto: C.id,
    origin: importedFrom(imp2, 14),
  }
  return { ledger, wise, chequing, impW, W, impC, C, imp2, Cdated, Wnext }
}

function joinedRow(
  imp: ReturnType<typeof anImport>,
  targetId: string,
  deletedAt = NOW,
): TransactionDoc {
  return {
    type: 'transaction',
    id: '6f1d4b2e-3a71-4e8c-9da6-2b5a7c3f0e66',
    date: '2026-10-19',
    description: 'WISE PAYMENTS',
    postings: [],
    ruleId: null,
    deletedAt,
    joinedInto: targetId,
    origin: importedFrom(imp, 31),
  }
}

function aTransfer(
  from: AccountDoc,
  to: AccountDoc,
  fields: Partial<TransactionDoc> = {},
): TransactionDoc {
  return aSpendIn('CAD', from.id, to.id, '500.00', {
    postings: [
      { accountId: from.id, amount: '-500.00', currency: 'CAD' },
      { accountId: to.id, amount: '500.00', currency: 'CAD' },
    ],
    ...fields,
  })
}

describe('joining a bank row into a transfer', () => {
  test('a joined pair is stored and read back as it was applied', () => {
    const ledger = tempLedger()
    const { wise, chequing } = banks()
    const { impW, W, impC, C } = aJoinedPair(wise.id, chequing.id, {
      toDay: '2026-10-19',
    })
    ok(applyLocal(ledger, [wise, chequing, impW, W, impC, C], NOW))

    expect(JSON.stringify(getDocument(ledger.db, 'transaction', W.id)?.doc)).toBe(JSON.stringify(W))
    expect(JSON.stringify(getDocument(ledger.db, 'transaction', C.id)?.doc)).toBe(JSON.stringify(C))
    const postingDate = ledger.db.prepare<[string, string], { date: string | null }>(
      'SELECT date FROM postings WHERE transactionId = ? AND accountId = ?',
    )
    expect(postingDate.get(W.id, chequing.id)).toEqual({ date: '2026-10-19' })
    expect(postingDate.get(W.id, wise.id)).toEqual({ date: null })
    const joined = ledger.db.prepare<[string], { joinedInto: string | null }>(
      'SELECT joinedInto FROM transactions WHERE id = ?',
    )
    expect(joined.get(C.id)).toEqual({ joinedInto: W.id })
    expect(joined.get(W.id)).toEqual({ joinedInto: null })
  })

  test('refuses a posting day on an account that is not mine', () => {
    for (const kind of ACCOUNT_KINDS.filter((k) => !isAddable(k))) {
      const ledger = tempLedger()
      const chequing = anAccount({ path: 'assets:chequing', kind: 'bank' })
      const target = anAccount({ path: `${rootOf(kind)}:test`, kind })
      const transfer = aSpendIn('CAD', chequing.id, target.id, '10.00', {
        date: '2026-10-16',
        postings: [
          { accountId: chequing.id, amount: '-10.00', currency: 'CAD' },
          { accountId: target.id, amount: '10.00', currency: 'CAD', date: '2026-10-19' },
        ],
      })
      expect(applyLocal(ledger, [chequing, target, transfer], NOW)).toEqual({
        ok: false,
        failure: {
          at: 2,
          code: 'POSTING_DATE_NOT_MINE',
          details: { accountId: target.id },
        },
      })
      expect(ledger.db.prepare('SELECT count(*) FROM transactions').pluck().get()).toBe(0)
      expect(ledger.db.prepare('SELECT count(*) FROM accounts').pluck().get()).toBe(0)
    }
  })

  test('keeps a posting day on an account that is mine', () => {
    for (const kind of ACCOUNT_KINDS.filter(isAddable)) {
      const ledger = tempLedger()
      const chequing = anAccount({ path: 'assets:chequing', kind: 'bank' })
      const target = anAccount({ path: `${rootOf(kind)}:test-${kind}`, kind })
      const transfer = aSpendIn('CAD', chequing.id, target.id, '10.00', {
        date: '2026-10-16',
        postings: [
          { accountId: chequing.id, amount: '-10.00', currency: 'CAD' },
          { accountId: target.id, amount: '10.00', currency: 'CAD', date: '2026-10-19' },
        ],
      })
      ok(applyLocal(ledger, [chequing, target, transfer], NOW))
      expect(getDocument(ledger.db, 'transaction', transfer.id)?.doc.postings[1]?.date).toBe(
        '2026-10-19',
      )
    }
  })

  test('drops a category posting day equal to the spend day', () => {
    const ledger = tempLedger()
    const chequing = anAccount({ path: 'assets:chequing', kind: 'bank' })
    const food = anAccount({ path: 'expenses:food', kind: 'category' })
    const spend = aSpendIn('CAD', chequing.id, food.id, '10.00', {
      date: '2026-10-16',
      postings: [
        { accountId: chequing.id, amount: '-10.00', currency: 'CAD' },
        { accountId: food.id, amount: '10.00', currency: 'CAD', date: '2026-10-16' },
      ],
    })
    ok(applyLocal(ledger, [chequing, food, spend], NOW))
    expect(getDocument(ledger.db, 'transaction', spend.id)?.doc.postings[1]).not.toHaveProperty(
      'date',
    )
  })

  test('refuses a row joined into a transfer the file does not hold', () => {
    const { ledger, chequing } = withBanks()
    const impC = anImport({ accountId: chequing.id })
    const missing = '00000000-0000-4000-8000-0000000000aa'
    const C = joinedRow(impC, missing)
    expect(applyLocal(ledger, [impC, C], NOW)).toEqual({
      ok: false,
      failure: {
        at: 1,
        code: 'TRANSACTION_NOT_FOUND',
        details: { id: missing },
      },
    })
    expect(ledger.db.prepare('SELECT count(*) FROM imports').pluck().get()).toBe(0)
    expect(getDocument(ledger.db, 'transaction', C.id)).toBeNull()
  })

  test('refuses a row joined into a transfer deleted before the join', () => {
    const { ledger, wise, chequing } = withBanks()
    const impW = anImport({ accountId: wise.id })
    const W = aTransfer(wise, chequing, { origin: importedFrom(impW, 14) })
    const { impC, C } = aJoinedPair(wise.id, chequing.id, { toDay: '2026-10-19' })
    ok(applyLocal(ledger, [impW, W], NOW))
    ok(applyLocal(ledger, [tombstoneOf(W, NOW + 1)], NOW + 1))
    const Cnext = { ...C, deletedAt: NOW + 2, joinedInto: W.id }
    expect(applyLocal(ledger, [impC, Cnext], NOW + 2)).toEqual({
      ok: false,
      failure: {
        at: 1,
        code: 'TRANSACTION_DELETED',
        details: { id: W.id },
      },
    })
    expect(getDocument(ledger.db, 'import', impC.id)).toBeNull()
    expect(getDocument(ledger.db, 'transaction', C.id)).toBeNull()
  })

  test('puts back a joined row whose transfer was deleted since', () => {
    const { ledger, wise, chequing } = withBanks()
    const { impW, W, impC, C } = aJoinedPair(wise.id, chequing.id, {
      toDay: '2026-10-19',
    })
    ok(applyLocal(ledger, [impW, W], NOW))
    ok(applyLocal(ledger, [impC, C], NOW))
    ok(applyLocal(ledger, [tombstoneOf(W, NOW + 1)], NOW + 1))
    expect(getDocument(ledger.db, 'transaction', C.id)?.doc).toEqual(C)

    const removed = { ...C, deletedAt: NOW + 2, postings: [] }
    delete removed.joinedInto
    ok(applyLocal(ledger, [removed], NOW + 2))
    ok(applyLocal(ledger, [C], NOW + 3))
    expect(getDocument(ledger.db, 'transaction', C.id)?.doc).toEqual(C)
  })

  test('refuses a row joined into itself', () => {
    const { ledger, chequing } = withBanks()
    const impC = anImport({ accountId: chequing.id })
    const C = joinedRow(impC, '')
    C.joinedInto = C.id
    expect(applyLocal(ledger, [impC, C], NOW)).toEqual({
      ok: false,
      failure: {
        at: 1,
        code: 'TRANSACTION_DELETED',
        details: { id: C.id },
      },
    })
    expect(getDocument(ledger.db, 'transaction', C.id)).toBeNull()
  })

  test('accepts a joined row whose transfer comes later in the batch', () => {
    const { ledger, wise, chequing } = withBanks()
    const { impW, W, impC, C } = aJoinedPair(wise.id, chequing.id, {
      toDay: '2026-10-19',
    })
    ok(applyLocal(ledger, [impC, C, impW, W], NOW))
    expect(getDocument(ledger.db, 'transaction', C.id)?.doc).toEqual(C)
    expect(getDocument(ledger.db, 'transaction', W.id)?.doc).toEqual(W)
  })

  test('refuses a row joined into a spend', () => {
    const { ledger, chequing } = withBanks()
    const food = anAccount({ path: 'expenses:food', kind: 'category' })
    ok(applyLocal(ledger, [food], NOW))
    const S = aSpend(chequing.id, food.id, '10.00')
    ok(applyLocal(ledger, [S], NOW))
    const impC = anImport({ accountId: chequing.id })
    const C = joinedRow(impC, S.id, NOW + 1)
    expect(applyLocal(ledger, [impC, C], NOW + 2)).toEqual({
      ok: false,
      failure: {
        at: 1,
        code: 'JOINED_NOT_TRANSFER',
        details: { id: S.id },
      },
    })
    expect(getDocument(ledger.db, 'transaction', C.id)).toBeNull()
  })

  test('refuses a row joined into a transfer not through its import account', () => {
    const { ledger, wise, chequing } = withBanks()
    const savings = anAccount({ path: 'assets:savings', kind: 'bank' })
    ok(applyLocal(ledger, [savings], NOW))
    const T = aTransfer(wise, savings, { date: '2026-10-19' })
    ok(applyLocal(ledger, [T], NOW))
    const impC = anImport({ accountId: chequing.id })
    const C = joinedRow(impC, T.id, NOW + 1)
    expect(applyLocal(ledger, [impC, C], NOW + 2)).toEqual({
      ok: false,
      failure: {
        at: 1,
        code: 'JOINED_NOT_TRANSFER',
        details: { id: T.id },
      },
    })
    expect(getDocument(ledger.db, 'transaction', C.id)).toBeNull()
  })

  test('refuses a joined row with a manual origin', () => {
    const { ledger, wise, chequing } = withBanks()
    const impW = anImport({ accountId: wise.id })
    const W = aTransfer(wise, chequing, { origin: importedFrom(impW, 14) })
    ok(applyLocal(ledger, [impW, W], NOW))
    const C: TransactionDoc = {
      type: 'transaction',
      id: '6f1d4b2e-3a71-4e8c-9da6-2b5a7c3f0e66',
      date: '2026-10-19',
      description: 'WISE PAYMENTS',
      postings: [],
      ruleId: null,
      deletedAt: NOW + 1,
      joinedInto: W.id,
      origin: MANUAL,
    }
    expect(applyLocal(ledger, [C], NOW + 1)).toEqual({
      ok: false,
      failure: {
        at: 0,
        code: 'JOINED_NOT_TRANSFER',
        details: { id: W.id },
      },
    })
    expect(getDocument(ledger.db, 'transaction', C.id)).toBeNull()
  })

  test('refuses a joined row whose import is not held', () => {
    const { ledger, wise, chequing } = withBanks()
    const impW = anImport({ accountId: wise.id })
    const W = aTransfer(wise, chequing, { origin: importedFrom(impW, 14) })
    ok(applyLocal(ledger, [impW, W], NOW))
    const impC = anImport({ accountId: chequing.id })
    const C = joinedRow(impC, W.id, NOW + 1)
    const origin = importedFrom(impC, 31)
    if (origin.source !== 'import') throw new Error('import-origin')
    C.origin = { ...origin, importId: NIL }
    expect(applyLocal(ledger, [C], NOW + 1)).toEqual({
      ok: false,
      failure: {
        at: 0,
        code: 'JOINED_NOT_TRANSFER',
        details: { id: W.id },
      },
    })
  })

  test('accepts a joined row whose import was deleted', () => {
    const { ledger, wise, chequing } = withBanks()
    const { impW, W, impC, C } = aJoinedPair(wise.id, chequing.id, {
      toDay: '2026-10-19',
    })
    ok(applyLocal(ledger, [impW, W], NOW))
    ok(applyLocal(ledger, [impC], NOW))
    ok(applyLocal(ledger, [DOCUMENT_TYPES.import.tombstone(impC, NOW + 1)], NOW + 1))
    const Cnext = { ...C, deletedAt: NOW + 2 }
    ok(applyLocal(ledger, [Cnext], NOW + 2))
    expect(getDocument(ledger.db, 'transaction', C.id)?.doc).toEqual(Cnext)
  })

  test('accepts a target whose account was deleted', () => {
    const { ledger, wise, chequing } = withBanks()
    const { impW, W, impC, C } = aJoinedPair(wise.id, chequing.id, {
      toDay: '2026-10-19',
    })
    ok(applyLocal(ledger, [impW, W], NOW))
    const gone = { ...chequing, deletedAt: NOW + 1000 }
    const received = applyReceived(
      ledger,
      [{ doc: gone, version: { wallMs: NOW + 1000, counter: 0, deviceId: OTHER_DEVICE } }],
      NOW + 1000,
    )
    expect(received.written).toHaveLength(1)
    expect(received.refused).toEqual([])
    ok(applyLocal(ledger, [impC, C], NOW + 2000))
    expect(getDocument(ledger.db, 'transaction', C.id)?.doc).toEqual(C)
  })

  test('refuses a target posting on an account the file does not hold', () => {
    const { ledger, chequing } = withBanks()
    const ghost = anAccount({ path: 'assets:ghost', kind: 'bank' })
    const T = aSpendIn('CAD', ghost.id, chequing.id, '500.00', { date: '2026-10-19' })
    const received = applyReceived(
      ledger,
      [{ doc: T, version: { wallMs: NOW + 1000, counter: 0, deviceId: OTHER_DEVICE } }],
      NOW + 1000,
    )
    expect(received.written).toHaveLength(1)
    const impC = anImport({ accountId: chequing.id })
    const C = joinedRow(impC, T.id, NOW + 2000)
    expect(applyLocal(ledger, [impC, C], NOW + 2000)).toEqual({
      ok: false,
      failure: {
        at: 1,
        code: 'JOINED_NOT_TRANSFER',
        details: { id: T.id },
      },
    })
  })

  test('refuses a row joined into a transfer deleted in the same batch', () => {
    const { ledger, wise, chequing } = withBanks()
    const { impW, W, impC, C } = aJoinedPair(wise.id, chequing.id, {
      toDay: '2026-10-19',
    })
    ok(applyLocal(ledger, [impW, W], NOW))
    const Cnext = { ...C, deletedAt: NOW + 1 }
    expect(applyLocal(ledger, [impC, Cnext, tombstoneOf(W, NOW + 1)], NOW + 1)).toEqual({
      ok: false,
      failure: {
        at: 1,
        code: 'TRANSACTION_DELETED',
        details: { id: W.id },
      },
    })
    expect(getDocument(ledger.db, 'transaction', W.id)?.doc.deletedAt).toBeNull()
    expect(getDocument(ledger.db, 'transaction', C.id)).toBeNull()
    expect(getDocument(ledger.db, 'import', impC.id)).toBeNull()
  })

  test('refuses a row joined into a transfer the same batch deletes later', () => {
    const { ledger, wise, chequing } = withBanks()
    const { impW, W, impC, C } = aJoinedPair(wise.id, chequing.id, {
      toDay: '2026-10-19',
    })
    ok(applyLocal(ledger, [impW, W], NOW))
    const Cnext = { ...C, deletedAt: NOW + 1 }
    expect(applyLocal(ledger, [impC, Cnext, tombstoneOf(W, NOW + 2)], NOW + 2)).toEqual({
      ok: false,
      failure: {
        at: 1,
        code: 'TRANSACTION_DELETED',
        details: { id: W.id },
      },
    })
    expect(getDocument(ledger.db, 'transaction', W.id)?.doc.deletedAt).toBeNull()
    expect(getDocument(ledger.db, 'transaction', C.id)).toBeNull()
    expect(getDocument(ledger.db, 'import', impC.id)).toBeNull()
  })

  test('accepts a joined row from another device without checking its target', () => {
    const { ledger, chequing } = withBanks()
    const impC = anImport({ accountId: chequing.id })
    const missing = '00000000-0000-4000-8000-0000000000aa'
    const C = joinedRow(impC, missing)
    const received = applyReceived(
      ledger,
      [{ doc: C, version: { wallMs: NOW + 1000, counter: 0, deviceId: OTHER_DEVICE } }],
      NOW + 1000,
    )
    expect(received.refused).toEqual([])
    expect(received.written).toHaveLength(1)
    expect(getDocument(ledger.db, 'transaction', C.id)?.doc).toEqual(C)
  })

  test('holds a joined row when its import is deleted at the same moment', () => {
    const { ledger, wise, chequing } = withBanks()
    const { impW, W, impC, C } = aJoinedPair(wise.id, chequing.id, {
      toDay: '2026-10-19',
    })
    ok(applyLocal(ledger, [impW, W], NOW))
    const Cnext = { ...C, deletedAt: NOW + 1 }
    ok(applyLocal(ledger, [impC, Cnext], NOW + 1))
    ok(applyLocal(ledger, [DOCUMENT_TYPES.import.tombstone(impC, NOW + 1)], NOW + 2))
    const storedC = getDocument(ledger.db, 'transaction', C.id)?.doc
    const storedImp = getDocument(ledger.db, 'import', impC.id)?.doc
    if (storedC === undefined || storedImp === undefined) throw new Error('missing stored rows')
    expect(wentWithImport(storedC, storedImp)).toBe(false)
    const held = heldOf(ledger.db, [
      {
        row: {
          line: 31,
          date: '2026-10-19',
          amount: '500.00',
          description: 'GROCER',
          currency: 'CAD',
        },
        id: C.id,
        feeId: null,
      },
    ])
    expect(held.known.has(C.id)).toBe(true)
    expect(held.takenOut.has(C.id)).toBe(false)
  })

  test('brings a removed imported row back as a deleted row joined into a live transfer', () => {
    const { ledger, imp2, W, C, Cdated, Wnext } = forwardSetup()
    ok(applyLocal(ledger, [imp2, Cdated, Wnext], NOW + 2))
    const stored = getDocument(ledger.db, 'transaction', W.id)?.doc
    expect(stored?.origin).toMatchObject({ source: 'import', importId: imp2.id })
    expect(stored?.joinedInto).toBe(C.id)
  })

  test('refuses another origin when the transfer of a joined row is deleted', () => {
    const { ledger, imp2, W, C, Wnext } = forwardSetup()
    ok(applyLocal(ledger, [DOCUMENT_TYPES.transaction.tombstone(C, NOW + 2)], NOW + 2))
    expect(applyLocal(ledger, [imp2, Wnext], NOW + 2)).toEqual({
      ok: false,
      failure: {
        at: 1,
        code: 'ORIGIN_CHANGED',
        details: { id: W.id },
      },
    })
    expect(getDocument(ledger.db, 'import', imp2.id)).toBeNull()
  })

  test('puts an imported row back under its old import and drops joinedInto', () => {
    const { ledger, impW, imp2, W, C, Cdated, Wnext } = forwardSetup()
    ok(applyLocal(ledger, [imp2, Cdated, Wnext], NOW + 2))
    const back = [DOCUMENT_TYPES.import.tombstone(imp2, NOW + 3), tombstoneOf(W, NOW + 1), C]
    ok(applyLocal(ledger, back, NOW + 3))
    const stored = getDocument(ledger.db, 'transaction', W.id)?.doc
    expect(stored?.origin).toMatchObject({ source: 'import', importId: impW.id })
    expect(stored).not.toHaveProperty('joinedInto')
  })

  test('refuses the old tombstone when the transfer was deleted since', () => {
    const { ledger, imp2, W, C, Cdated, Wnext } = forwardSetup()
    ok(applyLocal(ledger, [imp2, Cdated, Wnext], NOW + 2))
    ok(applyLocal(ledger, [DOCUMENT_TYPES.transaction.tombstone(C, NOW + 3)], NOW + 3))
    expect(
      applyLocal(
        ledger,
        [DOCUMENT_TYPES.import.tombstone(imp2, NOW + 4), tombstoneOf(W, NOW + 1)],
        NOW + 4,
      ),
    ).toEqual({
      ok: false,
      failure: {
        at: 1,
        code: 'ORIGIN_CHANGED',
        details: { id: W.id },
      },
    })
  })
})

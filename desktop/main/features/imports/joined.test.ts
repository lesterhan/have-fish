// Removing either file's import of a transfer both files hold: balances, holds, undo and redo.

import { randomUUID } from 'node:crypto'
import type { ImportDoc, TransactionDoc } from '@have-fish/core/documents'
import { describe, expect, test } from 'vitest'
import { applyLocal } from '../../ledger/apply'
import { anAccount, aSpendIn, MANUAL, NOW, ok } from '../../ledger/fixtures'
import { aJoinedPair, anImport, importedFrom } from '../../ledger/imports.fixtures'
import { getDocument } from '../../ledger/store'
import { redoLast, undoLast } from '../../undo/steps'
import { checksOn } from '../spends/checks'
import { checkOn, setup } from '../spends/checks.fixtures'
import { editSpend, removeSpend } from '../spends/spends'
import { heldOf } from './held'
import { removeImport } from './removal'

const OWN_HASH = 'a'.repeat(64)
const OTHER_HASH = 'b'.repeat(64)
const SECOND_ID = '00000000-0000-4000-8000-000000000032'

function baseSet() {
  const made = setup()
  const wise = anAccount({ path: 'assets:wise', kind: 'bank' })
  ok(applyLocal(made.ledger, [wise], NOW))
  checkOn(made.ctx, made.chequing.id, '0', '2026-10-17')
  checkOn(made.ctx, made.chequing.id, '0', '2026-10-19')
  checkOn(made.ctx, wise.id, '0', '2026-10-17')
  checkOn(made.ctx, wise.id, '0', '2026-10-19')
  return { ...made, wise }
}

type BaseSet = ReturnType<typeof baseSet>

function joinedSet(fields: Parameters<typeof aJoinedPair>[2], options: { oneFile?: boolean } = {}) {
  const made = baseSet()
  const pair = aJoinedPair(made.wise.id, made.chequing.id, fields)
  if (pair.W.origin.source !== 'import') throw new Error('import-origin')
  const W: TransactionDoc = { ...pair.W, description: pair.W.origin.text }
  const impC = options.oneFile === true ? pair.impC : { ...pair.impC, hash: OWN_HASH }
  ok(applyLocal(made.ledger, [pair.impW, W, impC, pair.C], NOW))
  const storedW = getDocument(made.ledger.db, 'transaction', W.id)?.doc
  if (storedW === undefined) throw new Error('applied W')
  made.clock.at = NOW + 60_000
  return { ...made, impW: pair.impW, W: storedW, impC, C: pair.C }
}

function typedSet() {
  const made = baseSet()
  const W = aSpendIn('CAD', made.wise.id, made.chequing.id, '500.00', {
    date: '2026-10-20',
    postings: [
      { accountId: made.wise.id, amount: '-500.00', currency: 'CAD', date: '2026-10-16' },
      { accountId: made.chequing.id, amount: '500.00', currency: 'CAD', date: '2026-10-19' },
    ],
    origin: MANUAL,
  })
  const impC = anImport({ accountId: made.chequing.id, hash: OWN_HASH })
  const C: TransactionDoc = {
    type: 'transaction',
    id: randomUUID(),
    date: '2026-10-19',
    description: 'GROCER',
    postings: [],
    ruleId: null,
    deletedAt: NOW,
    joinedInto: W.id,
    origin: importedFrom(impC, 31),
  }
  ok(applyLocal(made.ledger, [W, impC, C], NOW))
  const impO = anImport({ accountId: made.wise.id, hash: OTHER_HASH })
  const C2: TransactionDoc = {
    type: 'transaction',
    id: SECOND_ID,
    date: '2026-10-16',
    description: 'GROCER',
    postings: [],
    ruleId: null,
    deletedAt: NOW + 30_000,
    joinedInto: W.id,
    origin: importedFrom(impO, 14),
  }
  ok(applyLocal(made.ledger, [impO, C2], NOW + 30_000))
  const storedW = getDocument(made.ledger.db, 'transaction', W.id)?.doc
  if (storedW === undefined) throw new Error('applied typed W')
  const storedC2 = getDocument(made.ledger.db, 'transaction', C2.id)
  if (storedC2 === null) throw new Error('applied typed C2')
  return { ...made, impC, impO, W: storedW, C, C2: storedC2.doc }
}

function heldOn(made: BaseSet) {
  const checks = checksOn(made.ledger.db, ['2026-10-17', '2026-10-19'])
  const held = (accountId: string, date: string) => {
    const found = checks.find((check) => check.accountId === accountId && check.date === date)
    if (found === undefined) throw new Error('missing check')
    return found.held
  }
  return {
    chequing: [held(made.chequing.id, '2026-10-17'), held(made.chequing.id, '2026-10-19')],
    wise: [held(made.wise.id, '2026-10-17'), held(made.wise.id, '2026-10-19')],
  }
}

function expectJoinedBack(made: ReturnType<typeof joinedSet>) {
  const storedW = getDocument(made.ledger.db, 'transaction', made.W.id)?.doc
  if (storedW === undefined) throw new Error('missing W')
  expect(storedW.deletedAt).toBeNull()
  expect(storedW.postings.find((posting) => posting.accountId === made.chequing.id)).toMatchObject({
    date: '2026-10-19',
  })
  expect(getDocument(made.ledger.db, 'transaction', made.C.id)?.doc).toMatchObject({
    deletedAt: NOW,
    joinedInto: made.W.id,
    postings: [],
  })
  expect(getDocument(made.ledger.db, 'import', made.impW.id)?.doc.deletedAt).toBeNull()
  expect(getDocument(made.ledger.db, 'import', made.impC.id)?.doc.deletedAt).toBeNull()
  expect(heldOn(made)).toEqual({
    chequing: ['1264.56', '1764.56'],
    wise: ['-500.00', '-500.00'],
  })
}

function holds(made: BaseSet, ids: readonly string[]) {
  return heldOf(
    made.ledger.db,
    ids.map((id) => {
      const stored = getDocument(made.ledger.db, 'transaction', id)
      if (stored === null) throw new Error('a held row')
      const doc = stored.doc
      if (doc.origin.source !== 'import') throw new Error('import-origin')
      return {
        row: {
          line: doc.origin.line,
          date: doc.date,
          amount: '500.00',
          description: 'GROCER',
          currency: 'CAD',
        },
        id,
        feeId: null,
      }
    }),
  )
}

function joinSecondHidden(made: ReturnType<typeof joinedSet>, options: { imp?: ImportDoc } = {}) {
  if (options.imp === undefined) {
    if (made.C.origin.source !== 'import') throw new Error('import-origin')
    const origin = { ...made.C.origin, line: 32 }
    const C2: TransactionDoc = { ...made.C, id: SECOND_ID, deletedAt: NOW + 30_000, origin }
    ok(applyLocal(made.ledger, [C2], NOW + 30_000))
  } else {
    const origin = importedFrom(options.imp, 32)
    const C2: TransactionDoc = { ...made.C, id: SECOND_ID, deletedAt: NOW + 30_000, origin }
    ok(applyLocal(made.ledger, [options.imp, C2], NOW + 30_000))
  }
  const stored = getDocument(made.ledger.db, 'transaction', SECOND_ID)
  if (stored === null) throw new Error('applied second row')
  return stored
}

describe('removing an import of a joined transfer', () => {
  test("removing the hidden row's file leaves the transfer whole on its live day", () => {
    const made = joinedSet({ toDay: '2026-10-19' })
    const answer = ok(removeImport(made.ctx, { id: made.impC.id, changed: 0 }))

    expect(answer).toEqual({ ids: [made.impC.id], rows: 0, accounts: [] })
    const storedC = getDocument(made.ledger.db, 'transaction', made.C.id)?.doc
    if (storedC === undefined) throw new Error('missing C')
    expect(storedC).toMatchObject({ deletedAt: NOW + 60_000, postings: [] })
    expect(storedC).not.toHaveProperty('joinedInto')
    expect(getDocument(made.ledger.db, 'import', made.impC.id)?.doc.deletedAt).toBe(NOW + 60_000)
    const storedW = getDocument(made.ledger.db, 'transaction', made.W.id)?.doc
    if (storedW === undefined) throw new Error('missing W')
    expect(storedW.deletedAt).toBeNull()
    for (const posting of storedW.postings) expect(posting).not.toHaveProperty('date')
  })

  test("removing the hidden row's file leaves both accounts whole between the two days", () => {
    const made = joinedSet({ toDay: '2026-10-19' })
    ok(removeImport(made.ctx, { id: made.impC.id, changed: 0 }))

    expect(heldOn(made)).toEqual({
      chequing: ['1764.56', '1764.56'],
      wise: ['-500.00', '-500.00'],
    })
  })

  test("removing the hidden row's file lets that row come back while the transfer stays live", () => {
    const made = joinedSet({ toDay: '2026-10-19' })
    ok(removeImport(made.ctx, { id: made.impC.id, changed: 0 }))

    const held = holds(made, [made.C.id, made.W.id])
    expect(held.takenOut.has(made.C.id)).toBe(true)
    expect(held.known.has(made.C.id)).toBe(false)
    expect(held.known.has(made.W.id)).toBe(true)
    expect(held.live.has(made.W.id)).toBe(true)
  })

  test("undoing the hidden row's file removal puts the join back on both days", () => {
    const made = joinedSet({ toDay: '2026-10-19' })
    ok(removeImport(made.ctx, { id: made.impC.id, changed: 0 }))
    made.clock.at = NOW + 120_000
    ok(undoLast(made.ctx))

    expectJoinedBack(made)
  })

  test("redoing the hidden row's file removal takes the day off again", () => {
    const made = joinedSet({ toDay: '2026-10-19' })
    ok(removeImport(made.ctx, { id: made.impC.id, changed: 0 }))
    made.clock.at = NOW + 120_000
    ok(undoLast(made.ctx))
    made.clock.at = NOW + 180_000
    ok(redoLast(made.ctx))

    const storedC = getDocument(made.ledger.db, 'transaction', made.C.id)?.doc
    if (storedC === undefined) throw new Error('missing C')
    expect(storedC).toMatchObject({ deletedAt: NOW + 60_000, postings: [] })
    expect(storedC).not.toHaveProperty('joinedInto')
    expect(getDocument(made.ledger.db, 'import', made.impC.id)?.doc.deletedAt).toBe(NOW + 60_000)
    const storedW = getDocument(made.ledger.db, 'transaction', made.W.id)?.doc
    expect(storedW?.deletedAt).toBeNull()
    for (const posting of storedW?.postings ?? []) expect(posting).not.toHaveProperty('date')
    expect(heldOn(made)).toEqual({
      chequing: ['1764.56', '1764.56'],
      wise: ['-500.00', '-500.00'],
    })
  })

  test("removing the live row's file brings the hidden row back as the transfer", () => {
    const made = joinedSet({ toDay: '2026-10-19' })
    const answer = ok(removeImport(made.ctx, { id: made.impW.id, changed: 0 }))

    expect(answer).toEqual({
      ids: [made.impW.id],
      rows: 1,
      accounts: ['wise', 'chequing'],
    })
    const storedW = getDocument(made.ledger.db, 'transaction', made.W.id)?.doc
    expect(storedW).toMatchObject({ deletedAt: NOW + 60_000, postings: [] })
    const storedC = getDocument(made.ledger.db, 'transaction', made.C.id)?.doc
    if (storedC === undefined) throw new Error('missing C')
    expect(storedC).toStrictEqual({
      type: 'transaction',
      id: made.C.id,
      date: '2026-10-19',
      description: 'GROCER',
      postings: [
        { accountId: made.wise.id, amount: '-500.00', currency: 'CAD' },
        { accountId: made.chequing.id, amount: '500.00', currency: 'CAD' },
      ],
      ruleId: null,
      deletedAt: null,
      origin: made.C.origin,
    })
    expect(storedC).not.toHaveProperty('joinedInto')
    for (const posting of storedC.postings) expect(posting).not.toHaveProperty('date')
  })

  test("removing the live row's file moves the whole transfer to the hidden row's day", () => {
    const made = joinedSet({ toDay: '2026-10-19' })
    ok(removeImport(made.ctx, { id: made.impW.id, changed: 0 }))

    expect(heldOn(made)).toEqual({
      chequing: ['1264.56', '1764.56'],
      wise: ['0.00', '-500.00'],
    })
  })

  test("removing the live row's file takes that row out and leaves the brought-back row live", () => {
    const made = joinedSet({ toDay: '2026-10-19' })
    ok(removeImport(made.ctx, { id: made.impW.id, changed: 0 }))

    const held = holds(made, [made.W.id, made.C.id])
    expect(held.takenOut.has(made.W.id)).toBe(true)
    expect(held.known.has(made.W.id)).toBe(false)
    expect(held.known.has(made.C.id)).toBe(true)
    expect(held.live.has(made.C.id)).toBe(true)
  })

  test("undoing the live row's file removal puts the join back", () => {
    const made = joinedSet({ toDay: '2026-10-19' })
    ok(removeImport(made.ctx, { id: made.impW.id, changed: 0 }))
    made.clock.at = NOW + 120_000
    ok(undoLast(made.ctx))

    expectJoinedBack(made)
  })

  test("redoing the live row's file removal deletes the live transfer and brings the hidden row back again", () => {
    const made = joinedSet({ toDay: '2026-10-19' })
    ok(removeImport(made.ctx, { id: made.impW.id, changed: 0 }))
    made.clock.at = NOW + 120_000
    ok(undoLast(made.ctx))
    made.clock.at = NOW + 180_000
    ok(redoLast(made.ctx))

    const storedW = getDocument(made.ledger.db, 'transaction', made.W.id)?.doc
    expect(storedW).toMatchObject({ deletedAt: NOW + 60_000, postings: [] })
    const storedC = getDocument(made.ledger.db, 'transaction', made.C.id)?.doc
    if (storedC === undefined) throw new Error('missing C')
    expect(storedC).toStrictEqual({
      type: 'transaction',
      id: made.C.id,
      date: '2026-10-19',
      description: 'GROCER',
      postings: [
        { accountId: made.wise.id, amount: '-500.00', currency: 'CAD' },
        { accountId: made.chequing.id, amount: '500.00', currency: 'CAD' },
      ],
      ruleId: null,
      deletedAt: null,
      origin: made.C.origin,
    })
    for (const posting of storedC.postings) expect(posting).not.toHaveProperty('date')
    expect(getDocument(made.ledger.db, 'import', made.impW.id)?.doc.deletedAt).toBe(NOW + 60_000)
    expect(heldOn(made)).toEqual({
      chequing: ['1264.56', '1764.56'],
      wise: ['0.00', '-500.00'],
    })
  })

  test('the removal and its redo write no joined row, and its undo writes one only beside a live transfer', () => {
    const hidden = joinedSet({ toDay: '2026-10-19' })
    ok(removeImport(hidden.ctx, { id: hidden.impC.id, changed: 0 }))
    const live = joinedSet({ toDay: '2026-10-19' })
    ok(removeImport(live.ctx, { id: live.impW.id, changed: 0 }))

    for (const made of [hidden, live]) {
      const step = made.ctx.history.nextUndo()
      if (step === undefined) throw new Error('missing step')
      for (const change of step.changes) {
        expect(change.after.doc).not.toHaveProperty('joinedInto')
      }
      const cChange = step.changes.find((change) => change.id === made.C.id)
      const wChange = step.changes.find((change) => change.id === made.W.id)
      expect(cChange?.before.doc).toMatchObject({ joinedInto: made.W.id })
      expect(wChange?.before.doc).toMatchObject({ deletedAt: null })
    }
  })

  test('removing both files hidden row first empties both accounts and lets both rows come back', () => {
    const made = joinedSet({ toDay: '2026-10-19' })
    ok(removeImport(made.ctx, { id: made.impC.id, changed: 0 }))
    made.clock.at = NOW + 120_000
    ok(removeImport(made.ctx, { id: made.impW.id, changed: 0 }))

    expect(heldOn(made)).toEqual({
      chequing: ['1264.56', '1264.56'],
      wise: ['0.00', '0.00'],
    })
    const held = holds(made, [made.W.id, made.C.id])
    expect(held.takenOut.has(made.W.id)).toBe(true)
    expect(held.takenOut.has(made.C.id)).toBe(true)
  })

  test('removing both files live row first empties both accounts and lets both rows come back', () => {
    const made = joinedSet({ toDay: '2026-10-19' })
    ok(removeImport(made.ctx, { id: made.impW.id, changed: 0 }))
    made.clock.at = NOW + 120_000
    ok(removeImport(made.ctx, { id: made.impC.id, changed: 0 }))

    const storedC = getDocument(made.ledger.db, 'transaction', made.C.id)?.doc
    expect(storedC).toMatchObject({ deletedAt: NOW + 120_000 })
    expect(storedC?.origin).toEqual(made.C.origin)
    expect(getDocument(made.ledger.db, 'import', made.impC.id)?.doc.deletedAt).toBe(NOW + 120_000)
    expect(heldOn(made)).toEqual({
      chequing: ['1264.56', '1264.56'],
      wise: ['0.00', '0.00'],
    })
    const held = holds(made, [made.W.id, made.C.id])
    expect(held.takenOut.has(made.W.id)).toBe(true)
    expect(held.takenOut.has(made.C.id)).toBe(true)
  })

  test('undoing both removals after the hidden row first restores the joined transfer', () => {
    const made = joinedSet({ toDay: '2026-10-19' })
    ok(removeImport(made.ctx, { id: made.impC.id, changed: 0 }))
    made.clock.at = NOW + 120_000
    ok(removeImport(made.ctx, { id: made.impW.id, changed: 0 }))
    made.clock.at = NOW + 180_000
    ok(undoLast(made.ctx))
    made.clock.at = NOW + 240_000
    ok(undoLast(made.ctx))

    expectJoinedBack(made)
  })

  test('undoing both removals after the live row first restores the joined transfer', () => {
    const made = joinedSet({ toDay: '2026-10-19' })
    ok(removeImport(made.ctx, { id: made.impW.id, changed: 0 }))
    made.clock.at = NOW + 120_000
    ok(removeImport(made.ctx, { id: made.impC.id, changed: 0 }))
    made.clock.at = NOW + 180_000
    ok(undoLast(made.ctx))
    made.clock.at = NOW + 240_000
    ok(undoLast(made.ctx))

    expectJoinedBack(made)
  })

  test("removing the hidden row of the mirrored pair takes the date off the live row's posting", () => {
    const made = joinedSet({ date: '2026-10-19', fromDay: '2026-10-16' })
    ok(removeImport(made.ctx, { id: made.impC.id, changed: 0 }))

    const storedW = getDocument(made.ledger.db, 'transaction', made.W.id)?.doc
    const wisePosting = storedW?.postings.find((posting) => posting.accountId === made.wise.id)
    expect(wisePosting).toMatchObject({ amount: '-500.00' })
    expect(wisePosting).not.toHaveProperty('date')
    expect(heldOn(made)).toEqual({
      chequing: ['1264.56', '1764.56'],
      wise: ['0.00', '-500.00'],
    })
  })

  test('removing the live row of the mirrored pair brings the hidden row back on its own day', () => {
    const made = joinedSet({ date: '2026-10-19', fromDay: '2026-10-16' })
    ok(removeImport(made.ctx, { id: made.impW.id, changed: 0 }))

    const storedC = getDocument(made.ledger.db, 'transaction', made.C.id)?.doc
    expect(storedC).toMatchObject({ date: '2026-10-16', deletedAt: null })
    expect(storedC?.postings).toEqual([
      { accountId: made.wise.id, amount: '-500.00', currency: 'CAD' },
      { accountId: made.chequing.id, amount: '500.00', currency: 'CAD' },
    ])
    for (const posting of storedC?.postings ?? []) expect(posting).not.toHaveProperty('date')
    const storedW = getDocument(made.ledger.db, 'transaction', made.W.id)?.doc
    expect(storedW?.deletedAt).toBe(NOW + 60_000)
    expect(storedW?.postings).toEqual([])
    expect(heldOn(made)).toEqual({
      chequing: ['1764.56', '1764.56'],
      wise: ['-500.00', '-500.00'],
    })
  })

  test('removing a file when the pair was joined on one day leaves the live row untouched', () => {
    const made = joinedSet({ toDay: '2026-10-16' })
    const before = getDocument(made.ledger.db, 'transaction', made.W.id)
    if (before === null) throw new Error('missing W')
    for (const posting of before.doc.postings) expect(posting).not.toHaveProperty('date')
    ok(removeImport(made.ctx, { id: made.impC.id, changed: 0 }))

    const after = getDocument(made.ledger.db, 'transaction', made.W.id)
    expect(after).toEqual(before)
    const step = made.ctx.history.nextUndo()
    expect(step?.changes.find((change) => change.id === made.W.id)).toBeUndefined()
  })

  test('removing one file that wrote both rows deletes both rows and leaves neither live', () => {
    const made = joinedSet({ toDay: '2026-10-19' }, { oneFile: true })
    const answer = ok(removeImport(made.ctx, { id: made.impW.id, changed: 0 }))

    expect(answer.ids).toHaveLength(2)
    expect(answer.ids).toEqual(expect.arrayContaining([made.impW.id, made.impC.id]))
    const storedW = getDocument(made.ledger.db, 'transaction', made.W.id)?.doc
    expect(storedW).toMatchObject({ deletedAt: NOW + 60_000, postings: [] })
    const storedC = getDocument(made.ledger.db, 'transaction', made.C.id)?.doc
    if (storedC === undefined) throw new Error('missing C')
    expect(storedC).toMatchObject({ deletedAt: NOW + 60_000, postings: [] })
    expect(storedC).not.toHaveProperty('joinedInto')
    const held = holds(made, [made.W.id, made.C.id])
    expect(held.takenOut.has(made.W.id)).toBe(true)
    expect(held.takenOut.has(made.C.id)).toBe(true)
    expect(heldOn(made)).toEqual({
      chequing: ['1264.56', '1264.56'],
      wise: ['0.00', '0.00'],
    })
    const step = made.ctx.history.nextUndo()
    if (step === undefined) throw new Error('missing step')
    const ids = step.changes.map((change) => change.id)
    expect(new Set(ids).size).toBe(ids.length)
    const cChanges = step.changes.filter((change) => change.id === made.C.id)
    expect(cChanges).toHaveLength(1)
    expect(cChanges[0]?.after.doc).toMatchObject({
      deletedAt: NOW + 60_000,
      postings: [],
    })
    expect(cChanges[0]?.after.doc).not.toHaveProperty('joinedInto')
  })

  test('removing either file after the transfer was deleted by hand leaves the hidden row as it was', () => {
    const made = joinedSet({ toDay: '2026-10-19' })
    const appliedC = getDocument(made.ledger.db, 'transaction', made.C.id)
    if (appliedC === null) throw new Error('missing C')
    made.clock.at = NOW + 30_000
    ok(removeSpend(made.ctx, { id: made.W.id }))
    made.clock.at = NOW + 60_000
    ok(removeImport(made.ctx, { id: made.impW.id, changed: 0 }))
    made.clock.at = NOW + 90_000
    ok(removeImport(made.ctx, { id: made.impC.id, changed: 0 }))

    expect(getDocument(made.ledger.db, 'transaction', made.C.id)).toEqual(appliedC)
    expect(appliedC.doc.joinedInto).toBe(made.W.id)
    const held = holds(made, [made.W.id, made.C.id])
    expect(held.known.has(made.W.id)).toBe(true)
    expect(held.known.has(made.C.id)).toBe(true)
    expect(held.takenOut.has(made.W.id)).toBe(false)
    expect(held.takenOut.has(made.C.id)).toBe(false)
    expect(heldOn(made)).toEqual({
      chequing: ['1264.56', '1264.56'],
      wise: ['0.00', '0.00'],
    })
  })

  test("removing a renamed live row asks first and brings the hidden row back with its bank's words", () => {
    const made = joinedSet({ toDay: '2026-10-19' })
    made.clock.at = NOW + 30_000
    ok(editSpend(made.ctx, { id: made.W.id, amount: '500.00', description: 'Rent move' }))
    made.clock.at = NOW + 60_000

    expect(removeImport(made.ctx, { id: made.impW.id, changed: 0 })).toMatchObject({
      ok: false,
      failure: { code: 'IMPORT_ROWS_CHANGED', details: { changed: 1 } },
    })
    ok(removeImport(made.ctx, { id: made.impW.id, changed: 1 }))
    expect(getDocument(made.ledger.db, 'transaction', made.C.id)?.doc).toMatchObject({
      deletedAt: null,
      description: 'GROCER',
    })
    made.clock.at = NOW + 120_000
    ok(undoLast(made.ctx))
    const storedW = getDocument(made.ledger.db, 'transaction', made.W.id)?.doc
    expect(storedW).toMatchObject({ deletedAt: null, description: 'Rent move' })
    expect(
      storedW?.postings.find((posting) => posting.accountId === made.chequing.id),
    ).toMatchObject({ date: '2026-10-19' })
    expect(getDocument(made.ledger.db, 'transaction', made.C.id)?.doc).toMatchObject({
      joinedInto: made.W.id,
    })
  })

  test("removing the live row's file after a hand delete of the brought-back row undoes in two steps", () => {
    const made = joinedSet({ toDay: '2026-10-19' })
    ok(removeImport(made.ctx, { id: made.impW.id, changed: 0 }))
    const broughtBack = getDocument(made.ledger.db, 'transaction', made.C.id)?.doc
    made.clock.at = NOW + 90_000
    ok(removeSpend(made.ctx, { id: made.C.id }))

    expect(heldOn(made)).toEqual({
      chequing: ['1264.56', '1264.56'],
      wise: ['0.00', '0.00'],
    })
    made.clock.at = NOW + 120_000
    ok(undoLast(made.ctx))
    expect(getDocument(made.ledger.db, 'transaction', made.C.id)?.doc).toEqual(broughtBack)
    expect(heldOn(made)).toEqual({
      chequing: ['1264.56', '1764.56'],
      wise: ['0.00', '-500.00'],
    })
    made.clock.at = NOW + 180_000
    ok(undoLast(made.ctx))
    expectJoinedBack(made)
  })

  test("removing the live row's file brings the hidden row back with an edited amount", () => {
    const made = joinedSet({ toDay: '2026-10-19' })
    made.clock.at = NOW + 30_000
    ok(editSpend(made.ctx, { id: made.W.id, amount: '600.00', description: 'GROCER' }))
    made.clock.at = NOW + 60_000
    ok(removeImport(made.ctx, { id: made.impW.id, changed: 0 }))

    const storedC = getDocument(made.ledger.db, 'transaction', made.C.id)?.doc
    expect(storedC?.postings).toEqual([
      { accountId: made.wise.id, amount: '-600.00', currency: 'CAD' },
      { accountId: made.chequing.id, amount: '600.00', currency: 'CAD' },
    ])
    for (const posting of storedC?.postings ?? []) expect(posting).not.toHaveProperty('date')
    expect(heldOn(made)).toEqual({
      chequing: ['1264.56', '1864.56'],
      wise: ['0.00', '-600.00'],
    })
  })

  test("removing the live row's file brings the hidden row back on an edited account", () => {
    const made = joinedSet({ toDay: '2026-10-19' })
    made.clock.at = NOW + 30_000
    ok(
      editSpend(made.ctx, {
        id: made.W.id,
        amount: '500.00',
        description: 'GROCER',
        to: { account: made.visa.id },
      }),
    )
    const editedW = getDocument(made.ledger.db, 'transaction', made.W.id)?.doc
    expect(editedW?.postings.find((posting) => posting.accountId === made.visa.id)).toMatchObject({
      date: '2026-10-19',
    })
    made.clock.at = NOW + 60_000
    ok(removeImport(made.ctx, { id: made.impW.id, changed: 0 }))

    const storedC = getDocument(made.ledger.db, 'transaction', made.C.id)?.doc
    expect(storedC?.postings).toEqual([
      { accountId: made.wise.id, amount: '-500.00', currency: 'CAD' },
      { accountId: made.visa.id, amount: '500.00', currency: 'CAD' },
    ])
    for (const posting of storedC?.postings ?? []) expect(posting).not.toHaveProperty('date')
    expect(heldOn(made)).toEqual({
      chequing: ['1264.56', '1264.56'],
      wise: ['0.00', '-500.00'],
    })
  })

  test("removing the live row's file brings back only the first joined row when two name it", () => {
    const made = joinedSet({ toDay: '2026-10-19' })
    const appliedC2 = joinSecondHidden(made)
    made.clock.at = NOW + 60_000
    const answer = ok(removeImport(made.ctx, { id: made.impW.id, changed: 0 }))

    expect(answer.rows).toBe(1)
    const storedC = getDocument(made.ledger.db, 'transaction', made.C.id)?.doc
    if (storedC === undefined) throw new Error('missing C')
    expect(storedC).toStrictEqual({
      type: 'transaction',
      id: made.C.id,
      date: '2026-10-19',
      description: 'GROCER',
      postings: [
        { accountId: made.wise.id, amount: '-500.00', currency: 'CAD' },
        { accountId: made.chequing.id, amount: '500.00', currency: 'CAD' },
      ],
      ruleId: null,
      deletedAt: null,
      origin: made.C.origin,
    })
    expect(getDocument(made.ledger.db, 'transaction', appliedC2.doc.id)).toEqual(appliedC2)
    expect(appliedC2.doc.joinedInto).toBe(made.W.id)
    expect(heldOn(made)).toEqual({
      chequing: ['1264.56', '1764.56'],
      wise: ['0.00', '-500.00'],
    })
    const held = holds(made, [appliedC2.doc.id])
    expect(held.known.has(appliedC2.doc.id)).toBe(true)
    expect(held.takenOut.has(appliedC2.doc.id)).toBe(false)
  })

  test('undoing the removal that left the second hidden row puts the transfer and first join back', () => {
    const made = joinedSet({ toDay: '2026-10-19' })
    const appliedC2 = joinSecondHidden(made)
    made.clock.at = NOW + 60_000
    ok(removeImport(made.ctx, { id: made.impW.id, changed: 0 }))
    made.clock.at = NOW + 120_000
    ok(undoLast(made.ctx))

    expectJoinedBack(made)
    expect(getDocument(made.ledger.db, 'transaction', appliedC2.doc.id)).toEqual(appliedC2)
  })

  test("undoing the live row's file removal after an account edit is refused and the removal stands", () => {
    const made = joinedSet({ toDay: '2026-10-19' })
    made.clock.at = NOW + 30_000
    ok(
      editSpend(made.ctx, {
        id: made.W.id,
        amount: '500.00',
        description: 'GROCER',
        to: { account: made.visa.id },
      }),
    )
    made.clock.at = NOW + 60_000
    ok(removeImport(made.ctx, { id: made.impW.id, changed: 0 }))
    const storedWBefore = getDocument(made.ledger.db, 'transaction', made.W.id)
    const storedCBefore = getDocument(made.ledger.db, 'transaction', made.C.id)
    const impWBefore = getDocument(made.ledger.db, 'import', made.impW.id)
    if (storedWBefore === null || storedCBefore === null || impWBefore === null) {
      throw new Error('missing removal documents')
    }
    made.clock.at = NOW + 120_000

    expect(undoLast(made.ctx)).toMatchObject({
      ok: false,
      failure: { code: 'JOINED_NOT_TRANSFER', details: { id: made.W.id } },
    })
    expect(getDocument(made.ledger.db, 'transaction', made.W.id)).toEqual(storedWBefore)
    expect(getDocument(made.ledger.db, 'transaction', made.C.id)).toEqual(storedCBefore)
    expect(getDocument(made.ledger.db, 'import', made.impW.id)).toEqual(impWBefore)
    expect(storedWBefore.doc).toMatchObject({ deletedAt: NOW + 60_000, postings: [] })
    expect(storedCBefore.doc).toMatchObject({ deletedAt: null, date: '2026-10-19' })
    expect(storedCBefore.doc.postings).toEqual([
      { accountId: made.wise.id, amount: '-500.00', currency: 'CAD' },
      { accountId: made.visa.id, amount: '500.00', currency: 'CAD' },
    ])
    expect(heldOn(made)).toEqual({
      chequing: ['1264.56', '1264.56'],
      wise: ['0.00', '-500.00'],
    })
    expect(made.ctx.history.nextUndo()?.name).toMatchObject({ action: 'edit' })
  })

  test("removing the hidden row's file after an account edit takes the day off the edited account", () => {
    const made = joinedSet({ toDay: '2026-10-19' })
    checkOn(made.ctx, made.visa.id, '0', '2026-10-17')
    checkOn(made.ctx, made.visa.id, '0', '2026-10-19')
    made.clock.at = NOW + 30_000
    ok(
      editSpend(made.ctx, {
        id: made.W.id,
        amount: '500.00',
        description: 'GROCER',
        to: { account: made.visa.id },
      }),
    )
    made.clock.at = NOW + 60_000
    ok(removeImport(made.ctx, { id: made.impC.id, changed: 0 }))

    const storedC = getDocument(made.ledger.db, 'transaction', made.C.id)?.doc
    if (storedC === undefined) throw new Error('missing C')
    expect(storedC).toMatchObject({ deletedAt: NOW + 60_000, postings: [] })
    expect(storedC).not.toHaveProperty('joinedInto')
    const storedW = getDocument(made.ledger.db, 'transaction', made.W.id)?.doc
    if (storedW === undefined) throw new Error('missing W')
    expect(storedW.deletedAt).toBeNull()
    for (const posting of storedW.postings) expect(posting).not.toHaveProperty('date')
    const visaChecks = checksOn(made.ledger.db, ['2026-10-17', '2026-10-19'])
    for (const date of ['2026-10-17', '2026-10-19']) {
      const check = visaChecks.find((c) => c.accountId === made.visa.id && c.date === date)
      expect(check?.held).toBe('500.00')
    }
    expect(heldOn(made)).toEqual({
      chequing: ['1264.56', '1264.56'],
      wise: ['-500.00', '-500.00'],
    })
    const held = holds(made, [made.C.id])
    expect(held.takenOut.has(made.C.id)).toBe(true)
    expect(held.known.has(made.C.id)).toBe(false)
    const storedWBefore = getDocument(made.ledger.db, 'transaction', made.W.id)
    const storedCBefore = getDocument(made.ledger.db, 'transaction', made.C.id)
    const impCBefore = getDocument(made.ledger.db, 'import', made.impC.id)
    made.clock.at = NOW + 120_000

    expect(undoLast(made.ctx)).toMatchObject({
      ok: false,
      failure: { code: 'JOINED_NOT_TRANSFER', details: { id: made.W.id } },
    })
    expect(getDocument(made.ledger.db, 'transaction', made.W.id)).toEqual(storedWBefore)
    expect(getDocument(made.ledger.db, 'transaction', made.C.id)).toEqual(storedCBefore)
    expect(getDocument(made.ledger.db, 'import', made.impC.id)).toEqual(impCBefore)
  })

  test("removing the hidden row's file takes out the second hidden row left by the removed transfer", () => {
    const made = joinedSet({ toDay: '2026-10-19' })
    const appliedC2 = joinSecondHidden(made)
    made.clock.at = NOW + 60_000
    ok(removeImport(made.ctx, { id: made.impW.id, changed: 0 }))
    made.clock.at = NOW + 120_000
    ok(removeImport(made.ctx, { id: made.impC.id, changed: 0 }))

    const storedC = getDocument(made.ledger.db, 'transaction', made.C.id)?.doc
    if (storedC === undefined) throw new Error('missing C')
    expect(storedC).toMatchObject({ deletedAt: NOW + 120_000, postings: [] })
    expect(storedC).not.toHaveProperty('joinedInto')
    const storedC2 = getDocument(made.ledger.db, 'transaction', appliedC2.doc.id)?.doc
    if (storedC2 === undefined) throw new Error('missing C2')
    expect(storedC2).toMatchObject({ deletedAt: NOW + 120_000, postings: [] })
    expect(storedC2).not.toHaveProperty('joinedInto')
    const held = holds(made, [made.C.id, appliedC2.doc.id])
    expect(held.takenOut.has(made.C.id)).toBe(true)
    expect(held.takenOut.has(appliedC2.doc.id)).toBe(true)
    expect(held.known.has(made.C.id)).toBe(false)
    expect(held.known.has(appliedC2.doc.id)).toBe(false)
    expect(heldOn(made)).toEqual({
      chequing: ['1264.56', '1264.56'],
      wise: ['0.00', '0.00'],
    })
  })

  test('undoing that removal puts the first join back and leaves the second hidden row as it was', () => {
    const made = joinedSet({ toDay: '2026-10-19' })
    const appliedC2 = joinSecondHidden(made)
    made.clock.at = NOW + 60_000
    ok(removeImport(made.ctx, { id: made.impW.id, changed: 0 }))
    made.clock.at = NOW + 120_000
    ok(removeImport(made.ctx, { id: made.impC.id, changed: 0 }))
    made.clock.at = NOW + 180_000
    ok(undoLast(made.ctx))

    const storedC = getDocument(made.ledger.db, 'transaction', made.C.id)?.doc
    if (storedC === undefined) throw new Error('missing C')
    expect(storedC).toStrictEqual({
      type: 'transaction',
      id: made.C.id,
      date: '2026-10-19',
      description: 'GROCER',
      postings: [
        { accountId: made.wise.id, amount: '-500.00', currency: 'CAD' },
        { accountId: made.chequing.id, amount: '500.00', currency: 'CAD' },
      ],
      ruleId: null,
      deletedAt: null,
      origin: made.C.origin,
    })
    const storedC2 = getDocument(made.ledger.db, 'transaction', appliedC2.doc.id)?.doc
    expect(storedC2).toMatchObject({
      deletedAt: NOW + 30_000,
      joinedInto: made.W.id,
      postings: [],
    })
    const storedW = getDocument(made.ledger.db, 'transaction', made.W.id)?.doc
    expect(storedW).toMatchObject({ deletedAt: NOW + 60_000, postings: [] })
    expect(heldOn(made)).toEqual({
      chequing: ['1264.56', '1764.56'],
      wise: ['0.00', '-500.00'],
    })
  })

  test("removing one hidden row's file keeps the day another live file still gives the transfer", () => {
    const made = joinedSet({ toDay: '2026-10-19' })
    const impO = anImport({ accountId: made.chequing.id, hash: OTHER_HASH })
    const appliedC2 = joinSecondHidden(made, { imp: impO })
    const appliedW = getDocument(made.ledger.db, 'transaction', made.W.id)
    const appliedC = getDocument(made.ledger.db, 'transaction', made.C.id)
    if (appliedW === null || appliedC === null) throw new Error('missing pair')
    made.clock.at = NOW + 60_000
    ok(removeImport(made.ctx, { id: impO.id, changed: 0 }))

    const storedC2 = getDocument(made.ledger.db, 'transaction', appliedC2.doc.id)?.doc
    if (storedC2 === undefined) throw new Error('missing C2')
    expect(storedC2).toMatchObject({ deletedAt: NOW + 60_000, postings: [] })
    expect(storedC2).not.toHaveProperty('joinedInto')
    expect(getDocument(made.ledger.db, 'transaction', made.W.id)).toEqual(appliedW)
    expect(
      appliedW.doc.postings.find((posting) => posting.accountId === made.chequing.id),
    ).toMatchObject({ date: '2026-10-19' })
    expect(getDocument(made.ledger.db, 'transaction', made.C.id)).toEqual(appliedC)
    expect(heldOn(made)).toEqual({
      chequing: ['1264.56', '1764.56'],
      wise: ['-500.00', '-500.00'],
    })

    const own = joinedSet({ toDay: '2026-10-19' })
    const ownImpO = anImport({ accountId: own.chequing.id, hash: OTHER_HASH })
    joinSecondHidden(own, { imp: ownImpO })
    const ownW = getDocument(own.ledger.db, 'transaction', own.W.id)
    if (ownW === null) throw new Error('missing own W')
    own.clock.at = NOW + 60_000
    ok(removeImport(own.ctx, { id: own.impC.id, changed: 0 }))
    const ownC = getDocument(own.ledger.db, 'transaction', own.C.id)?.doc
    if (ownC === undefined) throw new Error('missing own C')
    expect(ownC).toMatchObject({ deletedAt: NOW + 60_000, postings: [] })
    expect(ownC).not.toHaveProperty('joinedInto')
    expect(getDocument(own.ledger.db, 'transaction', own.W.id)).toEqual(ownW)
    expect(heldOn(own)).toEqual({
      chequing: ['1264.56', '1764.56'],
      wise: ['-500.00', '-500.00'],
    })
  })

  test('undoing that removal and then removing the other hidden file keeps the day the restored file gives', () => {
    const made = joinedSet({ toDay: '2026-10-19' })
    const impO = anImport({ accountId: made.chequing.id, hash: OTHER_HASH })
    const appliedC2 = joinSecondHidden(made, { imp: impO })
    const appliedW = getDocument(made.ledger.db, 'transaction', made.W.id)
    if (appliedW === null) throw new Error('missing W')
    made.clock.at = NOW + 60_000
    ok(removeImport(made.ctx, { id: impO.id, changed: 0 }))
    made.clock.at = NOW + 120_000
    ok(undoLast(made.ctx))

    const restoredC2 = getDocument(made.ledger.db, 'transaction', appliedC2.doc.id)?.doc
    if (restoredC2 === undefined) throw new Error('missing C2')
    expect(restoredC2).toMatchObject({ deletedAt: NOW + 30_000, joinedInto: made.W.id })
    expect(getDocument(made.ledger.db, 'import', impO.id)?.doc.deletedAt).toBeNull()
    expect(getDocument(made.ledger.db, 'transaction', made.W.id)).toEqual(appliedW)
    made.clock.at = NOW + 180_000
    ok(removeImport(made.ctx, { id: made.impC.id, changed: 0 }))

    const storedC = getDocument(made.ledger.db, 'transaction', made.C.id)?.doc
    if (storedC === undefined) throw new Error('missing C')
    expect(storedC).toMatchObject({ deletedAt: NOW + 180_000, postings: [] })
    expect(storedC).not.toHaveProperty('joinedInto')
    const storedC2 = getDocument(made.ledger.db, 'transaction', appliedC2.doc.id)?.doc
    expect(storedC2).toMatchObject({
      deletedAt: NOW + 30_000,
      joinedInto: made.W.id,
      postings: [],
    })
    expect(getDocument(made.ledger.db, 'transaction', made.W.id)).toEqual(appliedW)
    expect(
      appliedW.doc.postings.find((posting) => posting.accountId === made.chequing.id),
    ).toMatchObject({ date: '2026-10-19' })
    expect(heldOn(made)).toEqual({
      chequing: ['1264.56', '1764.56'],
      wise: ['-500.00', '-500.00'],
    })
  })

  test("removing one hidden row's file of a typed transfer keeps the other bank's day", () => {
    const made = typedSet()
    expect(heldOn(made)).toEqual({
      chequing: ['1264.56', '1764.56'],
      wise: ['-500.00', '-500.00'],
    })
    const appliedC2 = getDocument(made.ledger.db, 'transaction', made.C2.id)
    if (appliedC2 === null) throw new Error('missing C2')
    made.clock.at = NOW + 60_000
    const answer = ok(removeImport(made.ctx, { id: made.impC.id, changed: 0 }))

    expect(answer).toEqual({ ids: [made.impC.id], rows: 0, accounts: [] })
    const storedC = getDocument(made.ledger.db, 'transaction', made.C.id)?.doc
    if (storedC === undefined) throw new Error('missing C')
    expect(storedC).toMatchObject({ deletedAt: NOW + 60_000, postings: [] })
    expect(storedC).not.toHaveProperty('joinedInto')
    expect(getDocument(made.ledger.db, 'transaction', made.C2.id)).toEqual(appliedC2)
    const storedW = getDocument(made.ledger.db, 'transaction', made.W.id)?.doc
    if (storedW === undefined) throw new Error('missing W')
    expect(storedW.deletedAt).toBeNull()
    const wisePosting = storedW.postings.find((posting) => posting.accountId === made.wise.id)
    const chequingPosting = storedW.postings.find(
      (posting) => posting.accountId === made.chequing.id,
    )
    expect(wisePosting).toMatchObject({ date: '2026-10-16' })
    expect(chequingPosting).toBeDefined()
    expect(chequingPosting).not.toHaveProperty('date')
    expect(heldOn(made)).toEqual({
      chequing: ['1264.56', '1264.56'],
      wise: ['-500.00', '-500.00'],
    })
  })

  test("removing the other hidden row's file of a typed transfer leaves it whole on the typed day", () => {
    const made = typedSet()
    made.clock.at = NOW + 60_000
    ok(removeImport(made.ctx, { id: made.impC.id, changed: 0 }))
    made.clock.at = NOW + 120_000
    ok(removeImport(made.ctx, { id: made.impO.id, changed: 0 }))

    const storedC2 = getDocument(made.ledger.db, 'transaction', made.C2.id)?.doc
    if (storedC2 === undefined) throw new Error('missing C2')
    expect(storedC2).toMatchObject({ deletedAt: NOW + 120_000, postings: [] })
    expect(storedC2).not.toHaveProperty('joinedInto')
    const storedW = getDocument(made.ledger.db, 'transaction', made.W.id)?.doc
    if (storedW === undefined) throw new Error('missing W')
    expect(storedW.deletedAt).toBeNull()
    for (const posting of storedW.postings) expect(posting).not.toHaveProperty('date')
    expect(heldOn(made)).toEqual({
      chequing: ['1264.56', '1264.56'],
      wise: ['0.00', '0.00'],
    })
    const held = holds(made, [made.C.id, made.C2.id])
    expect(held.takenOut.has(made.C.id)).toBe(true)
    expect(held.takenOut.has(made.C2.id)).toBe(true)
    expect(held.known.has(made.C.id)).toBe(false)
    expect(held.known.has(made.C2.id)).toBe(false)
    made.clock.at = NOW + 180_000
    ok(undoLast(made.ctx))

    const restoredC2 = getDocument(made.ledger.db, 'transaction', made.C2.id)?.doc
    expect(restoredC2).toMatchObject({ deletedAt: NOW + 30_000, joinedInto: made.W.id })
    const restoredW = getDocument(made.ledger.db, 'transaction', made.W.id)?.doc
    expect(restoredW?.postings.find((posting) => posting.accountId === made.wise.id)).toMatchObject(
      { date: '2026-10-16' },
    )
    expect(heldOn(made)).toEqual({
      chequing: ['1264.56', '1264.56'],
      wise: ['-500.00', '-500.00'],
    })

    const own = typedSet()
    own.clock.at = NOW + 60_000
    ok(removeImport(own.ctx, { id: own.impO.id, changed: 0 }))
    const ownW = getDocument(own.ledger.db, 'transaction', own.W.id)?.doc
    if (ownW === undefined) throw new Error('missing own W')
    expect(ownW.postings.find((posting) => posting.accountId === own.chequing.id)).toMatchObject({
      date: '2026-10-19',
    })
    expect(ownW.postings.find((posting) => posting.accountId === own.wise.id)).not.toHaveProperty(
      'date',
    )
    expect(heldOn(own)).toEqual({
      chequing: ['1264.56', '1764.56'],
      wise: ['0.00', '0.00'],
    })
  })
})

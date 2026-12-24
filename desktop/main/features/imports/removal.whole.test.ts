// The import removal's tests for taking a whole file: its lines, rows, moves and fees, and undo.

import { describe, expect, test } from 'vitest'
import { applyLocal } from '../../ledger/apply'
import { anAccount, aSpendIn, NOW, ok } from '../../ledger/fixtures'
import { anImport, importedFrom } from '../../ledger/imports.fixtures'
import { redoLast, undoLast } from '../../undo/steps'
import { editSpend } from '../spends/spends'
import { accountAt, spendOf } from '../spends/spends.fixtures'
import { listTransactions } from '../spends/transactions'
import { listImports } from './listing'
import {
  all,
  EACH_TEXT,
  eachInput,
  expectWholeBalances,
  importDoc,
  linesOf,
  M,
  only,
  removal,
  sumOn,
  WHOLE_TEXT,
  whole,
  withCzk,
  withThree,
  writeJuly,
  written,
} from './statement.fixtures'

describe('removeImport takes the whole file', () => {
  test('removes every line and row of the whole file', () => {
    const set = withThree()
    written(set.ctx, eachInput(set))
    const lines = listImports(set.ledger.db)
    const ids = lines.map((line) => line.id)
    const cad = lines.find((line) => line.account === 'wise:cad')
    if (cad === undefined) throw new Error('expected the cad line')

    const result = removal(set.ctx, { id: cad.id, changed: 0 })

    expect(result).toEqual({
      ok: true,
      value: { ids, rows: 7, accounts: ['wise:czk', 'wise:cad', 'wise:eur'] },
    })
    expect(listImports(set.ledger.db)).toEqual([])
    expect(all(set.ledger)).toEqual([])
    expect(sumOn(set.ledger, set.czk.id)).toBe('0.00')
    expect(sumOn(set.ledger, set.cad.id)).toBe('0.00')
    expect(sumOn(set.ledger, set.eur.id)).toBe('0.00')
  })

  test('removes the whole file from any line', () => {
    const set = withThree()
    written(set.ctx, eachInput(set))
    const lines = listImports(set.ledger.db)
    const ids = lines.map((line) => line.id)
    const eur = lines.find((line) => line.account === 'wise:eur')
    if (eur === undefined) throw new Error('expected the eur line')

    expect(removal(set.ctx, { id: eur.id, changed: 0 })).toEqual({
      ok: true,
      value: { ids, rows: 7, accounts: ['wise:czk', 'wise:cad', 'wise:eur'] },
    })
  })

  test('brings the whole file back in order on undo', () => {
    const set = withThree()
    written(set.ctx, eachInput(set))
    const lines = listImports(set.ledger.db)
    const cad = lines.find((line) => line.account === 'wise:cad')
    if (cad === undefined) throw new Error('expected the cad line')
    const beforeIds = listTransactions(set.ledger.db).map((row) => row.id)
    expect(removal(set.ctx, { id: cad.id, changed: 0 }).ok).toBe(true)

    expect(undoLast(set.ctx).ok).toBe(true)
    expect(listImports(set.ledger.db).map((line) => line.account)).toEqual([
      'wise:czk',
      'wise:cad',
      'wise:eur',
    ])
    expect(listTransactions(set.ledger.db).map((row) => row.id)).toEqual(beforeIds)
    expect(sumOn(set.ledger, set.czk.id)).toBe('-250.00')
    expect(sumOn(set.ledger, set.cad.id)).toBe('59.00')
    expect(sumOn(set.ledger, set.eur.id)).toBe('-12.00')
  })

  test('removes the whole file again on redo', () => {
    const set = withThree()
    written(set.ctx, eachInput(set))
    const cad = listImports(set.ledger.db).find((line) => line.account === 'wise:cad')
    if (cad === undefined) throw new Error('expected the cad line')
    expect(removal(set.ctx, { id: cad.id, changed: 0 }).ok).toBe(true)
    expect(undoLast(set.ctx).ok).toBe(true)

    expect(redoLast(set.ctx).ok).toBe(true)
    expect(listImports(set.ledger.db)).toEqual([])
    expect(sumOn(set.ledger, set.czk.id)).toBe('0.00')
    expect(sumOn(set.ledger, set.cad.id)).toBe('0.00')
    expect(sumOn(set.ledger, set.eur.id)).toBe('0.00')
  })

  test('counts an edited fee category in the whole file', () => {
    const set = withThree()
    written(set.ctx, eachInput(set))
    const fee = all(set.ledger).find((doc) => doc.description === 'Fee for Museum')
    if (fee === undefined) throw new Error('expected a fee')
    ok(
      editSpend(set.ctx, {
        id: fee.id,
        amount: '0.50',
        description: fee.description,
        to: { category: 'bank' },
      }),
    )
    const eur = listImports(set.ledger.db).find((line) => line.account === 'wise:eur')
    if (eur === undefined) throw new Error('expected the eur line')

    expect(removal(set.ctx, { id: eur.id, changed: 0 })).toMatchObject({
      ok: false,
      error: 'IMPORT_ROWS_CHANGED',
      detail: { changed: 1 },
    })
  })

  test('counts a fee renamed to the words of its purchase', () => {
    const set = withThree()
    written(set.ctx, eachInput(set))
    const fee = all(set.ledger).find((doc) => doc.description === 'Fee for Museum')
    if (fee === undefined) throw new Error('expected a fee')
    ok(
      editSpend(set.ctx, {
        id: fee.id,
        amount: '0.50',
        description: 'Museum',
      }),
    )
    const cad = listImports(set.ledger.db).find((line) => line.account === 'wise:cad')
    if (cad === undefined) throw new Error('expected the cad line')

    expect(removal(set.ctx, { id: cad.id, changed: 0 })).toMatchObject({
      ok: false,
      error: 'IMPORT_ROWS_CHANGED',
      detail: { changed: 1 },
    })
  })

  test('counts a purchase renamed to the words of a fee', () => {
    const set = withThree()
    written(set.ctx, eachInput(set))
    const bakery = only(set.ledger, 'Bakery')
    ok(
      editSpend(set.ctx, {
        id: bakery.id,
        amount: '250.00',
        description: 'Fee for Bakery',
      }),
    )
    const czk = listImports(set.ledger.db).find((line) => line.account === 'wise:czk')
    if (czk === undefined) throw new Error('expected the czk line')

    expect(removal(set.ctx, { id: czk.id, changed: 0 })).toMatchObject({
      ok: false,
      error: 'IMPORT_ROWS_CHANGED',
      detail: { changed: 1 },
    })
  })

  test('counts a fee given another account of mine', () => {
    const set = withThree()
    const cash = anAccount({ path: 'assets:cash', kind: 'cash', currency: 'CAD' })
    ok(applyLocal(set.ledger, [cash], NOW))
    written(set.ctx, eachInput(set))
    const description = 'Fee for Museum'
    const fee = all(set.ledger).find((doc) => doc.description === description)
    if (fee === undefined) throw new Error('expected a fee')
    ok(editSpend(set.ctx, { id: fee.id, amount: '0.50', description, to: { account: cash.id } }))
    const cad = listImports(set.ledger.db).find((line) => line.account === 'wise:cad')
    if (cad === undefined) throw new Error('expected the cad line')

    expect(removal(set.ctx, { id: cad.id, changed: 0 })).toMatchObject({
      ok: false,
      error: 'IMPORT_ROWS_CHANGED',
      detail: { changed: 1 },
    })
  })

  test('counts a sorted row and names every account', () => {
    const set = withThree()
    written(set.ctx, eachInput(set))
    const bakery = only(set.ledger, 'Bakery')
    ok(
      editSpend(set.ctx, {
        id: bakery.id,
        amount: '250.00',
        description: bakery.description,
        to: { category: 'food' },
      }),
    )
    const eur = listImports(set.ledger.db).find((line) => line.account === 'wise:eur')
    if (eur === undefined) throw new Error('expected the eur line')

    expect(removal(set.ctx, { id: eur.id, changed: 0 })).toMatchObject({
      ok: false,
      error: 'IMPORT_ROWS_CHANGED',
      detail: { changed: 1, accounts: ['wise:czk', 'wise:cad', 'wise:eur'] },
    })
  })

  test('removes moves, purchases paid in another currency and fees whole', () => {
    const set = withThree()
    expect(sumOn(set.ledger, set.czk.id)).toBe('0.00')
    expect(sumOn(set.ledger, set.cad.id)).toBe('0.00')
    expect(sumOn(set.ledger, set.eur.id)).toBe('0.00')
    written(set.ctx, whole(set))
    expectWholeBalances(set)
    const lines = listImports(set.ledger.db)
    const ids = lines.map((line) => line.id)
    const czk = lines.find((line) => line.account === 'wise:czk')
    if (czk === undefined) throw new Error('expected the czk line')

    expect(removal(set.ctx, { id: czk.id, changed: 0 })).toEqual({
      ok: true,
      value: { ids, rows: 15, accounts: ['wise:czk', 'wise:cad', 'wise:eur'] },
    })
    expect(listImports(set.ledger.db)).toEqual([])
    expect(all(set.ledger)).toEqual([])
    expect(sumOn(set.ledger, set.czk.id)).toBe('0.00')
    expect(sumOn(set.ledger, set.cad.id)).toBe('0.00')
    expect(sumOn(set.ledger, set.eur.id)).toBe('0.00')
  })

  test('brings every row and line back in the same order on undo', () => {
    const set = withThree()
    written(set.ctx, whole(set))
    const czk = listImports(set.ledger.db).find((line) => line.account === 'wise:czk')
    if (czk === undefined) throw new Error('expected the czk line')
    const beforeIds = listTransactions(set.ledger.db).map((row) => row.id)
    expect(removal(set.ctx, { id: czk.id, changed: 0 }).ok).toBe(true)

    expect(undoLast(set.ctx).ok).toBe(true)
    expectWholeBalances(set)
    expect(listImports(set.ledger.db).map((line) => line.account)).toEqual([
      'wise:czk',
      'wise:cad',
      'wise:eur',
    ])
    expect(listTransactions(set.ledger.db).map((row) => row.id)).toEqual(beforeIds)
  })

  test('tombstones every document of the file at one moment', () => {
    const set = withThree()
    written(set.ctx, whole(set))
    const czk = listImports(set.ledger.db).find((line) => line.account === 'wise:czk')
    if (czk === undefined) throw new Error('expected the czk line')
    set.clock.now = () => {
      set.clock.at += 1
      return set.clock.at
    }

    expect(removal(set.ctx, { id: czk.id, changed: 0 }).ok).toBe(true)
    const importMoments = set.ledger.db
      .prepare('SELECT DISTINCT deletedAt FROM imports')
      .pluck()
      .all()
    const rowMoments = set.ledger.db
      .prepare('SELECT DISTINCT deletedAt FROM transactions')
      .pluck()
      .all()
    expect(importMoments).toHaveLength(1)
    expect(rowMoments).toHaveLength(1)
    expect(importMoments[0]).not.toBeNull()
    expect(rowMoments[0]).toBe(importMoments[0])
  })

  test('writes moves and fees of a removed file again', () => {
    const set = withThree()
    written(set.ctx, whole(set))
    const czk = listImports(set.ledger.db).find((line) => line.account === 'wise:czk')
    if (czk === undefined) throw new Error('expected the czk line')
    expect(removal(set.ctx, { id: czk.id, changed: 0 }).ok).toBe(true)

    expect(written(set.ctx, whole(set))).toMatchObject({
      written: 9,
      skipped: 0,
      other: 0,
      neither: 1,
      fees: 6,
      moves: 5,
    })
    expect(listImports(set.ledger.db)).toHaveLength(3)
    expectWholeBalances(set)
  })

  test('removes only the fees a later write added', () => {
    const set = withThree()
    written(set.ctx, eachInput(set, ['CAD', 'EUR'], { mapping: { ...M, currency: 'Currency' } }))
    const firstIds = listImports(set.ledger.db).map((line) => line.id)
    set.clock.at += 60_000
    expect(written(set.ctx, eachInput(set))).toMatchObject({
      written: 0,
      skipped: 5,
      fees: 2,
    })
    const newer = listImports(set.ledger.db).filter((line) => !firstIds.includes(line.id))
    expect(newer.map((line) => line.account)).toEqual(['wise:cad'])
    const cad = newer[0]
    if (cad === undefined) throw new Error('expected the cad line')

    expect(removal(set.ctx, { id: cad.id, changed: 0 })).toEqual({
      ok: true,
      value: { ids: [cad.id], rows: 2, accounts: ['wise:cad'] },
    })
    expect(all(set.ledger)).toHaveLength(5)
    expect(written(set.ctx, eachInput(set))).toMatchObject({ written: 0, skipped: 5, fees: 2 })
    expect(all(set.ledger).filter((doc) => doc.description === 'Fee for Museum')).toHaveLength(2)
  })

  test('leaves fees of a later write when removing the earlier file', () => {
    const set = withThree()
    written(set.ctx, eachInput(set, ['CAD', 'EUR'], { mapping: { ...M, currency: 'Currency' } }))
    const first = listImports(set.ledger.db).find((line) => line.account === 'wise:czk')
    if (first === undefined) throw new Error('expected the first czk line')
    set.clock.at += 60_000
    written(set.ctx, eachInput(set))

    expect(removal(set.ctx, { id: first.id, changed: 0 })).toEqual({
      ok: true,
      value: { ids: expect.any(Array), rows: 5, accounts: ['wise:czk', 'wise:cad', 'wise:eur'] },
    })
    expect(listImports(set.ledger.db).map((line) => line.account)).toEqual(['wise:cad'])
    expect(all(set.ledger).filter((doc) => doc.description === 'Fee for Museum')).toHaveLength(2)
    expect(sumOn(set.ledger, set.cad.id)).toBe('-1.00')
  })

  test('removes only the later file when the same file went in two ways', () => {
    const set = withThree()
    written(set.ctx, eachInput(set, [], { bytes: linesOf(EACH_TEXT, [3]) }))
    const firstIds = listImports(set.ledger.db).map((line) => line.id)
    set.clock.at += 60_000
    written(set.ctx, eachInput(set))
    const lines = listImports(set.ledger.db)
    expect(lines).toHaveLength(3)
    const newer = lines.filter((line) => !firstIds.includes(line.id))
    const cad = newer.find((line) => line.account === 'wise:cad')
    if (cad === undefined) throw new Error('expected the cad line')

    expect(removal(set.ctx, { id: cad.id, changed: 0 })).toMatchObject({
      ok: true,
      value: { rows: 6, accounts: ['wise:cad', 'wise:eur'] },
    })
    expect(listImports(set.ledger.db).map((line) => line.account)).toEqual(['wise:czk'])
    expect(only(set.ledger, 'Bakery')).toBeDefined()
  })

  test('removes only the first write when the same file went in two ways', () => {
    const set = withThree()
    written(set.ctx, eachInput(set, [], { bytes: linesOf(EACH_TEXT, [3]) }))
    const first = listImports(set.ledger.db).find((line) => line.account === 'wise:czk')
    if (first === undefined) throw new Error('expected the first czk line')
    set.clock.at += 60_000
    written(set.ctx, eachInput(set))

    expect(removal(set.ctx, { id: first.id, changed: 0 })).toEqual({
      ok: true,
      value: { ids: [first.id], rows: 1, accounts: ['wise:czk'] },
    })
    expect(listImports(set.ledger.db).map((line) => line.account)).toEqual(['wise:cad', 'wise:eur'])
  })

  test('removes only the import on this device when another device wrote the same file', () => {
    const { ledger, ctx, czk } = withCzk()
    const july = writeJuly(ctx, czk.id)
    if (july.id === null) throw new Error('expected an import id')
    const doc = importDoc(ledger, july.id)
    const other = anImport({
      file: 'july.csv',
      hash: doc.hash,
      accountId: czk.id,
      origin: { ...doc.origin, deviceId: 'c0ffee00c0ffee00' },
    })
    const unsorted = accountAt(ledger, 'expenses:unsorted')
    const row = aSpendIn('CZK', czk.id, unsorted.id, '6.00', {
      description: 'GROCER',
      origin: importedFrom(other),
    })
    ok(applyLocal(ledger, [other, row], NOW))

    expect(removal(ctx, { id: july.id, changed: 0 })).toMatchObject({
      ok: true,
      value: { ids: [july.id], rows: 2 },
    })
    expect(importDoc(ledger, other.id).deletedAt).toBeNull()
    expect(spendOf(ledger, row.id).deletedAt).toBeNull()
    expect(listImports(ledger.db).map((line) => line.id)).toEqual([other.id])
  })

  test('names an account reached by a move though it has no line', () => {
    const set = withThree()
    written(set.ctx, whole(set, ['EUR'], { bytes: linesOf(WHOLE_TEXT, [2, 5, 7, 9, 11]) }))
    const firstIds = listImports(set.ledger.db).map((line) => line.id)
    set.clock.at += 60_000
    expect(written(set.ctx, whole(set))).toMatchObject({
      written: 5,
      skipped: 4,
      fees: 4,
      moves: 3,
    })
    const newer = listImports(set.ledger.db).filter((line) => !firstIds.includes(line.id))
    expect(newer.map((line) => line.account)).toEqual(['wise:czk', 'wise:cad'])
    const cad = newer.find((line) => line.account === 'wise:cad')
    if (cad === undefined) throw new Error('expected the cad line')

    expect(removal(set.ctx, { id: cad.id, changed: 0 })).toMatchObject({
      ok: true,
      value: { rows: 9, accounts: ['wise:czk', 'wise:cad', 'wise:eur'] },
    })
    expect(sumOn(set.ledger, set.czk.id)).toBe('798.00')
    expect(sumOn(set.ledger, set.cad.id)).toBe('0.00')
    expect(sumOn(set.ledger, set.eur.id)).toBe('-0.20')
    expect(
      listImports(set.ledger.db)
        .map((line) => line.id)
        .sort(),
    ).toEqual([...firstIds].sort())
  })
})

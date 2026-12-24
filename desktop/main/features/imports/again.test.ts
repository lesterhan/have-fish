// Importing a file again after its import was removed: which rows come back, and Ctrl+Z.

import type { TransactionDoc } from '@have-fish/core/documents'
import { describe, expect, test } from 'vitest'
import type { ImportRemoved, ImportWritten } from '../../../shared/commands'
import type { Ledger } from '../../db/ledger'
import { applyReceived } from '../../ledger/apply'
import { ok, tombstoneOf } from '../../ledger/fixtures'
import { nextSteps, redoLast, undoLast } from '../../undo/steps'
import { editSpend, removeSpend } from '../spends/spends'
import { accountAt, setup, spendOf } from '../spends/spends.fixtures'
import { feeIdOf } from './imports'
import { listImports } from './listing'
import {
  all,
  bytesOf,
  EACH_M,
  eachInput,
  importDoc,
  inputOf,
  JULY_AND_RENT,
  knownOf,
  M,
  only,
  removal,
  sumOn,
  WHOLE_M,
  whole,
  withCzk,
  withThree,
  writeJuly,
  written,
} from './statement.fixtures'

function removedJuly(set: ReturnType<typeof withCzk>): ImportWritten {
  const first = writeJuly(set.ctx, set.czk.id)
  if (first.id === null) throw new Error('expected an import id')
  const removed = removal(set.ctx, { id: first.id, changed: 0 })
  if (!removed.ok) throw new Error(`removal refused: ${JSON.stringify(removed)}`)
  return first
}

function removeLater(set: ReturnType<typeof withCzk>, id: string, changed = 0): ImportRemoved {
  set.clock.at += 60_000
  const removed = removal(set.ctx, { id, changed })
  if (!removed.ok) throw new Error(`removal refused: ${JSON.stringify(removed)}`)
  return removed.value
}

function rowOn(ledger: Ledger, description: string, line: number): TransactionDoc {
  const row = all(ledger).find(
    (doc) =>
      doc.description === description && doc.origin.source === 'import' && doc.origin.line === line,
  )
  if (row === undefined) throw new Error('expected an imported row')
  return row
}

function sumsThenRemoved(set: ReturnType<typeof withThree>): string[] {
  const sums = [
    sumOn(set.ledger, set.czk.id),
    sumOn(set.ledger, set.cad.id),
    sumOn(set.ledger, set.eur.id),
  ]
  const first = listImports(set.ledger.db)[0]
  if (first === undefined) throw new Error('expected an import line')
  removeLater(set, first.id)
  return sums
}

describe('importing a file again after removing its import', () => {
  test('writes a removed file’s rows again under a new import', () => {
    const set = withCzk()
    const { ledger, ctx, czk } = set
    const first = removedJuly(set)
    const again = writeJuly(ctx, czk.id)
    if (again.id === null) throw new Error('expected an import id')

    expect(again.id).not.toBe(first.id)
    expect(again).toMatchObject({ written: 2, skipped: 0, other: 0, neither: 0 })
    for (const description of ['Coffee', 'Salary']) {
      const row = only(ledger, description)
      expect(row.origin).toMatchObject({ importId: again.id })
    }
    expect(only(ledger, 'Coffee').postings).toContainEqual(
      expect.objectContaining({ accountId: accountAt(ledger, 'expenses:unsorted').id }),
    )
    expect(only(ledger, 'Salary').postings).toContainEqual(
      expect.objectContaining({ accountId: accountAt(ledger, 'income:unsorted').id }),
    )
    expect(listImports(ledger.db).map((line) => line.id)).toEqual([again.id])
  })

  test('answers a removed import’s rows as new', () => {
    const set = withCzk()
    const { ctx, czk } = set
    removedJuly(set)

    expect(knownOf(ctx, inputOf(czk.id))).toEqual([])
  })

  test('writes a removed file again from what is stored after a fresh context', () => {
    const set = withCzk()
    const { ledger, czk } = set
    removedJuly(set)

    const fresh = setup(ledger)

    expect(writeJuly(fresh.ctx, czk.id)).toMatchObject({ written: 2, skipped: 0 })
  })

  test('keeps a row deleted by hand before the removal out, and counts it imported before', () => {
    const set = withCzk()
    const { ledger, ctx, czk } = set
    const first = writeJuly(ctx, czk.id)
    if (first.id === null) throw new Error('expected an import id')
    const coffee = only(ledger, 'Coffee')
    ok(removeSpend(ctx, { id: coffee.id }))

    const removed = removeLater(set, first.id)

    expect(removed.rows).toBe(1)
    expect(knownOf(ctx, inputOf(czk.id))).toEqual([2])
    const again = writeJuly(ctx, czk.id)
    if (again.id === null) throw new Error('expected an import id')
    expect(again).toMatchObject({ written: 1, skipped: 1 })
    expect(spendOf(ledger, coffee.id)).toMatchObject({
      deletedAt: expect.any(Number),
      origin: { importId: first.id },
    })
    expect(only(ledger, 'Salary').origin).toMatchObject({ importId: again.id })
  })

  test('keeps a row deleted by hand after it came back out on removing again', () => {
    const set = withCzk()
    const { ledger, ctx, czk } = set
    removedJuly(set)
    const again = writeJuly(ctx, czk.id)
    if (again.id === null) throw new Error('expected an import id')
    const coffee = only(ledger, 'Coffee')
    set.clock.at += 60_000
    ok(removeSpend(ctx, { id: coffee.id }))

    expect(writeJuly(ctx, czk.id)).toEqual({
      id: null,
      written: 0,
      skipped: 2,
      other: 0,
      neither: 0,
    })
    removeLater(set, again.id)
    const third = writeJuly(ctx, czk.id)

    expect(third).toMatchObject({ written: 1, skipped: 1 })
    expect(spendOf(ledger, coffee.id).deletedAt).not.toBeNull()
  })

  test('brings a sorted and renamed row back as the bank wrote it', () => {
    const set = withCzk()
    const { ledger, ctx, czk } = set
    const first = writeJuly(ctx, czk.id)
    if (first.id === null) throw new Error('expected an import id')
    const coffee = only(ledger, 'Coffee')
    ok(
      editSpend(ctx, {
        id: coffee.id,
        amount: '12.50',
        description: 'Flat white',
        to: { category: 'food' },
      }),
    )

    removeLater(set, first.id, 1)
    const again = writeJuly(ctx, czk.id)
    if (again.id === null) throw new Error('expected an import id')
    const restored = spendOf(ledger, coffee.id)

    expect(restored.deletedAt).toBeNull()
    expect(restored.description).toBe('Coffee')
    expect(restored.postings).toContainEqual(
      expect.objectContaining({ accountId: accountAt(ledger, 'expenses:unsorted').id }),
    )
    expect(restored.origin).toMatchObject({ text: 'Coffee', importId: again.id })
  })

  test('takes the new import back and leaves the removed import to undo next', () => {
    const set = withCzk()
    const { ledger, ctx, czk } = set
    const first = removedJuly(set)
    const removalMoment = importDoc(ledger, first.id).deletedAt
    const again = writeJuly(ctx, czk.id)
    if (again.id === null) throw new Error('expected an import id')
    const coffee = only(ledger, 'Coffee')
    const salary = only(ledger, 'Salary')

    ok(undoLast(ctx))

    expect(importDoc(ledger, again.id).deletedAt).not.toBeNull()
    for (const row of [spendOf(ledger, coffee.id), spendOf(ledger, salary.id)]) {
      expect(row.origin).toMatchObject({ importId: first.id })
      expect(row.deletedAt).toBe(removalMoment)
    }
    expect(nextSteps(ctx).undo).toEqual({ action: 'removeImport', file: 'july.csv' })
  })

  test('redoes the new import and its rows after taking it back', () => {
    const set = withCzk()
    const { ledger, ctx, czk } = set
    removedJuly(set)
    const again = writeJuly(ctx, czk.id)
    if (again.id === null) throw new Error('expected an import id')
    const coffee = only(ledger, 'Coffee')
    const salary = only(ledger, 'Salary')
    ok(undoLast(ctx))

    ok(redoLast(ctx))

    for (const row of [spendOf(ledger, coffee.id), spendOf(ledger, salary.id)]) {
      expect(row.deletedAt).toBeNull()
      expect(row.origin).toMatchObject({ importId: again.id })
    }
  })

  test('writes a removed file again under a third import after undo', () => {
    const set = withCzk()
    const { ctx, czk } = set
    const first = removedJuly(set)
    const again = writeJuly(ctx, czk.id)
    if (again.id === null) throw new Error('expected an import id')
    ok(undoLast(ctx))

    const third = writeJuly(ctx, czk.id)
    if (third.id === null) throw new Error('expected an import id')

    expect(third).toMatchObject({ written: 2, skipped: 0 })
    expect(third.id).not.toBe(first.id)
    expect(third.id).not.toBe(again.id)
  })

  test('writes a file again after redoing the removal', () => {
    const set = withCzk()
    const { ctx, czk } = set
    removedJuly(set)
    ok(undoLast(ctx))
    ok(redoLast(ctx))

    expect(writeJuly(ctx, czk.id)).toMatchObject({ written: 2, skipped: 0 })
  })

  test('brings the removed import and its sorting back with two undos', () => {
    const set = withCzk()
    const { ledger, ctx, czk } = set
    const first = writeJuly(ctx, czk.id)
    if (first.id === null) throw new Error('expected an import id')
    const coffee = only(ledger, 'Coffee')
    const salary = only(ledger, 'Salary')
    ok(
      editSpend(ctx, {
        id: coffee.id,
        amount: '12.50',
        description: 'Coffee',
        to: { category: 'food' },
      }),
    )
    removeLater(set, first.id, 1)
    const again = writeJuly(ctx, czk.id)
    if (again.id === null) throw new Error('expected an import id')

    ok(undoLast(ctx))
    ok(undoLast(ctx))

    expect(importDoc(ledger, first.id).deletedAt).toBeNull()
    const restoredCoffee = spendOf(ledger, coffee.id)
    const restoredSalary = spendOf(ledger, salary.id)
    expect(restoredCoffee.deletedAt).toBeNull()
    expect(restoredCoffee.postings).toContainEqual(
      expect.objectContaining({ accountId: accountAt(ledger, 'expenses:food').id }),
    )
    expect(restoredCoffee.origin).toMatchObject({ importId: first.id })
    expect(restoredSalary.postings).toContainEqual(
      expect.objectContaining({ accountId: accountAt(ledger, 'income:unsorted').id }),
    )
    expect(restoredSalary.origin).toMatchObject({ importId: first.id })
  })

  test('redoes the removal and the new import after two undos', () => {
    const set = withCzk()
    const { ledger, ctx, czk } = set
    const first = writeJuly(ctx, czk.id)
    if (first.id === null) throw new Error('expected an import id')
    const coffee = only(ledger, 'Coffee')
    const salary = only(ledger, 'Salary')
    ok(
      editSpend(ctx, {
        id: coffee.id,
        amount: '12.50',
        description: 'Coffee',
        to: { category: 'food' },
      }),
    )
    removeLater(set, first.id, 1)
    const again = writeJuly(ctx, czk.id)
    if (again.id === null) throw new Error('expected an import id')
    ok(undoLast(ctx))
    ok(undoLast(ctx))

    ok(redoLast(ctx))
    ok(redoLast(ctx))

    expect(importDoc(ledger, first.id).deletedAt).not.toBeNull()
    for (const row of [spendOf(ledger, coffee.id), spendOf(ledger, salary.id)]) {
      expect(row.deletedAt).toBeNull()
      expect(row.origin).toMatchObject({ importId: again.id })
    }
    expect(nextSteps(ctx).redo).toBeNull()
  })

  test('removes a re-imported file again and brings its rows back under a third import', () => {
    const set = withCzk()
    const { ctx, czk } = set
    const first = removedJuly(set)
    const again = writeJuly(ctx, czk.id)
    if (again.id === null) throw new Error('expected an import id')
    const removed = removeLater(set, again.id)

    expect(removed).toEqual({ ids: [again.id], rows: 2, accounts: ['wise:czk'] })
    const third = writeJuly(ctx, czk.id)
    if (third.id === null) throw new Error('expected an import id')
    expect(third).toMatchObject({ written: 2, skipped: 0 })
    expect(third.id).not.toBe(first.id)
    expect(third.id).not.toBe(again.id)
  })

  test('writes a removed file’s rows again under another file that holds them', () => {
    const set = withCzk()
    const { ledger, ctx, czk } = set
    removedJuly(set)

    const other = written(ctx, inputOf(czk.id, { file: 'b.csv', bytes: JULY_AND_RENT }))
    if (other.id === null) throw new Error('expected an import id')

    expect(other).toMatchObject({ written: 3, skipped: 0, other: 0, neither: 0 })
    for (const description of ['Coffee', 'Salary']) {
      expect(only(ledger, description).origin).toMatchObject({
        file: 'b.csv',
        importId: other.id,
      })
    }
    expect(listImports(ledger.db).map((line) => line.file)).toEqual(['b.csv'])
  })

  test('brings every row and fee of a removed file back after its whole import is removed', () => {
    const set = withThree()
    const { ledger, ctx } = set
    written(ctx, eachInput(set))
    const removedIds = listImports(ledger.db).map((line) => line.id)
    const cad = listImports(ledger.db).find((line) => line.account === 'wise:cad')
    if (cad === undefined) throw new Error('expected the cad line')
    expect(removal(ctx, { id: cad.id, changed: 0 }).ok).toBe(true)

    const again = written(ctx, eachInput(set))

    expect(again).toEqual({
      id: expect.any(String),
      written: 5,
      skipped: 0,
      other: 1,
      neither: 0,
      fees: 2,
    })
    const lines = listImports(ledger.db)
    expect(lines).toHaveLength(3)
    expect(lines.every((line) => !removedIds.includes(line.id))).toBe(true)
    expect(sumOn(ledger, set.czk.id)).toBe('-250.00')
    expect(sumOn(ledger, set.cad.id)).toBe('59.00')
    expect(sumOn(ledger, set.eur.id)).toBe('-12.00')
  })

  test('brings a renamed fee and purchase back in their own words', () => {
    const set = withThree()
    const { ledger, ctx } = set
    written(ctx, eachInput(set))
    const museumFees = all(ledger).filter((doc) => doc.description === 'Fee for Museum')
    expect(museumFees).toHaveLength(2)
    const fee = museumFees[0]
    if (fee === undefined) throw new Error('expected a fee')
    const bakery = only(ledger, 'Bakery')
    ok(editSpend(ctx, { id: fee.id, amount: '0.50', description: 'Museum' }))
    ok(editSpend(ctx, { id: bakery.id, amount: '250.00', description: 'Fee for Bakery' }))
    const czk = listImports(ledger.db).find((line) => line.account === 'wise:czk')
    if (czk === undefined) throw new Error('expected the czk line')
    expect(removal(ctx, { id: czk.id, changed: 2 }).ok).toBe(true)

    const again = written(ctx, eachInput(set))

    expect(again).toMatchObject({ fees: 2 })
    const restoredFee = spendOf(ledger, fee.id)
    expect(restoredFee.deletedAt).toBeNull()
    expect(restoredFee.description).toBe('Fee for Museum')
    expect(restoredFee.postings).toContainEqual(
      expect.objectContaining({ accountId: accountAt(ledger, 'expenses:fees').id }),
    )
    const restoredBakery = spendOf(ledger, bakery.id)
    expect(restoredBakery.deletedAt).toBeNull()
    expect(restoredBakery.description).toBe('Bakery')
    expect(restoredBakery.postings).toContainEqual(
      expect.objectContaining({ accountId: accountAt(ledger, 'expenses:unsorted').id }),
    )
  })

  test('writes a removed file again beside rows that were new to the ledger', () => {
    const set = withThree()
    const { ledger, ctx } = set
    written(ctx, eachInput(set, []))
    const czk = listImports(ledger.db).find((line) => line.account === 'wise:czk')
    if (czk === undefined) throw new Error('expected the czk line')
    expect(removal(ctx, { id: czk.id, changed: 0 }).ok).toBe(true)

    const again = written(ctx, eachInput(set))

    expect(again).toEqual({
      id: expect.any(String),
      written: 5,
      skipped: 0,
      other: 1,
      neither: 0,
      fees: 2,
    })
    expect(only(ledger, 'Bakery').origin).toMatchObject({ importId: again.id })
  })

  test('writes rows whose dates agree again under their old ids after a wrong date column', () => {
    const set = withCzk()
    const { ledger, ctx, czk } = set
    const TWO_DATES = bytesOf(
      'Date,Booked,Amount,Description\n2026-07-14,2026-07-14,-12.50,Coffee\n2026-07-15,2026-07-16,1500,Salary',
    )
    const first = written(
      ctx,
      inputOf(czk.id, { bytes: TWO_DATES, mapping: { ...M, date: 'Booked' } }),
    )
    if (first.id === null) throw new Error('expected an import id')
    const firstCoffee = only(ledger, 'Coffee')
    const firstSalary = only(ledger, 'Salary')
    expect(removal(ctx, { id: first.id, changed: 0 }).ok).toBe(true)

    const second = written(ctx, inputOf(czk.id, { bytes: TWO_DATES }))

    expect(second).toMatchObject({ written: 2, skipped: 0 })
    expect(only(ledger, 'Coffee').id).toBe(firstCoffee.id)
    expect(only(ledger, 'Salary').id).not.toBe(firstSalary.id)
    const oldSalary = spendOf(ledger, firstSalary.id)
    expect(oldSalary.date).toBe('2026-07-16')
    expect(oldSalary.deletedAt).not.toBeNull()
  })

  test('brings back a twin while the twin deleted by hand stays out', () => {
    const set = withCzk()
    const { ledger, ctx, czk } = set
    const TWINS = bytesOf(
      'Date,Amount,Description\n2026-07-14,-3.00,Tea\n2026-07-14,-3.00,Tea\n2026-07-15,1500,Salary',
    )
    const first = written(ctx, inputOf(czk.id, { bytes: TWINS }))
    if (first.id === null) throw new Error('expected an import id')
    const teas = all(ledger).filter((doc) => doc.description === 'Tea')
    expect(teas).toHaveLength(2)
    const [a, b] = teas
    if (a === undefined || b === undefined) throw new Error('expected two teas')
    ok(removeSpend(ctx, { id: b.id }))
    removeLater(set, first.id)

    const again = written(ctx, inputOf(czk.id, { bytes: TWINS }))

    expect(again).toMatchObject({ written: 2, skipped: 1 })
    expect(spendOf(ledger, a.id)).toMatchObject({
      deletedAt: null,
      origin: { importId: again.id },
    })
    expect(spendOf(ledger, b.id)).toMatchObject({
      deletedAt: expect.any(Number),
      origin: { importId: first.id },
    })
    expect(all(ledger).filter((doc) => doc.description === 'Tea')).toHaveLength(1)
  })

  test('brings a row back when another device’s hand delete is older than the removal', () => {
    const set = withCzk()
    const { ledger, ctx, czk } = set
    const T = set.clock.at
    const first = writeJuly(ctx, czk.id)
    if (first.id === null) throw new Error('expected an import id')
    const coffee = only(ledger, 'Coffee')
    removeLater(set, first.id)

    const received = applyReceived(
      set.ledger,
      [
        {
          doc: tombstoneOf(coffee, T + 30_000),
          version: { wallMs: T + 30_000, counter: 0, deviceId: 'c0ffee00c0ffee00' },
        },
      ],
      set.clock.at,
    )

    expect(received.stale).toBe(1)
    expect(writeJuly(ctx, czk.id)).toMatchObject({ written: 2, skipped: 0 })
  })

  test('keeps a row out when another device deletes it by hand after the removal', () => {
    const set = withCzk()
    const { ledger, ctx, czk } = set
    const T = set.clock.at
    const first = writeJuly(ctx, czk.id)
    if (first.id === null) throw new Error('expected an import id')
    const coffee = only(ledger, 'Coffee')
    removeLater(set, first.id)

    const received = applyReceived(
      set.ledger,
      [
        {
          doc: tombstoneOf(coffee, T + 90_000),
          version: { wallMs: T + 90_000, counter: 0, deviceId: 'c0ffee00c0ffee00' },
        },
      ],
      set.clock.at,
    )

    expect(received.written).toHaveLength(1)
    expect(spendOf(ledger, coffee.id).deletedAt).toBe(T + 90_000)
    expect(writeJuly(ctx, czk.id)).toMatchObject({ written: 1, skipped: 1 })
  })

  test('keeps a row edited on another device after the removal live, held and skipped', () => {
    const set = withCzk()
    const { ledger, ctx, czk } = set
    const T = set.clock.at
    const first = writeJuly(ctx, czk.id)
    if (first.id === null) throw new Error('expected an import id')
    const coffee = only(ledger, 'Coffee')
    removeLater(set, first.id)

    const received = applyReceived(
      set.ledger,
      [
        {
          doc: { ...coffee, description: 'Flat white' },
          version: { wallMs: T + 90_000, counter: 0, deviceId: 'c0ffee00c0ffee00' },
        },
      ],
      set.clock.at,
    )

    expect(received.written).toHaveLength(1)
    expect(spendOf(ledger, coffee.id)).toMatchObject({
      description: 'Flat white',
      deletedAt: null,
      origin: { importId: first.id },
    })
    expect(knownOf(ctx, inputOf(czk.id))).toEqual([2])
    expect(writeJuly(ctx, czk.id)).toMatchObject({ written: 1, skipped: 1 })
  })

  test('brings a fee back where its purchase on top was deleted by hand', () => {
    const set = withThree()
    const { ledger, ctx } = set
    written(ctx, eachInput(set))
    const museum = rowOn(ledger, 'Museum', 4)
    ok(removeSpend(ctx, { id: museum.id }))
    const sums = sumsThenRemoved(set)
    const input = eachInput(set)

    expect(knownOf(ctx, input)).toEqual([])
    const again = written(ctx, input)

    expect(again).toEqual({
      id: expect.any(String),
      written: 4,
      skipped: 1,
      other: 1,
      neither: 0,
      fees: 2,
    })
    const fee = spendOf(ledger, feeIdOf(museum.id))
    expect(fee.deletedAt).toBeNull()
    const cadImport = listImports(ledger.db).find((line) => line.account === 'wise:cad')
    expect(fee.origin).toMatchObject({ importId: cadImport?.id })
    expect(spendOf(ledger, museum.id).deletedAt).not.toBeNull()
    expect([
      sumOn(ledger, set.czk.id),
      sumOn(ledger, set.cad.id),
      sumOn(ledger, set.eur.id),
    ]).toEqual(sums)
  })

  test('brings a part-of fee back where its purchase was deleted by hand', () => {
    const set = withThree()
    const { ledger, ctx } = set
    const part = eachInput(set, ['CAD', 'EUR'], {
      mapping: { ...EACH_M, fee: { amount: 'Charge', currency: 'Charge in', on: 'part' } },
    })
    written(ctx, part)
    const museum = rowOn(ledger, 'Museum', 4)
    ok(removeSpend(ctx, { id: museum.id }))
    const sums = sumsThenRemoved(set)

    expect(knownOf(ctx, part)).toEqual([])
    const again = written(ctx, part)

    expect(again).toEqual({
      id: expect.any(String),
      written: 4,
      skipped: 1,
      other: 1,
      neither: 0,
      fees: 2,
    })
    const fee = spendOf(ledger, feeIdOf(museum.id))
    expect(fee.deletedAt).toBeNull()
    const cadImport = listImports(ledger.db).find((line) => line.account === 'wise:cad')
    expect(fee.origin).toMatchObject({ importId: cadImport?.id })
    expect([
      sumOn(ledger, set.czk.id),
      sumOn(ledger, set.cad.id),
      sumOn(ledger, set.eur.id),
    ]).toEqual(sums)
  })

  test('brings a fee back where its move on top was deleted by hand', () => {
    const set = withThree()
    const { ledger, ctx } = set
    written(ctx, whole(set))
    const move = rowOn(ledger, 'Crowns to euros', 5)
    ok(removeSpend(ctx, { id: move.id }))
    const sums = sumsThenRemoved(set)
    const input = whole(set)

    expect(knownOf(ctx, input)).toEqual([])
    const again = written(ctx, input)

    expect(again).toMatchObject({
      written: 8,
      skipped: 1,
      other: 1,
      neither: 2,
      fees: 6,
      moves: 4,
    })
    const fee = spendOf(ledger, feeIdOf(move.id))
    expect(fee.deletedAt).toBeNull()
    expect(fee.origin).toMatchObject({ importId: again.id })
    expect(spendOf(ledger, move.id).deletedAt).not.toBeNull()
    expect([
      sumOn(ledger, set.czk.id),
      sumOn(ledger, set.cad.id),
      sumOn(ledger, set.eur.id),
    ]).toEqual(sums)
  })

  test('brings a part-of fee back where its move was deleted by hand', () => {
    const set = withThree()
    const { ledger, ctx } = set
    const part = whole(set, ['CAD', 'EUR'], {
      mapping: { ...WHOLE_M, fee: { amount: 'Charge', currency: null, on: 'part' } },
    })
    written(ctx, part)
    const move = rowOn(ledger, 'Crowns to euros', 5)
    ok(removeSpend(ctx, { id: move.id }))
    const sums = sumsThenRemoved(set)

    expect(knownOf(ctx, part)).toEqual([])
    const again = written(ctx, part)

    expect(again).toMatchObject({
      written: 8,
      skipped: 1,
      other: 1,
      neither: 2,
      fees: 6,
      moves: 4,
    })
    const fee = spendOf(ledger, feeIdOf(move.id))
    expect(fee.deletedAt).toBeNull()
    expect(fee.origin).toMatchObject({ importId: again.id })
    expect([
      sumOn(ledger, set.czk.id),
      sumOn(ledger, set.cad.id),
      sumOn(ledger, set.eur.id),
    ]).toEqual(sums)
  })

  test('leaves a fee deleted by hand out where its purchase was deleted by hand too', () => {
    const set = withThree()
    const { ledger, ctx } = set
    written(ctx, eachInput(set))
    const museum = rowOn(ledger, 'Museum', 4)
    const feeId = feeIdOf(museum.id)
    const oldCad = listImports(ledger.db).find((line) => line.account === 'wise:cad')
    ok(removeSpend(ctx, { id: museum.id }))
    ok(removeSpend(ctx, { id: feeId }))
    const sums = sumsThenRemoved(set)
    const input = eachInput(set)

    expect(knownOf(ctx, input)).toEqual([4])
    const again = written(ctx, input)

    expect(again).toEqual({
      id: expect.any(String),
      written: 4,
      skipped: 1,
      other: 1,
      neither: 0,
      fees: 1,
    })
    const fee = spendOf(ledger, feeId)
    expect(fee.deletedAt).not.toBeNull()
    expect(fee.origin).toMatchObject({ importId: oldCad?.id })
    expect([
      sumOn(ledger, set.czk.id),
      sumOn(ledger, set.cad.id),
      sumOn(ledger, set.eur.id),
    ]).toEqual(sums)
  })
})

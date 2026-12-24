import { randomUUID } from 'node:crypto'
import type { FailureDetails } from '@have-fish/core/outcome'
import { describe, expect, test } from 'vitest'
import type { InputOf } from '../../../shared/commands'
import { applyLocal } from '../../ledger/apply'
import { aLedgerOf, anAccount, aSpendIn, NOW, ok, recorded } from '../../ledger/fixtures'
import { anImport, importedFrom } from '../../ledger/imports.fixtures'
import { queued } from '../../ledger/outbox'
import { nextSteps, redoLast, undoLast } from '../../undo/steps'
import { editSpend, removeSpend } from '../spends/spends'
import { accountAt, setup, spendOf } from '../spends/spends.fixtures'
import { listTransactions } from '../spends/transactions'
import { listImports } from './listing'
import {
  all,
  bytesOf,
  eachInput,
  expectWholeBalances,
  importDoc,
  inputOf,
  JULY_AND_RENT,
  M,
  only,
  removal,
  sumOn,
  WARM,
  whole,
  withCzk,
  withThree,
  writeJuly,
  written,
  yearOf,
} from './statement.fixtures'

const NIL = '00000000-0000-0000-0000-000000000000'

function changedAfter(
  edit: (set: ReturnType<typeof withCzk>) => void,
): FailureDetails['IMPORT_ROWS_CHANGED'] {
  const set = withCzk()
  const answer = writeJuly(set.ctx, set.czk.id)
  if (answer.id === null) throw new Error('expected an import id')
  edit(set)
  const refused = removal(set.ctx, { id: answer.id, changed: 0 })
  if (refused.ok || refused.error !== 'IMPORT_ROWS_CHANGED') {
    throw new Error(`expected IMPORT_ROWS_CHANGED, got ${JSON.stringify(refused)}`)
  }
  return refused.detail
}

function editCoffee(
  set: ReturnType<typeof withCzk>,
  edit: Partial<Omit<InputOf<'spend.edit'>, 'id'>>,
) {
  const coffee = only(set.ledger, 'Coffee')
  return ok(
    editSpend(set.ctx, {
      id: coffee.id,
      amount: '12.50',
      description: coffee.description,
      ...edit,
    }),
  )
}

function withYear() {
  const set = setup(aLedgerOf(50_000))
  const czk = anAccount({ path: 'assets:wise:czk', kind: 'bank', currency: 'CZK' })
  ok(applyLocal(set.ledger, [czk], NOW))
  const warm = written(set.ctx, inputOf(czk.id, { file: 'warm.csv', bytes: WARM }))
  if (warm.id === null) throw new Error('expected an import id')
  expect(removal(set.ctx, { id: warm.id, changed: 0 }).ok).toBe(true)
  const year = written(set.ctx, inputOf(czk.id, { file: 'year.csv', bytes: yearOf(3000) }))
  if (year.id === null) throw new Error('expected an import id')
  for (const listed of listTransactions(set.ledger.db)
    .filter((row) => row.origin.file === 'year.csv')
    .slice(0, 10)) {
    const row = spendOf(set.ledger, listed.id)
    const amount = row.postings.find((posting) => posting.accountId !== czk.id)?.amount ?? ''
    ok(
      editSpend(set.ctx, {
        id: row.id,
        amount,
        description: row.description,
        to: { category: 'food' },
      }),
    )
  }
  return { set, czk, id: year.id }
}

describe('removeImport', () => {
  test('removes the file and its live rows as tombstones', () => {
    const { ledger, ctx, czk, clock } = withCzk()
    const answer = writeJuly(ctx, czk.id)
    if (answer.id === null) throw new Error('expected an import id')
    const coffee = only(ledger, 'Coffee')
    const salary = only(ledger, 'Salary')

    const result = removal(ctx, { id: answer.id, changed: 0 })

    expect(result).toEqual({
      ok: true,
      value: { ids: [answer.id], rows: 2, accounts: ['wise:czk'] },
    })
    expect(importDoc(ledger, answer.id).deletedAt).toBe(clock.now())
    expect(spendOf(ledger, coffee.id)).toMatchObject({
      deletedAt: clock.now(),
      postings: [],
    })
    expect(spendOf(ledger, salary.id)).toMatchObject({
      deletedAt: clock.now(),
      postings: [],
    })
    expect(all(ledger)).toEqual([])
  })

  test('records a removeImport step for the file', () => {
    const { ctx, czk } = withCzk()
    const answer = writeJuly(ctx, czk.id)
    if (answer.id === null) throw new Error('expected an import id')
    expect(removal(ctx, { id: answer.id, changed: 0 }).ok).toBe(true)

    expect(nextSteps(ctx).undo).toEqual({ action: 'removeImport', file: 'july.csv' })
  })

  test('brings the file and both rows back on undo', () => {
    const { ledger, ctx, czk } = withCzk()
    const answer = writeJuly(ctx, czk.id)
    if (answer.id === null) throw new Error('expected an import id')
    const before = all(ledger)
    expect(removal(ctx, { id: answer.id, changed: 0 }).ok).toBe(true)

    expect(undoLast(ctx)).toEqual({ ok: true, value: { spends: [], accounts: [] } })
    expect(importDoc(ledger, answer.id).deletedAt).toBeNull()
    expect(all(ledger)).toEqual(before)
  })

  test('tombstones the file and rows again on redo', () => {
    const { ledger, ctx, czk } = withCzk()
    const answer = writeJuly(ctx, czk.id)
    if (answer.id === null) throw new Error('expected an import id')
    const ids = all(ledger).map((doc) => doc.id)
    expect(removal(ctx, { id: answer.id, changed: 0 }).ok).toBe(true)
    expect(undoLast(ctx).ok).toBe(true)

    expect(redoLast(ctx).ok).toBe(true)
    expect(importDoc(ledger, answer.id).deletedAt).not.toBeNull()
    for (const id of ids) expect(spendOf(ledger, id).deletedAt).not.toBeNull()
  })

  test('takes back the write after undoing the removal', () => {
    const { ledger, ctx, czk } = withCzk()
    const answer = writeJuly(ctx, czk.id)
    if (answer.id === null) throw new Error('expected an import id')
    expect(removal(ctx, { id: answer.id, changed: 0 }).ok).toBe(true)
    expect(undoLast(ctx).ok).toBe(true)

    expect(undoLast(ctx).ok).toBe(true)
    expect(importDoc(ledger, answer.id).deletedAt).not.toBeNull()
    expect(all(ledger)).toEqual([])
  })

  test('counts a row refiled to a category and writes nothing', () => {
    let saved: ReturnType<typeof withCzk> | undefined
    let beforeQueue: ReturnType<typeof queued> | undefined
    const detail = changedAfter((set) => {
      saved = set
      editCoffee(set, { to: { category: 'food' } })
      beforeQueue = queued(set.ctx.ledger.db, 100)
    })

    expect(detail).toEqual({ changed: 1, accounts: ['wise:czk'] })
    if (saved === undefined) throw new Error('expected the set')
    expect(listImports(saved.ledger.db)).toHaveLength(1)
    expect(all(saved.ledger)).toHaveLength(2)
    expect(queued(saved.ctx.ledger.db, 100)).toEqual(beforeQueue)
    expect(nextSteps(saved.ctx).undo).toEqual({ action: 'edit', description: 'Coffee' })
  })

  test('removes the sorted row when the changed count matches', () => {
    const set = withCzk()
    const answer = writeJuly(set.ctx, set.czk.id)
    if (answer.id === null) throw new Error('expected an import id')
    const coffee = only(set.ledger, 'Coffee')
    editCoffee(set, { to: { category: 'food' } })

    expect(removal(set.ctx, { id: answer.id, changed: 1 })).toMatchObject({ ok: true })
    expect(spendOf(set.ledger, coffee.id)).toMatchObject({
      deletedAt: expect.any(Number),
      postings: [],
    })
  })

  test('undo after a sorted removal restores the row as edited', () => {
    const set = withCzk()
    const answer = writeJuly(set.ctx, set.czk.id)
    if (answer.id === null) throw new Error('expected an import id')
    const coffee = only(set.ledger, 'Coffee')
    editCoffee(set, { to: { category: 'food' } })
    expect(removal(set.ctx, { id: answer.id, changed: 1 }).ok).toBe(true)

    expect(undoLast(set.ctx).ok).toBe(true)
    const restored = spendOf(set.ledger, coffee.id)
    expect(restored.deletedAt).toBeNull()
    expect(restored.postings).toContainEqual(
      expect.objectContaining({ accountId: accountAt(set.ledger, 'expenses:food').id }),
    )
  })

  test('counts a row given an income source', () => {
    const detail = changedAfter((set) => {
      const salary = only(set.ledger, 'Salary')
      ok(
        editSpend(set.ctx, {
          id: salary.id,
          amount: '1500',
          description: 'Salary',
          from: { income: 'salary' },
        }),
      )
    })
    expect(detail).toMatchObject({ changed: 1 })
  })

  test('counts a row renamed', () => {
    const detail = changedAfter((set) => {
      editCoffee(set, { description: 'Flat white' })
    })
    expect(detail).toMatchObject({ changed: 1 })
  })

  test('ignores an edited amount', () => {
    const set = withCzk()
    const answer = writeJuly(set.ctx, set.czk.id)
    if (answer.id === null) throw new Error('expected an import id')
    editCoffee(set, { amount: '13.00' })

    expect(removal(set.ctx, { id: answer.id, changed: 0 })).toMatchObject({ ok: true })
  })

  test('ignores an edited day and restores it on undo', () => {
    const set = withCzk()
    const answer = writeJuly(set.ctx, set.czk.id)
    if (answer.id === null) throw new Error('expected an import id')
    const coffee = only(set.ledger, 'Coffee')
    editCoffee(set, { date: '2026-07-20' })

    expect(removal(set.ctx, { id: answer.id, changed: 0 })).toMatchObject({
      ok: true,
      value: { rows: 2 },
    })
    expect(undoLast(set.ctx).ok).toBe(true)
    expect(spendOf(set.ledger, coffee.id).date).toBe('2026-07-20')
  })

  test('ignores a move to another account of mine and restores it', () => {
    const set = withCzk()
    const cash = anAccount({ path: 'assets:cash', kind: 'cash' })
    ok(applyLocal(set.ledger, [cash], NOW))
    const answer = writeJuly(set.ctx, set.czk.id)
    if (answer.id === null) throw new Error('expected an import id')
    const coffee = only(set.ledger, 'Coffee')
    editCoffee(set, { to: { account: cash.id } })

    expect(removal(set.ctx, { id: answer.id, changed: 0 })).toMatchObject({
      ok: true,
      value: { rows: 2, accounts: ['wise:czk', 'cash'] },
    })
    expect(undoLast(set.ctx).ok).toBe(true)
    const accounts = spendOf(set.ledger, coffee.id).postings.map((posting) => posting.accountId)
    expect(accounts).toEqual(expect.arrayContaining([set.czk.id, cash.id]))
  })

  test('names other accounts by name, case aside', () => {
    const set = withCzk()
    const cash = anAccount({ path: 'assets:cash', kind: 'cash' })
    const pocket = anAccount({ path: 'assets:Pocket', kind: 'cash' })
    const wallet = anAccount({ path: 'assets:wallet', kind: 'cash' })
    ok(applyLocal(set.ledger, [cash, pocket, wallet], NOW))
    const three = bytesOf(
      'Date,Amount,Description\n2026-07-03,-3.00,Tea\n2026-07-04,-4.00,Bread\n2026-07-05,-5.00,Soap',
    )
    const answer = written(set.ctx, inputOf(set.czk.id, { file: 'three.csv', bytes: three }))
    if (answer.id === null) throw new Error('expected an import id')
    const moves = [
      ['Tea', '3.00', pocket],
      ['Bread', '4.00', cash],
      ['Soap', '5.00', wallet],
    ] as const
    for (const [description, amount, account] of moves) {
      const row = only(set.ledger, description)
      ok(editSpend(set.ctx, { id: row.id, amount, description, to: { account: account.id } }))
    }

    expect(removal(set.ctx, { id: answer.id, changed: 0 })).toEqual({
      ok: true,
      value: { ids: [answer.id], rows: 3, accounts: ['wise:czk', 'cash', 'Pocket', 'wallet'] },
    })
  })

  test('ignores an edit taken back', () => {
    const set = withCzk()
    const answer = writeJuly(set.ctx, set.czk.id)
    if (answer.id === null) throw new Error('expected an import id')
    editCoffee(set, { to: { category: 'food' } })
    expect(undoLast(set.ctx).ok).toBe(true)

    expect(removal(set.ctx, { id: answer.id, changed: 0 })).toMatchObject({ ok: true })
  })

  test('counts the same after a restart', () => {
    const set = withCzk()
    const answer = writeJuly(set.ctx, set.czk.id)
    if (answer.id === null) throw new Error('expected an import id')
    editCoffee(set, { to: { category: 'food' } })
    const again = setup(set.ledger)

    expect(removal(again.ctx, { id: answer.id, changed: 0 })).toMatchObject({
      ok: false,
      error: 'IMPORT_ROWS_CHANGED',
      detail: { changed: 1 },
    })
  })

  test('leaves out a row removed by hand and does not bring it back', () => {
    const { ledger, ctx, czk } = withCzk()
    const answer = writeJuly(ctx, czk.id)
    if (answer.id === null) throw new Error('expected an import id')
    const coffee = only(ledger, 'Coffee')
    const salary = only(ledger, 'Salary')
    ok(removeSpend(ctx, { id: coffee.id }))

    expect(removal(ctx, { id: answer.id, changed: 0 })).toMatchObject({
      ok: true,
      value: { rows: 1 },
    })
    expect(undoLast(ctx).ok).toBe(true)
    expect(spendOf(ledger, salary.id).deletedAt).toBeNull()
    expect(spendOf(ledger, coffee.id).deletedAt).not.toBeNull()
  })

  test('removes only the import document when every row was removed by hand', () => {
    const { ledger, ctx, czk } = withCzk()
    const answer = writeJuly(ctx, czk.id)
    if (answer.id === null) throw new Error('expected an import id')
    ok(removeSpend(ctx, { id: only(ledger, 'Coffee').id }))
    ok(removeSpend(ctx, { id: only(ledger, 'Salary').id }))

    expect(removal(ctx, { id: answer.id, changed: 0 })).toMatchObject({
      ok: true,
      value: { rows: 0, accounts: [] },
    })
    const step = ctx.history.nextUndo()
    expect(step?.changes).toHaveLength(1)
    expect(step?.changes[0]?.type).toBe('import')
  })

  test('keeps the accounts the import made', () => {
    const set = withCzk()
    const answer = writeJuly(set.ctx, set.czk.id)
    if (answer.id === null) throw new Error('expected an import id')
    expect(removal(set.ctx, { id: answer.id, changed: 0 }).ok).toBe(true)
    expect(accountAt(set.ledger, 'expenses:unsorted')).toBeDefined()
    expect(accountAt(set.ledger, 'income:unsorted')).toBeDefined()
    expect(undoLast(set.ctx).ok).toBe(true)
    expect(accountAt(set.ledger, 'expenses:unsorted')).toBeDefined()
    expect(accountAt(set.ledger, 'income:unsorted')).toBeDefined()

    const wholeSet = withThree()
    const wholeAnswer = written(wholeSet.ctx, whole(wholeSet))
    if (wholeAnswer.id === null) throw new Error('expected an import id')
    const lines = listImports(wholeSet.ledger.db)
    const czkLine = lines.find((line) => line.account === 'wise:czk')
    if (czkLine === undefined) throw new Error('expected the czk line')
    expect(removal(wholeSet.ctx, { id: czkLine.id, changed: 0 }).ok).toBe(true)
    for (const path of [
      'expenses:unsorted',
      'income:unsorted',
      'expenses:fees',
      'equity:conversion',
    ]) {
      const account = accountAt(wholeSet.ledger, path)
      expect(sumOn(wholeSet.ledger, account.id)).toBe('0.00')
    }
  })

  test('refuses when more rows changed than the count said', () => {
    const set = withCzk()
    const answer = writeJuly(set.ctx, set.czk.id)
    if (answer.id === null) throw new Error('expected an import id')
    editCoffee(set, { to: { category: 'food' } })
    const salary = only(set.ledger, 'Salary')
    ok(
      editSpend(set.ctx, {
        id: salary.id,
        amount: '1500',
        description: 'Salary',
        from: { income: 'salary' },
      }),
    )

    expect(removal(set.ctx, { id: answer.id, changed: 1 })).toMatchObject({
      ok: false,
      error: 'IMPORT_ROWS_CHANGED',
      detail: { changed: 2 },
    })
    expect(listImports(set.ledger.db)).toHaveLength(1)
    expect(all(set.ledger)).toHaveLength(2)
    expect(removal(set.ctx, { id: answer.id, changed: 2 })).toMatchObject({ ok: true })
  })

  test('writes when none changed since a count was given', () => {
    const set = withCzk()
    const answer = writeJuly(set.ctx, set.czk.id)
    if (answer.id === null) throw new Error('expected an import id')
    editCoffee(set, { to: { category: 'food' } })
    editCoffee(set, { to: { category: '' } })

    expect(removal(set.ctx, { id: answer.id, changed: 1 })).toMatchObject({ ok: true })
  })

  test('refuses an import the ledger does not hold', () => {
    const { ctx } = setup()
    const id = randomUUID()

    expect(removal(ctx, { id, changed: 0 })).toEqual({
      ok: false,
      error: 'IMPORT_NOT_FOUND',
      detail: { id },
    })
    expect(nextSteps(ctx).undo).toBeNull()
  })

  test('refuses an import already removed', () => {
    const { ctx, czk } = withCzk()
    const answer = writeJuly(ctx, czk.id)
    if (answer.id === null) throw new Error('expected an import id')
    expect(removal(ctx, { id: answer.id, changed: 0 }).ok).toBe(true)

    expect(removal(ctx, { id: answer.id, changed: 0 })).toMatchObject({
      ok: false,
      error: 'IMPORT_NOT_FOUND',
    })
    expect(nextSteps(ctx).undo).toEqual({ action: 'removeImport', file: 'july.csv' })
  })

  test('refuses the nil import', () => {
    const { ledger, ctx, czk } = withCzk()
    writeJuly(ctx, czk.id)
    const unsorted = accountAt(ledger, 'expenses:unsorted')
    const nil = anImport({ id: NIL })
    const row = aSpendIn('CZK', czk.id, unsorted.id, '1.00', { origin: importedFrom(nil) })
    ok(applyLocal(ledger, [row], NOW))

    expect(removal(ctx, { id: NIL, changed: 0 })).toMatchObject({
      ok: false,
      error: 'IMPORT_NOT_FOUND',
    })
    expect(spendOf(ledger, row.id).deletedAt).toBeNull()
  })

  test('removes only the file named', () => {
    const { ledger, ctx, czk } = withCzk()
    writeJuly(ctx, czk.id)
    const aug = bytesOf('Date,Amount,Description\n2026-08-02,-3.00,Tea')
    const second = written(ctx, inputOf(czk.id, { file: 'aug.csv', bytes: aug }))
    if (second.id === null) throw new Error('expected an import id')
    const july = listImports(ledger.db).find((line) => line.file === 'july.csv')
    if (july === undefined) throw new Error('expected july.csv')

    expect(removal(ctx, { id: july.id, changed: 0 }).ok).toBe(true)
    expect(listImports(ledger.db).map((line) => line.file)).toEqual(['aug.csv'])
    expect(only(ledger, 'Tea')).toBeDefined()
  })

  test('leaves a spend typed by hand live beside the file', () => {
    const { ledger, ctx, czk } = withCzk()
    const answer = writeJuly(ctx, czk.id)
    if (answer.id === null) throw new Error('expected an import id')
    const unsorted = accountAt(ledger, 'expenses:unsorted')
    const bread = aSpendIn('CZK', czk.id, unsorted.id, '4.00', { description: 'Bread' })
    ok(applyLocal(ledger, [bread], NOW))
    const postings = bread.postings

    expect(removal(ctx, { id: answer.id, changed: 0 })).toEqual({
      ok: true,
      value: { ids: [answer.id], rows: 2, accounts: ['wise:czk'] },
    })
    const live = spendOf(ledger, bread.id)
    expect(live.deletedAt).toBeNull()
    expect(live.postings).toEqual(postings)
  })

  test('leaves rows an earlier import held live', () => {
    const { ledger, ctx, czk, clock } = withCzk()
    const july = writeJuly(ctx, czk.id)
    if (july.id === null) throw new Error('expected an import id')
    clock.at += 60_000
    const second = written(ctx, inputOf(czk.id, { file: 'b.csv', bytes: JULY_AND_RENT }))
    if (second.id === null) throw new Error('expected an import id')

    expect(removal(ctx, { id: second.id, changed: 0 })).toMatchObject({
      ok: true,
      value: { rows: 1, accounts: ['wise:czk'] },
    })
    for (const description of ['Coffee', 'Salary']) {
      const doc = only(ledger, description)
      expect(doc.origin.source === 'import' ? doc.origin.importId : null).toBe(july.id)
    }
    expect(listImports(ledger.db).map((line) => line.file)).toEqual(['july.csv'])
  })

  test('writes rows of a removed file again on a later write', () => {
    const { ctx, czk } = withCzk()
    const answer = writeJuly(ctx, czk.id)
    if (answer.id === null) throw new Error('expected an import id')
    expect(removal(ctx, { id: answer.id, changed: 0 }).ok).toBe(true)

    expect(writeJuly(ctx, czk.id)).toEqual({
      id: expect.any(String),
      written: 2,
      skipped: 0,
      other: 0,
      neither: 0,
    })
  })

  test('refuses malformed input', () => {
    const { ctx } = setup()
    const id = randomUUID()

    for (const input of [{ id: 'x', changed: 0 }, { id, changed: -1 }, { id }]) {
      expect(removal(ctx, input)).toMatchObject({ ok: false, error: 'INPUT_MALFORMED' })
    }
  })
})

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
      other: 1,
      neither: 2,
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
    written(set.ctx, eachInput(set, []))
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
    written(set.ctx, eachInput(set, []))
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
    written(set.ctx, whole(set, ['EUR']))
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

describe('at ten years', { timeout: 120_000 }, () => {
  test('removes a year of rows from a ledger of fifty thousand, timed warm', () => {
    const { set, id } = withYear()

    const refusedStart = performance.now()
    const refused = removal(set.ctx, { id, changed: 0 })
    const refusedTook = performance.now() - refusedStart
    expect(refused).toMatchObject({
      ok: false,
      error: 'IMPORT_ROWS_CHANGED',
      detail: { changed: 10 },
    })
    const started = performance.now()
    const answer = removal(set.ctx, { id, changed: 10 })
    const took = performance.now() - started

    expect(answer.ok).toBe(true)
    // About 39 ms warm refused; bounded at 300 ms, seven times that rounded up to 100 ms.
    expect(refusedTook).toBeLessThan(300)
    // About 248 ms warm removed; bounded at 1,800 ms, seven times that rounded up, as the write.
    expect(took).toBeLessThan(1800)
  })

  test('keeps the undo step under a size bound', () => {
    const { set, id } = withYear()
    expect(removal(set.ctx, { id, changed: 10 }).ok).toBe(true)
    const size = JSON.stringify(set.ctx.history.nextUndo()).length
    // About 3,372,225 characters, bounded at twice that, under the plan's 8,000,000.
    expect(size).toBeLessThan(6_744_450)
  })

  test('scans transactions once to find the rows of the file', () => {
    const { set, id } = withYear()
    let answer: ReturnType<typeof removal> | undefined
    const ran = recorded(() => {
      answer = removal(set.ctx, { id, changed: 10 })
    })
    expect(answer).toMatchObject({ ok: true })
    const selects = ran.filter(({ sql }) => /^\s*select/i.test(sql))
    const plans = selects.map(({ sql, args }) => ({
      sql,
      lines: set.ledger.db
        .prepare<unknown[], { detail: string }>(`EXPLAIN QUERY PLAN ${sql}`)
        .all(...args)
        .map((row) => row.detail),
    }))
    const scans = plans.filter(({ lines }) =>
      lines.some((line) => line.startsWith('SCAN transactions')),
    )
    expect(plans.length).toBeGreaterThan(0)
    expect(scans).toHaveLength(1)
    expect(scans[0]?.sql).toContain('originImportId')
  })
})

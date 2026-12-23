import { createHash, randomUUID } from 'node:crypto'
import type { ImportDoc, TransactionDoc } from '@have-fish/core/documents'
import type { Mapping, StatementRow } from '@have-fish/core/statement'
import { describe, expect, test } from 'vitest'
import type { ImportWritten } from '../../../shared/commands'
import { MAX_STATEMENT_BYTES, type Wire } from '../../../shared/commands'
import type { Context } from '../../context'
import type { Ledger } from '../../db/ledger'
import { applyLocal } from '../../ledger/apply'
import { aLedgerOf, anAccount, NOW, ok, recorded } from '../../ledger/fixtures'
import { queued } from '../../ledger/outbox'
import { getDocument, heldIds } from '../../ledger/store'
import { nextSteps, redoLast, undoLast } from '../../undo/steps'
import { editSpend, removeSpend } from '../spends/spends'
import { accountAt, count, LATE, setup, spendOf } from '../spends/spends.fixtures'
import { listTransactions } from '../spends/transactions'
import { rowIds } from './imports'
import {
  all,
  bytesOf,
  call,
  inputOf,
  JULY,
  JULY_AND_RENT,
  JULY_TEXT,
  knownOf,
  M,
  NEUTRAL_TEXT,
  only,
  TYPED_M,
  TYPED_TEXT,
  withCzk,
  writeJuly,
  written,
} from './statement.fixtures'

const yearOf = (rows: number): Uint8Array => {
  const lines = ['Date,Amount,Description']
  for (let n = 1; n <= rows; n++) lines.push(`2026-07-14,-${n}.00,Row ${n}`)
  return bytesOf(lines.join('\n'))
}
const WARM = bytesOf('Date,Amount,Description\n2026-06-30,-1.00,Warm')
const ONE_NEW = bytesOf('Date,Amount,Description\n2026-07-16,-8000,Rent')
const OWED_M: Mapping = { ...M, amount: { kind: 'liability', column: 'Amount' } }
const CARD = 'Date,Amount,Description\n2026-07-14,12.50,Coffee\n2026-07-15,-40.00,Payment'

function withVisa() {
  const set = withCzk()
  const visa = anAccount({ path: 'liabilities:visa', kind: 'card', currency: 'CZK' })
  ok(applyLocal(set.ledger, [visa], NOW))
  return { ...set, visa }
}

function refused(ctx: Context, input: unknown, code: string): Wire<ImportWritten> {
  const before = queued(ctx.ledger.db, 10)
  const answer = call(ctx, input)
  expect(answer).toMatchObject({ ok: false, error: code })
  expect(queued(ctx.ledger.db, 10)).toEqual(before)
  return answer
}

function importDoc(ledger: Ledger, id: string | null): ImportDoc {
  if (id === null) throw new Error('expected an import id')
  const stored = getDocument(ledger.db, 'import', id)
  if (stored === null) throw new Error('expected an import document')
  return stored.doc
}

function allDocs(ledger: Ledger): TransactionDoc[] {
  const ids = ledger.db
    .prepare<[], { id: string }>('SELECT id FROM transactions ORDER BY id')
    .all()
    .map((row) => row.id)
  return ids.map((id) => spendOf(ledger, id))
}

function writeAB(ctx: Context, accountId: string) {
  const a = writeJuly(ctx, accountId, { file: 'a.csv' })
  const b = written(ctx, inputOf(accountId, { file: 'b.csv', bytes: JULY_AND_RENT }))
  return { a, b }
}

describe('writeImport writes the rows', () => {
  test('writes a spend out of the account into expenses:unsorted', () => {
    const { ledger, ctx, czk } = withCzk()
    writeJuly(ctx, czk.id)

    const coffee = only(ledger, 'Coffee')
    const unsorted = accountAt(ledger, 'expenses:unsorted')
    expect(coffee.date).toBe('2026-07-14')
    expect(coffee.ruleId).toBeNull()
    expect(coffee.postings).toEqual([
      { accountId: unsorted.id, amount: '12.50', currency: 'CZK' },
      { accountId: czk.id, amount: '-12.50', currency: 'CZK' },
    ])
  })

  test('writes income into the account from income:unsorted', () => {
    const { ledger, ctx, czk } = withCzk()
    writeJuly(ctx, czk.id)

    const salary = only(ledger, 'Salary')
    const income = accountAt(ledger, 'income:unsorted')
    expect(salary.date).toBe('2026-07-15')
    expect(salary.ruleId).toBeNull()
    expect(salary.postings).toEqual([
      { accountId: czk.id, amount: '1500.00', currency: 'CZK' },
      { accountId: income.id, amount: '-1500.00', currency: 'CZK' },
    ])
  })

  test('writes a zero row as money in and counts it written', () => {
    const { ledger, ctx, czk } = withCzk()
    const zero = bytesOf('Date,Amount,Description\n2026-07-16,0.00,Card check')

    const answer = written(ctx, inputOf(czk.id, { file: 'zero.csv', bytes: zero }))

    const card = only(ledger, 'Card check')
    const income = accountAt(ledger, 'income:unsorted')
    expect(answer).toMatchObject({ written: 1, skipped: 0, other: 0 })
    expect(card.postings).toEqual([
      { accountId: czk.id, amount: '0.00', currency: 'CZK' },
      { accountId: income.id, amount: '0.00', currency: 'CZK' },
    ])
  })

  test('keeps each row file name, line, bank description and import id', () => {
    const { ledger, ctx, czk } = withCzk()
    const answer = writeJuly(ctx, czk.id)
    const made = { source: 'import' as const, createdAt: LATE, deviceId: ledger.meta.deviceId }

    expect(only(ledger, 'Coffee').origin).toEqual({
      ...made,
      file: 'july.csv',
      line: 2,
      text: 'Coffee',
      importId: answer.id,
    })
    expect(only(ledger, 'Salary').origin).toMatchObject({ ...made, line: 3 })
  })

  test('writes the import document and answer', () => {
    const { ledger, ctx, czk } = withCzk()
    const answer = writeJuly(ctx, czk.id)

    expect(answer).toMatchObject({ written: 2, skipped: 0, other: 0 })
    expect(importDoc(ledger, answer.id)).toMatchObject({
      type: 'import',
      file: 'july.csv',
      accountId: czk.id,
      formatId: null,
      from: '2026-07-14',
      to: '2026-07-15',
      written: 2,
      skipped: 0,
      state: 'open',
      deletedAt: null,
      origin: { source: 'manual', createdAt: LATE, deviceId: ledger.meta.deviceId },
    })
  })

  test('hashes the bytes sent, byte-order mark included', () => {
    const { ledger, ctx, czk } = withCzk()
    const bom = new Uint8Array([0xef, 0xbb, 0xbf, ...JULY])
    const answer = writeJuly(ctx, czk.id, { file: 'bom.csv', bytes: bom })

    const expected = createHash('sha256').update(bom).digest('hex')
    expect(importDoc(ledger, answer.id).hash).toBe(expected)
    expect(expected).not.toBe(createHash('sha256').update(bytesOf(JULY_TEXT)).digest('hex'))
  })

  test('makes the two unsorted accounts with a system origin', () => {
    const { ledger, ctx, czk } = withCzk()
    writeJuly(ctx, czk.id)

    const made = { source: 'system', createdAt: LATE, deviceId: ledger.meta.deviceId }
    expect(accountAt(ledger, 'expenses:unsorted')).toMatchObject({
      kind: 'category',
      currency: null,
      origin: made,
    })
    expect(accountAt(ledger, 'income:unsorted')).toMatchObject({
      kind: 'income',
      currency: null,
      origin: made,
    })
  })

  test('makes each unsorted account only once', () => {
    const { ledger, ctx, czk } = withCzk()
    writeJuly(ctx, czk.id)
    const accounts = count(ledger, 'accounts')
    const unsorted = accountAt(ledger, 'expenses:unsorted')
    const income = accountAt(ledger, 'income:unsorted')

    const answer = written(ctx, inputOf(czk.id, { file: 'one.csv', bytes: ONE_NEW }))

    expect(answer).toMatchObject({ written: 1, skipped: 0, other: 0 })
    expect(count(ledger, 'accounts')).toBe(accounts)
    expect(accountAt(ledger, 'expenses:unsorted')).toEqual(unsorted)
    expect(accountAt(ledger, 'income:unsorted')).toEqual(income)
  })

  test('makes no income unsorted account for a file of spends only', () => {
    const { ledger, ctx, czk } = withCzk()
    const spends = bytesOf('Date,Amount,Description\n2026-07-14,-4.50,Coffee')

    writeJuly(ctx, czk.id, { file: 'spends.csv', bytes: spends })

    expect(accountAt(ledger, 'expenses:unsorted').kind).toBe('category')
    expect(count(ledger, "accounts WHERE path = 'income:unsorted'")).toBe(0)
  })
})

describe('writeImport reads a card statement as what it owes', () => {
  test('writes a card charge out of the card into expenses:unsorted', () => {
    const { ledger, ctx, visa } = withVisa()
    writeJuly(ctx, visa.id, { file: 'card.csv', bytes: bytesOf(CARD), mapping: OWED_M })

    const coffee = only(ledger, 'Coffee')
    const unsorted = accountAt(ledger, 'expenses:unsorted')
    expect(coffee.postings).toEqual([
      { accountId: unsorted.id, amount: '12.50', currency: 'CZK' },
      { accountId: visa.id, amount: '-12.50', currency: 'CZK' },
    ])
  })

  test('writes a card payment into the card from income:unsorted', () => {
    const { ledger, ctx, visa } = withVisa()
    writeJuly(ctx, visa.id, { file: 'card.csv', bytes: bytesOf(CARD), mapping: OWED_M })

    const payment = only(ledger, 'Payment')
    const income = accountAt(ledger, 'income:unsorted')
    expect(payment.postings).toEqual([
      { accountId: visa.id, amount: '40.00', currency: 'CZK' },
      { accountId: income.id, amount: '-40.00', currency: 'CZK' },
    ])
  })

  test('gives a card charge the same id as the signed row it becomes', () => {
    const { ctx, visa } = withVisa()
    writeJuly(ctx, visa.id, { file: 'card.csv', bytes: bytesOf(CARD), mapping: OWED_M })
    const signed = bytesOf('Date,Amount,Description\n2026-07-14,-12.50,Coffee')

    const answer = writeJuly(ctx, visa.id, { file: 'signed.csv', bytes: signed, mapping: M })

    expect(answer).toMatchObject({ written: 0, skipped: 1 })
  })

  test('writes the same card statement again with the signs the other way and undoes it in one step', () => {
    const { ledger, ctx, visa } = withVisa()
    writeJuly(ctx, visa.id, { file: 'card.csv', bytes: bytesOf(CARD), mapping: M })
    const visaRows = () =>
      all(ledger).filter((doc) => doc.postings.some((posting) => posting.accountId === visa.id))

    const second = writeJuly(ctx, visa.id, {
      file: 'card.csv',
      bytes: bytesOf(CARD),
      mapping: OWED_M,
    })

    expect(second).toMatchObject({ written: 2, skipped: 0, other: 0 })
    expect(visaRows()).toHaveLength(4)
    ok(undoLast(ctx))
    expect(visaRows()).toHaveLength(2)
  })
})

describe('writeImport reads an in or out column', () => {
  test('writes a 12.50 OUT row out of wise:czk into expenses:unsorted', () => {
    const { ledger, ctx, czk } = withCzk()
    writeJuly(ctx, czk.id, { bytes: bytesOf(TYPED_TEXT), mapping: TYPED_M })

    const coffee = only(ledger, 'Coffee')
    const unsorted = accountAt(ledger, 'expenses:unsorted')
    expect(coffee.postings).toEqual([
      { accountId: unsorted.id, amount: '12.50', currency: 'CZK' },
      { accountId: czk.id, amount: '-12.50', currency: 'CZK' },
    ])
  })

  test('writes a 40.00 IN row into wise:czk from income:unsorted', () => {
    const { ledger, ctx, czk } = withCzk()
    writeJuly(ctx, czk.id, { bytes: bytesOf(TYPED_TEXT), mapping: TYPED_M })

    const gift = only(ledger, 'Gift')
    const income = accountAt(ledger, 'income:unsorted')
    expect(gift.postings).toEqual([
      { accountId: czk.id, amount: '40.00', currency: 'CZK' },
      { accountId: income.id, amount: '-40.00', currency: 'CZK' },
    ])
  })

  test('gives a direction row the same id as the signed row it becomes', () => {
    const { ctx, czk } = withCzk()
    writeJuly(ctx, czk.id, { bytes: bytesOf(TYPED_TEXT), mapping: TYPED_M })
    const signed = bytesOf(
      'Date,Amount,Description\n2026-07-14,-12.50,Coffee\n2026-07-15,40.00,Gift',
    )

    const answer = writeJuly(ctx, czk.id, { file: 'signed.csv', bytes: signed, mapping: M })

    expect(answer).toMatchObject({ written: 0, skipped: 2, other: 0, neither: 0 })
  })

  test('writes the rows whose words match and counts a third word as neither', () => {
    const { ledger, ctx, czk } = withCzk()
    const answer = writeJuly(ctx, czk.id, {
      bytes: bytesOf(NEUTRAL_TEXT),
      mapping: TYPED_M,
    })

    expect(answer).toMatchObject({ written: 2, skipped: 0, other: 0, neither: 1 })
    expect(all(ledger).map((doc) => doc.description)).not.toContain('Swap')
    expect(importDoc(ledger, answer.id)).toMatchObject({ written: 2, skipped: 0 })
  })

  test('writes a left-out row when a later mapping gives its word a side', () => {
    const { ledger, ctx, czk } = withCzk()
    writeJuly(ctx, czk.id, { bytes: bytesOf(NEUTRAL_TEXT), mapping: TYPED_M })
    const later: Mapping = {
      ...TYPED_M,
      amount: {
        kind: 'direction',
        column: 'Amount',
        direction: 'Type',
        outWord: 'OUT',
        inWord: 'NEUTRAL',
      },
    }

    const answer = writeJuly(ctx, czk.id, { bytes: bytesOf(NEUTRAL_TEXT), mapping: later })

    expect(answer).toMatchObject({ written: 1, skipped: 1, other: 0, neither: 1 })
    expect(all(ledger).map((doc) => doc.description)).toContain('Swap')
    expect(importDoc(ledger, answer.id)).toMatchObject({ written: 1, skipped: 1 })
  })

  test('writes nothing and adds no step when every row is neither', () => {
    const { ledger, ctx, czk } = withCzk()
    const step = ctx.history.nextUndo()
    const onlyNeutral = bytesOf('Date,Amount,Description,Type\n2026-07-16,5.00,Swap,NEUTRAL')

    const answer = writeJuly(ctx, czk.id, { bytes: onlyNeutral, mapping: TYPED_M })

    expect(answer).toEqual({ id: null, written: 0, skipped: 0, other: 0, neither: 1 })
    expect(count(ledger, 'transactions')).toBe(0)
    expect(count(ledger, 'imports')).toBe(0)
    expect(ctx.history.nextUndo()).toBe(step)
  })

  test('writes nothing on a second write of the rows and left-out rows alike', () => {
    const { ledger, ctx, czk } = withCzk()
    writeJuly(ctx, czk.id, { bytes: bytesOf(NEUTRAL_TEXT), mapping: TYPED_M })
    const step = ctx.history.nextUndo()

    const answer = writeJuly(ctx, czk.id, { bytes: bytesOf(NEUTRAL_TEXT), mapping: TYPED_M })

    expect(answer).toEqual({ id: null, written: 0, skipped: 2, other: 0, neither: 1 })
    expect(count(ledger, 'imports')).toBe(1)
    expect(ctx.history.nextUndo()).toBe(step)
  })

  test('refuses a direction column the header lacks and writes nothing', () => {
    const { ledger, ctx, czk } = withCzk()
    const missing: Mapping = {
      ...TYPED_M,
      amount: {
        kind: 'direction',
        column: 'Amount',
        direction: 'Kind',
        outWord: 'OUT',
        inWord: 'IN',
      },
    }

    refused(
      ctx,
      inputOf(czk.id, { bytes: bytesOf(TYPED_TEXT), mapping: missing }),
      'STATEMENT_UNREADABLE',
    )
    expect(count(ledger, 'transactions')).toBe(0)
  })

  test('accepts a direction mapping through the command and refuses a blank word', () => {
    const { ctx, czk } = withCzk()

    const answer = call(ctx, inputOf(czk.id, { bytes: bytesOf(TYPED_TEXT), mapping: TYPED_M }))
    expect(answer.ok).toBe(true)

    const blank: Mapping = {
      ...TYPED_M,
      amount: {
        kind: 'direction',
        column: 'Amount',
        direction: 'Type',
        outWord: '',
        inWord: 'IN',
      },
    }
    const input = inputOf(czk.id, { bytes: bytesOf(TYPED_TEXT), mapping: blank })
    refused(ctx, input, 'INPUT_MALFORMED')
  })
})

describe('writeImport skips rows the ledger holds', () => {
  test('skips rows already held while writing the rest', () => {
    const { ledger, ctx, czk } = withCzk()
    const { b } = writeAB(ctx, czk.id)

    expect(b).toMatchObject({ written: 1, skipped: 2, other: 0 })
    expect(importDoc(ledger, b.id)).toMatchObject({ written: 1, skipped: 2 })
    expect(count(ledger, 'transactions')).toBe(3)
    const coffee = only(ledger, 'Coffee')
    expect(coffee.origin).toMatchObject({ file: 'a.csv', line: 2 })
  })

  test('gives an imported income row a source, and a second import still skips it', () => {
    const { ledger, ctx, czk } = withCzk()
    writeJuly(ctx, czk.id)
    const salary = only(ledger, 'Salary')

    ok(
      editSpend(ctx, {
        id: salary.id,
        amount: '1500',
        description: 'Salary',
        from: { income: 'salary' },
      }),
    )

    const income = accountAt(ledger, 'income:salary')
    const edited = spendOf(ledger, salary.id)
    expect(edited.origin).toEqual(salary.origin)
    expect(edited.postings).toEqual([
      { accountId: czk.id, amount: '1500.00', currency: 'CZK' },
      { accountId: income.id, amount: '-1500.00', currency: 'CZK' },
    ])
    expect(listTransactions(ledger.db).find((row) => row.id === salary.id)?.from).toBe('salary')
    expect(writeJuly(ctx, czk.id)).toEqual({
      id: null,
      written: 0,
      skipped: 2,
      other: 0,
      neither: 0,
    })
    expect(count(ledger, 'transactions')).toBe(2)
  })

  test('covers skipped rows in the import span', () => {
    const { ledger, ctx, czk } = withCzk()
    const { b } = writeAB(ctx, czk.id)

    expect(importDoc(ledger, b.id)).toMatchObject({ from: '2026-07-14', to: '2026-07-16' })
  })

  test('covers the earliest and latest days whatever the file order', () => {
    const { ledger, ctx, czk } = withCzk()
    const unordered = bytesOf(
      'Date,Amount,Description\n2026-07-15,-1.00,Tea\n2026-07-14,-2.00,Coffee',
    )
    const answer = written(ctx, inputOf(czk.id, { file: 'order.csv', bytes: unordered }))

    expect(importDoc(ledger, answer.id)).toMatchObject({ from: '2026-07-14', to: '2026-07-15' })
  })

  test('writes nothing and adds no step on a second import', () => {
    const { ledger, ctx, czk } = withCzk()
    writeJuly(ctx, czk.id)
    const step = ctx.history.nextUndo()

    const second = writeJuly(ctx, czk.id)

    expect(second).toEqual({ id: null, written: 0, skipped: 2, other: 0, neither: 0 })
    expect(count(ledger, 'imports')).toBe(1)
    expect(count(ledger, 'transactions')).toBe(2)
    expect(ctx.history.nextUndo()).toBe(step)
  })

  test('skips a row removed since the first import', () => {
    const { ledger, ctx, czk } = withCzk()
    writeJuly(ctx, czk.id)
    const coffee = only(ledger, 'Coffee')
    ok(removeSpend(ctx, { id: coffee.id }))

    const second = writeJuly(ctx, czk.id)

    expect(second).toEqual({ id: null, written: 0, skipped: 2, other: 0, neither: 0 })
    expect(spendOf(ledger, coffee.id).deletedAt).not.toBeNull()
  })

  test('skips a row after an undo and leaves it removed', () => {
    const { ledger, ctx, czk } = withCzk()
    writeJuly(ctx, czk.id)
    ok(undoLast(ctx))

    const second = writeJuly(ctx, czk.id)

    expect(second).toEqual({ id: null, written: 0, skipped: 2, other: 0, neither: 0 })
    expect(listTransactions(ledger.db)).toEqual([])
  })

  test('skips the same rows when the file is renamed', () => {
    const { ledger, ctx, czk } = withCzk()
    writeJuly(ctx, czk.id, { file: 'july.csv' })

    const second = writeJuly(ctx, czk.id, { file: 'statement.csv' })

    expect(second).toEqual({ id: null, written: 0, skipped: 2, other: 0, neither: 0 })
    expect(count(ledger, 'transactions')).toBe(2)
  })

  test('gives the same rows different ids in another account', () => {
    const { ledger, ctx, czk } = withCzk()
    const first = writeJuly(ctx, czk.id)
    const firstIds = all(ledger)
      .map((doc) => doc.id)
      .sort()
    const secondAccount = anAccount({
      path: 'assets:wise:czk2',
      kind: 'bank',
      currency: 'CZK',
    })
    ok(applyLocal(ledger, [secondAccount], NOW))

    const second = writeJuly(ctx, secondAccount.id)

    expect(first).toMatchObject({ written: 2, skipped: 0 })
    expect(second).toMatchObject({ written: 2, skipped: 0 })
    const both = all(ledger).map((doc) => doc.id)
    expect(both).toHaveLength(4)
    const secondIds = both.filter((id) => !firstIds.includes(id))
    expect(secondIds).toHaveLength(2)
    expect(secondIds.every((id) => !firstIds.includes(id))).toBe(true)
  })

  test('writes identical rows as distinct transactions and skips them on a second import', () => {
    const { ledger, ctx, czk } = withCzk()
    const twins = bytesOf(
      'Date,Amount,Description\n2026-07-14,-4.50,Coffee\n2026-07-14,-4.50,Coffee',
    )

    const first = written(ctx, inputOf(czk.id, { file: 'twins.csv', bytes: twins }))
    const second = written(ctx, inputOf(czk.id, { file: 'twins.csv', bytes: twins }))

    expect(first).toMatchObject({ written: 2, skipped: 0 })
    expect(second).toEqual({ id: null, written: 0, skipped: 2, other: 0, neither: 0 })
    const coffees = all(ledger).filter((doc) => doc.description === 'Coffee')
    expect(coffees).toHaveLength(2)
    expect(new Set(coffees.map((doc) => doc.id)).size).toBe(2)
  })

  test('writes the new occurrence of a repeated row when one is held', () => {
    const { ledger, ctx, czk } = withCzk()
    const one = bytesOf('Date,Amount,Description\n2026-07-14,-4.50,Coffee')
    const two = bytesOf('Date,Amount,Description\n2026-07-14,-4.50,Coffee\n2026-07-14,-4.50,Coffee')
    writeJuly(ctx, czk.id, { file: 'a.csv', bytes: one })

    const b = written(ctx, inputOf(czk.id, { file: 'b.csv', bytes: two }))

    expect(b).toMatchObject({ written: 1, skipped: 1 })
    expect(all(ledger).filter((doc) => doc.description === 'Coffee')).toHaveLength(2)
  })

  test('matches a description with different spacing and case', () => {
    const { ledger, ctx, czk } = withCzk()
    const first = bytesOf('Date,Amount,Description\n2026-07-14,-12.50,Coffee shop')
    const spaced = bytesOf('Date,Amount,Description\n2026-07-14,-12.50,COFFEE   shop')
    const initial = written(ctx, inputOf(czk.id, { file: 'shop.csv', bytes: first }))

    const second = written(ctx, inputOf(czk.id, { file: 'spaced.csv', bytes: spaced }))

    expect(initial).toMatchObject({ written: 1, skipped: 0 })
    expect(second).toMatchObject({ id: null, written: 0, skipped: 1 })
    expect(all(ledger).filter((doc) => doc.description === 'Coffee shop')).toHaveLength(1)
  })

  test('matches an amount written with fewer decimal places', () => {
    const { ledger, ctx, czk } = withCzk()
    writeJuly(ctx, czk.id)
    const shorter = bytesOf('Date,Amount,Description\n2026-07-14,-12.5,Coffee')

    const second = written(ctx, inputOf(czk.id, { file: 'cents.csv', bytes: shorter }))

    expect(second).toMatchObject({ id: null, written: 0, skipped: 1 })
    expect(all(ledger).filter((doc) => doc.description === 'Coffee')).toHaveLength(1)
  })

  test('leaves a row in another currency out and counts it as other', () => {
    const { ledger, ctx, czk } = withCzk()
    const other = bytesOf(
      'Date,Amount,Description,Currency\n2026-07-14,-10.00,Coffee,CZK\n2026-07-20,-20.00,Tea,EUR',
    )
    const answer = written(
      ctx,
      inputOf(czk.id, { file: 'other.csv', bytes: other, mapping: { ...M, currency: 'Currency' } }),
    )

    expect(answer).toMatchObject({ written: 1, skipped: 0, other: 1 })
    expect(all(ledger).map((doc) => doc.description)).toEqual(['Coffee'])
    expect(importDoc(ledger, answer.id)).toMatchObject({ to: '2026-07-14' })
  })

  test('writes nothing when every row is in another currency', () => {
    const { ledger, ctx, czk } = withCzk()
    const other = bytesOf(
      'Date,Amount,Description,Currency\n2026-07-14,-10.00,Coffee,EUR\n2026-07-15,-20.00,Tea,EUR',
    )

    const answer = written(
      ctx,
      inputOf(czk.id, { file: 'other.csv', bytes: other, mapping: { ...M, currency: 'Currency' } }),
    )

    expect(answer).toEqual({ id: null, written: 0, skipped: 0, other: 2, neither: 0 })
    expect(count(ledger, 'transactions')).toBe(0)
    expect(count(ledger, 'imports')).toBe(0)
    expect(ctx.history.nextUndo()).toBeUndefined()
  })
})

describe('writeImport undo and refusals', () => {
  test('records one importFile undo step', () => {
    const { ctx, czk } = withCzk()
    writeJuly(ctx, czk.id)

    expect(nextSteps(ctx).undo).toEqual({ action: 'importFile', file: 'july.csv' })
  })

  test('takes the import and its rows back in one undo, keeping the accounts', () => {
    const { ledger, ctx, czk } = withCzk()
    const answer = writeJuly(ctx, czk.id)
    const rowIds = allDocs(ledger).map((doc) => doc.id)

    ok(undoLast(ctx))

    expect(importDoc(ledger, answer.id).deletedAt).not.toBeNull()
    for (const id of rowIds) {
      expect(spendOf(ledger, id).deletedAt).not.toBeNull()
      expect(spendOf(ledger, id).postings).toEqual([])
    }
    expect(accountAt(ledger, 'expenses:unsorted').deletedAt).toBeNull()
    expect(accountAt(ledger, 'income:unsorted').deletedAt).toBeNull()
  })

  test('puts the same import and rows back on redo', () => {
    const { ledger, ctx, czk } = withCzk()
    const answer = writeJuly(ctx, czk.id)
    const rowIds = allDocs(ledger).map((doc) => doc.id)
    ok(undoLast(ctx))

    ok(redoLast(ctx))

    expect(importDoc(ledger, answer.id).deletedAt).toBeNull()
    expect(
      allDocs(ledger)
        .map((doc) => doc.id)
        .sort(),
    ).toEqual(rowIds.sort())
    expect(all(ledger)).toHaveLength(2)
  })

  test('refuses undo after a row changed since the import', () => {
    const { ledger, ctx, czk } = withCzk()
    const answer = writeJuly(ctx, czk.id)
    const coffee = only(ledger, 'Coffee')
    ok(
      editSpend(ctx, {
        id: coffee.id,
        amount: '12.50',
        description: 'Coffee',
        to: { category: 'food' },
      }),
    )
    // Forget the edit's own step so Undo targets the import at once.
    ctx.history.dropUndo()

    expect(undoLast(ctx)).toEqual({
      ok: false,
      failure: { code: 'CHANGED_SINCE', details: { id: coffee.id } },
    })
    expect(count(ledger, 'imports')).toBe(1)
    expect(importDoc(ledger, answer.id).deletedAt).toBeNull()
    expect(listTransactions(ledger.db)).toHaveLength(2)
  })

  test('refuses an account the ledger lacks without writing', () => {
    const { ctx } = withCzk()
    const absent = randomUUID()

    expect(refused(ctx, inputOf(absent), 'ACCOUNT_NOT_FOUND')).toMatchObject({
      error: 'ACCOUNT_NOT_FOUND',
      detail: { accountId: absent },
    })
  })

  test('refuses an account that is not addable', () => {
    const { ledger, ctx } = withCzk()
    const food = anAccount({ path: 'expenses:food', kind: 'category' })
    ok(applyLocal(ledger, [food], NOW))

    refused(ctx, inputOf(food.id), 'ACCOUNT_NOT_FOUND')
  })

  test('refuses a deleted account', () => {
    const { ledger, ctx } = withCzk()
    const gone = anAccount({ path: 'assets:gone', kind: 'bank', currency: 'CZK' })
    ok(applyLocal(ledger, [gone], NOW))
    ok(applyLocal(ledger, [{ ...gone, deletedAt: NOW }], NOW))

    refused(ctx, inputOf(gone.id), 'ACCOUNT_DELETED')
  })

  test('refuses an account that holds any currency', () => {
    const { ledger, ctx } = withCzk()
    const loose = anAccount({ path: 'assets:loose', kind: 'bank', currency: null })
    ok(applyLocal(ledger, [loose], NOW))

    refused(ctx, inputOf(loose.id), 'ACCOUNT_NOT_LOCKED')
  })

  test('refuses a missing account before an unreadable file', () => {
    const { ctx } = withCzk()
    const bad = new Uint8Array([0xe9])

    refused(ctx, inputOf(randomUUID(), { file: 'bad.csv', bytes: bad }), 'ACCOUNT_NOT_FOUND')
  })

  test('refuses bytes that are not UTF-8', () => {
    const { ledger, ctx, czk } = withCzk()
    const bad = new Uint8Array([...bytesOf('Date,Amount,Description\n2026-07-14,-1,Caf'), 0xe9])

    expect(
      refused(ctx, inputOf(czk.id, { file: 'july.csv', bytes: bad }), 'STATEMENT_UNREADABLE'),
    ).toEqual({
      ok: false,
      error: 'STATEMENT_UNREADABLE',
      detail: { file: 'july.csv' },
    })
    expect(count(ledger, 'transactions')).toBe(0)
  })

  test('refuses a mapped column the header lacks', () => {
    const { ledger, ctx, czk } = withCzk()

    refused(
      ctx,
      inputOf(czk.id, { mapping: { ...M, description: 'Memo' } }),
      'STATEMENT_UNREADABLE',
    )
    expect(count(ledger, 'transactions')).toBe(0)
  })

  test('refuses a row with a bad date', () => {
    const { ledger, ctx, czk } = withCzk()
    const bad = bytesOf('Date,Amount,Description\n14/07/2026,-1.00,Coffee')

    refused(ctx, inputOf(czk.id, { file: 'bad.csv', bytes: bad }), 'STATEMENT_UNREADABLE')
    expect(count(ledger, 'transactions')).toBe(0)
  })

  test('accepts a liability amount mapping through the command', () => {
    const { ctx, czk } = withCzk()

    const answer = call(ctx, inputOf(czk.id, { mapping: OWED_M }))

    expect(answer.ok).toBe(true)
  })

  test('refuses malformed input through the command', () => {
    const { ctx, czk } = withCzk()
    const tooBig = new Uint8Array(MAX_STATEMENT_BYTES + 1)
    const cases = [
      { ...inputOf(czk.id), file: '' },
      { ...inputOf(czk.id), bytes: tooBig },
      { ...inputOf(czk.id), bytes: JULY_TEXT },
      { ...inputOf(czk.id), mapping: { ...M, amount: { kind: 'debit' } } },
    ]

    for (const input of cases) refused(ctx, input, 'INPUT_MALFORMED')
  })
})

describe('rowIds', () => {
  test('computes the golden row id', () => {
    const accountId = '00000000-0000-4000-8000-0000000000a1'
    const rows: StatementRow[] = [
      {
        line: 2,
        date: '2026-07-14',
        amount: '-12.50',
        description: 'Coffee',
        currency: 'CZK',
      },
      {
        line: 3,
        date: '2026-07-15',
        amount: '-4.50',
        description: 'Cafe\u0301  Au LAIT',
        currency: 'CZK',
      },
      {
        line: 4,
        date: '2026-07-15',
        amount: '-4.50',
        description: 'caf\u00e9 au lait',
        currency: 'CZK',
      },
    ]

    expect(rowIds(accountId, rows)).toEqual([
      '8508e7f3-99b8-58c1-be35-fc68a1eb2ba5',
      'f932d096-8f1c-51ce-930f-e72324abec80',
      '75051375-0960-5cfb-892c-066a81cf05ad',
    ])
  })
})

describe('at ten years', { timeout: 120_000 }, () => {
  test('writes 3,000 rows into a ledger of 50,000, timed warm', () => {
    const set = setup(aLedgerOf(50_000))
    const czk = anAccount({ path: 'assets:wise:czk', kind: 'bank', currency: 'CZK' })
    ok(applyLocal(set.ledger, [czk], NOW))
    expect(written(set.ctx, inputOf(czk.id, { file: 'warm.csv', bytes: WARM })).written).toBe(1)
    const year = yearOf(3000)

    const started = performance.now()
    const answer = call(set.ctx, inputOf(czk.id, { file: 'year.csv', bytes: year }))
    const took = performance.now() - started

    expect(answer).toMatchObject({ ok: true, value: { written: 3000, skipped: 0, other: 0 } })
    // About 255 ms warm, bounded about seven times over for a cold or busy runner.
    expect(took).toBeLessThan(1800)
  })

  test('answers 1,500 held rows in a year of 3,000, timed warm', () => {
    const set = setup(aLedgerOf(50_000))
    const czk = anAccount({ path: 'assets:wise:czk', kind: 'bank', currency: 'CZK' })
    ok(applyLocal(set.ledger, [czk], NOW))
    const year = yearOf(3000)
    const firstHalf = yearOf(1500)
    written(set.ctx, inputOf(czk.id, { file: 'first.csv', bytes: firstHalf }))
    knownOf(set.ctx, inputOf(czk.id, { file: 'warm.csv', bytes: WARM }))

    const started = performance.now()
    const lines = knownOf(set.ctx, inputOf(czk.id, { file: 'year.csv', bytes: year }))
    const took = performance.now() - started

    expect(lines).toEqual(Array.from({ length: 1500 }, (_, i) => i + 2))
    // About 24 ms warm, bounded about twenty-five times over for a cold or busy runner.
    expect(took).toBeLessThan(600)
  })

  test('searches held ids by the transactions primary key and never scans', () => {
    const ledger = aLedgerOf(50_000)
    const ids = ledger.db
      .prepare<[], { id: string }>('SELECT id FROM transactions ORDER BY id LIMIT 2')
      .all()
      .map((row) => row.id)

    const plan = recorded(() => heldIds(ledger.db, ids)).map(({ sql, args }) =>
      ledger.db
        .prepare<unknown[], { detail: string }>(`EXPLAIN QUERY PLAN ${sql}`)
        .all(...args)
        .map((row) => row.detail),
    )

    expect(plan).toHaveLength(1)
    const lines = plan[0] ?? []
    expect(
      lines.some((line) => line.startsWith('SEARCH transactions USING') && line.includes('(id=?)')),
    ).toBe(true)
    expect(lines.some((line) => line.startsWith('SCAN transactions'))).toBe(false)
  })
})

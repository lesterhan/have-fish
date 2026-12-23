// Writing the fee beside each imported row: its own spend, its own id, one undo step.

import { cents, format } from '@have-fish/core/money'
import type { Mapping } from '@have-fish/core/statement'
import { describe, expect, test } from 'vitest'
import { applyLocal } from '../../ledger/apply'
import { anAccount, NOW, ok } from '../../ledger/fixtures'
import { undoLast } from '../../undo/steps'
import { spendingIn } from '../reports/reports'
import { removeSpend } from '../spends/spends'
import { accountAt, spendOf } from '../spends/spends.fixtures'
import { listTransactions } from '../spends/transactions'
import { feeIdOf } from './imports'
import { rowIdsLeft } from './listing'
import {
  all,
  bytesOf,
  call,
  importDoc,
  inputOf,
  knownOf,
  M,
  only,
  refused,
  withCzk,
  writeJuly,
} from './statement.fixtures'

const FEE_TEXT = [
  'Date,Amount,Description,Spent,Spent in,Charge,Charge in',
  '2026-07-14,-61.40,Bakery,44.20,USD,0.42,CZK',
  '2026-07-15,-12.50,Tram,,,0.30,',
  '2026-07-16,-8.00,Kiosk,,,,',
  '2026-07-17,-9.00,Cafe,,,0.00,CZK',
].join('\n')
const FEE = bytesOf(FEE_TEXT)
const PAID_ONLY: Mapping = { ...M, paid: { amount: 'Spent', currency: 'Spent in' } }
const BY_FEE: Mapping = {
  ...PAID_ONLY,
  fee: { amount: 'Charge', currency: 'Charge in', on: 'top' },
}
const PART: Mapping = {
  ...BY_FEE,
  fee: { amount: 'Charge', currency: 'Charge in', on: 'part' },
}
const HEADER = FEE_TEXT.slice(0, FEE_TEXT.indexOf('\n'))
const BAKERY_LINE = '2026-07-14,-61.40,Bakery,44.20,USD,0.42,CZK'

function writtenFee() {
  const set = withCzk()
  const answer = writeJuly(set.ctx, set.czk.id, { file: 'fee.csv', bytes: FEE, mapping: BY_FEE })
  return { ...set, answer }
}

function importIdOf(answer: { id: string | null }): string {
  const id = answer.id
  if (id === null) throw new Error('expected an import id')
  return id
}

function sumOn(ledger: Parameters<typeof all>[0], accountId: string): string {
  const sum = all(ledger)
    .flatMap((doc) => doc.postings)
    .filter((posting) => posting.accountId === accountId)
    .reduce((total, posting) => total + cents(posting.amount), 0)
  return format(sum)
}

describe('writeImport writes the fee beside each row', () => {
  test('writes each row and counts its fee', () => {
    const { answer } = writtenFee()

    expect(answer).toEqual({
      id: expect.any(String),
      written: 4,
      skipped: 0,
      other: 0,
      neither: 0,
      fees: 2,
    })
  })

  test('writes a fee as a plain spend from the account into expenses:fees', () => {
    const { ledger, czk } = writtenFee()
    const fees = accountAt(ledger, 'expenses:fees')

    expect(only(ledger, 'Fee for Bakery').postings).toEqual([
      { accountId: fees.id, amount: '0.42', currency: 'CZK' },
      { accountId: czk.id, amount: '-0.42', currency: 'CZK' },
    ])
    expect(only(ledger, 'Fee for Tram').postings).toEqual([
      { accountId: fees.id, amount: '0.30', currency: 'CZK' },
      { accountId: czk.id, amount: '-0.30', currency: 'CZK' },
    ])
  })

  test('leaves the converted purchase’s cost without its fee', () => {
    const { ledger, czk } = writtenFee()

    expect(only(ledger, 'Bakery').postings).toEqual([
      { accountId: accountAt(ledger, 'expenses:unsorted').id, amount: '44.20', currency: 'USD' },
      { accountId: accountAt(ledger, 'equity:conversion').id, amount: '-44.20', currency: 'USD' },
      { accountId: accountAt(ledger, 'equity:conversion').id, amount: '61.40', currency: 'CZK' },
      { accountId: czk.id, amount: '-61.40', currency: 'CZK' },
    ])
  })

  test('sums the account’s postings with each fee on top', () => {
    const { ledger, czk } = writtenFee()

    expect(sumOn(ledger, czk.id)).toBe('-91.62')
  })

  test('writes no fee for a blank or zero fee', () => {
    const { ledger } = writtenFee()
    const descriptions = all(ledger).map((doc) => doc.description)

    expect(descriptions).toHaveLength(6)
    expect(descriptions).not.toContain('Fee for Kiosk')
    expect(descriptions).not.toContain('Fee for Cafe')
  })

  test('puts each fee on its purchase’s day, line and import in its origin', () => {
    const { ledger, answer } = writtenFee()
    const id = importIdOf(answer)
    const fee = only(ledger, 'Fee for Bakery')
    const purchase = only(ledger, 'Bakery')

    expect(fee.date).toBe('2026-07-14')
    expect(fee.origin).toMatchObject({ file: 'fee.csv', line: 2, text: 'Bakery', importId: id })
    expect(purchase.origin).toMatchObject({ importId: id })
  })

  test('shows the fee as a spend and the converted purchase as converted', () => {
    const { ledger } = writtenFee()
    const rows = listTransactions(ledger.db)

    expect(rows.find((row) => row.description === 'Fee for Bakery')?.shape).toBe('spend')
    expect(rows.find((row) => row.description === 'Bakery')?.shape).toBe('converted')
  })

  test('makes expenses:fees a category with a system origin', () => {
    const { ledger } = writtenFee()
    const fees = accountAt(ledger, 'expenses:fees')

    expect(fees.kind).toBe('category')
    expect(fees.origin).toMatchObject({ source: 'system' })
  })

  test('posts to an expenses:fees account that is already there', () => {
    const set = withCzk()
    const existing = anAccount({ path: 'expenses:fees', kind: 'category' })
    ok(applyLocal(set.ledger, [existing], NOW))

    writeJuly(set.ctx, set.czk.id, { file: 'fee.csv', bytes: FEE, mapping: BY_FEE })

    expect(only(set.ledger, 'Fee for Bakery').postings[0]?.accountId).toBe(existing.id)
    expect(only(set.ledger, 'Fee for Tram').postings[0]?.accountId).toBe(existing.id)
    expect(accountAt(set.ledger, 'expenses:fees').id).toBe(existing.id)
  })

  test('leaves only purchases to sort, never a fee', () => {
    const { ledger, answer } = writtenFee()
    const id = importIdOf(answer)

    const names = rowIdsLeft(ledger.db, id)
      .map((rowId) => spendOf(ledger, rowId).description)
      .sort()

    expect(names).toEqual(['Bakery', 'Cafe', 'Kiosk', 'Tram'])
  })

  test('takes the purchases and fees back in one undo', () => {
    const { ledger, ctx, answer } = writtenFee()
    const id = importIdOf(answer)
    const ids = all(ledger).map((doc) => doc.id)
    expect(ids).toHaveLength(6)

    ok(undoLast(ctx))

    expect(importDoc(ledger, id).deletedAt).not.toBeNull()
    expect(all(ledger)).toEqual([])
    for (const rowId of ids) expect(spendOf(ledger, rowId).deletedAt).not.toBeNull()
  })

  test('takes a part-of fee off the purchase’s amount', () => {
    const { ledger, ctx, czk } = withCzk()
    writeJuly(ctx, czk.id, { file: 'fee.csv', bytes: FEE, mapping: PART })
    const postingOn = (description: string) =>
      only(ledger, description).postings.find((posting) => posting.accountId === czk.id)?.amount

    expect(postingOn('Bakery')).toBe('-60.98')
    expect(
      only(ledger, 'Bakery').postings.find((posting) => posting.currency === 'USD')?.amount,
    ).toBe('44.20')
    expect(postingOn('Tram')).toBe('-12.20')
    expect(only(ledger, 'Fee for Bakery').postings[0]?.amount).toBe('0.42')
    expect(only(ledger, 'Fee for Tram').postings[0]?.amount).toBe('0.30')
    expect(sumOn(ledger, czk.id)).toBe('-90.90')
  })

  test('writes no fee on a second import of the same file', () => {
    const { ledger, ctx, czk } = withCzk()
    writeJuly(ctx, czk.id, { file: 'fee.csv', bytes: FEE, mapping: BY_FEE })

    const second = writeJuly(ctx, czk.id, { file: 'fee.csv', bytes: FEE, mapping: BY_FEE })

    expect(second).toEqual({ id: null, written: 0, skipped: 4, other: 0, neither: 0 })
    expect(all(ledger)).toHaveLength(6)
  })

  test('keeps a fee’s id when the fee changes', () => {
    const { ctx, czk } = withCzk()
    writeJuly(ctx, czk.id, { file: 'fee.csv', bytes: FEE, mapping: BY_FEE })
    const changed = bytesOf(FEE_TEXT.replace('0.42', '0.50'))

    expect(
      knownOf(ctx, inputOf(czk.id, { file: 'fee.csv', bytes: changed, mapping: BY_FEE })),
    ).toContain(2)
    expect(writeJuly(ctx, czk.id, { file: 'fee.csv', bytes: changed, mapping: BY_FEE })).toEqual({
      id: null,
      written: 0,
      skipped: 4,
      other: 0,
      neither: 0,
    })
  })

  test('writes each fee with an id made from its purchase’s id', () => {
    const { ledger } = writtenFee()

    expect(only(ledger, 'Fee for Bakery').id).toBe(feeIdOf(only(ledger, 'Bakery').id))
    expect(only(ledger, 'Fee for Tram').id).toBe(feeIdOf(only(ledger, 'Tram').id))
  })

  test('writes no fee for the same bytes under another file name', () => {
    const { ledger, ctx, czk } = writtenFee()

    const second = writeJuly(ctx, czk.id, { file: 'other.csv', bytes: FEE, mapping: BY_FEE })

    expect(second).toEqual({ id: null, written: 0, skipped: 4, other: 0, neither: 0 })
    expect(all(ledger)).toHaveLength(6)
  })

  test('gives each of two identical purchases its own fee', () => {
    const { ledger, ctx, czk } = withCzk()
    const twins = bytesOf([HEADER, BAKERY_LINE, BAKERY_LINE].join('\n'))

    const answer = writeJuly(ctx, czk.id, { file: 'fee.csv', bytes: twins, mapping: BY_FEE })

    expect(answer).toEqual({
      id: expect.any(String),
      written: 2,
      skipped: 0,
      other: 0,
      neither: 0,
      fees: 2,
    })
    const fees = all(ledger).filter((doc) => doc.description === 'Fee for Bakery')
    expect(fees).toHaveLength(2)
    expect(new Set(fees.map((fee) => fee.id)).size).toBe(2)
  })

  test('pins the golden fee id', () => {
    expect(feeIdOf('00000000-0000-4000-8000-0000000000b1')).toBe(
      '40fccfb0-bcfc-58e0-a395-105a45070e03',
    )
  })

  test('writes a fee whose purchase the ledger holds alone in the new import', () => {
    const { ledger, ctx, czk } = withCzk()
    const first = writeJuly(ctx, czk.id, { file: 'fee.csv', bytes: FEE, mapping: PAID_ONLY })
    const second = writeJuly(ctx, czk.id, { file: 'fee.csv', bytes: FEE, mapping: BY_FEE })
    const secondId = importIdOf(second)

    expect(second).toEqual({
      id: expect.any(String),
      written: 0,
      skipped: 4,
      other: 0,
      neither: 0,
      fees: 2,
    })
    expect(importDoc(ledger, secondId)).toMatchObject({ written: 0, skipped: 4 })
    expect(only(ledger, 'Fee for Bakery').origin).toMatchObject({ importId: secondId })
    expect(only(ledger, 'Bakery').origin).toMatchObject({ importId: first.id })
  })

  test('answers only rows whose purchase and fee are held as known', () => {
    const { ctx, czk } = withCzk()
    writeJuly(ctx, czk.id, { file: 'fee.csv', bytes: FEE, mapping: PAID_ONLY })
    const input = inputOf(czk.id, { file: 'fee.csv', bytes: FEE, mapping: BY_FEE })

    expect(knownOf(ctx, input)).toEqual([4, 5])
    writeJuly(ctx, czk.id, { file: 'fee.csv', bytes: FEE, mapping: BY_FEE })
    expect(knownOf(ctx, input)).toEqual([2, 3, 4, 5])
  })

  test('undoing the fees-only import removes only its fees', () => {
    const { ledger, ctx, czk } = withCzk()
    const first = writeJuly(ctx, czk.id, { file: 'fee.csv', bytes: FEE, mapping: PAID_ONLY })
    const second = writeJuly(ctx, czk.id, { file: 'fee.csv', bytes: FEE, mapping: BY_FEE })
    const secondId = importIdOf(second)
    const firstId = importIdOf(first)

    ok(undoLast(ctx))

    expect(importDoc(ledger, secondId).deletedAt).not.toBeNull()
    expect(importDoc(ledger, firstId).deletedAt).toBeNull()
    expect(all(ledger)).toHaveLength(4)
    expect(all(ledger).filter((doc) => doc.description.startsWith('Fee for'))).toEqual([])
  })

  test('keeps an undone fee’s id held so the same file writes no fee', () => {
    const { ledger, ctx, czk } = withCzk()
    writeJuly(ctx, czk.id, { file: 'fee.csv', bytes: FEE, mapping: PAID_ONLY })
    writeJuly(ctx, czk.id, { file: 'fee.csv', bytes: FEE, mapping: BY_FEE })
    ok(undoLast(ctx))
    const input = inputOf(czk.id, { file: 'fee.csv', bytes: FEE, mapping: BY_FEE })

    expect(knownOf(ctx, input)).toEqual([2, 3, 4, 5])
    expect(writeJuly(ctx, czk.id, { file: 'fee.csv', bytes: FEE, mapping: BY_FEE })).toEqual({
      id: null,
      written: 0,
      skipped: 4,
      other: 0,
      neither: 0,
    })
    expect(all(ledger)).toHaveLength(4)
    expect(all(ledger).filter((doc) => doc.description.startsWith('Fee for'))).toEqual([])
  })

  test('writes no fee alone beside a live purchase with a part-of fee', () => {
    const { ledger, ctx, czk } = withCzk()
    writeJuly(ctx, czk.id, { file: 'fee.csv', bytes: FEE, mapping: PAID_ONLY })
    const partInput = inputOf(czk.id, { file: 'fee.csv', bytes: FEE, mapping: PART })

    expect(knownOf(ctx, partInput)).toEqual([2, 3, 4, 5])
    expect(writeJuly(ctx, czk.id, { file: 'fee.csv', bytes: FEE, mapping: PART })).toEqual({
      id: null,
      written: 0,
      skipped: 4,
      other: 0,
      neither: 0,
    })
    expect(
      all(ledger)
        .map((doc) => doc.description)
        .sort(),
    ).toEqual(['Bakery', 'Cafe', 'Kiosk', 'Tram'])
    expect(sumOn(ledger, czk.id)).toBe('-90.90')
  })

  test('writes no fee alone beside an undone purchase', () => {
    const { ledger, ctx, czk } = withCzk()
    writeJuly(ctx, czk.id, { file: 'fee.csv', bytes: FEE, mapping: PAID_ONLY })
    ok(undoLast(ctx))

    expect(knownOf(ctx, inputOf(czk.id, { file: 'fee.csv', bytes: FEE, mapping: BY_FEE }))).toEqual(
      [2, 3, 4, 5],
    )
    expect(knownOf(ctx, inputOf(czk.id, { file: 'fee.csv', bytes: FEE, mapping: PART }))).toEqual([
      2, 3, 4, 5,
    ])
    expect(writeJuly(ctx, czk.id, { file: 'fee.csv', bytes: FEE, mapping: BY_FEE })).toEqual({
      id: null,
      written: 0,
      skipped: 4,
      other: 0,
      neither: 0,
    })
    expect(writeJuly(ctx, czk.id, { file: 'fee.csv', bytes: FEE, mapping: PART })).toEqual({
      id: null,
      written: 0,
      skipped: 4,
      other: 0,
      neither: 0,
    })
    expect(all(ledger)).toEqual([])
  })

  test('writes no fee alone beside a purchase removed as a spend, and one beside a live one', () => {
    const { ledger, ctx, czk } = withCzk()
    writeJuly(ctx, czk.id, { file: 'fee.csv', bytes: FEE, mapping: PAID_ONLY })
    ok(removeSpend(ctx, { id: only(ledger, 'Bakery').id }))
    const input = inputOf(czk.id, { file: 'fee.csv', bytes: FEE, mapping: BY_FEE })

    expect(knownOf(ctx, input)).toEqual([2, 4, 5])
    const answer = writeJuly(ctx, czk.id, { file: 'fee.csv', bytes: FEE, mapping: BY_FEE })

    expect(answer).toEqual({
      id: expect.any(String),
      written: 0,
      skipped: 4,
      other: 0,
      neither: 0,
      fees: 1,
    })
    const descriptions = all(ledger).map((doc) => doc.description)
    expect(descriptions).toContain('Fee for Tram')
    expect(descriptions).not.toContain('Fee for Bakery')
  })

  test('leaves out a row whose fee is in a third currency and writes the rest', () => {
    const { ledger, ctx, czk } = withCzk()
    const other = bytesOf(
      FEE_TEXT.replace(BAKERY_LINE, '2026-07-14,-61.40,Bakery,44.20,USD,0.42,EUR'),
    )

    const answer = writeJuly(ctx, czk.id, { file: 'fee.csv', bytes: other, mapping: BY_FEE })

    expect(answer).toEqual({
      id: expect.any(String),
      written: 3,
      skipped: 0,
      other: 0,
      neither: 1,
      fees: 1,
    })
    const descriptions = all(ledger).map((doc) => doc.description)
    expect(descriptions).not.toContain('Bakery')
    expect(descriptions).not.toContain('Fee for Bakery')
  })

  test('adds up a year of fees under the fees category of spending', () => {
    const { ledger, ctx, czk } = withCzk('CZK')
    const lines = ['Date,Amount,Description,Charge']
    for (let month = 1; month <= 12; month++) {
      lines.push(`2026-${String(month).padStart(2, '0')}-05,-20.00,Rent,1.25`)
    }
    const mapping: Mapping = {
      ...M,
      fee: { amount: 'Charge', currency: null, on: 'top' },
    }
    writeJuly(ctx, czk.id, {
      file: 'year.csv',
      bytes: bytesOf(lines.join('\n')),
      mapping,
    })

    const report = ok(spendingIn(ledger.db, { start: '2026-01-01', end: '2026-12-31' }))
    const fees = report.spent.filter((entry) => entry.category === 'fees')

    expect(fees).toHaveLength(12)
    expect(fees.every((entry) => entry.mark === 'exact')).toBe(true)
    const total = fees.reduce((sum, entry) => sum + cents(entry.amount), 0)
    expect(format(total)).toBe('15.00')
  })

  test('refuses a file whose mapped fee code column is not in the header', () => {
    const { ledger, ctx, czk } = withCzk()
    const mapping: Mapping = {
      ...BY_FEE,
      fee: { amount: 'Charge', currency: 'Code', on: 'top' },
    }

    refused(ctx, inputOf(czk.id, { bytes: FEE, mapping }), 'STATEMENT_UNREADABLE')

    expect(all(ledger)).toEqual([])
  })

  test('takes a fee mapping with a null code and refuses a missing or unknown answer', () => {
    const { ctx, czk } = withCzk()
    const valid = inputOf(czk.id, { bytes: FEE, mapping: BY_FEE })
    const nullCode: Mapping = {
      ...BY_FEE,
      fee: { amount: 'Charge', currency: null, on: 'top' },
    }

    expect(call(ctx, inputOf(czk.id, { bytes: FEE, mapping: nullCode }))).toMatchObject({
      ok: true,
    })
    const missingAnswer = {
      ...valid,
      mapping: { ...BY_FEE, fee: { amount: 'Charge', currency: null } },
    }
    const unknownAnswer = {
      ...valid,
      mapping: { ...BY_FEE, fee: { amount: 'Charge', currency: null, on: 'inside' } },
    }
    expect(call(ctx, missingAnswer)).toMatchObject({ ok: false, error: 'INPUT_MALFORMED' })
    expect(call(ctx, unknownAnswer)).toMatchObject({ ok: false, error: 'INPUT_MALFORMED' })
    expect(call(ctx, valid)).toMatchObject({ ok: true })
  })

  test('refuses a file whose fee code is unknown', () => {
    const { ledger, ctx, czk } = withCzk()
    const unknown = bytesOf(
      FEE_TEXT.replace(BAKERY_LINE, '2026-07-14,-61.40,Bakery,44.20,USD,0.42,XYZ'),
    )

    refused(
      ctx,
      inputOf(czk.id, { file: 'fee.csv', bytes: unknown, mapping: BY_FEE }),
      'STATEMENT_UNREADABLE',
    )

    expect(all(ledger)).toEqual([])
  })
})

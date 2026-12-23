// Writing rows that paid in another currency: converted spends, keeping the ids they had.

import type { Mapping } from '@have-fish/core/statement'
import { describe, expect, test } from 'vitest'
import { ok } from '../../ledger/fixtures'
import { undoLast } from '../../undo/steps'
import { editSpend } from '../spends/spends'
import { accountAt, spendOf } from '../spends/spends.fixtures'
import { listTransactions } from '../spends/transactions'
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

const PAID_TEXT = [
  'Date,Amount,Description,Spent,Spent in',
  '2026-07-14,-250.00,Bakery,10.00,EUR',
  '2026-07-15,-230.00,Ramen,1500,JPY',
  '2026-07-16,-40.00,Tram,40.00,CZK',
].join('\n')
const PAID = bytesOf(PAID_TEXT)
const BY_PAID: Mapping = { ...M, paid: { amount: 'Spent', currency: 'Spent in' } }

function writePaid() {
  const set = withCzk()
  const answer = writeJuly(set.ctx, set.czk.id, {
    file: 'paid.csv',
    bytes: PAID,
    mapping: BY_PAID,
  })
  return { ...set, answer }
}

describe('writeImport writes what a row paid in another currency', () => {
  test('writes a converted spend with its four postings and counts it', () => {
    const { ledger, ctx, czk, answer } = writePaid()

    expect(answer).toEqual({ id: expect.any(String), written: 3, skipped: 0, other: 0, neither: 0 })
    expect(only(ledger, 'Bakery').postings).toEqual([
      { accountId: accountAt(ledger, 'expenses:unsorted').id, amount: '10.00', currency: 'EUR' },
      { accountId: accountAt(ledger, 'equity:conversion').id, amount: '-10.00', currency: 'EUR' },
      { accountId: accountAt(ledger, 'equity:conversion').id, amount: '250.00', currency: 'CZK' },
      { accountId: czk.id, amount: '-250.00', currency: 'CZK' },
    ])
  })

  test('gives the converted row the converted shape and a plain row the spend shape', () => {
    const { ledger } = writePaid()

    const rows = listTransactions(ledger.db)
    expect(rows.find((row) => row.description === 'Bakery')?.shape).toBe('converted')
    expect(rows.find((row) => row.description === 'Tram')?.shape).toBe('spend')
  })

  test('writes a row paid in the account’s own currency as a plain spend', () => {
    const { ledger, czk } = writePaid()

    expect(only(ledger, 'Tram').postings).toEqual([
      { accountId: accountAt(ledger, 'expenses:unsorted').id, amount: '40.00', currency: 'CZK' },
      { accountId: czk.id, amount: '-40.00', currency: 'CZK' },
    ])
  })

  test('keeps the ids of rows imported before and skips them on a second import', () => {
    const { ledger, ctx, czk } = withCzk()
    expect(writeJuly(ctx, czk.id, { file: 'paid.csv', bytes: PAID, mapping: M })).toMatchObject({
      written: 3,
      skipped: 0,
    })

    expect(
      writeJuly(ctx, czk.id, { file: 'paid.csv', bytes: PAID, mapping: BY_PAID }),
    ).toEqual({ id: null, written: 0, skipped: 3, other: 0, neither: 0 })
    expect(only(ledger, 'Bakery').postings).toEqual([
      { accountId: accountAt(ledger, 'expenses:unsorted').id, amount: '250.00', currency: 'CZK' },
      { accountId: czk.id, amount: '-250.00', currency: 'CZK' },
    ])
    expect(knownOf(ctx, inputOf(czk.id, { bytes: PAID, mapping: BY_PAID }))).toEqual([2, 3, 4])
  })

  test('makes one conversion account for two converted rows in a file', () => {
    const { ledger } = writePaid()

    const conversion = accountAt(ledger, 'equity:conversion')
    expect(conversion).toMatchObject({ kind: 'conversion', origin: { source: 'system' } })
    for (const description of ['Bakery', 'Ramen']) {
      expect(only(ledger, description).postings.map((posting) => posting.accountId)).toContain(
        conversion.id,
      )
    }
  })

  test('undoes the import and its converted rows together, keeping the conversion account', () => {
    const { ledger, ctx, answer } = writePaid()
    const rows = ['Bakery', 'Ramen', 'Tram'].map((name) => only(ledger, name))
    if (answer.id === null) throw new Error('expected an import id')

    ok(undoLast(ctx))

    expect(importDoc(ledger, answer.id).deletedAt).not.toBeNull()
    for (const row of rows) {
      expect(spendOf(ledger, row.id).deletedAt).not.toBeNull()
      expect(spendOf(ledger, row.id).postings).toEqual([])
    }
    expect(accountAt(ledger, 'equity:conversion').deletedAt).toBeNull()
  })

  test('keeps a converted row converted when I give it a category', () => {
    const { ledger, ctx, czk, answer } = writePaid()
    const bakery = only(ledger, 'Bakery')
    if (answer.id === null) throw new Error('expected an import id')
    expect(rowIdsLeft(ledger.db, answer.id)).toContain(bakery.id)

    ok(
      editSpend(ctx, {
        id: bakery.id,
        amount: '10.00',
        description: 'Bakery',
        to: { category: 'food' },
      }),
    )

    expect(listTransactions(ledger.db).find((row) => row.id === bakery.id)?.shape).toBe('converted')
    expect(only(ledger, 'Bakery').postings).toEqual([
      { accountId: accountAt(ledger, 'expenses:food').id, amount: '10.00', currency: 'EUR' },
      { accountId: accountAt(ledger, 'equity:conversion').id, amount: '-10.00', currency: 'EUR' },
      { accountId: accountAt(ledger, 'equity:conversion').id, amount: '250.00', currency: 'CZK' },
      { accountId: czk.id, amount: '-250.00', currency: 'CZK' },
    ])
    expect(rowIdsLeft(ledger.db, answer.id)).not.toContain(bakery.id)
  })

  test('refuses a paid column the header lacks and writes nothing', () => {
    const { ledger, ctx, czk } = withCzk()

    refused(
      ctx,
      inputOf(czk.id, {
        bytes: PAID,
        mapping: { ...M, paid: { amount: 'Spent', currency: 'Code' } },
      }),
      'STATEMENT_UNREADABLE',
    )
    expect(all(ledger)).toEqual([])
  })

  test('accepts a paid mapping through the command and refuses bad paid ones', () => {
    const { ctx, czk } = withCzk()
    const base = inputOf(czk.id, { bytes: PAID, mapping: BY_PAID })

    expect(call(ctx, base)).toMatchObject({ ok: true })
    refused(
      ctx,
      { ...base, mapping: { ...BY_PAID, paid: { amount: 'Spent' } } },
      'INPUT_MALFORMED',
    )
    refused(
      ctx,
      {
        ...base,
        mapping: { ...BY_PAID, paid: { amount: 'Spent', currency: 'Spent in', rate: 'Rate' } },
      },
      'INPUT_MALFORMED',
    )
  })

  test('refuses a file whose paid code the ledger doesn’t know and writes nothing', () => {
    const { ledger, ctx, czk } = withCzk()
    const bytes = bytesOf(PAID_TEXT.replace('Bakery,10.00,EUR', 'Bakery,10.00,XYZ'))

    refused(
      ctx,
      inputOf(czk.id, { file: 'paid.csv', bytes, mapping: BY_PAID }),
      'STATEMENT_UNREADABLE',
    )
    expect(all(ledger)).toEqual([])
  })
})

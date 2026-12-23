import type { Mapping } from '@have-fish/core/statement'
import { describe, expect, test } from 'vitest'
import { accountAt, count } from '../spends/spends.fixtures'
import {
  all,
  bytesOf,
  call,
  importDoc,
  inputOf,
  M,
  NEUTRAL_TEXT,
  only,
  refused,
  TYPED_M,
  TYPED_TEXT,
  withCzk,
  writeJuly,
} from './statement.fixtures'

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

const STATUS_TEXT =
  'Date,Amount,Description,Status\n2026-07-14,-12.50,Coffee,DONE\n2026-07-15,-40.00,Lamp,HELD'
const BY_STATUS: Mapping = { ...M, status: { column: 'Status', through: ['DONE'] } }

describe('writeImport leaves out rows whose status didn’t go through', () => {
  test('writes the rows whose status went through and counts the rest as neither', () => {
    const { ledger, ctx, czk } = withCzk()
    const answer = writeJuly(ctx, czk.id, { bytes: bytesOf(STATUS_TEXT), mapping: BY_STATUS })

    expect(answer).toMatchObject({ written: 1, skipped: 0, other: 0, neither: 1 })
    expect(all(ledger).map((doc) => doc.description)).not.toContain('Lamp')
    expect(importDoc(ledger, answer.id)).toMatchObject({ written: 1, skipped: 0 })
  })

  test('writes a row a later file says went through', () => {
    const { ledger, ctx, czk } = withCzk()
    writeJuly(ctx, czk.id, { bytes: bytesOf(STATUS_TEXT), mapping: BY_STATUS })
    const later = STATUS_TEXT.replace('HELD', 'DONE')

    const answer = writeJuly(ctx, czk.id, { bytes: bytesOf(later), mapping: BY_STATUS })

    expect(answer).toMatchObject({ written: 1, skipped: 1, other: 0, neither: 0 })
    expect(all(ledger).map((doc) => doc.description)).toContain('Lamp')
  })

  test('refuses a status column the header lacks and writes nothing', () => {
    const { ledger, ctx, czk } = withCzk()
    const mapping: Mapping = {
      ...M,
      status: { column: 'State', through: ['DONE'] },
    }

    refused(
      ctx,
      inputOf(czk.id, { bytes: bytesOf(STATUS_TEXT), mapping }),
      'STATEMENT_UNREADABLE',
    )
    expect(count(ledger, 'transactions')).toBe(0)
  })

  test('accepts a status mapping through the command and refuses bad status words or keys', () => {
    const { ctx, czk } = withCzk()

    const answer = call(ctx, inputOf(czk.id, { bytes: bytesOf(STATUS_TEXT), mapping: BY_STATUS }))
    expect(answer.ok).toBe(true)

    const cases = [
      {
        file: 'july.csv',
        bytes: bytesOf(STATUS_TEXT),
        accountId: czk.id,
        mapping: { ...M, status: { column: 'Status', through: [''] } },
      },
      {
        file: 'july.csv',
        bytes: bytesOf(STATUS_TEXT),
        accountId: czk.id,
        mapping: { ...M, status: { column: 'Status', through: ['DONE'], words: [] } },
      },
    ]
    for (const input of cases) refused(ctx, input, 'INPUT_MALFORMED')
  })
})

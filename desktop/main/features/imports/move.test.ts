// Writing a move between two accounts of mine: one exchange, its own id, its fee beside it.

import type { AccountDoc } from '@have-fish/core/documents'
import type { FeeOn, StatementRow } from '@have-fish/core/statement'
import { describe, expect, test } from 'vitest'
import { applyLocal } from '../../ledger/apply'
import { anAccount, aSpendIn, NOW, ok } from '../../ledger/fixtures'
import { undoLast } from '../../undo/steps'
import { removeSpend } from '../spends/spends'
import { accountAt } from '../spends/spends.fixtures'
import { listTransactions } from '../spends/transactions'
import { feeIdOf, rowIds } from './imports'
import { listImports, rowIdsLeft } from './listing'
import {
  addBank,
  all,
  bytesOf,
  call,
  type FileInput,
  importDoc,
  inputOf,
  knownOf,
  only,
  sumOn,
  TYPED_M,
  withCzk,
  writeJuly,
} from './statement.fixtures'

const MOVE_TEXT = [
  'Date,Amount,Description,Type,Got,Got in,Charge',
  '2026-07-14,12.50,Coffee,OUT,,,',
  '2026-07-15,400.00,To my dollars,NEUTRAL,24.00,CAD,5.00',
  '2026-07-16,40.00,Gift,IN,,,',
].join('\n')
const MOVE = bytesOf(MOVE_TEXT)
const TRANSFER = bytesOf(MOVE_TEXT.replace('NEUTRAL,24.00,CAD,5.00', 'NEUTRAL,,,5.00'))
const HEADER = MOVE_TEXT.slice(0, MOVE_TEXT.indexOf('\n'))

function withCad() {
  const set = withCzk()
  const cad = anAccount({ path: 'assets:wise:cad', kind: 'bank', currency: 'CAD' })
  ok(applyLocal(set.ledger, [cad], NOW))
  return { ...set, cad }
}

function withCzk2() {
  const set = withCzk()
  return { ...set, czk2: addBank(set.ledger, 'assets:wise:czk2', 'CZK') }
}

function movingTo(
  to: AccountDoc,
  on?: FeeOn,
  word = 'NEUTRAL',
): Pick<Required<FileInput>, 'mapping' | 'byCurrency'> {
  if (to.currency === null) throw new Error('a move reaches an account that holds a currency')
  return {
    mapping: {
      ...TYPED_M,
      amount: {
        kind: 'direction',
        column: 'Amount',
        direction: 'Type',
        outWord: 'OUT',
        inWord: 'IN',
        move: { word },
      },
      paid: { amount: 'Got', currency: 'Got in' },
      ...(on === undefined ? {} : { fee: { amount: 'Charge', currency: null, on } }),
    },
    byCurrency: [{ currency: to.currency, accountId: to.id }],
  }
}

function importIdOf(answer: { id: string | null }): string {
  const id = answer.id
  if (id === null) throw new Error('expected an import id')
  return id
}

describe('writeImport writes a move into the other account', () => {
  test('writes a move and counts it in the answer and import document', () => {
    const { ledger, ctx, czk, cad } = withCad()
    const answer = writeJuly(ctx, czk.id, {
      file: 'move.csv',
      bytes: MOVE,
      ...movingTo(cad),
    })

    expect(answer).toEqual({
      id: expect.any(String),
      written: 3,
      skipped: 0,
      other: 0,
      neither: 0,
      moves: 1,
    })
    expect(importDoc(ledger, answer.id)).toMatchObject({ written: 3, skipped: 0 })
  })

  test('writes a move as an exchange through the conversion account', () => {
    const { ledger, ctx, czk, cad } = withCad()
    writeJuly(ctx, czk.id, { file: 'move.csv', bytes: MOVE, ...movingTo(cad) })
    const conversion = accountAt(ledger, 'equity:conversion')

    expect(only(ledger, 'To my dollars').postings).toEqual([
      { accountId: cad.id, amount: '24.00', currency: 'CAD' },
      { accountId: conversion.id, amount: '-24.00', currency: 'CAD' },
      { accountId: conversion.id, amount: '400.00', currency: 'CZK' },
      { accountId: czk.id, amount: '-400.00', currency: 'CZK' },
    ])
  })

  test('gives a move the exchange shape', () => {
    const { ledger, ctx, czk, cad } = withCad()
    writeJuly(ctx, czk.id, { file: 'move.csv', bytes: MOVE, ...movingTo(cad) })

    const shape = listTransactions(ledger.db).find(
      (row) => row.description === 'To my dollars',
    )?.shape
    expect(shape).toBe('exchange')
  })

  test('takes what left from this account and puts what arrived into the other', () => {
    const { ledger, ctx, czk, cad } = withCad()
    writeJuly(ctx, czk.id, { file: 'move.csv', bytes: MOVE, ...movingTo(cad) })

    expect(sumOn(ledger, czk.id)).toBe('-372.50')
    expect(sumOn(ledger, cad.id)).toBe('24.00')
  })

  test('leaves no move to sort', () => {
    const { ledger, ctx, czk, cad } = withCad()
    const answer = writeJuly(ctx, czk.id, {
      file: 'move.csv',
      bytes: MOVE,
      ...movingTo(cad),
    })
    const left = new Set(rowIdsLeft(ledger.db, importIdOf(answer)))
    const names = all(ledger)
      .filter((doc) => left.has(doc.id))
      .map((doc) => doc.description)
      .sort()

    expect(names).toEqual(['Coffee', 'Gift'])
  })

  test('writes a fee on top beside the move and counts it', () => {
    const { ledger, ctx, czk, cad } = withCad()
    const answer = writeJuly(ctx, czk.id, {
      file: 'move.csv',
      bytes: MOVE,
      ...movingTo(cad, 'top'),
    })
    const fees = accountAt(ledger, 'expenses:fees')

    expect(answer).toMatchObject({ written: 3, moves: 1, fees: 1 })
    expect(only(ledger, 'Fee for To my dollars').postings).toEqual([
      { accountId: fees.id, amount: '5.00', currency: 'CZK' },
      { accountId: czk.id, amount: '-5.00', currency: 'CZK' },
    ])
    expect(sumOn(ledger, czk.id)).toBe('-377.50')
  })

  test('makes a move’s fee id from the move’s id', () => {
    const { ledger, ctx, czk, cad } = withCad()
    writeJuly(ctx, czk.id, { file: 'move.csv', bytes: MOVE, ...movingTo(cad, 'top') })

    expect(only(ledger, 'Fee for To my dollars').id).toBe(feeIdOf(only(ledger, 'To my dollars').id))
  })

  test('takes a part-of fee off the move’s amount', () => {
    const { ledger, ctx, czk, cad } = withCad()
    writeJuly(ctx, czk.id, { file: 'move.csv', bytes: MOVE, ...movingTo(cad, 'part') })
    const postings = only(ledger, 'To my dollars').postings

    expect(postings.find((posting) => posting.accountId === czk.id)?.amount).toBe('-395.00')
    expect(postings.find((posting) => posting.accountId === cad.id)?.amount).toBe('24.00')
    expect(only(ledger, 'Fee for To my dollars').postings[0]?.amount).toBe('5.00')
    expect(sumOn(ledger, czk.id)).toBe('-372.50')
  })

  test('skips a move on a second import and leaves no moves key', () => {
    const { ledger, ctx, czk, cad } = withCad()
    writeJuly(ctx, czk.id, { file: 'move.csv', bytes: MOVE, ...movingTo(cad) })
    const second = writeJuly(ctx, czk.id, {
      file: 'move.csv',
      bytes: MOVE,
      ...movingTo(cad),
    })

    expect(second).toEqual({ id: null, written: 0, skipped: 3, other: 0, neither: 0 })
    expect(all(ledger)).toHaveLength(3)
  })

  test('writes no move and no fee twice', () => {
    const { ledger, ctx, czk, cad } = withCad()
    writeJuly(ctx, czk.id, { file: 'move.csv', bytes: MOVE, ...movingTo(cad, 'top') })
    const second = writeJuly(ctx, czk.id, {
      file: 'move.csv',
      bytes: MOVE,
      ...movingTo(cad, 'top'),
    })

    expect(second).toEqual({ id: null, written: 0, skipped: 3, other: 0, neither: 0 })
    expect(all(ledger).filter((doc) => doc.description === 'Fee for To my dollars')).toHaveLength(1)
  })

  test('writes a fee on top alone beside a live move', () => {
    const { ledger, ctx, czk, cad } = withCad()
    const first = writeJuly(ctx, czk.id, {
      file: 'move.csv',
      bytes: MOVE,
      ...movingTo(cad),
    })
    expect(first).toMatchObject({ moves: 1 })
    const input = inputOf(czk.id, {
      file: 'move.csv',
      bytes: MOVE,
      ...movingTo(cad, 'top'),
    })
    expect(knownOf(ctx, input)).toEqual([2, 4])
    const movePostings = only(ledger, 'To my dollars').postings
    const second = writeJuly(ctx, czk.id, {
      file: 'move.csv',
      bytes: MOVE,
      ...movingTo(cad, 'top'),
    })
    const fees = accountAt(ledger, 'expenses:fees')

    expect(second).toEqual({
      id: expect.any(String),
      written: 0,
      skipped: 3,
      other: 0,
      neither: 0,
      fees: 1,
    })
    expect(only(ledger, 'Fee for To my dollars').postings).toEqual([
      { accountId: fees.id, amount: '5.00', currency: 'CZK' },
      { accountId: czk.id, amount: '-5.00', currency: 'CZK' },
    ])
    expect(only(ledger, 'To my dollars').postings).toEqual(movePostings)
    expect(sumOn(ledger, czk.id)).toBe('-377.50')
    expect(knownOf(ctx, input)).toEqual([2, 3, 4])
  })

  test('skips a part-of fee beside a live move', () => {
    const { ledger, ctx, czk, cad } = withCad()
    writeJuly(ctx, czk.id, { file: 'move.csv', bytes: MOVE, ...movingTo(cad) })
    const input = inputOf(czk.id, {
      file: 'move.csv',
      bytes: MOVE,
      ...movingTo(cad, 'part'),
    })
    expect(knownOf(ctx, input)).toEqual([2, 3, 4])
    const second = writeJuly(ctx, czk.id, {
      file: 'move.csv',
      bytes: MOVE,
      ...movingTo(cad, 'part'),
    })

    expect(second).toEqual({ id: null, written: 0, skipped: 3, other: 0, neither: 0 })
    expect(all(ledger).map((doc) => doc.description)).not.toContain('Fee for To my dollars')
    expect(sumOn(ledger, czk.id)).toBe('-372.50')
  })

  test('keeps a removed move and its fee out', () => {
    const { ledger, ctx, czk, cad } = withCad()
    writeJuly(ctx, czk.id, { file: 'move.csv', bytes: MOVE, ...movingTo(cad) })
    ok(removeSpend(ctx, { id: only(ledger, 'To my dollars').id }))
    const input = inputOf(czk.id, {
      file: 'move.csv',
      bytes: MOVE,
      ...movingTo(cad, 'top'),
    })
    expect(knownOf(ctx, input)).toEqual([2, 3, 4])
    const second = writeJuly(ctx, czk.id, {
      file: 'move.csv',
      bytes: MOVE,
      ...movingTo(cad, 'top'),
    })

    expect(second).toEqual({ id: null, written: 0, skipped: 3, other: 0, neither: 0 })
    expect(
      all(ledger).filter(
        (doc) => doc.description === 'To my dollars' || doc.description === 'Fee for To my dollars',
      ),
    ).toEqual([])
  })

  test('writes two identical moves with different ids and skips both again', () => {
    const { ledger, ctx, czk, cad } = withCad()
    const line = '2026-07-15,400.00,To my dollars,NEUTRAL,24.00,CAD,'
    const twins = bytesOf([HEADER, line, line].join('\n'))
    const first = writeJuly(ctx, czk.id, {
      file: 'move.csv',
      bytes: twins,
      ...movingTo(cad),
    })
    const moves = all(ledger).filter((doc) => doc.description === 'To my dollars')

    expect(first).toMatchObject({ moves: 2 })
    expect(moves).toHaveLength(2)
    expect(new Set(moves.map((doc) => doc.id)).size).toBe(2)
    const second = writeJuly(ctx, czk.id, {
      file: 'move.csv',
      bytes: twins,
      ...movingTo(cad),
    })
    expect(second).toEqual({ id: null, written: 0, skipped: 2, other: 0, neither: 0 })
  })

  test('writes a move left out by an earlier import beside the same rows’ ids', () => {
    const { ledger, ctx, czk, cad } = withCad()
    const first = writeJuly(ctx, czk.id, {
      file: 'move.csv',
      bytes: MOVE,
      mapping: { ...TYPED_M, paid: { amount: 'Got', currency: 'Got in' } },
    })
    const coffeeId = only(ledger, 'Coffee').id
    const giftId = only(ledger, 'Gift').id

    expect(first).toMatchObject({ written: 2, neither: 1 })
    const second = writeJuly(ctx, czk.id, {
      file: 'move.csv',
      bytes: MOVE,
      ...movingTo(cad),
    })
    expect(second).toMatchObject({ written: 1, skipped: 2, moves: 1 })
    expect(only(ledger, 'Coffee').id).toBe(coffeeId)
    expect(only(ledger, 'Gift').id).toBe(giftId)
  })

  test('gives a move its own id apart from an ordinary row of the same words', () => {
    const { ledger, ctx, czk, cad } = withCad()
    const outLine = '2026-07-15,400.00,To my dollars,OUT,,,'
    writeJuly(ctx, czk.id, {
      file: 'spend.csv',
      bytes: bytesOf([HEADER, outLine].join('\n')),
      mapping: { ...TYPED_M, paid: { amount: 'Got', currency: 'Got in' } },
    })
    const spendId = only(ledger, 'To my dollars').id
    const second = writeJuly(ctx, czk.id, {
      file: 'move.csv',
      bytes: bytesOf(
        [HEADER, '2026-07-15,400.00,To my dollars,NEUTRAL,24.00,CAD,', outLine].join('\n'),
      ),
      ...movingTo(cad),
    })

    expect(second).toMatchObject({ written: 1, skipped: 1, moves: 1 })
    const docs = all(ledger).filter((doc) => doc.description === 'To my dollars')
    expect(docs).toHaveLength(2)
    expect(docs.map((doc) => doc.id)).toContain(spendId)
  })

  test('writes a move again into a different other account', () => {
    const { ledger, ctx, czk, cad } = withCad()
    const cad2 = addBank(ledger, 'assets:wise:cad2', 'CAD')
    const first = writeJuly(ctx, czk.id, {
      file: 'move.csv',
      bytes: MOVE,
      ...movingTo(cad),
    })
    const second = writeJuly(ctx, czk.id, {
      file: 'move.csv',
      bytes: MOVE,
      ...movingTo(cad2),
    })

    expect(first).toMatchObject({ moves: 1 })
    expect(second).toMatchObject({ written: 1, moves: 1 })
    expect(all(ledger).filter((doc) => doc.description === 'To my dollars')).toHaveLength(2)
  })

  test('leaves a move’s id alone when what arrived rounds differently', () => {
    const { ctx, czk, cad } = withCad()
    writeJuly(ctx, czk.id, { file: 'move.csv', bytes: MOVE, ...movingTo(cad) })
    const rounded = bytesOf(MOVE_TEXT.replace('24.00,CAD,', '24.01,CAD,'))
    const input = inputOf(czk.id, {
      file: 'move.csv',
      bytes: rounded,
      ...movingTo(cad),
    })

    expect(knownOf(ctx, input)).toContain(3)
    expect(
      writeJuly(ctx, czk.id, {
        file: 'move.csv',
        bytes: rounded,
        ...movingTo(cad),
      }),
    ).toEqual({ id: null, written: 0, skipped: 3, other: 0, neither: 0 })
  })

  test('answers a move’s line known only after it is written', () => {
    const { ctx, czk, cad } = withCad()
    const input = inputOf(czk.id, {
      file: 'move.csv',
      bytes: MOVE,
      ...movingTo(cad),
    })

    expect(knownOf(ctx, input)).toEqual([])
    writeJuly(ctx, czk.id, { file: 'move.csv', bytes: MOVE, ...movingTo(cad) })
    expect(knownOf(ctx, input)).toEqual([2, 3, 4])
  })

  test('takes the move and its fee back in one undo', () => {
    const { ledger, ctx, czk, cad } = withCad()
    const answer = writeJuly(ctx, czk.id, {
      file: 'move.csv',
      bytes: MOVE,
      ...movingTo(cad, 'top'),
    })
    const id = importIdOf(answer)
    ok(undoLast(ctx))

    expect(importDoc(ledger, id).deletedAt).not.toBeNull()
    expect(
      all(ledger).filter((doc) => doc.postings.some((posting) => posting.accountId === cad.id)),
    ).toEqual([])
  })

  test('keeps an undone move and its fee out on a re-import', () => {
    const { ledger, ctx, czk, cad } = withCad()
    writeJuly(ctx, czk.id, {
      file: 'move.csv',
      bytes: MOVE,
      ...movingTo(cad, 'top'),
    })
    ok(undoLast(ctx))
    const input = inputOf(czk.id, {
      file: 'move.csv',
      bytes: MOVE,
      ...movingTo(cad, 'top'),
    })

    expect(knownOf(ctx, input)).toEqual([2, 3, 4])
    const again = writeJuly(ctx, czk.id, {
      file: 'move.csv',
      bytes: MOVE,
      ...movingTo(cad, 'top'),
    })
    expect(again).toEqual({ id: null, written: 0, skipped: 3, other: 0, neither: 0 })
    expect(all(ledger)).toEqual([])
  })

  test('undoes only the fee-only import', () => {
    const { ledger, ctx, czk, cad } = withCad()
    const first = writeJuly(ctx, czk.id, {
      file: 'move.csv',
      bytes: MOVE,
      ...movingTo(cad),
    })
    const second = writeJuly(ctx, czk.id, {
      file: 'move.csv',
      bytes: MOVE,
      ...movingTo(cad, 'top'),
    })
    ok(undoLast(ctx))

    expect(importDoc(ledger, importIdOf(second)).deletedAt).not.toBeNull()
    expect(importDoc(ledger, importIdOf(first)).deletedAt).toBeNull()
    const descriptions = all(ledger).map((doc) => doc.description)
    expect(descriptions.sort()).toEqual(['Coffee', 'Gift', 'To my dollars'])
    expect(sumOn(ledger, czk.id)).toBe('-372.50')
    expect(sumOn(ledger, cad.id)).toBe('24.00')
    const input = inputOf(czk.id, {
      file: 'move.csv',
      bytes: MOVE,
      ...movingTo(cad, 'top'),
    })
    expect(knownOf(ctx, input)).toEqual([2, 3, 4])
    const again = writeJuly(ctx, czk.id, {
      file: 'move.csv',
      bytes: MOVE,
      ...movingTo(cad, 'top'),
    })
    expect(again).toEqual({ id: null, written: 0, skipped: 3, other: 0, neither: 0 })
  })

  test('writes a move from the account it left when imported into the account it reached', () => {
    const { ledger, ctx, czk, cad } = withCad()
    const text = [
      'Date,Amount,Description,Type,Got,Got in,Currency',
      '2026-07-15,400.00,To my dollars,NEUTRAL,24.00,CAD,CZK',
    ].join('\n')
    const bytes = bytesOf(text)
    const mapped = movingTo(czk)
    const answer = writeJuly(ctx, cad.id, {
      file: 'move.csv',
      bytes,
      ...mapped,
      mapping: { ...mapped.mapping, currency: 'Currency' },
    })

    expect(answer).toEqual({
      id: expect.any(String),
      written: 1,
      skipped: 0,
      other: 0,
      neither: 0,
      moves: 1,
    })
    expect(sumOn(ledger, czk.id)).toBe('-400.00')
    expect(sumOn(ledger, cad.id)).toBe('24.00')
    expect(listImports(ledger.db)).toMatchObject([{ account: 'wise:czk' }])
    expect(
      writeJuly(ctx, czk.id, { file: 'move.csv', bytes, ...movingTo(cad) }),
    ).toEqual({ id: null, written: 0, skipped: 1, other: 0, neither: 0 })
  })

  test('leaves out a move to a currency with no account picked', () => {
    const { ledger, ctx, czk, cad } = withCad()
    const wrong = bytesOf(MOVE_TEXT.replace('24.00,CAD,', '24.00,EUR,'))
    const answer = writeJuly(ctx, czk.id, {
      file: 'move.csv',
      bytes: wrong,
      ...movingTo(cad),
    })

    expect(answer).toMatchObject({ written: 2, neither: 1 })
    expect(all(ledger).map((doc) => doc.description)).not.toContain('To my dollars')
  })

  test('does not shift a move when its twin is left out by currency', () => {
    const { ledger, ctx, czk, cad } = withCad()
    const eur = addBank(ledger, 'assets:wise:eur', 'EUR')
    const file = bytesOf(
      [
        HEADER,
        '2026-07-15,400.00,To my own,NEUTRAL,24.00,CAD,',
        '2026-07-15,400.00,To my own,NEUTRAL,16.00,EUR,',
      ].join('\n'),
    )
    const first = writeJuly(ctx, czk.id, {
      file: 'move.csv',
      bytes: file,
      ...movingTo(cad),
    })
    const firstId = only(ledger, 'To my own').id
    expect(first).toMatchObject({ moves: 1, neither: 1 })
    const second = writeJuly(ctx, czk.id, {
      file: 'move.csv',
      bytes: file,
      ...movingTo(eur),
    })
    expect(second).toMatchObject({ moves: 1, neither: 1 })
    expect(all(ledger).map((doc) => doc.id)).toContain(firstId)
    const third = writeJuly(ctx, czk.id, {
      file: 'move.csv',
      bytes: file,
      ...movingTo(cad),
    })
    expect(third).toEqual({ id: null, written: 0, skipped: 1, other: 0, neither: 1 })
  })

  test('leaves out a move within one currency and counts it', () => {
    const { ledger, ctx, czk, czk2 } = withCzk2()
    const answer = writeJuly(ctx, czk.id, {
      file: 'move.csv',
      bytes: TRANSFER,
      mapping: movingTo(czk2).mapping,
    })

    expect(answer).toMatchObject({ written: 2, other: 0, neither: 1 })
    expect(
      all(ledger).some((doc) => doc.postings.some((posting) => posting.accountId === czk2.id)),
    ).toBe(false)
  })

  test('leaves a transfer within one currency written before as it is when its file comes again', () => {
    const { ledger, ctx, czk, czk2 } = withCzk2()
    const input = {
      file: 'move.csv',
      bytes: TRANSFER,
      accountId: czk.id,
      mapping: movingTo(czk2, 'top').mapping,
    }
    const first = writeJuly(ctx, czk.id, input)
    expect(first).toMatchObject({ written: 2, neither: 1 })
    const moveId = rowIds(
      czk.id,
      [
        {
          line: 3,
          date: '2026-07-15',
          amount: '-400.00',
          description: 'To my dollars',
          currency: 'CZK',
          move: { amount: '400.00', currency: 'CZK' },
          fee: { amount: '5.00', on: 'top' },
        },
      ],
      czk2.id,
    )[0]
    if (moveId === undefined) throw new Error('expected a move id')
    const fees = anAccount({ path: 'expenses:fees', kind: 'category' })
    ok(
      applyLocal(
        ledger,
        [
          fees,
          aSpendIn('CZK', czk.id, czk2.id, '400.00', {
            id: moveId,
            date: '2026-07-15',
            description: 'To my dollars',
          }),
          aSpendIn('CZK', czk.id, fees.id, '5.00', {
            id: feeIdOf(moveId),
            date: '2026-07-15',
            description: 'Fee for To my dollars',
          }),
        ],
        NOW,
      ),
    )
    const before = all(ledger)

    expect(writeJuly(ctx, czk.id, input)).toEqual({
      id: null,
      written: 0,
      skipped: 2,
      other: 0,
      neither: 1,
    })
    expect(all(ledger)).toEqual(before)
    expect(sumOn(ledger, czk.id)).toBe('-377.50')
    expect(sumOn(ledger, czk2.id)).toBe('400.00')
    expect(knownOf(ctx, input)).toEqual([2, 4])
  })

  test('gives the account a move reached no import of its own', () => {
    const { ledger, ctx, czk, cad } = withCad()
    writeJuly(ctx, czk.id, { file: 'move.csv', bytes: MOVE, ...movingTo(cad) })

    expect(listImports(ledger.db).map((item) => item.account)).toEqual(['wise:czk'])
    const listed = listImports(ledger.db)[0]
    if (listed === undefined) throw new Error('expected an import')
    expect(importDoc(ledger, listed.id).written).toBe(3)
  })

  test('writes a move picked from the list with the id Import-22 pinned', () => {
    const set = withCzk()
    const czkA = anAccount({
      id: '00000000-0000-4000-8000-0000000000a1',
      path: 'assets:wise:czk-a',
      kind: 'bank',
      currency: 'CZK',
    })
    const cadB = anAccount({
      id: '00000000-0000-4000-8000-0000000000b2',
      path: 'assets:wise:cad-b',
      kind: 'bank',
      currency: 'CAD',
    })
    ok(applyLocal(set.ledger, [czkA, cadB], NOW))
    const bytes = bytesOf(
      [HEADER, '2026-07-15,400.00,To my dollars,NEUTRAL,24.00,CAD,'].join('\n'),
    )

    writeJuly(set.ctx, czkA.id, { file: 'move.csv', bytes, ...movingTo(cadB) })

    expect(only(set.ledger, 'To my dollars').id).toBe('76ede96c-8c15-5548-88a1-6c8ad2099ef0')
    expect(writeJuly(set.ctx, czkA.id, { file: 'move.csv', bytes, ...movingTo(cadB) })).toEqual({
      id: null,
      written: 0,
      skipped: 1,
      other: 0,
      neither: 0,
    })
  })

  test('writes twin moves picked from the list with the ids a one-account import gave', () => {
    const { ledger, ctx, czk, cad } = withCad()
    const line = '2026-07-15,400.00,To my dollars,NEUTRAL,24.00,CAD,'
    const bytes = bytesOf([HEADER, line, line].join('\n'))
    writeJuly(ctx, czk.id, { file: 'move.csv', bytes, ...movingTo(cad) })
    const rows: StatementRow[] = [
      {
        line: 2,
        date: '2026-07-15',
        amount: '-400.00',
        description: 'To my dollars',
        currency: 'CZK',
        move: { amount: '24.00', currency: 'CAD' },
      },
      {
        line: 3,
        date: '2026-07-15',
        amount: '-400.00',
        description: 'To my dollars',
        currency: 'CZK',
        move: { amount: '24.00', currency: 'CAD' },
      },
    ]

    expect(
      all(ledger)
        .filter((doc) => doc.description === 'To my dollars')
        .map((doc) => doc.id)
        .sort(),
    ).toEqual(rowIds(czk.id, rows, cad.id).sort())
  })

  test('pins the golden move id', () => {
    expect(
      rowIds(
        '00000000-0000-4000-8000-0000000000a1',
        [
          {
            line: 2,
            date: '2026-07-15',
            amount: '-400.00',
            description: 'To my dollars',
            currency: 'CZK',
            move: { amount: '24.00', currency: 'CAD' },
          },
        ],
        '00000000-0000-4000-8000-0000000000b2',
      ),
    ).toEqual(['76ede96c-8c15-5548-88a1-6c8ad2099ef0'])
  })

  test('throws for a move row with no other account', () => {
    const rows: StatementRow[] = [
      {
        line: 2,
        date: '2026-07-15',
        amount: '-400.00',
        description: 'To my dollars',
        currency: 'CZK',
        move: { amount: '24.00', currency: 'CAD' },
      },
    ]

    expect(() => rowIds('00000000-0000-4000-8000-0000000000a1', rows)).toThrow(
      new RangeError('a move needs its other account'),
    )
  })

  test('refuses a malformed move on the command', () => {
    const { ctx, czk, cad } = withCad()
    const base = { file: 'move.csv', bytes: MOVE, accountId: czk.id }
    const held = movingTo(cad)

    expect(
      call(ctx, {
        ...base,
        mapping: {
          ...held.mapping,
          amount: {
            kind: 'direction',
            column: 'Amount',
            direction: 'Type',
            outWord: 'OUT',
            inWord: 'IN',
            move: { word: 'NEUTRAL', account: cad.id },
          },
        },
      }),
    ).toMatchObject({ ok: false, error: 'INPUT_MALFORMED' })
    expect(call(ctx, { ...base, ...movingTo(cad, undefined, '') })).toMatchObject({
      ok: false,
      error: 'INPUT_MALFORMED',
    })
    expect(
      call(ctx, {
        ...base,
        mapping: {
          ...held.mapping,
          amount: { kind: 'signed', column: 'Amount', move: { word: 'NEUTRAL' } },
        },
      }),
    ).toMatchObject({ ok: false, error: 'INPUT_MALFORMED' })
  })
})

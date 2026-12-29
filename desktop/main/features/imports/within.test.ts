// Writing a move within one currency: the account picked for its line, and the one it left.

import type { Mapping, StatementRow } from '@have-fish/core/statement'
import { describe, expect, test } from 'vitest'
import { applyLocal } from '../../ledger/apply'
import { NOW, ok } from '../../ledger/fixtures'
import { undoLast } from '../../undo/steps'
import { accountAt } from '../spends/spends.fixtures'
import { liveFormats } from './formats'
import { feeIdOf, rowIds } from './identified'
import { listImports } from './listing'
import {
  addBank,
  all,
  bytesOf,
  call,
  inputOf,
  knownOf,
  only,
  refused,
  removal,
  sumOn,
  WHOLE_M,
  withCzk,
  written,
} from './statement.fixtures'

const MONTH_TEXT = [
  'Date,Amount,Currency,Description,Direction,Got,Got in,Charge',
  '2026-07-01,900.00,CZK,Salary,IN,,,',
  '2026-07-03,120.00,CZK,Bakery,OUT,,,',
  '2026-07-05,200.00,CZK,To savings,NEUTRAL,200.00,CZK,',
  '2026-07-09,50.00,CZK,To trip jar,NEUTRAL,,,3.00',
  '2026-07-12,400.00,CZK,Crowns to dollars,NEUTRAL,24.00,CAD,5.00',
].join('\n')
const MONTH = bytesOf(MONTH_TEXT)
const MONTH_M: Mapping = { ...WHOLE_M, fee: { amount: 'Charge', currency: null, on: 'top' } }

function withJars() {
  const set = withCzk()
  return {
    ...set,
    savings: addBank(set.ledger, 'assets:wise:czk-savings', 'CZK'),
    trip: addBank(set.ledger, 'assets:wise:czk-trip', 'CZK'),
    cad: addBank(set.ledger, 'assets:wise:cad', 'CAD'),
  }
}

const pick = (line: number, account: { id: string }) => ({ line, accountId: account.id })

function month(set: ReturnType<typeof withJars>, movedTo?: { line: number; accountId: string }[]) {
  return inputOf(set.czk.id, {
    file: 'month.csv',
    bytes: MONTH,
    mapping: MONTH_M,
    byCurrency: [{ currency: 'CAD', accountId: set.cad.id }],
    ...(movedTo === undefined ? {} : { movedTo }),
  })
}

const LINE_4: StatementRow = {
  line: 4,
  date: '2026-07-05',
  amount: '-200.00',
  description: 'To savings',
  currency: 'CZK',
  move: { amount: '200.00', currency: 'CZK' },
}

describe('writing moves within one currency', () => {
  test('writes each move into the account picked for its line and counts the moves and fees', () => {
    const set = withJars()
    const answer = written(set.ctx, month(set, [pick(4, set.savings), pick(5, set.trip)]))

    expect(answer).toEqual({
      id: expect.any(String),
      written: 5,
      skipped: 0,
      other: 0,
      neither: 0,
      fees: 2,
      moves: 3,
    })
  })

  test('balances each account after the file with moves within one currency', () => {
    const set = withJars()
    written(set.ctx, month(set, [pick(4, set.savings), pick(5, set.trip)]))

    expect(sumOn(set.ledger, set.czk.id)).toBe('122.00')
    expect(sumOn(set.ledger, set.savings.id)).toBe('200.00')
    expect(sumOn(set.ledger, set.trip.id)).toBe('50.00')
    expect(sumOn(set.ledger, set.cad.id)).toBe('24.00')
  })

  test('gives a move within one currency its id from the account it left and its jar', () => {
    const set = withJars()
    written(set.ctx, month(set, [pick(4, set.savings), pick(5, set.trip)]))
    const move = only(set.ledger, 'To savings')

    expect(move.id).toBe(rowIds(set.czk.id, [LINE_4], set.savings.id)[0])
    expect(move.postings).toEqual([
      { accountId: set.savings.id, amount: '200.00', currency: 'CZK' },
      { accountId: set.czk.id, amount: '-200.00', currency: 'CZK' },
    ])
  })

  test('puts the fee of a move within one currency beside it from the move id', () => {
    const set = withJars()
    written(set.ctx, month(set, [pick(4, set.savings), pick(5, set.trip)]))
    const fee = only(set.ledger, 'Fee for To trip jar')
    const fees = accountAt(set.ledger, 'expenses:fees')

    expect(fee.id).toBe(feeIdOf(only(set.ledger, 'To trip jar').id))
    expect(fee.postings).toEqual([
      { accountId: fees.id, amount: '3.00', currency: 'CZK' },
      { accountId: set.czk.id, amount: '-3.00', currency: 'CZK' },
    ])
  })

  test('refuses a move within one currency left without an account, writing nothing', () => {
    const set = withJars()
    const answer = refused(set.ctx, month(set, [pick(4, set.savings)]), 'INPUT_MALFORMED')

    expect(answer).toMatchObject({
      error: 'INPUT_MALFORMED',
      detail: { path: 'movedTo', issue: '5' },
    })
    expect(all(set.ledger)).toEqual([])
    expect(refused(set.ctx, month(set), 'INPUT_MALFORMED')).toMatchObject({
      detail: { path: 'movedTo', issue: '4, 5' },
    })
  })

  test('answers known lines with nothing written and refuses nothing', () => {
    const set = withJars()

    expect(knownOf(set.ctx, month(set))).toEqual([])
  })

  test('skips every row on the same file again', () => {
    const set = withJars()
    written(set.ctx, month(set, [pick(4, set.savings), pick(5, set.trip)]))
    const before = all(set.ledger)

    expect(written(set.ctx, month(set, [pick(4, set.savings), pick(5, set.trip)]))).toEqual({
      id: null,
      written: 0,
      skipped: 5,
      other: 0,
      neither: 0,
    })
    expect(all(set.ledger)).toEqual(before)
  })

  test('places a move the ledger holds under a jar even when the window sends no answer', () => {
    const set = withJars()
    written(set.ctx, month(set, [pick(4, set.savings), pick(5, set.trip)]))
    const before = all(set.ledger)

    expect(written(set.ctx, month(set))).toEqual({
      id: null,
      written: 0,
      skipped: 5,
      other: 0,
      neither: 0,
    })
    expect(knownOf(set.ctx, month(set))).toEqual([2, 3, 4, 5, 6])
    expect(all(set.ledger)).toEqual(before)
  })

  test('keeps a move the ledger holds under one jar and never writes it under another', () => {
    const set = withJars()
    written(set.ctx, month(set, [pick(4, set.savings), pick(5, set.trip)]))
    const before = all(set.ledger)

    expect(written(set.ctx, month(set, [pick(4, set.trip), pick(5, set.trip)]))).toEqual({
      id: null,
      written: 0,
      skipped: 5,
      other: 0,
      neither: 0,
    })
    expect(all(set.ledger)).toEqual(before)
  })

  test('asks again after an undo and writes the same move id when answered as before', () => {
    const set = withJars()
    written(set.ctx, month(set, [pick(4, set.savings), pick(5, set.trip)]))
    const id = only(set.ledger, 'To savings').id
    ok(undoLast(set.ctx))

    expect(sumOn(set.ledger, set.savings.id)).toBe('0.00')
    expect(sumOn(set.ledger, set.trip.id)).toBe('0.00')
    expect(refused(set.ctx, month(set), 'INPUT_MALFORMED')).toMatchObject({
      detail: { path: 'movedTo', issue: '4, 5' },
    })
    expect(written(set.ctx, month(set, [pick(4, set.savings), pick(5, set.trip)]))).toMatchObject({
      written: 5,
      moves: 3,
      fees: 2,
    })
    expect(only(set.ledger, 'To savings').id).toBe(id)
  })

  test('asks again after removing the import and writes the other jar when answered so', () => {
    const set = withJars()
    const answer = written(set.ctx, month(set, [pick(4, set.savings), pick(5, set.trip)]))
    if (answer.id === null) throw new Error('expected an import id')
    expect(removal(set.ctx, { id: answer.id, changed: 0 })).toMatchObject({ ok: true })

    expect(sumOn(set.ledger, set.savings.id)).toBe('0.00')
    expect(knownOf(set.ctx, month(set))).toEqual([])
    expect(written(set.ctx, month(set, [pick(4, set.trip), pick(5, set.savings)]))).toMatchObject({
      written: 5,
    })
    expect(sumOn(set.ledger, set.savings.id)).toBe('50.00')
    expect(sumOn(set.ledger, set.trip.id)).toBe('200.00')
  })

  test('gives twin moves their ids from the same occurrence, each to its own jar', () => {
    const set = withJars()
    const TWINS = bytesOf(
      [
        'Date,Amount,Currency,Description,Direction,Got,Got in,Charge',
        '2026-07-05,200.00,CZK,To savings,NEUTRAL,,,',
        '2026-07-05,200.00,CZK,To savings,NEUTRAL,,,',
      ].join('\n'),
    )
    const rows: StatementRow[] = [
      { ...LINE_4, line: 2 },
      { ...LINE_4, line: 3 },
    ]
    const input = (movedTo?: { line: number; accountId: string }[]) =>
      inputOf(set.czk.id, {
        file: 'twins.csv',
        bytes: TWINS,
        mapping: MONTH_M,
        ...(movedTo === undefined ? {} : { movedTo }),
      })

    expect(written(set.ctx, input([pick(2, set.savings), pick(3, set.trip)]))).toMatchObject({
      written: 2,
      skipped: 0,
    })
    expect(sumOn(set.ledger, set.savings.id)).toBe('200.00')
    expect(sumOn(set.ledger, set.trip.id)).toBe('200.00')
    const intoSavings = all(set.ledger).find((doc) =>
      doc.postings.some((posting) => posting.accountId === set.savings.id),
    )
    const intoTrip = all(set.ledger).find((doc) =>
      doc.postings.some((posting) => posting.accountId === set.trip.id),
    )
    expect(intoSavings?.id).toBe(rowIds(set.czk.id, rows, set.savings.id)[0])
    expect(intoTrip?.id).toBe(rowIds(set.czk.id, rows, set.trip.id)[1])
    expect(written(set.ctx, input())).toEqual({
      id: null,
      written: 0,
      skipped: 2,
      other: 0,
      neither: 0,
    })
  })

  test('refuses an account locked to another currency than the move’s row', () => {
    const set = withJars()
    const answer = refused(
      set.ctx,
      month(set, [pick(4, set.cad), pick(5, set.trip)]),
      'ACCOUNT_CURRENCY_LOCKED',
    )

    expect(answer).toMatchObject({
      detail: { accountId: set.cad.id, currency: 'CZK', locked: 'CAD' },
    })
    expect(all(set.ledger)).toEqual([])
  })

  test('refuses the account the row is read by', () => {
    const set = withJars()
    const answer = refused(
      set.ctx,
      month(set, [pick(4, set.czk), pick(5, set.trip)]),
      'ACCOUNT_NOT_FOUND',
    )
    expect(answer).toMatchObject({ detail: { accountId: set.czk.id } })

    const JAR_CAD = bytesOf(
      [
        'Date,Amount,Currency,Description,Direction,Got,Got in,Charge',
        '2026-07-10,10.00,CAD,To my dollar jar,NEUTRAL,,,',
      ].join('\n'),
    )
    const reader = refused(
      set.ctx,
      inputOf(set.czk.id, {
        file: 'jar.csv',
        bytes: JAR_CAD,
        mapping: MONTH_M,
        byCurrency: [{ currency: 'CAD', accountId: set.cad.id }],
        movedTo: [pick(2, set.cad)],
      }),
      'ACCOUNT_NOT_FOUND',
    )
    expect(reader).toMatchObject({ detail: { accountId: set.cad.id } })
    expect(all(set.ledger)).toEqual([])
  })

  test('refuses an answer for a line that is not a move within one currency of a written account', () => {
    const set = withJars()
    const at = (line: number) =>
      month(set, [pick(line, set.savings), pick(4, set.savings), pick(5, set.trip)])

    expect(refused(set.ctx, at(3), 'INPUT_MALFORMED')).toMatchObject({
      detail: { path: 'movedTo', issue: '3' },
    })
    expect(refused(set.ctx, at(6), 'INPUT_MALFORMED')).toMatchObject({
      detail: { path: 'movedTo', issue: '6' },
    })
    expect(refused(set.ctx, at(99), 'INPUT_MALFORMED')).toMatchObject({
      detail: { path: 'movedTo', issue: '99' },
    })
  })

  test('refuses a deleted account and an account that is not there', () => {
    const set = withJars()
    ok(applyLocal(set.ledger, [{ ...set.savings, deletedAt: NOW }], NOW))

    expect(
      refused(set.ctx, month(set, [pick(4, set.savings), pick(5, set.trip)]), 'ACCOUNT_DELETED'),
    ).toMatchObject({ detail: { accountId: set.savings.id } })
    const missing = '00000000-0000-4000-8000-0000000000ff'
    expect(
      refused(
        set.ctx,
        month(set, [{ line: 4, accountId: missing }, pick(5, set.trip)]),
        'ACCOUNT_NOT_FOUND',
      ),
    ).toMatchObject({ detail: { accountId: missing } })
  })

  test('refuses a malformed command with two answers for the same line', () => {
    const set = withJars()
    const answer = call(
      set.ctx,
      month(set, [pick(4, set.savings), pick(4, set.trip), pick(5, set.trip)]),
    )

    expect(answer).toMatchObject({ ok: false, error: 'INPUT_MALFORMED' })
    expect(all(set.ledger)).toEqual([])
  })

  test('asks and writes a move within a picked currency under its account’s import', () => {
    const set = withJars()
    const jar = addBank(set.ledger, 'assets:wise:cad-jar', 'CAD')
    const JAR_CAD = bytesOf(
      [
        'Date,Amount,Currency,Description,Direction,Got,Got in,Charge',
        '2026-07-10,10.00,CAD,To my dollar jar,NEUTRAL,,,',
      ].join('\n'),
    )
    const answer = written(
      set.ctx,
      inputOf(set.czk.id, {
        file: 'jar.csv',
        bytes: JAR_CAD,
        mapping: MONTH_M,
        byCurrency: [{ currency: 'CAD', accountId: set.cad.id }],
        movedTo: [pick(2, jar)],
      }),
    )

    expect(answer).toMatchObject({ written: 1, moves: 1 })
    expect(sumOn(set.ledger, set.cad.id)).toBe('-10.00')
    expect(sumOn(set.ledger, jar.id)).toBe('10.00')
    expect(listImports(set.ledger.db).map((item) => item.account)).toEqual(['wise:cad'])
  })

  test('keeps neither jar in the bank format the write keeps', () => {
    const set = withJars()
    written(set.ctx, month(set, [pick(4, set.savings), pick(5, set.trip)]))
    const [format] = liveFormats(set.ledger.db)

    expect(format?.byCurrency).toEqual([{ currency: 'CAD', accountId: set.cad.id }])
    expect(JSON.stringify(format)).not.toContain(set.savings.id)
    expect(JSON.stringify(format)).not.toContain(set.trip.id)
  })
})

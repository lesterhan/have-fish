// A file with a row that stops the import is refused whole, and a move of no money is left out.

import type { Mapping } from '@have-fish/core/statement'
import { expect, test } from 'vitest'
import {
  addBank,
  all,
  bytesOf,
  inputOf,
  knownOf,
  linesOf,
  refused,
  sumOn,
  WHOLE_M,
  withCzk,
  withThree,
  written,
} from './statement.fixtures'

const MONTH_TEXT = [
  'Date,Amount,Currency,Description,Direction,Got,Got in,Charge,Charge in',
  '2026-07-01,900.00,CZK,Salary,IN,,,,',
  '2026-07-03,120.00,CZK,Bakery,OUT,,,2.00,CZK',
  '2026-07-04,15.00,CAD,Museum,OUT,10.00,EUR,0.40,EUR',
  '2026-07-06,400.00,CZK,Crowns to dollars,NEUTRAL,24.00,CAD,5.00,CZK',
  '2026-07-08,30.00,CAD,Refund,IN,,,,',
  '2026-07-09,10.00,EUR,From a friend,IN,250.00,CZK,,',
  '2026-07-10,0.00,CZK,Card check,NEUTRAL,,,,',
  '2026-07-11,0.00,CZK,Jar fee,NEUTRAL,,,1.00,CZK',
].join('\n')

const MONTH_M: Mapping = {
  ...WHOLE_M,
  fee: { amount: 'Charge', currency: 'Charge in', on: 'top' },
}

const TRIMMED = linesOf(MONTH_TEXT, [2, 3, 5, 6, 8])

function withMonth() {
  const set = withCzk()
  return { ...set, cad: addBank(set.ledger, 'assets:wise:cad', 'CAD') }
}

function month(set: ReturnType<typeof withMonth>, bytes = bytesOf(MONTH_TEXT)) {
  return inputOf(set.czk.id, {
    file: 'month.csv',
    bytes,
    mapping: MONTH_M,
    byCurrency: [{ currency: 'CAD', accountId: set.cad.id }],
  })
}

test('refuses a file with rows that stop it and writes nothing', () => {
  const set = withMonth()
  const answer = refused(set.ctx, month(set), 'INPUT_MALFORMED')

  expect(answer).toMatchObject({ detail: { path: 'bytes', issue: '4, 7, 9' } })
  expect(all(set.ledger)).toEqual([])
})

test('refuses a file with a fee in another currency, naming its line', () => {
  const set = withMonth()
  const answer = refused(set.ctx, month(set, linesOf(MONTH_TEXT, [2, 4])), 'INPUT_MALFORMED')

  expect(answer).toMatchObject({ detail: { path: 'bytes', issue: '3' } })
  expect(all(set.ledger)).toEqual([])
})

test('refuses money in that arrived in another currency instead of asking for its account', () => {
  const set = withMonth()
  const input = inputOf(set.czk.id, {
    file: 'month.csv',
    bytes: linesOf(MONTH_TEXT, [2, 7]),
    mapping: MONTH_M,
  })
  const answer = refused(set.ctx, input, 'INPUT_MALFORMED')

  expect(answer).toMatchObject({ detail: { path: 'bytes', issue: '3' } })
  expect(answer).not.toMatchObject({ detail: { path: 'byCurrency', issue: 'EUR' } })
})

test('refuses money in that arrived in another currency even when that currency has an account', () => {
  const set = withThree()
  const input = inputOf(set.czk.id, {
    file: 'month.csv',
    bytes: linesOf(MONTH_TEXT, [2, 7]),
    mapping: MONTH_M,
    byCurrency: [{ currency: 'EUR', accountId: set.eur.id }],
  })
  const answer = refused(set.ctx, input, 'INPUT_MALFORMED')

  expect(answer).toMatchObject({ detail: { path: 'bytes', issue: '3' } })
  expect(sumOn(set.ledger, set.eur.id)).toBe('0.00')
})

test('refuses a move of no money with a fee, naming its line', () => {
  const set = withMonth()
  const answer = refused(set.ctx, month(set, linesOf(MONTH_TEXT, [2, 9])), 'INPUT_MALFORMED')

  expect(answer).toMatchObject({ detail: { path: 'bytes', issue: '3' } })
})

test('leaves out a move of no money without a fee and counts it', () => {
  const set = withMonth()
  const answer = written(set.ctx, month(set, linesOf(MONTH_TEXT, [2, 8])))

  expect(answer).toEqual({
    id: expect.any(String),
    written: 1,
    skipped: 0,
    other: 0,
    neither: 1,
  })
})

test('writes the rest once the stopping lines are taken out of the file', () => {
  const set = withMonth()
  const answer = written(set.ctx, month(set, TRIMMED))

  expect(answer).toEqual({
    id: expect.any(String),
    written: 4,
    skipped: 0,
    other: 0,
    neither: 1,
    fees: 2,
    moves: 1,
  })
  expect(sumOn(set.ledger, set.czk.id)).toBe('373.00')
  expect(sumOn(set.ledger, set.cad.id)).toBe('54.00')
})

test('still answers known lines for the whole month, its stops never known', () => {
  const set = withMonth()
  written(set.ctx, month(set, TRIMMED))

  expect(knownOf(set.ctx, month(set))).toEqual([2, 3, 5, 6])
})

test('refuses the whole month again later, writing nothing more', () => {
  const set = withMonth()
  written(set.ctx, month(set, TRIMMED))
  const answer = refused(set.ctx, month(set), 'INPUT_MALFORMED')

  expect(answer).toMatchObject({ detail: { path: 'bytes', issue: '4, 7, 9' } })
  expect(sumOn(set.ledger, set.czk.id)).toBe('373.00')
  expect(sumOn(set.ledger, set.cad.id)).toBe('54.00')
})

test('skips every row of the trimmed month when it comes again', () => {
  const set = withMonth()
  written(set.ctx, month(set, TRIMMED))

  expect(written(set.ctx, month(set, TRIMMED))).toEqual({
    id: null,
    written: 0,
    skipped: 4,
    other: 0,
    neither: 1,
  })
})

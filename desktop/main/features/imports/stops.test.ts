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
  only,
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

const SPAN_TEXT = [
  'Description,Date,Amount,Currency,Direction,Got,Got in,Charge,Charge in',
  'Salary,2026-07-01,900.00,CZK,IN,,,,',
  'Bakery,2026-07-03,120.00,CZK,OUT,,,2.00,CZK',
  '"Museum',
  '",2026-07-04,15.00,CZK,OUT,,,0.40,EUR',
  'Tram,2026-07-05,50.00,CZK,OUT,,,,',
  '"Hotel ""Old Town""",2026-07-06,60.00,CZK,OUT,,,,',
  'Shop,2026-07-08,80.00,CZK,OUT,,,,',
].join('\n')

const ADJACENT_TEXT = [
  'Date,Amount,Currency,Description,Direction,Got,Got in,Charge,Charge in',
  '2026-07-01,900.00,CZK,Salary,IN,,,,',
  '2026-07-04,15.00,CAD,Museum,OUT,10.00,EUR,0.40,EUR',
  '2026-07-05,20.00,CAD,Gallery,OUT,12.00,EUR,0.50,EUR',
  '2026-07-09,10.00,EUR,From a friend,IN,250.00,CZK,,',
  '2026-07-11,0.00,CZK,Jar fee,NEUTRAL,,,1.00,CZK',
].join('\n')

const TRAM_TEXT = [
  'Description,Note,Date,Amount,Currency,Direction,Got,Got in,Charge,Charge in',
  'Salary,,2026-07-01,900.00,CZK,IN,,,,',
  'Bakery,,2026-07-03,120.00,CZK,OUT,,,2.00,CZK',
  '"Museum',
  '",,2026-07-04,15.00,CZK,OUT,,,0.40,EUR',
  'Tram,,2026-07-05,50.00,CZK,OUT,,,,',
  'Shop,", for Anna",2026-07-08,80.00,CZK,OUT,,,,',
].join('\n')

const MONITOR_TEXT = [
  'Description,Date,Amount,Currency,Direction,Got,Got in,Charge,Charge in',
  'Salary,2026-07-01,900.00,CZK,IN,,,,',
  'Bakery,2026-07-03,120.00,CZK,OUT,,,2.00,CZK',
  '"Museum',
  '",2026-07-04,15.00,CZK,OUT,,,0.40,EUR',
  'Tram,2026-07-05,50.00,CZK,OUT,,,,',
  'Monitor 27",2026-07-06,60.00,CZK,OUT,,,,',
  'Shop,2026-07-08,80.00,CZK,OUT,,,,',
].join('\n')

const CAP_SPAN_TEXT = [
  'Description,Date,Amount,Currency,Direction,Got,Got in,Charge,Charge in',
  'Salary,2026-07-01,900.00,CZK,IN,,,,',
  'Museum,2026-07-04,15.00,CZK,OUT,,,0.40,EUR',
  '"Gallery',
  '",2026-07-05,20.00,CZK,OUT,,,0.50,EUR',
  'From a friend,2026-07-09,10.00,EUR,IN,250.00,CZK,,',
  'Jar fee,2026-07-11,0.00,CZK,NEUTRAL,,,1.00,CZK',
].join('\n')

const TWO_SPAN_TEXT = [
  'Description,Date,Amount,Currency,Direction,Got,Got in,Charge,Charge in',
  'Salary,2026-07-01,900.00,CZK,IN,,,,',
  '"Museum',
  '",2026-07-04,15.00,CZK,OUT,,,0.40,EUR',
  '"Gallery',
  '",2026-07-05,20.00,CZK,OUT,,,0.50,EUR',
  'Tram,2026-07-06,50.00,CZK,OUT,,,,',
  'Shop,2026-07-08,80.00,CZK,OUT,,,,',
].join('\n')

const LAST_SPAN_TEXT = [
  'Description,Date,Amount,Currency,Direction,Got,Got in,Charge,Charge in',
  'Salary,2026-07-01,900.00,CZK,IN,,,,',
  'Tram,2026-07-05,50.00,CZK,OUT,,,,',
  '"Museum',
  '",2026-07-04,15.00,CZK,OUT,,,0.40,EUR',
].join('\n')

const LAST_SPAN_NL = `${LAST_SPAN_TEXT}\n`

const TRIMMED = linesOf(MONTH_TEXT, [2, 3, 5, 6, 8])

const cutInOrder = (text: string, issue: string): string => {
  let lines = text.split('\n')
  for (const line of issue.split(', ').map(Number)) {
    lines = [...lines.slice(0, line - 1), ...lines.slice(line)]
  }
  return lines.join('\n')
}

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

function span(set: ReturnType<typeof withCzk>, bytes: Uint8Array) {
  return inputOf(set.czk.id, { file: 'span.csv', bytes, mapping: MONTH_M })
}

test('refuses a file with rows that stop it and writes nothing', () => {
  const set = withMonth()
  const answer = refused(set.ctx, month(set), 'INPUT_MALFORMED')

  expect(answer).toMatchObject({ detail: { path: 'bytes', issue: '9, 7, 4' } })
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

  expect(answer).toMatchObject({ detail: { path: 'bytes', issue: '9, 7, 4' } })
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

test('writes a row whose Target currency is a dash as the same row with it empty', () => {
  const set = withMonth()
  const dashed = [
    ...MONTH_TEXT.split('\n').slice(0, 1),
    '2026-07-01,900.00,CZK,Salary,IN,,-,,',
    ...MONTH_TEXT.split('\n').slice(2, 3),
  ].join('\n')

  expect(written(set.ctx, month(set, bytesOf(dashed)))).toMatchObject({
    written: 2,
    skipped: 0,
    other: 0,
    neither: 0,
    fees: 1,
  })
  expect(sumOn(set.ledger, set.czk.id)).toBe('778.00')
  expect(written(set.ctx, month(set, linesOf(MONTH_TEXT, [2, 3])))).toEqual({
    id: null,
    written: 0,
    skipped: 2,
    other: 0,
    neither: 0,
  })
  expect(sumOn(set.ledger, set.czk.id)).toBe('778.00')
})

test('refuses money in whose Target currency says N/A', () => {
  const set = withMonth()
  const na = [...MONTH_TEXT.split('\n').slice(0, 1), '2026-07-01,900.00,CZK,Salary,IN,,N/A,,'].join(
    '\n',
  )
  const answer = refused(set.ctx, month(set, bytesOf(na)), 'INPUT_MALFORMED')

  expect(answer).toMatchObject({ detail: { path: 'bytes', issue: '2' } })
  expect(all(set.ledger)).toEqual([])
})

test('writes the rest once the lines named are cut in the order named', () => {
  const set = withMonth()
  const answer = refused(set.ctx, month(set), 'INPUT_MALFORMED')
  if (answer.ok || answer.error !== 'INPUT_MALFORMED') throw new Error('expected a bytes refusal')
  expect(answer).toMatchObject({ detail: { path: 'bytes', issue: '9, 7, 4' } })
  const bytes = bytesOf(cutInOrder(MONTH_TEXT, answer.detail.issue))

  expect(bytes).toEqual(TRIMMED)
  expect(written(set.ctx, month(set, bytes))).toEqual({
    id: expect.any(String),
    written: 4,
    skipped: 0,
    other: 0,
    neither: 1,
    fees: 2,
    moves: 1,
  })
})

test('names adjacent stopping rows highest first, every one of them', () => {
  const set = withMonth()
  const answer = refused(set.ctx, month(set, bytesOf(ADJACENT_TEXT)), 'INPUT_MALFORMED')
  if (answer.ok || answer.error !== 'INPUT_MALFORMED') throw new Error('expected a bytes refusal')

  expect(answer).toMatchObject({ detail: { path: 'bytes', issue: '6, 5, 4, 3' } })
  const bytes = bytesOf(cutInOrder(ADJACENT_TEXT, answer.detail.issue))
  expect(written(set.ctx, month(set, bytes))).toEqual({
    id: expect.any(String),
    written: 1,
    skipped: 0,
    other: 0,
    neither: 0,
  })
})

test('refuses as unreadable a file whose row spanning lines lost only its first line', () => {
  const set = withCzk()
  const answer = refused(set.ctx, span(set, bytesOf(SPAN_TEXT)), 'INPUT_MALFORMED')

  expect(answer).toMatchObject({ detail: { path: 'bytes', issue: '5, 4' } })
  const cut = refused(
    set.ctx,
    span(set, linesOf(SPAN_TEXT, [2, 3, 5, 6, 7, 8])),
    'STATEMENT_UNREADABLE',
  )
  expect(cut).toMatchObject({ detail: { file: 'span.csv' } })
  expect(all(set.ledger)).toEqual([])
})

test('writes every other row with its money once each line named for a row spanning lines is cut', () => {
  for (const [text, writtenCount, sum] of [
    [SPAN_TEXT, 5, '588.00'],
    [TRAM_TEXT, 4, '648.00'],
    [MONITOR_TEXT, 5, '588.00'],
  ] as const) {
    const set = withCzk()
    const answer = refused(set.ctx, span(set, bytesOf(text)), 'INPUT_MALFORMED')
    if (answer.ok || answer.error !== 'INPUT_MALFORMED') throw new Error('expected a bytes refusal')
    expect(answer).toMatchObject({ detail: { path: 'bytes', issue: '5, 4' } })
    const bytes = bytesOf(cutInOrder(text, answer.detail.issue))

    expect(written(set.ctx, span(set, bytes))).toEqual({
      id: expect.any(String),
      written: writtenCount,
      skipped: 0,
      other: 0,
      neither: 0,
      fees: 1,
    })
    expect(sumOn(set.ledger, set.czk.id)).toBe(sum)
    expect(only(set.ledger, 'Tram')).toBeDefined()
  }
})

test('names every line of every stopping row, a row spanning lines among them', () => {
  const set = withCzk()
  const answer = refused(set.ctx, span(set, bytesOf(CAP_SPAN_TEXT)), 'INPUT_MALFORMED')
  if (answer.ok || answer.error !== 'INPUT_MALFORMED') throw new Error('expected a bytes refusal')

  expect(answer).toMatchObject({ detail: { path: 'bytes', issue: '7, 6, 5, 4, 3' } })
  const bytes = bytesOf(cutInOrder(CAP_SPAN_TEXT, answer.detail.issue))
  expect(written(set.ctx, span(set, bytes))).toEqual({
    id: expect.any(String),
    written: 1,
    skipped: 0,
    other: 0,
    neither: 0,
  })
  expect(sumOn(set.ledger, set.czk.id)).toBe('900.00')
})

test('names two rows spanning lines next to each other, each by all its lines', () => {
  const set = withCzk()
  const answer = refused(set.ctx, span(set, bytesOf(TWO_SPAN_TEXT)), 'INPUT_MALFORMED')
  if (answer.ok || answer.error !== 'INPUT_MALFORMED') throw new Error('expected a bytes refusal')

  expect(answer).toMatchObject({ detail: { path: 'bytes', issue: '6, 5, 4, 3' } })
  const bytes = bytesOf(cutInOrder(TWO_SPAN_TEXT, answer.detail.issue))
  expect(written(set.ctx, span(set, bytes))).toEqual({
    id: expect.any(String),
    written: 3,
    skipped: 0,
    other: 0,
    neither: 0,
  })
  expect(sumOn(set.ledger, set.czk.id)).toBe('770.00')
})

test('names a row spanning the file’s last lines, with and without a final line end', () => {
  for (const text of [LAST_SPAN_TEXT, LAST_SPAN_NL]) {
    const set = withCzk()
    const answer = refused(set.ctx, span(set, bytesOf(text)), 'INPUT_MALFORMED')
    if (answer.ok || answer.error !== 'INPUT_MALFORMED') throw new Error('expected a bytes refusal')

    expect(answer).toMatchObject({ detail: { path: 'bytes', issue: '5, 4' } })
    const bytes = bytesOf(cutInOrder(text, answer.detail.issue))
    expect(written(set.ctx, span(set, bytes))).toEqual({
      id: expect.any(String),
      written: 2,
      skipped: 0,
      other: 0,
      neither: 0,
    })
    expect(sumOn(set.ledger, set.czk.id)).toBe('850.00')
  }
})

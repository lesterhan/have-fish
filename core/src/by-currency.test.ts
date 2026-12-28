// Reading one statement for an account in each currency.

import { describe, expect, test } from 'vitest'
import { readByCurrency } from './by-currency'
import { type Mapping, readStatement } from './statement'
import { tableOf } from './statement.fixtures'

const EACH = [
  'Date,Amount,Currency,Description,Charge,Charge in',
  '2026-07-14,-250.00,CZK,Bakery,,',
  '2026-07-15,-20.00,CAD,Museum,0.50,',
  '2026-07-16,-12.00,EUR,Tram,,',
  '2026-07-17,-30.00,USD,Souvenirs,,',
]
const HEADER = EACH[0] ?? ''

const BY: Mapping = {
  date: 'Date',
  amount: { kind: 'signed', column: 'Amount' },
  description: 'Description',
  currency: 'Currency',
  fee: { amount: 'Charge', currency: 'Charge in', on: 'top' },
}

const MOVE_HEADER = 'Date,Amount,Currency,Description,Type,Got,Got in'
const BY_MOVE: Mapping = {
  date: 'Date',
  amount: {
    kind: 'direction',
    column: 'Amount',
    direction: 'Type',
    outWord: 'OUT',
    inWord: 'IN',
    move: { word: 'NEUTRAL' },
  },
  description: 'Description',
  currency: 'Currency',
  paid: { amount: 'Got', currency: 'Got in' },
}

function readEach(lines = EACH, also: readonly string[] = ['CAD', 'EUR'], mapping = BY) {
  return readByCurrency(tableOf(lines.join('\n')), mapping, 'CZK', also)
}

describe('readByCurrency', () => {
  test('reads as today when no other currency is picked', () => {
    expect(readEach(EACH, [])).toEqual({
      ...readStatement(tableOf(EACH.join('\n')), BY, 'CZK'),
      readAs: new Map(),
    })
  })

  test('takes each line from the read of its own currency', () => {
    expect(readEach()).toEqual({
      ok: true,
      rows: [
        {
          line: 2,
          date: '2026-07-14',
          amount: '-250.00',
          description: 'Bakery',
          currency: 'CZK',
        },
        {
          line: 3,
          date: '2026-07-15',
          amount: '-20.00',
          description: 'Museum',
          currency: 'CAD',
          fee: { amount: '0.50', on: 'top' },
        },
        {
          line: 4,
          date: '2026-07-16',
          amount: '-12.00',
          description: 'Tram',
          currency: 'EUR',
        },
        {
          line: 5,
          date: '2026-07-17',
          amount: '-30.00',
          description: 'Souvenirs',
          currency: 'USD',
        },
      ],
      neither: [],
      readAs: new Map([
        [3, 'CAD'],
        [4, 'EUR'],
      ]),
    })
  })

  test("reads a currency's rows as that account alone reads them", () => {
    const read = readEach()
    if (!read.ok) throw new Error('expected readable rows')
    for (const code of ['CAD', 'EUR']) {
      const alone = readStatement(tableOf(EACH.join('\n')), BY, code)
      if (!alone.ok) throw new Error('expected readable rows')
      expect(read.rows.filter((row) => row.currency === code)).toEqual(
        alone.rows.filter((row) => row.currency === code),
      )
    }
  })

  test("keeps an unpicked currency as Into's read has it", () => {
    const read = readEach(EACH, ['CAD'])
    if (!read.ok) throw new Error('expected readable rows')
    const tram = read.rows.find((row) => row.description === 'Tram')
    expect(tram?.currency).toBe('EUR')
    expect(tram !== undefined && 'fee' in tram).toBe(false)
    expect(read.readAs.has(4)).toBe(false)
  })

  test('leaves out a row whose fee is in a third currency, as its account reads it', () => {
    const lines = [HEADER, '2026-07-15,-20.00,CAD,Museum,0.50,EUR']
    expect(readEach(lines, ['CAD'])).toEqual({
      ok: true,
      rows: [],
      neither: [
        {
          line: 2,
          date: '2026-07-15',
          description: 'Museum',
          word: 'EUR',
          why: 'fee',
        },
      ],
      readAs: new Map([[2, 'CAD']]),
    })
    const alone = readEach(lines, [])
    if (!alone.ok) throw new Error('expected readable rows')
    expect(alone.rows).toHaveLength(1)
    expect(alone.rows[0]?.currency).toBe('CAD')
    expect(alone.rows[0] !== undefined && 'fee' in alone.rows[0]).toBe(false)
  })

  test('names the code whose read found a fits problem', () => {
    const lines = [HEADER, '2026-07-18,-1200.50,JPY,Ramen,,']
    expect(readEach(lines, ['JPY'])).toEqual({
      ok: false,
      lines: [{ line: 2, why: 'fits', text: '-1200.50', currency: 'JPY' }],
    })
    const alone = readEach(lines, [])
    if (!alone.ok) throw new Error('expected readable rows')
    expect(alone.rows[0]?.currency).toBe('JPY')
  })

  test('lists one problem per line though several reads find it', () => {
    const lines = [HEADER, '15.07.2026,-20.00,CAD,Museum,,']
    expect(readEach(lines)).toEqual({
      ok: false,
      lines: [{ line: 2, why: 'date', text: '15.07.2026' }],
    })
  })

  test('keeps a line with an empty Currency cell as Into’s alone', () => {
    const lines = [HEADER, '2026-07-14,-12.50,,Bakery,,', '2026-07-18,-1200,JPY,Ramen,,']
    expect(readEach(lines, ['JPY'])).toEqual({
      ok: true,
      rows: [
        {
          line: 2,
          date: '2026-07-14',
          amount: '-12.50',
          description: 'Bakery',
          currency: 'CZK',
        },
        {
          line: 3,
          date: '2026-07-18',
          amount: '-1200.00',
          description: 'Ramen',
          currency: 'JPY',
        },
      ],
      neither: [],
      readAs: new Map([[3, 'JPY']]),
    })
  })

  test('reads a currency cell whatever its case and spacing', () => {
    expect(readEach([HEADER, '2026-07-15,-20.00, cad ,Museum,0.50,'], ['CAD'])).toEqual({
      ok: true,
      rows: [
        {
          line: 2,
          date: '2026-07-15',
          amount: '-20.00',
          description: 'Museum',
          currency: 'CAD',
          fee: { amount: '0.50', on: 'top' },
        },
      ],
      neither: [],
      readAs: new Map([[2, 'CAD']]),
    })
  })

  test('lists problems by line, whichever read found them', () => {
    const lines = [
      HEADER,
      '2026-07-15,-20.00,CAD,Museum,abc,',
      '2026-07-14,-250.00,CZK,Bakery,xyz,',
    ]
    expect(readEach(lines, ['CAD'])).toEqual({
      ok: false,
      lines: [
        { line: 2, why: 'amount', text: 'abc' },
        { line: 3, why: 'amount', text: 'xyz' },
      ],
    })
  })

  test('reads a move out of a picked currency into Into’s, each once', () => {
    expect(
      readEach(
        [
          MOVE_HEADER,
          '2026-07-15,400.00,CZK,To my dollars,NEUTRAL,24.00,CAD',
          '2026-07-16,30.00,CAD,To my crowns,NEUTRAL,500.00,CZK',
        ],
        ['CAD'],
        BY_MOVE,
      ),
    ).toEqual({
      ok: true,
      rows: [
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
          date: '2026-07-16',
          amount: '-30.00',
          description: 'To my crowns',
          currency: 'CAD',
          move: { amount: '500.00', currency: 'CZK' },
        },
      ],
      neither: [],
      readAs: new Map([[3, 'CAD']]),
    })
  })

  test('leaves out moves to an unpicked currency, read by the account they are in', () => {
    const lines = [
      MOVE_HEADER,
      '2026-07-15,250.00,CZK,Crowns to euros,NEUTRAL,10.00,EUR',
      '2026-07-16,20.00,CAD,Dollars to euros,NEUTRAL,13.00,EUR',
    ]
    expect(readEach(lines, ['CAD'], BY_MOVE)).toEqual({
      ok: true,
      rows: [],
      neither: [
        {
          line: 2,
          date: '2026-07-15',
          description: 'Crowns to euros',
          word: 'EUR',
          why: 'move',
        },
        {
          line: 3,
          date: '2026-07-16',
          description: 'Dollars to euros',
          word: 'EUR',
          why: 'move',
        },
      ],
      readAs: new Map([[3, 'CAD']]),
    })
    expect(readEach(lines, ['CAD', 'EUR'], BY_MOVE)).toEqual({
      ok: true,
      rows: [
        {
          line: 2,
          date: '2026-07-15',
          amount: '-250.00',
          description: 'Crowns to euros',
          currency: 'CZK',
          move: { amount: '10.00', currency: 'EUR' },
        },
        {
          line: 3,
          date: '2026-07-16',
          amount: '-20.00',
          description: 'Dollars to euros',
          currency: 'CAD',
          move: { amount: '13.00', currency: 'EUR' },
        },
      ],
      neither: [],
      readAs: new Map([[3, 'CAD']]),
    })
  })

  test('reads a move within the currency of the account that read it', () => {
    expect(
      readEach(
        [
          MOVE_HEADER,
          '2026-07-17,50.00,CZK,To my savings,NEUTRAL,,',
          '2026-07-18,10.00,CAD,To my jar,NEUTRAL,,',
        ],
        ['CAD'],
        BY_MOVE,
      ),
    ).toEqual({
      ok: true,
      rows: [
        {
          line: 2,
          date: '2026-07-17',
          amount: '-50.00',
          description: 'To my savings',
          currency: 'CZK',
          move: { amount: '50.00', currency: 'CZK' },
        },
        {
          line: 3,
          date: '2026-07-18',
          amount: '-10.00',
          description: 'To my jar',
          currency: 'CAD',
          move: { amount: '10.00', currency: 'CAD' },
        },
      ],
      neither: [],
      readAs: new Map([[3, 'CAD']]),
    })
  })

  test('reads a move within its own currency with no other currency picked', () => {
    expect(
      readEach([MOVE_HEADER, '2026-07-17,50.00,CZK,To my savings,NEUTRAL,,'], [], BY_MOVE),
    ).toEqual({
      ok: true,
      rows: [
        {
          line: 2,
          date: '2026-07-17',
          amount: '-50.00',
          description: 'To my savings',
          currency: 'CZK',
          move: { amount: '50.00', currency: 'CZK' },
        },
      ],
      neither: [],
      readAs: new Map(),
    })
  })

  test('refuses a move of 0.00 out of a picked currency', () => {
    const line = '2026-07-16,0.00,CAD,To my crowns,NEUTRAL,500.00,CZK'
    expect(readEach([MOVE_HEADER, line], ['CAD'], BY_MOVE)).toEqual({
      ok: false,
      lines: [{ line: 2, why: 'amount', text: '0.00' }],
    })
    expect(readEach([MOVE_HEADER, line], [], BY_MOVE)).toEqual({
      ok: true,
      rows: [
        {
          line: 2,
          date: '2026-07-16',
          amount: '0.00',
          description: 'To my crowns',
          currency: 'CAD',
        },
      ],
      neither: [],
      readAs: new Map(),
    })
  })

  test('reads a move into a picked currency with Currency at None', () => {
    expect(
      readEach(
        [
          MOVE_HEADER,
          '2026-07-14,12.50,,Coffee,OUT,,',
          '2026-07-15,100.00,,To my yen,NEUTRAL,2000,JPY',
        ],
        ['JPY'],
        { ...BY_MOVE, currency: null },
      ),
    ).toEqual({
      ok: true,
      rows: [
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
          amount: '-100.00',
          description: 'To my yen',
          currency: 'CZK',
          move: { amount: '2000.00', currency: 'JPY' },
        },
      ],
      neither: [],
      readAs: new Map(),
    })
  })

  test('throws when a currency is read twice or once is held', () => {
    expect(() => readEach(EACH, ['CZK'])).toThrow(new RangeError('each currency is read once'))
    expect(() => readEach(EACH, ['CAD', 'CAD'])).toThrow(
      new RangeError('each currency is read once'),
    )
  })
})

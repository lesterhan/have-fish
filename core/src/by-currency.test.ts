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

function readEach(
  lines = EACH,
  also: readonly string[] = ['CAD', 'EUR'],
  mapping = BY,
  other?: string,
) {
  return readByCurrency(tableOf(lines.join('\n')), mapping, 'CZK', also, other)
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

  test('reads a move only from the account it goes into', () => {
    const move: Mapping = {
      date: 'Date',
      amount: {
        kind: 'direction',
        column: 'Amount',
        direction: 'Type',
        outWord: 'OUT',
        inWord: 'IN',
        move: { word: 'NEUTRAL', account: '00000000-0000-4000-8000-0000000000b2' },
      },
      description: 'Description',
      currency: 'Currency',
      paid: { amount: 'Got', currency: 'Got in' },
    }
    const lines = [
      'Date,Amount,Currency,Description,Type,Got,Got in',
      '2026-07-15,400.00,CZK,To my dollars,NEUTRAL,24.00,CAD',
      '2026-07-16,30.00,CAD,To my crowns,NEUTRAL,500.00,CZK',
    ]
    expect(readEach(lines, ['CAD'], move, 'CAD')).toEqual({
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
      ],
      neither: [
        {
          line: 3,
          date: '2026-07-16',
          description: 'To my crowns',
          word: 'NEUTRAL',
          why: 'direction',
        },
      ],
      readAs: new Map([[3, 'CAD']]),
    })
  })

  test('throws when a currency is read twice or once is held', () => {
    expect(() => readEach(EACH, ['CZK'])).toThrow(new RangeError('each currency is read once'))
    expect(() => readEach(EACH, ['CAD', 'CAD'])).toThrow(
      new RangeError('each currency is read once'),
    )
  })
})

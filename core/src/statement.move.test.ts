import { describe, expect, test } from 'vitest'
import { type FeeOn, type Mapping, readStatement } from './statement'
import { tableOf } from './statement.fixtures'

const MOVE = [
  'Date,Amount,Description,Type,Got,Got in',
  '2026-07-15,400.00,To my dollars,NEUTRAL,24.00,CAD',
]

type DirectionLayout = Extract<Mapping['amount'], { kind: 'direction' }>
const LAYOUT: DirectionLayout = {
  kind: 'direction',
  column: 'Amount',
  direction: 'Type',
  outWord: 'OUT',
  inWord: 'IN',
  move: { word: 'NEUTRAL' },
}
const BY_MOVE: Mapping = {
  date: 'Date',
  amount: LAYOUT,
  description: 'Description',
  currency: null,
  paid: { amount: 'Got', currency: 'Got in' },
}

function withWords(change: { outWord?: string; inWord?: string | null; noMove?: true }): Mapping {
  const amount: DirectionLayout = { ...LAYOUT }
  if (change.outWord !== undefined) amount.outWord = change.outWord
  if (change.inWord !== undefined) amount.inWord = change.inWord
  if (change.noMove) delete amount.move
  return { ...BY_MOVE, amount }
}

const moving = (got: string, code: string): string[] => [
  MOVE[0] ?? '',
  `2026-07-15,400.00,To my dollars,NEUTRAL,${got},${code}`,
]

function readMove(lines: string[], mapping: Mapping = BY_MOVE, reach: readonly string[] = ['CAD']) {
  return readStatement(tableOf(lines.join('\n')), mapping, 'CZK', reach)
}

const withFee = (on: FeeOn): Mapping => ({
  ...BY_MOVE,
  fee: { amount: 'Charge', currency: null, on },
})
const MOVE_FEE = [`${MOVE[0]},Charge`, `${MOVE[1]},5.00`]
const TRANSFER_FEE = [`${MOVE[0]},Charge`, '2026-07-15,400.00,To my dollars,NEUTRAL,,,5.00']

function withoutPaid(mapping: Mapping): Mapping {
  const next = { ...mapping }
  delete next.paid
  return next
}

const REACH_TEXT = [
  MOVE[0] ?? '',
  '2026-07-15,400.00,To my dollars,NEUTRAL,24.00,CAD',
  '2026-07-16,100.00,To my euros,NEUTRAL,4.00,EUR',
]

describe('readStatement with a move', () => {
  test('reads moves into every currency in reach', () => {
    const read = readMove(REACH_TEXT, BY_MOVE, ['CAD', 'EUR'])

    expect(read).toEqual({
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
          amount: '-100.00',
          description: 'To my euros',
          currency: 'CZK',
          move: { amount: '4.00', currency: 'EUR' },
        },
      ],
      neither: [],
    })
  })

  test('leaves moves out when reach is empty', () => {
    const read = readMove(REACH_TEXT, BY_MOVE, [])

    expect(read).toEqual({
      ok: true,
      rows: [],
      neither: [
        {
          line: 2,
          date: '2026-07-15',
          description: 'To my dollars',
          word: 'CAD',
          why: 'move',
        },
        {
          line: 3,
          date: '2026-07-16',
          description: 'To my euros',
          word: 'EUR',
          why: 'move',
        },
      ],
    })
  })

  test('reads a move row with what reached the other account and no paid key', () => {
    const read = readMove(MOVE)

    expect(read).toEqual({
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
      neither: [],
    })
  })

  test('reads a move as money out whatever sign is written', () => {
    const read = readMove([MOVE[0] ?? '', '2026-07-15,-400.00,To my dollars,NEUTRAL,24.00,CAD'])

    expect(read.ok && read.rows[0]?.amount).toBe('-400.00')
  })

  test('reads the move word whatever its case and spacing', () => {
    const read = readMove([MOVE[0] ?? '', '2026-07-15,400.00,To my dollars, neutral ,24.00,CAD'])

    expect(read.ok && read.rows[0]?.move).toEqual({ amount: '24.00', currency: 'CAD' })
  })

  test('leaves a move word out as direction when the layout has no move', () => {
    const read = readMove(MOVE, withWords({ noMove: true }))

    expect(read).toEqual({
      ok: true,
      rows: [],
      neither: [
        {
          line: 2,
          date: '2026-07-15',
          description: 'To my dollars',
          word: 'NEUTRAL',
          why: 'direction',
        },
      ],
    })
  })

  test('reads the out word before the move word', () => {
    const read = readMove(MOVE, withWords({ outWord: 'NEUTRAL' }))

    expect(read.ok && read.rows[0]).toEqual({
      line: 2,
      date: '2026-07-15',
      amount: '-400.00',
      description: 'To my dollars',
      currency: 'CZK',
      paid: { amount: '24.00', currency: 'CAD' },
    })
  })

  test('refuses a move whose Target currency is a dash, as on main', () => {
    expect(readMove([MOVE[0] ?? '', '2026-07-15,400.00,To my dollars,NEUTRAL,24.00,-'])).toEqual({
      ok: false,
      lines: [{ line: 2, why: 'currency', text: '-' }],
    })
  })

  test('reads the in word before the move word', () => {
    const read = readMove(MOVE, withWords({ inWord: 'NEUTRAL' }))

    expect(read).toEqual({
      ok: true,
      rows: [],
      neither: [
        {
          line: 2,
          date: '2026-07-15',
          description: 'To my dollars',
          word: 'CAD',
          why: 'arrived',
        },
      ],
    })
  })

  test('leaves a move out when what reached is no currency it may reach', () => {
    expect(readMove(MOVE, BY_MOVE, ['EUR'])).toEqual({
      ok: true,
      rows: [],
      neither: [
        {
          line: 2,
          date: '2026-07-15',
          description: 'To my dollars',
          word: 'CAD',
          why: 'move',
        },
      ],
    })
  })

  test('moves the same amount in this currency for a blank paid code', () => {
    const read = readMove(moving('', ''), BY_MOVE, ['CZK'])

    expect(read.ok && read.rows[0]?.move).toEqual({ amount: '400.00', currency: 'CZK' })
  })

  test('moves the same amount in this currency for the account’s own code, reading no Got amount', () => {
    const read = readMove(moving('24.00', ' czk '), BY_MOVE, ['CZK'])

    expect(read.ok && read.rows[0]?.move).toEqual({ amount: '400.00', currency: 'CZK' })
  })

  test('moves the same amount in this currency with no paid mapping and leaves it out for another currency', () => {
    const read = readMove(MOVE, withoutPaid(BY_MOVE), ['CAD'])

    expect(read.ok && read.rows).toEqual([])
    expect(read.ok && read.neither).toEqual([
      {
        line: 2,
        date: '2026-07-15',
        description: 'To my dollars',
        word: 'CZK',
        why: 'move',
      },
    ])
  })

  test('refuses an unknown paid currency code on a move row', () => {
    expect(readMove(moving('24.00', 'XYZ'))).toEqual({
      ok: false,
      lines: [{ line: 2, why: 'currency', text: 'XYZ' }],
    })
  })

  test('refuses an unreadable amount paid on a move row', () => {
    expect(readMove(moving('abc', 'CAD'))).toEqual({
      ok: false,
      lines: [{ line: 2, why: 'amount', text: 'abc' }],
    })
  })

  test('refuses a zero amount paid on a move row', () => {
    expect(readMove(moving('0.00', 'CAD'))).toEqual({
      ok: false,
      lines: [{ line: 2, why: 'amount', text: '0.00' }],
    })
  })

  test('refuses cents a whole currency has not on a move row', () => {
    expect(readMove(moving('2400.50', 'JPY'), BY_MOVE, ['JPY'])).toEqual({
      ok: false,
      lines: [{ line: 2, why: 'fits', text: '2400.50', currency: 'JPY' }],
    })
  })

  test('pushes a move row in another currency as an ordinary row, reading nothing from what reached', () => {
    expect(
      readMove(
        [
          'Date,Amount,Description,Type,Got,Got in,Currency',
          '2026-07-15,400.00,To my dollars,NEUTRAL,abc,XYZ,CAD',
        ],
        { ...BY_MOVE, currency: 'Currency' },
      ),
    ).toEqual({
      ok: true,
      rows: [
        {
          line: 2,
          date: '2026-07-15',
          amount: '-400.00',
          description: 'To my dollars',
          currency: 'CAD',
        },
      ],
      neither: [],
    })
  })

  test('leaves a move row out by its status before its move word', () => {
    expect(
      readMove(
        [
          'Date,Amount,Description,Type,Got,Got in,Status',
          '2026-07-15,400.00,To my dollars,NEUTRAL,abc,XYZ,HELD',
        ],
        { ...BY_MOVE, status: { column: 'Status', through: ['DONE'] } },
      ),
    ).toEqual({
      ok: true,
      rows: [],
      neither: [
        {
          line: 2,
          date: '2026-07-15',
          description: 'To my dollars',
          word: 'HELD',
          why: 'status',
        },
      ],
    })
  })

  test('reads a move row with its fee on top', () => {
    const read = readMove(MOVE_FEE, withFee('top'))

    expect(read.ok && read.rows[0]?.move).toEqual({ amount: '24.00', currency: 'CAD' })
    expect(read.ok && read.rows[0]?.fee).toEqual({ amount: '5.00', on: 'top' })
  })

  test('leaves a move row out without reading its fee when what reached is another currency', () => {
    expect(readMove([`${MOVE[0]},Charge`, `${MOVE[1]},abc`], withFee('top'), ['EUR'])).toEqual({
      ok: true,
      rows: [],
      neither: [
        {
          line: 2,
          date: '2026-07-15',
          description: 'To my dollars',
          word: 'CAD',
          why: 'move',
        },
      ],
    })
  })

  test('throws when a move layout has no currencies to reach', () => {
    expect(() => readStatement(tableOf(MOVE.join('\n')), BY_MOVE, 'CZK')).toThrow(
      new RangeError('a move needs the currencies it may reach'),
    )
  })

  test('reads a paid row as on main', () => {
    const read = readMove([MOVE[0] ?? '', '2026-07-14,250.00,Bakery,OUT,10.00,EUR'])

    expect(read.ok && read.rows[0]).toEqual({
      line: 2,
      date: '2026-07-14',
      amount: '-250.00',
      description: 'Bakery',
      currency: 'CZK',
      paid: { amount: '10.00', currency: 'EUR' },
    })
  })

  test('refuses a move row whose own amount is zero', () => {
    expect(readMove([MOVE[0] ?? '', '2026-07-15,0.00,To my dollars,NEUTRAL,24.00,CAD'])).toEqual({
      ok: false,
      lines: [{ line: 2, why: 'amount', text: '0.00' }],
    })
  })

  test('leaves out a move of no money and counts it', () => {
    expect(
      readMove([MOVE[0] ?? '', '2026-07-15,0.00,To my jar,NEUTRAL,,'], BY_MOVE, ['CZK']),
    ).toEqual({
      ok: true,
      rows: [],
      neither: [
        { line: 2, date: '2026-07-15', description: 'To my jar', word: 'NEUTRAL', why: 'zero' },
      ],
    })
  })

  test('leaves out a move of no money the same way with no paid columns', () => {
    expect(
      readMove([MOVE[0] ?? '', '2026-07-15,0.00,To my jar,NEUTRAL,,'], withoutPaid(BY_MOVE), [
        'CZK',
      ]),
    ).toEqual({
      ok: true,
      rows: [],
      neither: [
        { line: 2, date: '2026-07-15', description: 'To my jar', word: 'NEUTRAL', why: 'zero' },
      ],
    })
  })

  test('stops a move of no money with a fee on top, leaving it out', () => {
    expect(
      readMove([`${MOVE[0]},Charge`, '2026-07-15,0.00,To my jar,NEUTRAL,,,1.00'], withFee('top'), [
        'CZK',
      ]),
    ).toEqual({
      ok: true,
      rows: [],
      neither: [
        {
          line: 2,
          date: '2026-07-15',
          description: 'To my jar',
          word: 'NEUTRAL',
          why: 'zeroFee',
        },
      ],
    })
  })

  test('stops a move of no money with a part-of fee, not as a fee line problem', () => {
    expect(
      readMove([`${MOVE[0]},Charge`, '2026-07-15,0.00,To my jar,NEUTRAL,,,1.00'], withFee('part'), [
        'CZK',
      ]),
    ).toEqual({
      ok: true,
      rows: [],
      neither: [
        {
          line: 2,
          date: '2026-07-15',
          description: 'To my jar',
          word: 'NEUTRAL',
          why: 'zeroFee',
        },
      ],
    })
  })

  test('leaves out a move of no money as zero when its fee is zero or blank', () => {
    for (const charge of ['0.00', '']) {
      expect(
        readMove(
          [`${MOVE[0]},Charge`, `2026-07-15,0.00,To my jar,NEUTRAL,,,${charge}`],
          withFee('top'),
          ['CZK'],
        ),
      ).toEqual({
        ok: true,
        rows: [],
        neither: [
          { line: 2, date: '2026-07-15', description: 'To my jar', word: 'NEUTRAL', why: 'zero' },
        ],
      })
    }
  })

  test('refuses a move of no money whose fee cell is not an amount', () => {
    expect(
      readMove([`${MOVE[0]},Charge`, '2026-07-15,0.00,To my jar,NEUTRAL,,,abc'], withFee('top'), [
        'CZK',
      ]),
    ).toEqual({
      ok: false,
      lines: [{ line: 2, why: 'amount', text: 'abc' }],
    })
  })

  test('keeps an ordinary zero row beside a move word', () => {
    expect(readMove([MOVE[0] ?? '', '2026-07-16,0.00,Card check,OUT,,'])).toEqual({
      ok: true,
      rows: [
        {
          line: 2,
          date: '2026-07-16',
          amount: '0.00',
          description: 'Card check',
          currency: 'CZK',
        },
      ],
      neither: [],
    })
  })

  test('pushes a zero move row in another currency as an ordinary row', () => {
    expect(
      readMove([`${MOVE[0]},Currency`, '2026-07-15,0.00,To my dollars,NEUTRAL,24.00,CAD,CAD'], {
        ...BY_MOVE,
        currency: 'Currency',
      }),
    ).toEqual({
      ok: true,
      rows: [
        {
          line: 2,
          date: '2026-07-15',
          amount: '0.00',
          description: 'To my dollars',
          currency: 'CAD',
        },
      ],
      neither: [],
    })
  })

  test('takes a part-of fee off a same-currency move’s arrived amount', () => {
    const read = readMove(TRANSFER_FEE, withFee('part'), ['CZK'])

    expect(read.ok && read.rows[0]?.move).toEqual({ amount: '395.00', currency: 'CZK' })
    expect(read.ok && read.rows[0]?.fee).toEqual({ amount: '5.00', on: 'part' })
  })

  test('leaves a same-currency move’s arrived amount alone for a top fee', () => {
    const read = readMove(TRANSFER_FEE, withFee('top'), ['CZK'])

    expect(read.ok && read.rows[0]?.move).toEqual({ amount: '400.00', currency: 'CZK' })
    expect(read.ok && read.rows[0]?.fee).toEqual({ amount: '5.00', on: 'top' })
  })

  test('reads a part-of fee on a move in another currency without changing what arrived', () => {
    const read = readMove(MOVE_FEE, withFee('part'))

    expect(read.ok && read.rows[0]?.move).toEqual({ amount: '24.00', currency: 'CAD' })
    expect(read.ok && read.rows[0]?.fee).toEqual({ amount: '5.00', on: 'part' })
  })
})

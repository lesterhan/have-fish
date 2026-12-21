import { describe, expect, it } from 'vitest'
import { addDays } from './calendar-date'
import { costRowsOf } from './pool'
import {
  BORROWED_WORTH,
  boughtWithCad,
  carriedInto,
  earned,
  HOME,
  identified,
  kindOf,
  leg,
  NO_WORTH,
  owedAt,
  rows,
  spend,
  startedAt,
  stubWorth,
  tenYears,
  tx,
  typedOn,
} from './pool.fixtures'

describe('where a currency’s cost comes from', () => {
  /** 200.00 CAD changed into 150.00 EUR on 2026-10-26. */
  const exchange = boughtWithCad('2026-10-26', 'w', 'EUR', 15000, 20000)
  /** 50.00 EUR started with on 2026-11-03, which cost 62.50 CAD. */
  const costedStart = startedAt('2026-11-03', 'w', 'EUR', 5000, 6250)
  /** 30.00 EUR started with on 2026-11-06, of no known cost. */
  const unknownStart = startedAt('2026-11-06', 'w', 'EUR', 3000)
  /** A card started owing 90.00 EUR, which cost 120.00 CAD, on 2026-11-01. */
  const owing = owedAt('2026-11-01', 'v', 'EUR', 9000, 12000)

  it('shows the exchange that bought the euros, what came and what it cost', () => {
    expect(rows([exchange], 'EUR', '2026-10-27')).toEqual([
      {
        id: 't1',
        date: '2026-10-26',
        got: { currency: 'EUR', cents: 15000 },
        paid: { currency: 'CAD', cents: 20000 },
        start: false,
        costed: true,
      },
    ])
  })

  it('shows a start at its cost as the row the rate comes from', () => {
    expect(rows([costedStart], 'EUR', '2026-11-03')).toEqual([
      {
        id: 't1',
        date: '2026-11-03',
        got: { currency: 'EUR', cents: 5000 },
        paid: { currency: 'CAD', cents: 6250 },
        start: true,
        costed: true,
      },
    ])
  })

  it('shows a start of unknown cost with nothing paid', () => {
    expect(rows([unknownStart], 'EUR', '2026-11-06')).toEqual([
      {
        id: 't1',
        date: '2026-11-06',
        got: { currency: 'EUR', cents: 3000 },
        paid: null,
        start: true,
        costed: false,
      },
    ])
  })

  it('shows income as an arrival of unknown cost', () => {
    expect(rows([earned('2026-11-06', 4000)], 'EUR', '2026-11-06')).toEqual([
      {
        id: 't1',
        date: '2026-11-06',
        got: { currency: 'EUR', cents: 4000 },
        paid: null,
        start: false,
        costed: false,
      },
    ])
  })

  it('lists the arrivals oldest first, whatever order they came in', () => {
    expect(rows([unknownStart, costedStart, exchange], 'EUR', '2026-11-06')).toEqual([
      {
        id: 't3',
        date: '2026-10-26',
        got: { currency: 'EUR', cents: 15000 },
        paid: { currency: 'CAD', cents: 20000 },
        start: false,
        costed: true,
      },
      {
        id: 't2',
        date: '2026-11-03',
        got: { currency: 'EUR', cents: 5000 },
        paid: { currency: 'CAD', cents: 6250 },
        start: true,
        costed: true,
      },
      {
        id: 't1',
        date: '2026-11-06',
        got: { currency: 'EUR', cents: 3000 },
        paid: null,
        start: true,
        costed: false,
      },
    ])
  })

  it('drops an arrival once the money it bought has run out', () => {
    const bought = [
      boughtWithCad('2026-10-26', 'w', 'EUR', 15000, 20000),
      spend('2026-10-28', 15000),
      boughtWithCad('2026-11-07', 'w', 'EUR', 13800, 20000),
    ]
    expect(rows(bought, 'EUR', '2026-11-07')).toEqual([
      {
        id: 't3',
        date: '2026-11-07',
        got: { currency: 'EUR', cents: 13800 },
        paid: { currency: 'CAD', cents: 20000 },
        start: false,
        costed: true,
      },
    ])
  })

  it('keeps an arrival while some of the money it bought is still held', () => {
    const bought = [
      boughtWithCad('2026-10-26', 'w', 'EUR', 15000, 20000),
      spend('2026-10-28', 10000),
      boughtWithCad('2026-11-07', 'w', 'EUR', 13800, 20000),
    ]
    expect(rows(bought, 'EUR', '2026-11-07')).toEqual([
      {
        id: 't1',
        date: '2026-10-26',
        got: { currency: 'EUR', cents: 15000 },
        paid: { currency: 'CAD', cents: 20000 },
        start: false,
        costed: true,
      },
      {
        id: 't3',
        date: '2026-11-07',
        got: { currency: 'EUR', cents: 13800 },
        paid: { currency: 'CAD', cents: 20000 },
        start: false,
        costed: true,
      },
    ])
  })

  it('drops an arrival of unknown cost once its money has run out', () => {
    const ofUnknown = [
      startedAt('2026-11-01', 'w', 'EUR', 3000),
      spend('2026-11-02', 3000),
      earned('2026-11-03', 2000),
    ]
    expect(rows(ofUnknown, 'EUR', '2026-11-03')).toEqual([
      {
        id: 't3',
        date: '2026-11-03',
        got: { currency: 'EUR', cents: 2000 },
        paid: null,
        start: false,
        costed: false,
      },
    ])
  })

  it('shows yen bought with known euros as paid in euros, at a known cost', () => {
    const toYen = [
      boughtWithCad('2026-10-26', 'w', 'EUR', 15000, 20000),
      carriedInto('2026-11-02', 10000, 1600000),
    ]
    expect(rows(toYen, 'JPY', '2026-11-02')).toEqual([
      {
        id: 't2',
        date: '2026-11-02',
        got: { currency: 'JPY', cents: 1600000 },
        paid: { currency: 'EUR', cents: 10000 },
        start: false,
        costed: true,
      },
    ])
  })

  it('shows yen bought with euros of unknown cost as cost unknown', () => {
    const toYen = [
      startedAt('2026-11-01', 'w', 'EUR', 3000),
      carriedInto('2026-11-02', 3000, 480000),
    ]
    expect(rows(toYen, 'JPY', '2026-11-02')).toEqual([
      {
        id: 't2',
        date: '2026-11-02',
        got: { currency: 'JPY', cents: 480000 },
        paid: { currency: 'EUR', cents: 3000 },
        start: false,
        costed: false,
      },
    ])
  })

  it('shows yen bought with known and unknown euros as costed', () => {
    const toYen = [
      startedAt('2026-11-01', 'w', 'EUR', 3000),
      boughtWithCad('2026-11-01', 'w', 'EUR', 7000, 10000),
      carriedInto('2026-11-02', 10000, 1600000),
    ]
    expect(rows(toYen, 'JPY', '2026-11-02')).toEqual([
      {
        id: 't3',
        date: '2026-11-02',
        got: { currency: 'JPY', cents: 1600000 },
        paid: { currency: 'EUR', cents: 10000 },
        start: false,
        costed: true,
      },
    ])
  })

  it('keeps a debt’s row after a spend on the card', () => {
    const spent = [owing, spend('2026-11-02', 1000, 'v')]
    expect(rows(spent, 'EUR', '2026-11-02')).toEqual([
      {
        id: 't1',
        date: '2026-11-01',
        got: { currency: 'EUR', cents: 9000 },
        paid: { currency: 'CAD', cents: 12000 },
        start: true,
        costed: true,
      },
    ])
  })

  it('keeps the rows while no arrival has started the average over', () => {
    const spent = [
      boughtWithCad('2026-10-26', 'w', 'EUR', 15000, 20000),
      earned('2026-10-27', 2000),
      spend('2026-10-28', 15000),
    ]
    expect(rows(spent, 'EUR', '2026-10-28')).toEqual([
      {
        id: 't1',
        date: '2026-10-26',
        got: { currency: 'EUR', cents: 15000 },
        paid: { currency: 'CAD', cents: 20000 },
        start: false,
        costed: true,
      },
      {
        id: 't2',
        date: '2026-10-27',
        got: { currency: 'EUR', cents: 2000 },
        paid: null,
        start: false,
        costed: false,
      },
    ])
  })

  it('drops an unknown arrival when its money ran out below zero', () => {
    const spent = [
      startedAt('2026-11-01', 'w', 'EUR', 3000),
      spend('2026-11-02', 4000),
      earned('2026-11-03', 2000),
    ]
    expect(rows(spent, 'EUR', '2026-11-03')).toEqual([
      {
        id: 't3',
        date: '2026-11-03',
        got: { currency: 'EUR', cents: 2000 },
        paid: null,
        start: false,
        costed: false,
      },
    ])
  })

  it('shows no refund that only paid off what I owe', () => {
    const refunded = [owing, tx('2026-11-02', leg('v', 4000, 'EUR'), leg('f', -4000, 'EUR'))]
    expect(rows(refunded, 'EUR', '2026-11-02')).toEqual([
      {
        id: 't1',
        date: '2026-11-01',
        got: { currency: 'EUR', cents: 9000 },
        paid: { currency: 'CAD', cents: 12000 },
        start: true,
        costed: true,
      },
    ])
  })

  it('shows no purchase that only paid off what I owe', () => {
    const bought = [owing, boughtWithCad('2026-11-02', 'v', 'EUR', 4000, 5000)]
    expect(rows(bought, 'EUR', '2026-11-02')).toEqual([
      {
        id: 't1',
        date: '2026-11-01',
        got: { currency: 'EUR', cents: 9000 },
        paid: { currency: 'CAD', cents: 12000 },
        start: true,
        costed: true,
      },
    ])
  })

  it('shows an arrival that paid a debt and set the rate', () => {
    const first = [
      startedAt('2026-11-01', 'v', 'EUR', -9000),
      boughtWithCad('2026-11-02', 'v', 'EUR', 4000, 5000),
    ]
    expect(rows(first, 'EUR', '2026-11-02')).toEqual([
      {
        id: 't2',
        date: '2026-11-02',
        got: { currency: 'EUR', cents: 4000 },
        paid: { currency: 'CAD', cents: 5000 },
        start: false,
        costed: true,
      },
    ])
  })

  it('keeps the euro rows when its euros are carried into yen', () => {
    const toYen = [
      boughtWithCad('2026-10-26', 'w', 'EUR', 15000, 20000),
      carriedInto('2026-11-02', 10000, 1600000),
    ]
    expect(rows(toYen, 'EUR', '2026-11-02')).toEqual([
      {
        id: 't1',
        date: '2026-10-26',
        got: { currency: 'EUR', cents: 15000 },
        paid: { currency: 'CAD', cents: 20000 },
        start: false,
        costed: true,
      },
    ])
  })

  it('keeps both yen rows when a second carry lands on known yen', () => {
    const toYen = [
      boughtWithCad('2026-10-26', 'w', 'EUR', 15000, 20000),
      carriedInto('2026-11-01', 5000, 800000),
      carriedInto('2026-11-02', 5000, 750000),
    ]
    expect(rows(toYen, 'JPY', '2026-11-02')).toEqual([
      {
        id: 't2',
        date: '2026-11-01',
        got: { currency: 'JPY', cents: 800000 },
        paid: { currency: 'EUR', cents: 5000 },
        start: false,
        costed: true,
      },
      {
        id: 't3',
        date: '2026-11-02',
        got: { currency: 'JPY', cents: 750000 },
        paid: { currency: 'EUR', cents: 5000 },
        start: false,
        costed: true,
      },
    ])
  })

  it('shows no carry whose yen only paid off what is owed', () => {
    const toYen = [
      boughtWithCad('2026-11-01', 'w', 'EUR', 5000, 6250),
      carriedInto('2026-11-01', 5000, 800000),
      tx('2026-11-02', leg('v', -2000000, 'JPY'), leg('o', 2000000, 'JPY')),
      startedAt('2026-11-03', 'w', 'EUR', 5000),
      carriedInto('2026-11-03', 5000, 800000),
    ]
    expect(rows(toYen, 'JPY', '2026-11-03')).toEqual([
      {
        id: 't2',
        date: '2026-11-01',
        got: { currency: 'JPY', cents: 800000 },
        paid: { currency: 'EUR', cents: 5000 },
        start: false,
        costed: true,
      },
    ])
  })

  it('shows a carry that paid a debt and set the rate', () => {
    const toYen = [
      boughtWithCad('2026-11-01', 'w', 'EUR', 5000, 6250),
      tx('2026-11-02', leg('v', -2000000, 'JPY'), leg('o', 2000000, 'JPY')),
      carriedInto('2026-11-03', 5000, 800000),
    ]
    expect(rows(toYen, 'JPY', '2026-11-03')).toEqual([
      {
        id: 't3',
        date: '2026-11-03',
        got: { currency: 'JPY', cents: 800000 },
        paid: { currency: 'EUR', cents: 5000 },
        start: false,
        costed: true,
      },
    ])
  })

  it('shows a carry whose known yen paid a debt as of unknown cost', () => {
    const toYen = [
      boughtWithCad('2026-11-01', 'w', 'EUR', 5000, 6250),
      carriedInto('2026-11-01', 5000, 800000),
      tx('2026-11-02', leg('v', -1800000, 'JPY'), leg('o', 1800000, 'JPY')),
      startedAt('2026-11-03', 'w', 'EUR', 5000),
      boughtWithCad('2026-11-03', 'w', 'EUR', 5000, 6250),
      carriedInto('2026-11-03', 10000, 1600000),
    ]
    expect(rows(toYen, 'JPY', '2026-11-03')).toEqual([
      {
        id: 't2',
        date: '2026-11-01',
        got: { currency: 'JPY', cents: 800000 },
        paid: { currency: 'EUR', cents: 5000 },
        start: false,
        costed: true,
      },
      {
        id: 't6',
        date: '2026-11-03',
        got: { currency: 'JPY', cents: 1600000 },
        paid: { currency: 'EUR', cents: 10000 },
        start: false,
        costed: false,
      },
    ])
  })

  it('lists nothing for a day before the first arrival', () => {
    expect(rows([exchange], 'EUR', '2026-10-25')).toEqual([])
  })

  it('lists the rows of the currency asked, and no other', () => {
    const both = [exchange, startedAt('2026-11-06', 'j', 'JPY', 1600000)]
    expect(rows(both, 'EUR', '2026-11-06')).toEqual([
      {
        id: 't1',
        date: '2026-10-26',
        got: { currency: 'EUR', cents: 15000 },
        paid: { currency: 'CAD', cents: 20000 },
        start: false,
        costed: true,
      },
    ])
  })

  it('lists nothing for the home currency', () => {
    const inHome = [exchange, tx('2026-10-27', leg('c', 500, 'CAD'), leg('i', -500, 'CAD'))]
    expect(rows(inHome, 'CAD', '2026-10-27')).toEqual([])
  })

  it('shows a card started owing as the row its rate comes from', () => {
    expect(rows([owing], 'EUR', '2026-11-01')).toEqual([
      {
        id: 't1',
        date: '2026-11-01',
        got: { currency: 'EUR', cents: 9000 },
        paid: { currency: 'CAD', cents: 12000 },
        start: true,
        costed: true,
      },
    ])
  })

  it('shows no debt start that set no rate', () => {
    const withDebt = [exchange, owedAt('2026-10-27', 'v', 'EUR', 9000, 12000)]
    expect(rows(withDebt, 'EUR', '2026-10-27')).toEqual([
      {
        id: 't1',
        date: '2026-10-26',
        got: { currency: 'EUR', cents: 15000 },
        paid: { currency: 'CAD', cents: 20000 },
        start: false,
        costed: true,
      },
    ])
  })

  it('lists fifty thousand transactions over ten years, warm, in under 250 ms', () => {
    const transactions = identified(tenYears())
    costRowsOf(transactions, kindOf, HOME, NO_WORTH, 'EUR', addDays('2016-01-01', 3650))
    const began = performance.now()
    costRowsOf(transactions, kindOf, HOME, NO_WORTH, 'EUR', addDays('2016-01-01', 3650))
    // Measured at about 10 ms warm; the bound is loose so a slow runner doesn't fail it.
    expect(performance.now() - began).toBeLessThan(250)
  })
})

describe('money I didn’t buy, as its row', () => {
  it('shows income at its worth on its own day’s rate', () => {
    expect(rows([earned('2026-11-02', 10000)], 'EUR', '2026-11-06', typedOn('2026-11-02'))).toEqual(
      [
        {
          id: 't1',
          date: '2026-11-02',
          got: { currency: 'EUR', cents: 10000 },
          paid: null,
          start: false,
          costed: true,
          worth: { cents: 14500, from: null },
        },
      ],
    )
  })

  it('names the day whose rate it borrowed', () => {
    expect(rows([earned('2026-11-02', 10000)], 'EUR', '2026-11-06', BORROWED_WORTH)).toEqual([
      {
        id: 't1',
        date: '2026-11-02',
        got: { currency: 'EUR', cents: 10000 },
        paid: null,
        start: false,
        costed: true,
        worth: { cents: 15000, from: '2026-11-03' },
      },
    ])
  })

  it('names each borrowed arrival’s own day, not the average’s first', () => {
    const worths = rows(
      [earned('2026-11-02', 10000), earned('2026-11-06', 5000)],
      'EUR',
      '2026-11-06',
      stubWorth({
        'EUR 2026-11-02': { rate: { num: 3n, den: 2n }, day: '2026-11-03' },
        'EUR 2026-11-06': { rate: { num: 8n, den: 5n }, day: '2026-11-07' },
      }),
    ).map((row) => row.worth)

    expect(worths).toEqual([
      { cents: 15000, from: '2026-11-03' },
      { cents: 8000, from: '2026-11-07' },
    ])
  })

  it('shows a start with no cost at its worth', () => {
    expect(
      rows([startedAt('2026-11-02', 'w', 'EUR', 5000)], 'EUR', '2026-11-02', typedOn('2026-11-02')),
    ).toEqual([
      {
        id: 't1',
        date: '2026-11-02',
        got: { currency: 'EUR', cents: 5000 },
        paid: null,
        start: true,
        costed: true,
        worth: { cents: 7250, from: null },
      },
    ])
  })

  it('shows a bought arrival at what it cost, with no worth', () => {
    expect(
      rows(
        [boughtWithCad('2026-11-02', 'w', 'EUR', 15000, 20000)],
        'EUR',
        '2026-11-02',
        typedOn('2026-11-02'),
      ),
    ).toEqual([
      {
        id: 't1',
        date: '2026-11-02',
        got: { currency: 'EUR', cents: 15000 },
        paid: { currency: 'CAD', cents: 20000 },
        start: false,
        costed: true,
      },
    ])
  })

  it('shows yen bought with borrowed worth as paid in euros, with no worth of their own', () => {
    expect(
      rows(
        [earned('2026-11-02', 10000), carriedInto('2026-11-03', 10000, 1600000)],
        'JPY',
        '2026-11-03',
        BORROWED_WORTH,
      ),
    ).toEqual([
      {
        id: 't2',
        date: '2026-11-03',
        got: { currency: 'JPY', cents: 1600000 },
        paid: { currency: 'EUR', cents: 10000 },
        start: false,
        costed: true,
      },
    ])
  })

  it('shows no refund whose worth only paid off what I owe', () => {
    const refunded = [
      spend('2026-11-02', 10000, 'v'),
      tx('2026-11-03', leg('v', 4000, 'EUR'), leg('f', -4000, 'EUR')),
    ]

    expect(rows(refunded, 'EUR', '2026-11-03', typedOn('2026-11-03'))).toEqual([])
  })

  it('shows no yen bought with worth that only paid off what I owe', () => {
    const toYen = [
      tx('2026-11-01', leg('v', -2000000, 'JPY'), leg('o', 2000000, 'JPY')),
      earned('2026-11-02', 10000),
      carriedInto('2026-11-03', 10000, 1600000),
    ]

    expect(rows(toYen, 'JPY', '2026-11-03', typedOn('2026-11-02'))).toEqual([])
  })

  it('drops worth spent past nothing in one spend', () => {
    expect(
      rows(
        [earned('2026-11-02', 10000), spend('2026-11-06', 15000)],
        'EUR',
        '2026-11-06',
        typedOn('2026-11-02'),
      ),
    ).toEqual([])
  })

  it('drops worth once its rate has ended', () => {
    expect(
      rows(
        [earned('2026-11-02', 10000), spend('2026-11-04', 10000), spend('2026-11-06', 5000, 'v')],
        'EUR',
        '2026-11-06',
        typedOn('2026-11-02'),
      ),
    ).toEqual([])
  })

  it('keeps worth and a purchase spent past nothing together, as their rate stays', () => {
    expect(
      rows(
        [
          earned('2026-11-02', 10000),
          boughtWithCad('2026-11-03', 'w', 'EUR', 15000, 20000),
          spend('2026-11-04', 30000),
        ],
        'EUR',
        '2026-11-04',
        typedOn('2026-11-02'),
      ).map((row) => row.id),
    ).toEqual(['t1', 't2'])
  })
})

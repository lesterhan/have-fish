import { addDays } from '@have-fish/core/calendar-date'
import { describe, expect, test } from 'vitest'
import { copy } from '../../../copy'
import type { DayGapWire, DayRateWire, ListedAccount } from '../../../shared/commands'
import { rateInputs } from '../../../shared/commands'
import { aBridge } from '../../ledger/bridge.fixtures'
import {
  type CurrencyLine,
  costWords,
  currencyLines,
  dayRatesNotice,
  dayRateWords,
  daysToFetch,
  FETCH_MOST,
  fieldValueOf,
  heldWords,
  removeDayRate,
  saveDayRate,
} from './currencies'

/** An account holding `amounts` of `currency`, as the Accounts list gives one. */
const account = (name: string, currency: string, ...amounts: string[]): ListedAccount => ({
  id: name,
  name,
  kind: 'cash',
  currency,
  start: null,
  balance: amounts.map((amount) => ({ amount, currency })),
  awaiting: [],
})

/** A gap row: a day the picked currency needed a rate and had none. */
const GAP: DayGapWire = { id: 'gap-2026-11-04', date: '2026-11-04', from: '2026-11-03' }

describe('currencyLines', () => {
  test('two euro accounts holding 100.00 and 30.00 are one line of 130.00', () => {
    const lines = currencyLines(
      [account('cash:eur', 'EUR', '100.00'), account('wise', 'EUR', '30.00')],
      'CAD',
      [{ currency: 'EUR', rate: '0.8' }],
    )

    expect(lines).toEqual([{ currency: 'EUR', cents: 13000, owed: false, count: 2, rate: '0.8' }])
  })

  test('a card owing 90.00 against 50.00 held is 40.00 owed', () => {
    const lines = currencyLines(
      [account('cash:eur', 'EUR', '50.00'), account('visa', 'EUR', '-90.00')],
      'CAD',
      [{ currency: 'EUR', rate: '0.8' }],
    )

    expect(lines).toEqual([{ currency: 'EUR', cents: 4000, owed: true, count: 2, rate: '0.8' }])
  })

  test('a currency with no balance left has no line, even with a cost', () => {
    const lines = currencyLines([account('cash:jpy', 'JPY')], 'CAD', [
      { currency: 'JPY', rate: '110.5' },
    ])

    expect(lines).toEqual([])
  })

  test('what is held and owed in equal parts has no line', () => {
    const lines = currencyLines(
      [account('cash:eur', 'EUR', '50.00'), account('visa', 'EUR', '-50.00')],
      'CAD',
      [],
    )

    expect(lines).toEqual([])
  })

  test('the home currency has no line', () => {
    const lines = currencyLines([account('chequing', 'CAD', '500.00')], 'CAD', [])

    expect(lines).toEqual([])
  })

  test('with no home, every currency held has a line, CAD included', () => {
    const lines = currencyLines(
      [account('chequing', 'CAD', '120.00'), account('cash:eur', 'EUR', '130.00')],
      null,
      [],
    )

    expect(lines).toEqual([
      { currency: 'CAD', cents: 12000, owed: false, count: 1, rate: null },
      { currency: 'EUR', cents: 13000, owed: false, count: 1, rate: null },
    ])
  })

  test('lines go by code, whatever order the accounts come in', () => {
    const lines = currencyLines(
      [
        account('cash:jpy', 'JPY', '11050.00'),
        account('cash:gbp', 'GBP', '55.00'),
        account('cash:eur', 'EUR', '130.00'),
      ],
      'CAD',
      [],
    )

    expect(lines.map((line) => line.currency)).toEqual(['EUR', 'GBP', 'JPY'])
  })

  test('a currency with no cost answered has no rate', () => {
    const lines = currencyLines([account('cash:eur', 'EUR', '130.00')], 'CAD', [])

    expect(lines).toEqual([{ currency: 'EUR', cents: 13000, owed: false, count: 1, rate: null }])
  })

  test('a cost whose average borrowed another day’s rate makes its line borrowed', () => {
    const lines = currencyLines([account('cash:eur', 'EUR', '100.00')], 'CAD', [
      { currency: 'EUR', rate: '0.6667', borrowed: true },
    ])

    expect(lines).toEqual([
      { currency: 'EUR', cents: 10000, owed: false, count: 1, rate: '0.6667', borrowed: true },
    ])
  })
})

/** 130.00 EUR across two accounts, at 1 CAD = 0.8 EUR. */
const euro: CurrencyLine = { currency: 'EUR', cents: 13000, owed: false, count: 2, rate: '0.8' }

describe('heldWords', () => {
  test('one account says across 1 account', () => {
    expect(heldWords({ ...euro, count: 1 })).toBe('EUR · 130.00 across 1 account')
  })

  test('two accounts say across 2 accounts', () => {
    expect(heldWords(euro)).toBe('EUR · 130.00 across 2 accounts')
  })

  test('an owed line says owed', () => {
    expect(heldWords({ ...euro, cents: 4000, owed: true })).toBe(
      'EUR · 40.00 owed across 2 accounts',
    )
  })

  test('a yen line writes its figure with thousands, 11,050', () => {
    expect(heldWords({ currency: 'JPY', cents: 1105000, owed: false, count: 1, rate: null })).toBe(
      'JPY · 11,050 across 1 account',
    )
  })
})

describe('costWords', () => {
  test('a line with a rate ends with it, as one of home', () => {
    expect(costWords(euro, 'CAD')).toBe('1 CAD = 0.8 EUR')
  })

  test('a line with no rate ends cost unknown', () => {
    expect(costWords({ ...euro, rate: null }, 'CAD')).toBe('cost unknown')
  })
})

describe('dayRateWords', () => {
  test('a typed rate says typed after it', () => {
    expect(
      dayRateWords({ id: 'a', date: '2026-11-03', rate: '0.6897', typed: true }, 'CAD', 'EUR'),
    ).toBe('1 CAD = 0.6897 EUR · typed')
  })

  test('a fetched rate says fetched after it', () => {
    expect(
      dayRateWords({ id: 'a', date: '2026-11-03', rate: '0.6897', typed: false }, 'CAD', 'EUR'),
    ).toBe('1 CAD = 0.6897 EUR · fetched')
  })
})

describe('removeDayRate', () => {
  const dayRate = (id: string): DayRateWire => ({
    id,
    date: '2026-11-03',
    rate: '0.6897',
    typed: true,
  })
  const RATES = [dayRate('a'), dayRate('b'), dayRate('c')]

  test('sends the rate’s id as rate.remove', async () => {
    const { bridge, sent } = aBridge({ ok: true, value: { id: 'b' } })

    await removeDayRate(bridge, RATES, 'b')

    expect(sent).toEqual([['rate.remove', { id: 'b' }]])
  })

  test('answers the row below the one removed', async () => {
    expect(
      await removeDayRate(aBridge({ ok: true, value: { id: 'b' } }).bridge, RATES, 'b'),
    ).toEqual({ ok: true, next: 'c' })
  })

  test('answers the row above when the last of several goes', async () => {
    expect(
      await removeDayRate(aBridge({ ok: true, value: { id: 'b' } }).bridge, RATES, 'c'),
    ).toEqual({ ok: true, next: 'b' })
  })

  test('answers no row when the only one goes', async () => {
    expect(
      await removeDayRate(aBridge({ ok: true, value: { id: 'b' } }).bridge, [dayRate('a')], 'a'),
    ).toEqual({
      ok: true,
      next: null,
    })
  })

  test('a refusal answers its words', async () => {
    const { bridge } = aBridge({ ok: false, error: 'RATE_NOT_FOUND', detail: { id: 'b' } })

    expect(await removeDayRate(bridge, RATES, 'b')).toEqual({
      ok: false,
      words: copy.errors.codes.RATE_NOT_FOUND,
    })
  })
})

describe('a gap on the day rates', () => {
  const dayRate = (id: string): DayRateWire => ({
    id,
    date: '2026-11-03',
    rate: '0.6897',
    typed: true,
  })
  const RATES = [dayRate('a'), dayRate('b'), dayRate('c')]

  test('takes nothing out and asks nothing', async () => {
    const { bridge, sent } = aBridge({ ok: true, value: { id: 'b' } })

    await removeDayRate(bridge, [GAP, ...RATES], GAP.id)

    expect(sent).toEqual([])
  })

  test('leaves its own row active', async () => {
    expect(
      await removeDayRate(
        aBridge({ ok: true, value: { id: 'b' } }).bridge,
        [GAP, ...RATES],
        GAP.id,
      ),
    ).toEqual({
      ok: true,
      next: GAP.id,
    })
  })
})

describe('fieldValueOf', () => {
  test('a rate’s field opens holding its rate', () => {
    expect(fieldValueOf({ id: 'a', date: '2026-11-03', rate: '0.6897', typed: true })).toBe(
      '0.6897',
    )
  })

  test('a day with none opens holding nothing', () => {
    expect(fieldValueOf(GAP)).toBe('')
  })
})

describe('daysToFetch', () => {
  test('each gap’s day, in the rows’ order, and no rate’s', () => {
    expect(
      daysToFetch(
        [
          { id: 'gap-2026-11-06', date: '2026-11-06', from: '2026-11-05' },
          { id: 'r', date: '2026-11-05', rate: '0.6667', typed: true },
          { id: 'gap-2026-11-04', date: '2026-11-04', from: null },
        ],
        'EUR',
      ),
    ).toEqual([
      { date: '2026-11-06', currency: 'EUR' },
      { date: '2026-11-04', currency: 'EUR' },
    ])
  })

  test('the newest 200, and not the oldest', () => {
    const rows = Array.from({ length: FETCH_MOST + 1 }, (_, i) => ({
      id: `gap-${i}`,
      date: addDays('2026-11-30', -i),
      from: null,
    }))

    const days = daysToFetch(rows, 'EUR')

    expect(days).toHaveLength(FETCH_MOST)
    expect(days[0]).toEqual({ date: '2026-11-30', currency: 'EUR' })
    expect(days.at(-1)).toEqual({ date: addDays('2026-11-30', -(FETCH_MOST - 1)), currency: 'EUR' })
  })

  test('the schema takes what it gives', () => {
    const rows = Array.from({ length: FETCH_MOST + 1 }, (_, i) => ({
      id: `gap-${i}`,
      date: addDays('2026-11-30', -i),
      from: null,
    }))

    expect(rateInputs['rate.fetch'].safeParse({ days: daysToFetch(rows, 'EUR') }).success).toBe(
      true,
    )
  })
})

describe('saveDayRate', () => {
  const dayRate = (id: string): DayRateWire => ({
    id,
    date: '2026-11-03',
    rate: '0.6897',
    typed: true,
  })

  test('a rate typed unchanged sends nothing', async () => {
    const { bridge, sent } = aBridge({ ok: true, value: { id: 'b' } })

    await saveDayRate(bridge, dayRate('a'), 'EUR', '0.6897')

    expect(sent).toEqual([])
  })

  test('a rate typed unchanged answers no id', async () => {
    expect(
      await saveDayRate(
        aBridge({ ok: true, value: { id: 'b' } }).bridge,
        dayRate('a'),
        'EUR',
        '0.6897',
      ),
    ).toEqual({
      ok: true,
      id: null,
    })
  })

  test('a gap left empty sends nothing', async () => {
    const { bridge, sent } = aBridge({ ok: true, value: { id: 'b' } })

    await saveDayRate(bridge, GAP, 'EUR', '')

    expect(sent).toEqual([])
  })

  test('a gap’s typed rate is written for its day, one of home in it', async () => {
    const { bridge, sent } = aBridge({ ok: true, value: { id: 'b' } })

    await saveDayRate(bridge, GAP, 'EUR', '0.7')

    expect(sent).toEqual([
      ['rate.write', { date: '2026-11-04', currency: 'EUR', rate: '0.7', fromHome: true }],
    ])
  })

  test('a write’s id is its answer', async () => {
    const { bridge } = aBridge({ ok: true, value: { id: 'new' } })

    expect(await saveDayRate(bridge, GAP, 'EUR', '0.7')).toEqual({ ok: true, id: 'new' })
  })

  test('a refusal answers its words', async () => {
    const { bridge } = aBridge({ ok: false, error: 'RATE_INVALID', detail: { rate: 'abc' } })

    expect(await saveDayRate(bridge, GAP, 'EUR', 'abc')).toEqual({
      ok: false,
      words: copy.errors.codes.RATE_INVALID,
    })
  })
})

describe('dayRatesNotice', () => {
  test('a load failure not yet dismissed shows', () => {
    expect(dayRatesNotice('load', null, null, false)).toBe('load')
  })

  test('a load failure dismissed then recovered leaves the place to a refusal', () => {
    expect(dayRatesNotice(null, 'load', 'refused', false)).toBe('refused')
  })

  test('a refusal shows once the load failure is dismissed', () => {
    expect(dayRatesNotice('load', null, 'refused', false)).toBe('load')
    expect(dayRatesNotice('load', 'load', 'refused', false)).toBe('refused')
  })

  test('an open field shows the refusal under it, not in the notice', () => {
    expect(dayRatesNotice(null, null, 'refused', true)).toBeNull()
  })
})

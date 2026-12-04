import { describe, expect, test } from 'vitest'
import { copy } from '../../../copy'
import type { Bridge, CommandName, DayRateWire, ListedAccount } from '../../../shared/commands'
import {
  type CurrencyLine,
  costWords,
  currencyLines,
  dayRatesNotice,
  dayRateWords,
  heldWords,
  removeDayRate,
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

  /** A bridge that answers every command with `answer`, and keeps what it sent. */
  function aBridge(answer: unknown = { ok: true, value: { id: 'b' } }) {
    const sent: [CommandName, unknown][] = []
    const bridge = {
      async invoke(name: CommandName, input: unknown) {
        sent.push([name, input])
        return answer
      },
    } as Pick<Bridge, 'invoke'>
    return { bridge, sent }
  }

  test('sends the rate’s id as rate.remove', async () => {
    const { bridge, sent } = aBridge()

    await removeDayRate(bridge, RATES, 'b')

    expect(sent).toEqual([['rate.remove', { id: 'b' }]])
  })

  test('answers the row below the one removed', async () => {
    expect(await removeDayRate(aBridge().bridge, RATES, 'b')).toEqual({ ok: true, next: 'c' })
  })

  test('answers the row above when the last of several goes', async () => {
    expect(await removeDayRate(aBridge().bridge, RATES, 'c')).toEqual({ ok: true, next: 'b' })
  })

  test('answers no row when the only one goes', async () => {
    expect(await removeDayRate(aBridge().bridge, [dayRate('a')], 'a')).toEqual({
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

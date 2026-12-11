import { describe, expect, test } from 'vitest'
import { copy } from '../../copy'
import type { Missed } from '../../shared/commands'
import { missedWords } from '../ledger/fetchRates'
import {
  fetchDays,
  fetchedFills,
  leftAfterOffer,
  missedOn,
  nearestFills,
  nearestOf,
  offering,
  offerOf,
} from './fills'
import { guessKey } from './guesses'
import { unsavedLines } from './outcomes'

describe('nearestOf', () => {
  test('a borrowed line gives its own day, currency and the rate the label showed', () => {
    const line = {
      date: '2026-11-26',
      currency: 'JPY',
      from: { date: '2026-11-19', rate: '0.009123' },
    }

    expect(nearestOf([line])).toEqual([{ date: '2026-11-26', currency: 'JPY', rate: '0.009123' }])
  })

  test('a line with no rate is left out', () => {
    const borrowed = {
      date: '2026-11-26',
      currency: 'JPY',
      from: { date: '2026-11-19', rate: '0.009123' },
    }

    expect(nearestOf([borrowed, { date: '2026-11-26', currency: 'EUR', from: null }])).toEqual([
      { date: '2026-11-26', currency: 'JPY', rate: '0.009123' },
    ])
  })

  test('the lines keep the order they came in', () => {
    const jpy = {
      date: '2026-11-26',
      currency: 'JPY',
      from: { date: '2026-11-19', rate: '0.009123' },
    }
    const eur = { date: '2026-11-24', currency: 'EUR', from: { date: '2026-11-20', rate: '0.83' } }

    expect(nearestOf([jpy, eur])).toEqual([
      { date: '2026-11-26', currency: 'JPY', rate: '0.009123' },
      { date: '2026-11-24', currency: 'EUR', rate: '0.83' },
    ])
  })

  test('none borrowed is no rates', () => {
    expect(
      nearestOf([
        { date: '2026-11-26', currency: 'EUR', from: null },
        { date: '2026-11-26', currency: 'JPY', from: null },
      ]),
    ).toEqual([])
  })

  test('a line saved here is left out, so a write skips it', () => {
    const eur = { date: '2026-11-23', currency: 'EUR', from: { date: '2026-11-20', rate: '1.4' } }
    const jpy = {
      date: '2026-11-23',
      currency: 'JPY',
      from: { date: '2026-11-20', rate: '0.0091' },
    }

    expect(nearestOf(unsavedLines([eur, jpy], new Set([guessKey(eur)])))).toEqual([
      { date: '2026-11-23', currency: 'JPY', rate: '0.0091' },
    ])
  })
})

/** One day a fetch wrote nothing for, with its offer when the service had an older rate. */
const missed = (
  currency: string,
  date: string,
  why: Missed['why'] = 'none',
  offer: Missed['offer'] = null,
): Missed => ({ date, currency, why, offer })

const OFFER = { date: '2022-02-28', rate: '0.0091' }

describe('missedWords', () => {
  const TODAY = '2026-11-27'

  test.each(['RATES_NOT_FETCHED', 'RATES_UNREADABLE'] as const)(
    'a day the service couldn’t answer says its code, %s',
    (why) => {
      expect(missedWords([missed('JPY', '2026-11-05', why)], TODAY)).toBe(copy.errors.codes[why])
    },
  )

  test('a day with no rate at all says so, once', () => {
    expect(missedWords([missed('JPY', '2026-11-05')], TODAY)).toBe(
      'The ECB has no JPY rate for this day. Enter a rate.',
    )
  })

  test('several days with no rate at all say so as a group', () => {
    expect(missedWords([missed('JPY', '2026-11-03'), missed('JPY', '2026-11-05')], TODAY)).toBe(
      'The ECB has no JPY rates for these dates. Enter a rate.',
    )
  })

  test('an older rate is named with its day and figure', () => {
    expect(missedWords([missed('JPY', '2026-11-05', 'none', { ...OFFER })], TODAY)).toBe(
      'The closest JPY rate is 0.0091, from Mon 28 Feb 2022.',
    )
  })

  test('three days with an older rate offer it once', () => {
    const days = ['2026-11-02', '2026-11-03', '2026-11-05'].map((date) =>
      missed('JPY', date, 'none', { ...OFFER }),
    )

    expect(missedWords(days, TODAY)).toBe('The closest JPY rate is 0.0091, from Mon 28 Feb 2022.')
  })

  test('a code on any day wins over an offer on another', () => {
    const days = [
      missed('JPY', '2026-11-03', 'RATES_NOT_FETCHED'),
      missed('JPY', '2026-11-05', 'none', { ...OFFER }),
    ]

    expect(missedWords(days, TODAY)).toBe(copy.errors.codes.RATES_NOT_FETCHED)
  })

  test('an offer on one day wins over none on another', () => {
    const days = [missed('JPY', '2026-11-03'), missed('JPY', '2026-11-05', 'none', { ...OFFER })]

    expect(missedWords(days, TODAY)).toBe('The closest JPY rate is 0.0091, from Mon 28 Feb 2022.')
  })
})

describe('offering', () => {
  test('an older rate with no code is an offer', () => {
    expect(offering([missed('JPY', '2026-11-05', 'none', { ...OFFER })])).toBe(true)
  })

  test('no rate at all is no offer', () => {
    expect(offering([missed('JPY', '2026-11-05')])).toBe(false)
  })

  test('a code on any day makes it a refusal, offer or not', () => {
    const days = [
      missed('JPY', '2026-11-03', 'RATES_NOT_FETCHED'),
      missed('JPY', '2026-11-05', 'none', { ...OFFER }),
    ]
    expect(offering(days)).toBe(false)
  })
})

describe('offerOf', () => {
  test('the missed days with an older rate, and no other', () => {
    const days = [missed('JPY', '2026-11-03', 'none', { ...OFFER }), missed('JPY', '2026-11-05')]

    expect(offerOf(days)).toEqual([{ date: '2026-11-03', currency: 'JPY' }])
  })

  test('two days with the same offer are both offered', () => {
    const days = [
      missed('JPY', '2026-11-03', 'none', { ...OFFER }),
      missed('JPY', '2026-11-05', 'none', { ...OFFER }),
    ]

    expect(offerOf(days)).toEqual([
      { date: '2026-11-03', currency: 'JPY' },
      { date: '2026-11-05', currency: 'JPY' },
    ])
  })
})

describe('missedOn', () => {
  const JPY_MISSED = missed('JPY', '2026-11-05')
  const EUR_MISSED = missed('EUR', '2026-11-05')

  test('a line takes only its own currency’s days', () => {
    const line = { date: '2026-11-05', currency: 'JPY', from: null }

    expect(missedOn(line, [JPY_MISSED, EUR_MISSED])).toEqual([JPY_MISSED])
  })

  test('a missing line takes only its own day’s miss', () => {
    const line = { date: '2026-11-05', currency: 'JPY', from: null }

    expect(missedOn(line, [missed('JPY', '2026-11-03'), JPY_MISSED])).toEqual([JPY_MISSED])
  })

  test('a borrowed line takes its own day, with nothing missed elsewhere', () => {
    const line = { date: '2026-11-05', currency: 'JPY', from: { ...OFFER } }

    expect(missedOn(line, [EUR_MISSED])).toEqual([])
  })

  test('before a fetch it takes nothing', () => {
    const line = { date: '2026-11-05', currency: 'JPY', from: null }

    expect(missedOn(line, null)).toEqual([])
  })
})

describe('fetchedFills', () => {
  const TODAY = '2026-11-27'
  const fetched = (date: string, published: string) => ({
    date,
    currency: 'JPY',
    rate: '0.0091',
    published,
  })

  test('a rate published on its own day: Fetched ✓, keyed by its day and currency', () => {
    expect(fetchedFills([fetched('2026-11-05', '2026-11-05')], 'fetch', TODAY)).toEqual({
      '2026-11-05-JPY': { rate: '0.0091', note: 'Fetched ✓', mark: 'estimate' },
    })
  })

  test('a Saturday’s rate published the Friday before says that Friday', () => {
    expect(fetchedFills([fetched('2026-11-07', '2026-11-06')], 'fetch', TODAY)).toEqual({
      '2026-11-07-JPY': { rate: '0.0091', note: 'Fetched rate of Fri 6 Nov ✓', mark: 'estimate' },
    })
  })

  test('Use it’s older rate is saved from the day it was published', () => {
    expect(fetchedFills([fetched('2026-11-05', '2022-02-28')], 'use', TODAY)).toEqual({
      '2026-11-05-JPY': {
        rate: '0.0091',
        note: 'Saved rate from Mon 28 Feb 2022 ✓',
        mark: 'estimate',
      },
    })
  })

  test('Use it says saved even for a rate of its own day', () => {
    expect(fetchedFills([fetched('2026-11-05', '2026-11-05')], 'use', TODAY)).toEqual({
      '2026-11-05-JPY': { rate: '0.0091', note: 'Saved rate from Thu 5 Nov ✓', mark: 'estimate' },
    })
  })
})

describe('nearestFills', () => {
  test('a borrowed line fills at the rate it used, saved from its day; a missing one, not', () => {
    const lines = [
      { date: '2026-10-23', currency: 'EUR', from: { date: '2026-10-22', rate: '1.4' } },
      { date: '2026-10-25', currency: 'NTD', from: null },
    ]

    expect(nearestFills(lines, '2026-11-27')).toEqual({
      '2026-10-23-EUR': { rate: '1.4', note: 'Saved rate from Thu 22 Oct ✓', mark: 'mine' },
    })
  })
})

/** A week with one borrowed currency a day and a missing one on two days. */
const WEEK = {
  days: [
    { date: '2026-11-23', currency: 'EUR' },
    { date: '2026-11-25', currency: 'NTD' },
    { date: '2026-11-27', currency: 'NTD' },
  ],
  lines: [
    { date: '2026-11-23', currency: 'EUR', from: { date: '2026-11-20', rate: '1.4' } },
    { date: '2026-11-25', currency: 'NTD', from: null },
  ],
}

describe('fetchDays', () => {
  const [eur, ntd] = WEEK.lines as [(typeof WEEK.lines)[number], (typeof WEEK.lines)[number]]
  /** The overview's lines: a line is a day and currency, so every day behind the figure. */
  const everyDay = [...WEEK.lines, { date: '2026-11-27', currency: 'NTD', from: null }]

  test('a page asks only its own line’s day', () => {
    expect(fetchDays(WEEK.days, new Set(), [ntd])).toEqual([
      { date: '2026-11-25', currency: 'NTD' },
    ])
  })

  test('before a fetch: every day but a saved line’s', () => {
    expect(fetchDays(WEEK.days, new Set([guessKey(eur)]), everyDay)).toEqual([
      { date: '2026-11-25', currency: 'NTD' },
      { date: '2026-11-27', currency: 'NTD' },
    ])
  })

  test('a saved missing day drops only its own day', () => {
    expect(fetchDays(WEEK.days, new Set(['2026-11-25-NTD']), everyDay)).toEqual([
      { date: '2026-11-23', currency: 'EUR' },
      { date: '2026-11-27', currency: 'NTD' },
    ])
  })
})

describe('leftAfterOffer', () => {
  const JPY_MISSED = missed('JPY', '2026-11-05', 'none', { ...OFFER })
  const EUR_MISSED = missed('EUR', '2026-11-05', 'RATES_NOT_FETCHED')

  test('takes the days it wrote out, and keeps the rest', () => {
    expect(
      leftAfterOffer([JPY_MISSED, EUR_MISSED], [{ date: '2026-11-05', currency: 'JPY' }], []),
    ).toEqual([EUR_MISSED])
  })

  test('adds what its answer missed, after what it had', () => {
    const again = missed('JPY', '2026-11-06', 'RATES_UNREADABLE')

    expect(
      leftAfterOffer([JPY_MISSED], [{ date: '2026-11-05', currency: 'JPY' }], [again]),
    ).toEqual([again])
  })
})

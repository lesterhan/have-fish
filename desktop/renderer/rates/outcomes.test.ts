import { describe, expect, test } from 'vitest'
import { copy } from '../../copy'
import { guessKey } from './guesses'
import {
  allSaved,
  filledRate,
  followGuessed,
  type LinesNow,
  noteOf,
  rateOf,
  refusalOf,
  savedKeysOf,
  unsavedLines,
} from './outcomes'

describe('noteOf', () => {
  test('a line saved here says Saved ✓', () => {
    expect(noteOf('saved')).toBe(copy.reports.guesses.saved)
  })

  test('a filled line says how it was filled', () => {
    expect(noteOf({ rate: '0.0091', note: 'Fetched ✓', mark: 'estimate' })).toBe('Fetched ✓')
  })

  test.each([
    ['on its way', 'sending'],
    ['refused', { refused: 'RATE_INVALID' }],
    ['never tried', undefined],
  ] as const)('a line %s says nothing', (_label, one) => {
    expect(noteOf(one)).toBeNull()
  })
})

describe('filledRate', () => {
  test('a filled line’s rate', () => {
    expect(filledRate({ rate: '0.0091', note: 'Fetched ✓', mark: 'estimate' })).toBe('0.0091')
  })

  test('none for a line typed and saved', () => {
    expect(filledRate('saved')).toBeNull()
  })
})

describe('refusalOf', () => {
  test('a refused line’s words', () => {
    expect(refusalOf({ refused: 'Not a rate.' })).toBe('Not a rate.')
  })

  test('none for a filled line', () => {
    expect(refusalOf({ rate: '0.0091', note: 'Fetched ✓', mark: 'estimate' })).toBeNull()
  })
})

describe('savedKeysOf', () => {
  test('the keys saved, and no line on its way or refused', () => {
    expect(savedKeysOf({ a: 'saved', b: 'sending', c: { refused: 'RATE_INVALID' } })).toEqual(
      new Set(['a']),
    )
  })

  test('a line a call filled counts as saved', () => {
    expect(
      savedKeysOf({ a: 'sending', d: { rate: '0.0091', note: 'Fetched ✓', mark: 'estimate' } }),
    ).toEqual(new Set(['d']))
  })
})

describe('followGuessed', () => {
  const K = '2026-11-05-JPY'
  const J = '2026-11-06-EUR'
  const SAVED = { rate: '0.0091', note: copy.reports.guesses.saved, mark: 'mine' as const }
  const FILL = { rate: '0.0091', note: copy.reports.guesses.fetched, mark: 'estimate' as const }

  test('a rate I typed, guessed again, is kept as I typed it', () => {
    const now: LinesNow = {
      outcomes: { [K]: 'saved' },
      kept: {},
      rates: { [K]: '0.0091' },
    }

    expect(followGuessed(now, new Set([K]))).toEqual({
      outcomes: {},
      kept: { [K]: SAVED },
      reset: [K],
    })
  })

  test('a line a fetch filled is kept as it was filled', () => {
    const now: LinesNow = {
      outcomes: { [K]: FILL },
      kept: {},
      rates: {},
    }

    expect(followGuessed(now, new Set([K]))).toEqual({
      outcomes: {},
      kept: { [K]: FILL },
      reset: [K],
    })
  })

  test('a line another day’s guess leaves is not taken back', () => {
    const now: LinesNow = {
      outcomes: { [K]: 'saved' },
      kept: {},
      rates: { [K]: '0.0091' },
    }

    expect(followGuessed(now, new Set([J]))).toEqual({
      outcomes: { [K]: 'saved' },
      kept: {},
      reset: [],
    })
  })

  test('a line on its way is never taken back', () => {
    const now: LinesNow = {
      outcomes: { [K]: 'sending' },
      kept: {},
      rates: {},
    }

    expect(followGuessed(now, new Set([K]))).toEqual({
      outcomes: { [K]: 'sending' },
      kept: {},
      reset: [],
    })
  })

  test('a refused line is never taken back', () => {
    const now: LinesNow = {
      outcomes: { [K]: { refused: copy.errors.codes.RATE_INVALID } },
      kept: {},
      rates: {},
    }

    expect(followGuessed(now, new Set([K]))).toEqual({
      outcomes: { [K]: { refused: copy.errors.codes.RATE_INVALID } },
      kept: {},
      reset: [],
    })
  })

  test('a kept line the week no longer guesses comes back', () => {
    const now: LinesNow = {
      outcomes: {},
      kept: { [K]: SAVED },
      rates: {},
    }

    expect(followGuessed(now, new Set())).toEqual({
      outcomes: { [K]: SAVED },
      kept: {},
      reset: [],
    })
  })

  test('a kept line a call filled comes back filled', () => {
    const now: LinesNow = {
      outcomes: {},
      kept: { [K]: FILL },
      rates: {},
    }

    expect(followGuessed(now, new Set())).toEqual({
      outcomes: { [K]: FILL },
      kept: {},
      reset: [],
    })
  })

  test('a kept line the week still guesses stays as it is', () => {
    const now: LinesNow = {
      outcomes: {},
      kept: { [K]: SAVED },
      rates: {},
    }

    expect(followGuessed(now, new Set([K]))).toEqual({
      outcomes: {},
      kept: { [K]: SAVED },
      reset: [],
    })
  })

  test('a kept line typed again is not the kept fill', () => {
    const now: LinesNow = {
      outcomes: { [K]: 'saved' },
      kept: { [K]: FILL },
      rates: { [K]: '0.0100' },
    }

    expect(followGuessed(now, new Set())).toEqual({
      outcomes: { [K]: 'saved' },
      kept: {},
      reset: [],
    })
  })
})

describe('unsavedLines', () => {
  test('the lines not saved here, in their order', () => {
    const eur = { date: '2026-11-23', currency: 'EUR', from: null }
    const jpy = { date: '2026-11-23', currency: 'JPY', from: null }

    expect(unsavedLines([eur, jpy], new Set([guessKey(eur)]))).toEqual([jpy])
  })
})

describe('allSaved', () => {
  const A = { date: '2026-11-23', currency: 'EUR', from: null }
  const B = { date: '2026-11-24', currency: 'EUR', from: null }
  const keys = (...lines: (typeof A)[]) => new Set(lines.map(guessKey))

  test('every line saved, so the foot is Done', () => {
    expect(allSaved([A, B], keys(A, B))).toBe(true)
  })

  test('one still asking', () => {
    expect(allSaved([A, B], keys(A))).toBe(false)
  })

  test('none shown', () => {
    expect(allSaved([], new Set())).toBe(false)
  })
})

describe('rateOf', () => {
  test('the line’s day and currency, with the rate I typed', () => {
    expect(rateOf({ date: '2026-11-05', currency: 'JPY', from: null }, '0.0091')).toEqual({
      date: '2026-11-05',
      currency: 'JPY',
      rate: '0.0091',
    })
  })
})

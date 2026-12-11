import { describe, expect, test } from 'vitest'
import type { ReportedSpend } from '../../shared/commands'
import {
  fixingFor,
  guessedKeysOf,
  guessesBehind,
  guessKey,
  lineOf,
  ratesFor,
  usedFor,
} from './guesses'

let n = 0

/** A reported spend whose rate was guessed on `date` in `currency`: borrowed, or missing. */
const reported = (
  category: string,
  date: string,
  currency: string,
  from: { date: string; rate: string } | null = null,
): ReportedSpend => ({
  id: `r${++n}`,
  category,
  amount: '0.00',
  mark: from === null ? 'missing' : 'borrowed',
  guess: { date, currency, from },
})

/** A reported spend a sure rate converted: its day, currency, rate and mark. */
const sure = (
  category: string,
  date: string,
  currency: string,
  mark: 'cost' | 'mine' | 'estimate',
  rate: string,
): ReportedSpend => ({
  id: `u${++n}`,
  category,
  amount: '0.00',
  mark,
  used: { date, currency, rate },
})

describe('guessesBehind', () => {
  const FOOD = { holds: 'category', category: 'food' } as const
  const UNSORTED = { holds: 'unsorted', category: '' } as const
  const GBP = { date: '2026-11-02', rate: '1.71' }

  test('a guessed spend behind the row, and one outside it left out', () => {
    const spends = [
      reported('food:coffee', '2026-11-05', 'GBP', GBP),
      reported('fun', '2026-11-06', 'JPY'),
    ]

    expect(guessesBehind(spends, FOOD)).toEqual([
      { date: '2026-11-05', currency: 'GBP', from: GBP },
    ])
  })

  test('every guessed day with none picked', () => {
    const spends = [
      reported('food:coffee', '2026-11-05', 'GBP', GBP),
      reported('fun', '2026-11-06', 'JPY'),
    ]

    expect(guessesBehind(spends, null)).toEqual([
      { date: '2026-11-05', currency: 'GBP', from: GBP },
      { date: '2026-11-06', currency: 'JPY', from: null },
    ])
  })

  test('unsorted is the empty category', () => {
    const spends = [reported('', '2026-11-05', 'JPY'), reported('food', '2026-11-05', 'GBP', GBP)]

    expect(guessesBehind(spends, UNSORTED)).toEqual([
      { date: '2026-11-05', currency: 'JPY', from: null },
    ])
  })

  test('the same day and currency twice is one line', () => {
    const spends = [
      reported('food:coffee', '2026-11-05', 'GBP', GBP),
      reported('food', '2026-11-05', 'GBP', GBP),
    ]

    expect(guessesBehind(spends, FOOD)).toEqual([
      { date: '2026-11-05', currency: 'GBP', from: GBP },
    ])
  })

  test('the earlier day first', () => {
    const spends = [
      reported('food', '2026-11-06', 'JPY'),
      reported('food', '2026-11-05', 'GBP', GBP),
    ]

    expect(guessesBehind(spends, null).map(guessKey)).toEqual(['2026-11-05-GBP', '2026-11-06-JPY'])
  })

  test('the same day, by currency', () => {
    const spends = [
      reported('food', '2026-11-05', 'JPY'),
      reported('food', '2026-11-05', 'GBP', GBP),
    ]

    expect(guessesBehind(spends, null).map(guessKey)).toEqual(['2026-11-05-GBP', '2026-11-05-JPY'])
  })

  test('a spend the week trusted has no line', () => {
    const trusted: ReportedSpend = { id: 'r-mine', category: 'food', amount: '7.22', mark: 'mine' }

    expect(guessesBehind([trusted], null)).toEqual([])
  })

  test('a currency with no rate is a line a day', () => {
    const spends = [reported('food', '2026-11-05', 'JPY'), reported('fun', '2026-11-07', 'JPY')]

    expect(guessesBehind(spends, null)).toEqual([
      { date: '2026-11-05', currency: 'JPY', from: null },
      { date: '2026-11-07', currency: 'JPY', from: null },
    ])
  })

  test('a missing currency’s days go by day, whatever the order given', () => {
    const spends = [reported('fun', '2026-11-07', 'JPY'), reported('food', '2026-11-05', 'JPY')]

    expect(guessesBehind(spends, null)).toEqual([
      { date: '2026-11-05', currency: 'JPY', from: null },
      { date: '2026-11-07', currency: 'JPY', from: null },
    ])
  })

  test('each missing currency is its own line', () => {
    const spends = [reported('food', '2026-11-05', 'JPY'), reported('fun', '2026-11-05', 'EUR')]

    expect(guessesBehind(spends, null)).toEqual([
      { date: '2026-11-05', currency: 'EUR', from: null },
      { date: '2026-11-05', currency: 'JPY', from: null },
    ])
  })

  test('a borrowed currency keeps a line a day', () => {
    const spends = [
      reported('food', '2026-11-05', 'GBP', GBP),
      reported('fun', '2026-11-06', 'GBP', GBP),
    ]

    expect(guessesBehind(spends, null)).toEqual([
      { date: '2026-11-05', currency: 'GBP', from: GBP },
      { date: '2026-11-06', currency: 'GBP', from: GBP },
    ])
  })

  test('a missing currency’s days sit among the others by day', () => {
    const spends = [
      reported('food', '2026-11-06', 'GBP', GBP),
      reported('food', '2026-11-05', 'JPY'),
      reported('fun', '2026-11-07', 'JPY'),
    ]

    expect(guessesBehind(spends, null).map(guessKey)).toEqual([
      '2026-11-05-JPY',
      '2026-11-06-GBP',
      '2026-11-07-JPY',
    ])
  })
})

describe('guessedKeysOf', () => {
  test('every guessed day and currency behind the week, each once', () => {
    const spends = [
      reported('food', '2026-11-26', 'JPY', { date: '2026-11-19', rate: '0.0091' }),
      reported('fun', '2026-11-24', 'EUR'),
      reported('food', '2026-11-25', 'EUR'),
    ]

    expect(guessedKeysOf(spends)).toEqual(
      new Set(['2026-11-26-JPY', '2026-11-24-EUR', '2026-11-25-EUR']),
    )
    expect(guessedKeysOf([sure('food', '2026-11-26', 'CAD', 'mine', '1')])).toEqual(new Set())
  })
})

describe('fixingFor', () => {
  const ROWS = [
    { key: 'category:food', holds: 'category', category: 'food' },
    { key: 'category:fun', holds: 'category', category: 'fun' },
  ] as const
  const GBP = { date: '2026-11-02', rate: '1.71' }
  const shown = [
    reported('food:coffee', '2026-11-05', 'GBP', GBP),
    reported('fun', '2026-11-06', 'JPY'),
  ]

  test('a row’s figure lists only its row’s days', () => {
    expect(fixingFor({ key: 'category:food', week: 'shown' }, shown, [], ROWS).lines).toEqual([
      { date: '2026-11-05', currency: 'GBP', from: GBP },
    ])
  })

  test('the total’s figure lists every row’s days', () => {
    expect(fixingFor({ key: null, week: 'shown' }, shown, [], ROWS).lines).toEqual([
      { date: '2026-11-05', currency: 'GBP', from: GBP },
      { date: '2026-11-06', currency: 'JPY', from: null },
    ])
  })

  test('a week’s figure takes only that week', () => {
    const thisWeek = [reported('fun', '2026-11-06', 'JPY')]
    const lastWeek = [reported('food:coffee', '2026-10-29', 'GBP', GBP)]

    expect(fixingFor({ key: null, week: 'before' }, thisWeek, lastWeek, ROWS).lines).toEqual([
      { date: '2026-10-29', currency: 'GBP', from: GBP },
    ])
  })

  test('the change takes both weeks, the earlier first', () => {
    const thisWeek = [reported('fun', '2026-11-06', 'JPY')]
    const lastWeek = [reported('food:coffee', '2026-10-29', 'GBP', GBP)]

    expect(fixingFor({ key: null, week: 'both' }, thisWeek, lastWeek, ROWS).lines).toEqual([
      { date: '2026-10-29', currency: 'GBP', from: GBP },
      { date: '2026-11-06', currency: 'JPY', from: null },
    ])
  })

  test('the days are only the row’s, not another row’s', () => {
    expect(fixingFor({ key: 'category:food', week: 'shown' }, shown, [], ROWS).days).toEqual([
      { date: '2026-11-05', currency: 'GBP' },
    ])
  })

  test('a missing currency is a line for each day it was missing on', () => {
    const spent = [reported('fun', '2026-11-05', 'JPY'), reported('fun', '2026-11-07', 'JPY')]

    const fixing = fixingFor({ key: null, week: 'shown' }, spent, [], ROWS)

    expect(fixing.days).toEqual([
      { date: '2026-11-05', currency: 'JPY' },
      { date: '2026-11-07', currency: 'JPY' },
    ])
    expect(fixing.lines).toEqual([
      { date: '2026-11-05', currency: 'JPY', from: null },
      { date: '2026-11-07', currency: 'JPY', from: null },
    ])
  })

  test('a borrowed day and currency twice is asked once', () => {
    const spent = [
      reported('food:coffee', '2026-11-05', 'GBP', GBP),
      reported('food', '2026-11-05', 'GBP', GBP),
    ]

    expect(fixingFor({ key: null, week: 'shown' }, spent, [], ROWS).days).toEqual([
      { date: '2026-11-05', currency: 'GBP' },
    ])
  })

  test('the days go by day, then by currency within the day', () => {
    const spent = [
      reported('fun', '2026-11-06', 'GBP', GBP),
      reported('fun', '2026-11-05', 'JPY'),
      reported('fun', '2026-11-05', 'EUR'),
    ]

    expect(fixingFor({ key: null, week: 'shown' }, spent, [], ROWS).days).toEqual([
      { date: '2026-11-05', currency: 'EUR' },
      { date: '2026-11-05', currency: 'JPY' },
      { date: '2026-11-06', currency: 'GBP' },
    ])
  })

  test('the change’s days take both weeks, the earlier first', () => {
    const thisWeek = [reported('fun', '2026-11-06', 'JPY')]
    const lastWeek = [reported('food:coffee', '2026-10-29', 'GBP', GBP)]

    expect(fixingFor({ key: null, week: 'both' }, thisWeek, lastWeek, ROWS).days).toEqual([
      { date: '2026-10-29', currency: 'GBP' },
      { date: '2026-11-06', currency: 'JPY' },
    ])
  })

  test('a week that trusted every rate asks for no day', () => {
    const trusted: ReportedSpend[] = [
      { id: 'r-mine', category: 'food', amount: '7.22', mark: 'mine' },
      { id: 'r-exact', category: 'fun', amount: '4.00', mark: 'exact' },
    ]

    expect(fixingFor({ key: null, week: 'shown' }, trusted, [], ROWS).days).toEqual([])
  })
})

describe('usedFor', () => {
  const ROWS = [
    { key: 'category:food', holds: 'category', category: 'food' },
    { key: 'category:fun', holds: 'category', category: 'fun' },
  ] as const

  test('the sure rates on the total, a day and currency once, and none for a guess', () => {
    const spends = [
      sure('food', '2026-11-01', 'JPY', 'mine', '0.0091'),
      sure('fun', '2026-11-01', 'JPY', 'mine', '0.0091'),
      sure('food', '2026-11-02', 'JPY', 'estimate', '0.0092'),
      sure('fun', '2026-11-02', 'EUR', 'cost', '1.33'),
      reported('food', '2026-11-02', 'GBP', { date: '2026-10-30', rate: '1.7' }),
    ]

    expect(usedFor({ key: null, week: 'shown' }, spends, [], ROWS)).toEqual([
      { date: '2026-11-01', currency: 'JPY', rate: '0.0091', mark: 'mine' },
      { date: '2026-11-02', currency: 'EUR', rate: '1.33', mark: 'cost' },
      { date: '2026-11-02', currency: 'JPY', rate: '0.0092', mark: 'estimate' },
    ])
  })

  test('a row’s figure takes its own row and its own week, and the change both', () => {
    const shown = [
      sure('food:coffee', '2026-11-01', 'JPY', 'mine', '0.0091'),
      sure('fun', '2026-11-02', 'EUR', 'cost', '1.33'),
    ]
    const before = [sure('food', '2026-10-26', 'JPY', 'estimate', '0.0092')]

    expect(usedFor({ key: 'category:food', week: 'shown' }, shown, before, ROWS)).toEqual([
      { date: '2026-11-01', currency: 'JPY', rate: '0.0091', mark: 'mine' },
    ])
    expect(usedFor({ key: 'category:food', week: 'before' }, shown, before, ROWS)).toEqual([
      { date: '2026-10-26', currency: 'JPY', rate: '0.0092', mark: 'estimate' },
    ])
    expect(usedFor({ key: 'category:food', week: 'both' }, shown, before, ROWS)).toEqual([
      { date: '2026-10-26', currency: 'JPY', rate: '0.0092', mark: 'estimate' },
      { date: '2026-11-01', currency: 'JPY', rate: '0.0091', mark: 'mine' },
    ])
  })
})

describe('ratesFor', () => {
  const ROWS = [
    { key: 'category:food', holds: 'category', category: 'food' },
    { key: 'category:fun', holds: 'category', category: 'fun' },
  ] as const

  test('a figure opens its guesses while it looks guessed, else the rates it used', () => {
    const typed = [sure('food', '2026-11-01', 'JPY', 'mine', '0.0091')]
    const withGuess = [
      ...typed,
      reported('fun', '2026-11-02', 'GBP', { date: '2026-10-30', rate: '1.7' }),
    ]

    expect(ratesFor({ key: null, week: 'shown' }, withGuess, [], ROWS)).toEqual({
      kind: 'fix',
      ...fixingFor({ key: null, week: 'shown' }, withGuess, [], ROWS),
      used: [{ date: '2026-11-01', currency: 'JPY', rate: '0.0091', mark: 'mine' }],
    })
    expect(ratesFor({ key: null, week: 'shown' }, typed, [], ROWS)).toEqual({
      kind: 'used',
      lines: usedFor({ key: null, week: 'shown' }, typed, [], ROWS),
    })
  })

  test('a figure with only a guess lists no sure rates', () => {
    const borrowed = [reported('fun', '2026-11-02', 'GBP', { date: '2026-10-30', rate: '1.7' })]

    expect(ratesFor({ key: null, week: 'shown' }, borrowed, [], ROWS)).toEqual({
      kind: 'fix',
      ...fixingFor({ key: null, week: 'shown' }, borrowed, [], ROWS),
      used: [],
    })
  })

  test('a row’s figure leaves out the sure rates of another row', () => {
    const spends = [
      reported('fun', '2026-11-02', 'GBP', { date: '2026-10-30', rate: '1.7' }),
      sure('food', '2026-11-01', 'JPY', 'mine', '0.0091'),
    ]

    expect(ratesFor({ key: 'category:fun', week: 'shown' }, spends, [], ROWS)).toEqual({
      kind: 'fix',
      ...fixingFor({ key: 'category:fun', week: 'shown' }, spends, [], ROWS),
      used: [],
    })
  })
})

describe('guessKey', () => {
  test('a day and currency named', () => {
    expect(guessKey({ date: '2026-11-05', currency: 'GBP' })).toBe('2026-11-05-GBP')
  })
})

describe('lineOf', () => {
  const lines = [
    { date: '2026-10-24', currency: 'JPY', from: null },
    { date: '2026-10-25', currency: 'EUR', from: null },
  ]

  test('the line its key names, not the first line that comes near it', () => {
    expect(lineOf(lines, '2026-10-25-EUR')).toBe(lines[1])
  })

  test('no line when no line has that day and currency', () => {
    expect(lineOf(lines, '2026-10-25-JPY')).toBeNull()
  })

  test('finds a sure rate’s line by its key', () => {
    const used = [
      { date: '2026-10-24', currency: 'JPY', rate: '0.0091', mark: 'mine' as const },
      { date: '2026-10-25', currency: 'EUR', rate: '1.42', mark: 'cost' as const },
    ]

    expect(lineOf(used, '2026-10-25-EUR')).toBe(used[1])
  })
})

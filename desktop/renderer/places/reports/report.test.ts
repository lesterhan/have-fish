import type { Mark } from '@have-fish/core/rate-for'
import type { Spent } from '@have-fish/core/spending'
import { describe, expect, test } from 'vitest'
import { copy } from '../../../copy'
import type {
  Bridge,
  CommandName,
  Guess,
  ListedTransaction,
  Missed,
  ReportedSpend,
  Values,
  Wire,
} from '../../../shared/commands'
import { missedWords } from '../../ledger/fetchRates'
import { type Ask, query } from '../../ledger/query'
import {
  allSaved,
  type CardMark,
  cardsOf,
  cardWords,
  changeFigureOf,
  changeMarkOf,
  changeOf,
  daysToAsk,
  type Fixed,
  fetchDays,
  fetchedFills,
  figureOf,
  filledRate,
  fixingFor,
  followGuessed,
  guessedKeysOf,
  guessesBehind,
  guessKey,
  guessWords,
  homeFiguresOf,
  idsWanted,
  type LineOutcome,
  type LinesNow,
  lastAfter,
  leftAfterOffer,
  lineLabel,
  lineOf,
  missedOn,
  nearestFills,
  nearestOf,
  nextAsking,
  noteOf,
  offering,
  offerOf,
  type RateCard,
  rateOf,
  ratesFor,
  refusalOf,
  savedKeysOf,
  spendsBehind,
  spentOf,
  sumText,
  thisWeek,
  treeColumnsOf,
  treeKey,
  treeRows,
  unsavedLines,
  usedFor,
  usedWords,
  weekAfter,
  weekSpending,
} from './report'

describe('the week shown', () => {
  test('this week is Monday to Sunday', () => {
    expect(thisWeek('2026-11-04')).toEqual({ start: '2026-11-02', end: '2026-11-08' })
  })

  test('◀ and ▶ go a week at a time, across months and years', () => {
    const week = thisWeek('2026-12-30')
    expect(weekAfter(week, -1)).toEqual({ start: '2026-12-21', end: '2026-12-27' })
    expect(weekAfter(week, 1)).toEqual({ start: '2027-01-04', end: '2027-01-10' })
  })
})

describe('spentOf', () => {
  test('the report’s amounts in cents', () => {
    const report: Values['report.spending'] = {
      currency: 'CAD',
      spent: [{ id: 'a', category: 'food', amount: '4.50', mark: 'cost' }],
    }
    expect(spentOf(report)).toEqual([{ id: 'a', category: 'food', cents: 450, mark: 'cost' }])
  })

  test('a missing spend keeps its own money, in cents; a counted one has none', () => {
    const report: Values['report.spending'] = {
      currency: 'CAD',
      spent: [
        { id: 'a', category: 'food', amount: '4.50', mark: 'cost' },
        {
          id: 'b',
          category: '',
          amount: '0.00',
          mark: 'missing',
          uncounted: { amount: '1500.00', currency: 'JPY' },
        },
      ],
    }
    const [counted, missing] = spentOf(report)
    expect(counted).toEqual({ id: 'a', category: 'food', cents: 450, mark: 'cost' })
    expect(counted).not.toHaveProperty('uncounted')
    expect(missing).toEqual({
      id: 'b',
      category: '',
      cents: 0,
      mark: 'missing',
      uncounted: { currency: 'JPY', cents: 150000 },
    })
  })
})

describe('figureOf', () => {
  test('all counted: the figure alone', () => {
    expect(figureOf(4985, [], 'CAD')).toEqual({
      counted: { amount: '49.85', currency: 'CAD' },
      uncounted: [],
    })
  })

  test('part counted: the figure, then each currency it couldn’t, after a plus', () => {
    expect(figureOf(3620, [{ currency: 'JPY', cents: 150000 }], 'CAD')).toEqual({
      counted: { amount: '36.20', currency: 'CAD' },
      uncounted: [{ money: { amount: '1500.00', currency: 'JPY' }, sign: 'plus' }],
    })
  })

  test('part counted and two currencies: a plus before each', () => {
    expect(
      figureOf(
        3620,
        [
          { currency: 'EUR', cents: 1000 },
          { currency: 'JPY', cents: 150000 },
        ],
        'CAD',
      ),
    ).toEqual({
      counted: { amount: '36.20', currency: 'CAD' },
      uncounted: [
        { money: { amount: '10.00', currency: 'EUR' }, sign: 'plus' },
        { money: { amount: '1500.00', currency: 'JPY' }, sign: 'plus' },
      ],
    })
  })

  test('nothing counted: no 0.00, and no plus before the first', () => {
    expect(figureOf(0, [{ currency: 'JPY', cents: 150000 }], 'CAD')).toEqual({
      counted: null,
      uncounted: [{ money: { amount: '1500.00', currency: 'JPY' }, sign: null }],
    })
  })

  test('with no home, each currency its own line, the first alone', () => {
    expect(
      figureOf(
        0,
        [
          { currency: 'CAD', cents: 3620 },
          { currency: 'JPY', cents: 150000 },
        ],
        null,
      ),
    ).toEqual({
      counted: null,
      uncounted: [
        { money: { amount: '36.20', currency: 'CAD' }, sign: null },
        { money: { amount: '1500.00', currency: 'JPY' }, sign: 'plus' },
      ],
    })
  })

  test('with no home and nothing in any currency, no figure', () => {
    expect(figureOf(0, [], null)).toBeNull()
  })

  test('nothing counted and two currencies: a plus before the second', () => {
    expect(
      figureOf(
        0,
        [
          { currency: 'EUR', cents: 1000 },
          { currency: 'JPY', cents: 150000 },
        ],
        'CAD',
      ),
    ).toEqual({
      counted: null,
      uncounted: [
        { money: { amount: '10.00', currency: 'EUR' }, sign: null },
        { money: { amount: '1500.00', currency: 'JPY' }, sign: 'plus' },
      ],
    })
  })

  test('a sum of zero with nothing uncounted still reads 0.00', () => {
    expect(figureOf(0, [], 'CAD')).toEqual({
      counted: { amount: '0.00', currency: 'CAD' },
      uncounted: [],
    })
  })

  test('a refund it couldn’t count: a minus in the plus’s place, and the amount without its sign', () => {
    expect(figureOf(3620, [{ currency: 'JPY', cents: -150000 }], 'CAD')).toEqual({
      counted: { amount: '36.20', currency: 'CAD' },
      uncounted: [{ money: { amount: '1500.00', currency: 'JPY' }, sign: 'minus' }],
    })
  })

  test('only a refund it couldn’t count: the amount alone, with its own minus', () => {
    expect(figureOf(0, [{ currency: 'JPY', cents: -150000 }], 'CAD')).toEqual({
      counted: null,
      uncounted: [{ money: { amount: '-1500.00', currency: 'JPY' }, sign: null }],
    })
  })
})

describe('homeFiguresOf', () => {
  /** A spend's part in a category: one of the rows a report sums. */
  const part = (id: string, category: string, cents: number, mark: Mark): Spent => ({
    id,
    category,
    cents,
    mark,
  })

  test('a spend reads its figure in the home currency, marked how sure it is', () => {
    expect(homeFiguresOf([part('a', 'food', 1365, 'mine')], 'CAD')).toEqual(
      new Map([['a', { money: { amount: '13.65', currency: 'CAD' }, mark: 'mine' }]]),
    )
  })

  test('a spend split over two categories sums its parts, and takes the weaker mark', () => {
    const figures = homeFiguresOf(
      [part('a', 'food', 1000, 'exact'), part('a', 'transport', 365, 'borrowed')],
      'CAD',
    )
    expect(figures.get('a')).toEqual({
      money: { amount: '13.65', currency: 'CAD' },
      mark: 'borrowed',
    })
  })

  test('the same parts the other way round: the weaker mark is still the one it takes', () => {
    const figures = homeFiguresOf(
      [part('a', 'transport', 365, 'borrowed'), part('a', 'food', 1000, 'exact')],
      'CAD',
    )
    expect(figures.get('a')).toEqual({
      money: { amount: '13.65', currency: 'CAD' },
      mark: 'borrowed',
    })
  })

  test('two spends keep a figure each', () => {
    expect(
      homeFiguresOf([part('a', 'food', 450, 'cost'), part('b', '', 1500, 'mine')], 'CAD'),
    ).toEqual(
      new Map([
        ['a', { money: { amount: '4.50', currency: 'CAD' }, mark: 'cost' }],
        ['b', { money: { amount: '15.00', currency: 'CAD' }, mark: 'mine' }],
      ]),
    )
  })
})

describe('sumText', () => {
  test('the header says what it counted, then what it couldn’t', () => {
    expect(sumText(3620, [{ currency: 'JPY', cents: 150000 }], 'CAD')).toBe('36.20 + 1,500 JPY')
  })

  test('nothing counted: the first currency alone, the next after a plus', () => {
    expect(
      sumText(
        0,
        [
          { currency: 'EUR', cents: 1000 },
          { currency: 'JPY', cents: 150000 },
        ],
        'CAD',
      ),
    ).toBe('10.00 EUR + 1,500 JPY')
  })

  test('all counted: the sum as the header has always said it', () => {
    expect(sumText(123450, [], 'CAD')).toBe('1234.50')
  })

  test('with no home, what it couldn’t count, each with its code', () => {
    expect(
      sumText(
        0,
        [
          { currency: 'CAD', cents: 3620 },
          { currency: 'JPY', cents: 150000 },
        ],
        null,
      ),
    ).toBe('36.20 CAD + 1,500 JPY')
  })

  test('with no home and nothing in any currency, the dash', () => {
    expect(sumText(0, [], null)).toBe('–')
  })

  test('a refund it couldn’t count reads after a minus', () => {
    expect(sumText(3620, [{ currency: 'JPY', cents: -150000 }], 'CAD')).toBe('36.20 − 1,500 JPY')
  })

  test('a figure it couldn’t count says its code unless it is the report’s own', () => {
    expect(sumText(1000, [{ currency: 'CAD', cents: 450 }], 'EUR')).toBe('10.00 + 4.50 CAD')
  })
})

describe('lineLabel', () => {
  test('a category by its last name; unsorted, and a level’s own, in words', () => {
    expect(lineLabel({ holds: 'category', label: 'coffee' })).toBe('coffee')
    expect(lineLabel({ holds: 'unsorted', label: '' })).toBe('Unsorted')
    expect(lineLabel({ holds: 'own', label: 'food' })).toBe('Just food')
  })
})

let n = 0
const spent = (category: string, cents: number, mark: Mark = 'exact'): Spent => ({
  id: `s${++n}`,
  category,
  cents,
  mark,
})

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

describe('usedWords', () => {
  const line = (mark: 'cost' | 'mine' | 'estimate') => ({
    date: '2026-11-05',
    currency: 'JPY',
    rate: '0.0091',
    mark,
  })

  test('a line says what its rate is, and where it came from', () => {
    expect(usedWords(line('cost'), 'CAD', '2026-11-25')).toEqual({
      label: 'Rate of 1 JPY in CAD, on Thu 5 Nov:',
      from: 'What my JPY cost me',
    })
    expect(usedWords(line('mine'), 'CAD', '2026-11-25').from).toBe('I typed it')
    expect(usedWords(line('estimate'), 'CAD', '2026-11-25').from).toBe('Fetched')
  })
})

describe('cardsOf', () => {
  const DAY = '2026-10-25'
  const BORROWED = { date: '2026-10-22', rate: '0.0091' }
  const line = (
    date: string,
    currency: string,
    from: { date: string; rate: string } | null = null,
  ) => ({ date, currency, from })
  /** The week still guessing each line, as when the popover opens. */
  const keys = (...lines: Guess[]) => new Set(lines.map(guessKey))
  const now = (
    outcomes: Readonly<Record<string, LineOutcome>> = {},
    rates: Readonly<Record<string, string>> = {},
    fixed: Readonly<Record<string, Fixed>> = {},
  ) => ({ outcomes, rates, fixed })

  test('a missing line is a card with no rate', () => {
    const lines = [line(DAY, 'JPY')]

    expect(cardsOf(lines, [], now(), keys(...lines))).toEqual([
      { key: '2026-10-25-JPY', date: DAY, currency: 'JPY', mark: 'missing', rate: null },
    ])
  })

  test('a borrowed line’s card is at the rate it borrowed', () => {
    const lines = [line(DAY, 'JPY', BORROWED)]

    expect(cardsOf(lines, [], now(), keys(...lines))).toEqual([
      { key: '2026-10-25-JPY', date: DAY, currency: 'JPY', mark: 'borrowed', rate: '0.0091' },
    ])
  })

  test('a line typed here is mine at the rate I typed', () => {
    const lines = [line(DAY, 'JPY', BORROWED)]

    expect(
      cardsOf(
        lines,
        [],
        now({ '2026-10-25-JPY': 'saved' }, { '2026-10-25-JPY': '0.0095' }),
        keys(...lines),
      ),
    ).toEqual([{ key: '2026-10-25-JPY', date: DAY, currency: 'JPY', mark: 'mine', rate: '0.0095' }])
  })

  test('a line a fetch filled is an estimate at its rate', () => {
    const lines = [line(DAY, 'JPY')]

    expect(
      cardsOf(
        lines,
        [],
        now({ '2026-10-25-JPY': { rate: '0.0092', note: 'Fetched ✓', mark: 'estimate' } }),
        keys(...lines),
      ),
    ).toEqual([
      { key: '2026-10-25-JPY', date: DAY, currency: 'JPY', mark: 'estimate', rate: '0.0092' },
    ])
  })

  test('a line Use nearest filled is mine at its rate', () => {
    const lines = [line(DAY, 'JPY', BORROWED)]

    expect(
      cardsOf(
        lines,
        [],
        now({
          '2026-10-25-JPY': {
            rate: '0.0091',
            note: copy.reports.guesses.savedFrom('Thu 22 Oct'),
            mark: 'mine',
          },
        }),
        keys(...lines),
      ),
    ).toEqual([{ key: '2026-10-25-JPY', date: DAY, currency: 'JPY', mark: 'mine', rate: '0.0091' }])
  })

  test('a line sending or refused shows as it opened', () => {
    const lines = [line(DAY, 'JPY', BORROWED)]
    const opened = {
      key: '2026-10-25-JPY',
      date: DAY,
      currency: 'JPY',
      mark: 'borrowed',
      rate: '0.0091',
    }

    expect(cardsOf(lines, [], now({ '2026-10-25-JPY': 'sending' }), keys(...lines))).toEqual([
      opened,
    ])
    expect(
      cardsOf(lines, [], now({ '2026-10-25-JPY': { refused: 'Not a rate' } }), keys(...lines)),
    ).toEqual([opened])
  })

  test('a card typed over stays as it was fixed', () => {
    const lines = [line(DAY, 'JPY', BORROWED)]
    const fixed = { '2026-10-25-JPY': { mark: 'mine' as const, rate: '0.0095' } }

    expect(cardsOf(lines, [], now({}, {}, fixed), new Set())).toEqual([
      { key: '2026-10-25-JPY', date: DAY, currency: 'JPY', mark: 'mine', rate: '0.0095' },
    ])
  })

  test('a card an undo took back is as it opened', () => {
    const lines = [line(DAY, 'JPY', BORROWED)]
    const fixed = { '2026-10-25-JPY': { mark: 'mine' as const, rate: '0.0095' } }

    expect(cardsOf(lines, [], now({}, {}, fixed), keys(...lines))).toEqual([
      { key: '2026-10-25-JPY', date: DAY, currency: 'JPY', mark: 'borrowed', rate: '0.0091' },
    ])
  })

  test('a new save over a fixed card leaves it as it was fixed until the save lands', () => {
    const lines = [line(DAY, 'JPY', BORROWED)]
    const fixed = { '2026-10-25-JPY': { mark: 'mine' as const, rate: '0.0095' } }
    const cards = (outcome: LineOutcome) =>
      cardsOf(lines, [], now({ '2026-10-25-JPY': outcome }, {}, fixed), new Set())
    const asFixed = [
      { key: '2026-10-25-JPY', date: DAY, currency: 'JPY', mark: 'mine', rate: '0.0095' },
    ]

    expect(cards('sending')).toEqual(asFixed)
    expect(cards({ refused: 'Not a rate' })).toEqual(asFixed)
  })

  test('the lines in their order, then the sure rates, unsorted', () => {
    const lines = [
      line('2026-10-25', 'JPY'),
      line('2026-10-24', 'EUR', { date: '2026-10-22', rate: '1.4' }),
    ]
    const cards = cardsOf(
      lines,
      [{ date: '2026-10-20', currency: 'JPY', rate: '0.0090', mark: 'mine' }],
      now(),
      keys(...lines),
    )

    expect(cards.map((card) => card.key)).toEqual([
      '2026-10-25-JPY',
      '2026-10-24-EUR',
      '2026-10-20-JPY',
    ])
  })

  test('a sure rate is a card with its own mark and rate', () => {
    const used = [
      { date: '2026-10-20', currency: 'USD', rate: '1.25', mark: 'cost' as const },
      { date: '2026-10-21', currency: 'JPY', rate: '0.0090', mark: 'mine' as const },
      { date: '2026-10-22', currency: 'MXN', rate: '0.0742', mark: 'estimate' as const },
    ]

    expect(cardsOf([], used, now(), new Set())).toEqual([
      { key: '2026-10-20-USD', date: '2026-10-20', currency: 'USD', mark: 'cost', rate: '1.25' },
      { key: '2026-10-21-JPY', date: '2026-10-21', currency: 'JPY', mark: 'mine', rate: '0.0090' },
      {
        key: '2026-10-22-MXN',
        date: '2026-10-22',
        currency: 'MXN',
        mark: 'estimate',
        rate: '0.0742',
      },
    ])
  })
})

describe('cardWords', () => {
  const card = (mark: CardMark): RateCard => ({
    key: '2026-10-25-EUR',
    date: '2026-10-25',
    currency: 'EUR',
    mark,
    rate: null,
  })

  test('each mark’s icon, and what it says to a screen reader', () => {
    const marks: CardMark[] = ['missing', 'borrowed', 'cost', 'mine', 'estimate']

    expect(marks.map((mark) => cardWords(card(mark)))).toEqual([
      { icon: '?', says: 'No rate' },
      { icon: '⟷', says: 'Borrowed' },
      { icon: '🧾', says: 'What my EUR cost me' },
      { icon: '✏️', says: 'I typed it' },
      { icon: '🌍', says: 'Fetched' },
    ])
  })
})

describe('guessKey', () => {
  test('a day and currency named', () => {
    expect(guessKey({ date: '2026-11-05', currency: 'GBP' })).toBe('2026-11-05-GBP')
  })
})

describe('guessWords: the label', () => {
  test('a borrowed line says what its field takes, on its day', () => {
    const guess = {
      date: '2026-11-05',
      currency: 'GBP',
      from: { date: '2026-11-02', rate: '1.71' },
    }

    expect(guessWords(guess, 'CAD', '2026-11-25').label).toBe('Rate of 1 GBP in CAD, on Thu 5 Nov:')
  })

  test('a missing currency names the day its rate is written for', () => {
    const guess = { date: '2026-11-05', currency: 'JPY', from: null }

    expect(guessWords(guess, 'CAD', '2026-11-25').label).toBe('Rate of 1 JPY in CAD, on Thu 5 Nov:')
  })

  test('a day of another year says its year', () => {
    const guess = {
      date: '2025-12-29',
      currency: 'JPY',
      from: { date: '2025-12-26', rate: '0.0091' },
    }

    expect(guessWords(guess, 'CAD', '2026-01-02').label).toBe(
      'Rate of 1 JPY in CAD, on Mon 29 Dec 2025:',
    )
  })

  test('money I didn’t buy says the day it came', () => {
    const guess = { date: '2025-12-09', currency: 'JPY', from: null, came: true as const }

    expect(guessWords(guess, 'CAD', '2026-12-08').label).toBe(
      'Rate of 1 JPY in CAD, on Tue 9 Dec 2025, the day this JPY came:',
    )
  })
})

describe('guessWords: the hint', () => {
  test('a borrowed line shows the rate it used and the day it came from', () => {
    const guess = {
      date: '2026-11-05',
      currency: 'GBP',
      from: { date: '2026-11-02', rate: '1.71' },
    }

    expect(guessWords(guess, 'CAD', '2026-11-25').hint).toBe('1.71 (borrowed from Mon 2 Nov)')
  })

  test('a borrowed line whose money came for free says the day it came, and its rate', () => {
    const guess = {
      date: '2025-12-09',
      currency: 'JPY',
      from: { date: '2026-12-08', rate: '0.0091' },
      came: true as const,
    }

    expect(guessWords(guess, 'CAD', '2026-12-08')).toEqual({
      label: 'Rate of 1 JPY in CAD, on Tue 9 Dec 2025, the day this JPY came:',
      hint: '0.0091 (borrowed from Tue 8 Dec)',
    })
  })

  test('a missing currency says the ledger has none', () => {
    const guess = { date: '2026-11-05', currency: 'JPY', from: null }

    expect(guessWords(guess, 'CAD', '2026-11-25').hint).toBe('Ledger has no rates for JPY → CAD')
  })
})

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

const askedDays = [
  { date: '2026-11-03', currency: 'JPY' },
  { date: '2026-11-04', currency: 'GBP' },
  { date: '2026-11-05', currency: 'JPY' },
]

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

describe('daysToAsk', () => {
  test('before a fetch, every day behind the figure', () => {
    expect(daysToAsk(null, askedDays)).toEqual(askedDays)
  })

  test('after one, only the days it missed', () => {
    const left = [missed('JPY', '2026-11-05'), missed('GBP', '2026-11-04')]

    expect(daysToAsk(left, askedDays)).toEqual([
      { date: '2026-11-05', currency: 'JPY' },
      { date: '2026-11-04', currency: 'GBP' },
    ])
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

  test('before a fetch: every day but a saved line’s', () => {
    expect(fetchDays(null, WEEK.days, new Set([guessKey(eur)]))).toEqual([
      { date: '2026-11-25', currency: 'NTD' },
      { date: '2026-11-27', currency: 'NTD' },
    ])
  })

  test('a saved missing day drops only its own day', () => {
    expect(fetchDays(null, WEEK.days, new Set(['2026-11-25-NTD']))).toEqual([
      { date: '2026-11-23', currency: 'EUR' },
      { date: '2026-11-27', currency: 'NTD' },
    ])
  })

  test('after a fetch: its days but a saved line’s', () => {
    expect(
      fetchDays(
        [missed('NTD', '2026-11-25'), missed('NTD', '2026-11-27')],
        WEEK.days,
        new Set([guessKey(ntd)]),
      ),
    ).toEqual([{ date: '2026-11-27', currency: 'NTD' }])
  })
})

describe('nextAsking', () => {
  const A = { date: '2026-11-23', currency: 'EUR', from: null }
  const B = { date: '2026-11-24', currency: 'EUR', from: null }
  const C = { date: '2026-11-25', currency: 'EUR', from: null }
  const shown = [A, B, C]
  const keys = (...lines: (typeof A)[]) => new Set(lines.map(guessKey))

  test('the next line after it that is not saved', () => {
    expect(nextAsking(shown, keys(), guessKey(A))).toBe(guessKey(B))
  })

  test('the first line again when no line follows', () => {
    expect(nextAsking(shown, keys(B, C), guessKey(C))).toBe(guessKey(A))
  })

  test('past a saved one', () => {
    expect(nextAsking(shown, keys(B), guessKey(A))).toBe(guessKey(C))
  })

  test('none when every line is saved', () => {
    expect(nextAsking([A, B], keys(A, B), guessKey(B))).toBeNull()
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

/** A row as `level key open`, with `open` when it has rows under it. */
const row = (r: ReturnType<typeof treeRows>[number]) =>
  `${r.level} ${r.key} ${r.open === undefined ? '–' : r.open ? 'open' : 'closed'} ${r.posinset}/${r.setsize}`

describe('treeRows', () => {
  test('nothing opened: the top rows only, each closed where it has rows under it', () => {
    const shown = [spent('food:coffee', 450), spent('fun', 2000)]
    const before = [spent('food:groceries', 500)]
    expect(treeRows(shown, before, new Set()).map(row)).toEqual([
      '1 category:fun – 1/2',
      '1 category:food closed 2/2',
    ])
  })

  test('a category opened: its children straight under it, the sibling after them', () => {
    const shown = [spent('food:groceries', 5000), spent('food:coffee', 450), spent('fun', 2000)]
    const rows = treeRows(shown, [], new Set(['food']))
    expect(rows.map(row)).toEqual([
      '1 category:food open 1/2',
      '2 category:food:groceries – 1/2',
      '2 category:food:coffee – 2/2',
      '1 category:fun – 2/2',
    ])
    expect(rows[1]?.parent).toBe('category:food')
  })

  test('a category opened inside another is a level deeper again', () => {
    const shown = [spent('food:restaurants:dining', 1000)]
    const rows = treeRows(shown, [], new Set(['food', 'food:restaurants']))
    expect(rows.map(row)).toEqual([
      '1 category:food open 1/1',
      '2 category:food:restaurants open 1/1',
      '3 category:food:restaurants:dining – 1/1',
    ])
  })

  test('a category opened in a week where nothing is under it has nothing under it', () => {
    const rows = treeRows([spent('food', 500)], [], new Set(['food']))
    expect(rows.map(row)).toEqual(['1 category:food – 1/1'])
    expect(rows[0]?.open).toBeUndefined()
  })
})

describe('treeKey', () => {
  const shown = [spent('food:coffee', 450), spent('food:groceries', 500), spent('fun', 2000)]
  const closed = treeRows(shown, [], new Set())
  const open = treeRows(shown, [], new Set(['food']))

  test('→ on a closed row with categories under it opens it', () => {
    expect(treeKey(closed, 'category:food', 'ArrowRight')).toEqual({ toggle: 'food' })
  })

  test('→ on an open row goes to its first child', () => {
    expect(treeKey(open, 'category:food', 'ArrowRight')).toEqual({
      active: 'category:food:groceries',
    })
  })

  test('← on an open row closes it', () => {
    expect(treeKey(open, 'category:food', 'ArrowLeft')).toEqual({ toggle: 'food' })
  })

  test('← on a child goes to its parent', () => {
    expect(treeKey(open, 'category:food:coffee', 'ArrowLeft')).toEqual({
      active: 'category:food',
    })
  })

  test('← at the top has nowhere to go', () => {
    expect(treeKey(closed, 'category:fun', 'ArrowLeft')).toBeNull()
  })

  test('Enter opens or closes a row that has categories under it, and does nothing else', () => {
    expect(treeKey(closed, 'category:food', 'Enter')).toEqual({ toggle: 'food' })
    expect(treeKey(closed, 'category:fun', 'Enter')).toBeNull()
    expect(treeKey(open, 'category:food:coffee', 'Enter')).toBeNull()
  })

  test('↓ and the rest are the list’s', () => {
    expect(treeKey(open, 'category:food', 'ArrowDown')).toBeNull()
  })
})

describe('changeOf', () => {
  test('less than the week before', () => {
    expect(changeOf(6000, 8000)).toEqual({ cents: 2000, way: 'less' })
  })

  test('more than nothing', () => {
    expect(changeOf(18536, null)).toEqual({ cents: 18536, way: 'more' })
  })

  test('nothing this week is less than the week before', () => {
    expect(changeOf(null, 389)).toEqual({ cents: 389, way: 'less' })
  })

  test('the same either side says so, with nothing to add', () => {
    expect(changeOf(500, 500)).toEqual({ cents: 0, way: 'same' })
  })
})

describe('changeFigureOf', () => {
  test('part counted: the figure, then what this week couldn’t count, after a plus', () => {
    expect(changeFigureOf(changeOf(3620, 2255), [{ currency: 'JPY', cents: 150000 }], [])).toEqual({
      counted: { cents: 1365, way: 'more' },
      uncounted: [{ money: { amount: '1500.00', currency: 'JPY' }, sign: 'plus' }],
    })
  })

  test('yen only last week: a minus before it', () => {
    expect(changeFigureOf(changeOf(3620, 2255), [], [{ currency: 'JPY', cents: 150000 }])).toEqual({
      counted: { cents: 1365, way: 'more' },
      uncounted: [{ money: { amount: '1500.00', currency: 'JPY' }, sign: 'minus' }],
    })
  })

  test('a week that spent less: a plus before what it couldn’t count', () => {
    expect(changeFigureOf(changeOf(2255, 3620), [{ currency: 'JPY', cents: 150000 }], [])).toEqual({
      counted: { cents: 1365, way: 'less' },
      uncounted: [{ money: { amount: '1500.00', currency: 'JPY' }, sign: 'plus' }],
    })
  })

  test('one currency both weeks: the difference, after a plus', () => {
    expect(
      changeFigureOf(
        changeOf(3620, 2255),
        [{ currency: 'JPY', cents: 150000 }],
        [{ currency: 'JPY', cents: 100000 }],
      ),
    ).toEqual({
      counted: { cents: 1365, way: 'more' },
      uncounted: [{ money: { amount: '500.00', currency: 'JPY' }, sign: 'plus' }],
    })
  })

  test('two currencies: each by code, the one last week had first', () => {
    expect(
      changeFigureOf(
        changeOf(3620, 2255),
        [{ currency: 'JPY', cents: 150000 }],
        [{ currency: 'EUR', cents: 1000 }],
      ),
    ).toEqual({
      counted: { cents: 1365, way: 'more' },
      uncounted: [
        { money: { amount: '10.00', currency: 'EUR' }, sign: 'minus' },
        { money: { amount: '1500.00', currency: 'JPY' }, sign: 'plus' },
      ],
    })
  })

  test('nothing counted moved: the signed line alone, no same', () => {
    expect(changeFigureOf(changeOf(0, null), [{ currency: 'JPY', cents: 150000 }], [])).toEqual({
      counted: null,
      uncounted: [{ money: { amount: '1500.00', currency: 'JPY' }, sign: 'plus' }],
    })
  })

  test('nothing counted moved and two currencies: the first keeps its sign', () => {
    expect(
      changeFigureOf(
        changeOf(0, 0),
        [{ currency: 'JPY', cents: 150000 }],
        [{ currency: 'EUR', cents: 1000 }],
      ),
    ).toEqual({
      counted: null,
      uncounted: [
        { money: { amount: '10.00', currency: 'EUR' }, sign: 'minus' },
        { money: { amount: '1500.00', currency: 'JPY' }, sign: 'plus' },
      ],
    })
  })

  test('nothing this week and yen last week: the signed line alone', () => {
    expect(changeFigureOf(changeOf(null, 0), [], [{ currency: 'JPY', cents: 150000 }])).toEqual({
      counted: null,
      uncounted: [{ money: { amount: '1500.00', currency: 'JPY' }, sign: 'minus' }],
    })
  })

  test('the same yen both weeks nets to nothing: the counted change alone', () => {
    expect(
      changeFigureOf(
        changeOf(0, 0),
        [{ currency: 'JPY', cents: 150000 }],
        [{ currency: 'JPY', cents: 150000 }],
      ),
    ).toEqual({ counted: { cents: 0, way: 'same' }, uncounted: [] })
  })

  test('a currency that nets to zero leaves no line', () => {
    expect(
      changeFigureOf(
        changeOf(3620, 2255),
        [{ currency: 'JPY', cents: 150000 }],
        [{ currency: 'JPY', cents: 150000 }],
      ),
    ).toEqual({ counted: { cents: 1365, way: 'more' }, uncounted: [] })
  })

  test('nothing uncounted either week: the change as it was', () => {
    expect(changeFigureOf(changeOf(500, 500), [], [])).toEqual({
      counted: { cents: 0, way: 'same' },
      uncounted: [],
    })
  })
})

describe('changeMarkOf', () => {
  test('the weaker of the two weeks', () => {
    expect(changeMarkOf('cost', 'missing')).toBe('missing')
    expect(changeMarkOf('estimate', 'exact')).toBe('estimate')
    expect(changeMarkOf('mine', 'estimate')).toBe('estimate')
    expect(changeMarkOf('borrowed', 'estimate')).toBe('borrowed')
  })

  test('a week with nothing takes the other week’s', () => {
    expect(changeMarkOf(null, 'estimate')).toBe('estimate')
    expect(changeMarkOf('borrowed', null)).toBe('borrowed')
    expect(changeMarkOf(null, null)).toBeNull()
  })
})

describe('treeColumnsOf', () => {
  test('a narrow tree keeps This week and Change, and drops Last week', () => {
    expect(treeColumnsOf(364)).toEqual({
      cells: ['name', 'shown', 'change'],
      template: 'minmax(0,1fr) 5em 7em',
    })
  })

  test('from 440px the four columns show', () => {
    expect(treeColumnsOf(440)).toEqual({
      cells: ['name', 'shown', 'before', 'change'],
      template: 'minmax(0,1fr) 5em 5em 7em',
    })
  })
})

describe('idsWanted', () => {
  test('each spend of the week once, whatever is selected', () => {
    const week = [spent('food:coffee', 450), spent('fun', 2000), spent('food', 100)]
    expect(idsWanted(week)).toEqual([week[0]?.id, week[1]?.id, week[2]?.id])
  })

  test('one spend split across food and fun is asked for once', () => {
    const split = [
      { id: 'split', category: 'food:coffee', cents: 450, mark: 'exact' as const },
      { id: 'split', category: 'fun', cents: 550, mark: 'exact' as const },
    ]
    expect(idsWanted(split)).toEqual(['split'])
  })
})

describe('spendsBehind', () => {
  const t = (id: string): ListedTransaction => ({
    id,
    date: '2026-11-04',
    description: id,
    shape: 'spend',
    amounts: [],
    simple: null,
    from: null,
    to: null,
    fromPath: null,
    toPath: null,
    legs: [],
    origin: { source: 'manual', at: 0, here: true, file: null, line: null },
  })
  const listed = [t('coffee'), t('rent'), t('lunch'), t('bus'), t('transfer')]
  const week: Spent[] = [
    { id: 'coffee', category: 'food:coffee', cents: 450, mark: 'exact' },
    { id: 'lunch', category: 'food', cents: 1200, mark: 'exact' },
    { id: 'bus', category: '', cents: 330, mark: 'exact' },
    { id: 'rent', category: 'home', cents: 100000, mark: 'exact' },
  ]
  const ids = (ts: ListedTransaction[]) => ts.map((x) => x.id)

  test('nothing picked: every spend of the week, in the list’s order', () => {
    expect(ids(spendsBehind(listed, week, undefined))).toEqual(['coffee', 'rent', 'lunch', 'bus'])
  })

  test('a row picked: what’s behind it', () => {
    const coffee = { holds: 'category', category: 'food:coffee' } as const
    expect(ids(spendsBehind(listed, week, coffee))).toEqual(['coffee'])
    const food = { holds: 'own', category: 'food' } as const
    expect(ids(spendsBehind(listed, week, food))).toEqual(['lunch'])
    const unsorted = { holds: 'unsorted', category: '' } as const
    expect(ids(spendsBehind(listed, week, unsorted))).toEqual(['bus'])
  })
})

describe('weekSpending', () => {
  type Report = Values['report.spending']
  const week = { start: '2026-11-02', end: '2026-11-08' }
  const refused = { ok: false, error: 'UNEXPECTED', detail: undefined } as const
  const reportOf = (ids: string[]): Report => ({
    currency: 'CAD',
    spent: ids.map((id) => ({ id, category: 'food', amount: '4.50', mark: 'exact' as const })),
  })
  const earlier = reportOf(['older'])
  const spends = [{ id: 'lunch' }, { id: 'snack' }] as ListedTransaction[]

  /**
   * A bridge that answers at once from fixed values and counts what it is asked: `report` for
   * the week, `earlier` for the week before, `spends` for the transactions.
   */
  function answering(answers: {
    report: Wire<Report>
    earlier?: Wire<Report>
    spends?: Wire<ListedTransaction[]>
  }) {
    const asked: { name: CommandName; input: unknown }[] = []
    const bridge = {
      async invoke(name: CommandName, input: unknown) {
        asked.push({ name, input })
        if (name === 'transaction.get') return answers.spends ?? { ok: true, value: spends }
        const { start } = input as { start: string }
        return start === week.start
          ? answers.report
          : (answers.earlier ?? { ok: true, value: earlier })
      },
      onChanged: () => () => {},
    } as unknown as Bridge
    const ask: Ask<'report.spending' | 'transaction.get'> = bridge.invoke
    return {
      bridge,
      ask,
      asked,
      count: (name: CommandName) => asked.filter((c) => c.name === name).length,
    }
  }

  test('asks the week and the week before, then the week’s spends once', async () => {
    const report = reportOf(['lunch', 'snack', 'lunch'])
    const { ask, asked } = answering({ report: { ok: true, value: report } })

    expect(await weekSpending(ask, week)).toEqual({ ok: true, value: { report, earlier, spends } })
    expect(asked).toEqual([
      { name: 'report.spending', input: { start: '2026-11-02', end: '2026-11-08' } },
      { name: 'report.spending', input: { start: '2026-10-26', end: '2026-11-01' } },
      { name: 'transaction.get', input: { ids: ['lunch', 'snack'] } },
    ])
  })

  test('a week with no spends never asks for them', async () => {
    const report = reportOf([])
    const { ask, count } = answering({ report: { ok: true, value: report } })

    expect(await weekSpending(ask, week)).toEqual({
      ok: true,
      value: { report, earlier, spends: [] },
    })
    expect(count('report.spending')).toBe(2)
    expect(count('transaction.get')).toBe(0)
  })

  test('the week’s report refused is the answer, and the spends aren’t asked', async () => {
    const { ask, count } = answering({ report: refused })

    expect(await weekSpending(ask, week)).toEqual(refused)
    expect(count('transaction.get')).toBe(0)
  })

  test('the spends refused is the answer', async () => {
    const { ask } = answering({ report: { ok: true, value: reportOf(['lunch']) }, spends: refused })

    expect(await weekSpending(ask, week)).toEqual(refused)
  })

  test('once answered, subscribing, showing and catching up ask nothing more', async () => {
    const { bridge, asked } = answering({ report: { ok: true, value: reportOf(['lunch']) } })
    const spending = query(bridge, ['report.spending', 'transaction.get'], weekSpending)
    spending.start()
    spending.show(true)
    spending.set(week)
    await spending.caughtUp()
    expect(asked).toHaveLength(3)

    spending.subscribe(() => {})
    spending.show(true)
    await spending.caughtUp()
    expect(asked).toHaveLength(3)
  })
})

describe('lastAfter', () => {
  /** A promise the test lets go when it says. */
  function held() {
    let letGo = (): void => {}
    const promise = new Promise<void>((resolve) => {
      letGo = resolve
    })
    return { promise, letGo }
  }

  test('of two calls waiting on one load, only the later runs', async () => {
    const gate = held()
    const afterLoad = lastAfter(() => gate.promise)
    const ran: string[] = []

    const first = afterLoad(() => ran.push('A'))
    const second = afterLoad(() => ran.push('B'))
    gate.letGo()
    await Promise.all([first, second])

    expect(ran).toEqual(['B'])
  })

  test('one call waits for the load, then runs once', async () => {
    const gate = held()
    const afterLoad = lastAfter(() => gate.promise)
    let runs = 0

    const wait = afterLoad(() => {
      runs += 1
    })
    await Promise.resolve()
    expect(runs).toBe(0)

    gate.letGo()
    await wait
    expect(runs).toBe(1)
  })
})

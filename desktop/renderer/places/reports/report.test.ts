import type { Mark } from '@have-fish/core/rate-for'
import type { Spent } from '@have-fish/core/spending'
import { describe, expect, test } from 'vitest'
import type { Bridge, CommandName, ListedTransaction, Values, Wire } from '../../../shared/commands'
import { type Ask, query } from '../../ledger/query'
import {
  changeFigureOf,
  changeMarkOf,
  changeOf,
  choosePeriod,
  figureOf,
  homeFiguresOf,
  idsWanted,
  lastAfter,
  lineLabel,
  monthAfter,
  monthOf,
  periodSpending,
  type Span,
  spendsBehind,
  spentOf,
  sumText,
  thisWeek,
  treeColumnsOf,
  treeKey,
  treeRows,
  weekAfter,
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

describe('the month shown', () => {
  test('the month a day is in is its 1st to its last day', () => {
    expect(monthOf('2026-12-21')).toEqual({ start: '2026-12-01', end: '2026-12-31' })
    expect(monthOf('2027-02-10')).toEqual({ start: '2027-02-01', end: '2027-02-28' })
    expect(monthOf('2028-02-10')).toEqual({ start: '2028-02-01', end: '2028-02-29' })
  })

  test('◀ and ▶ go a month at a time, across years and short months', () => {
    const dec = { start: '2026-12-01', end: '2026-12-31' }
    expect(monthAfter(dec, 1)).toEqual({ start: '2027-01-01', end: '2027-01-31' })
    expect(monthAfter({ start: '2027-01-01', end: '2027-01-31' }, -1)).toEqual(dec)
    expect(monthAfter({ start: '2027-03-01', end: '2027-03-31' }, -1)).toEqual({
      start: '2027-02-01',
      end: '2027-02-28',
    })
  })
})

describe('switching the period', () => {
  const monthFrom = (week: Span, today: string) =>
    choosePeriod({ kind: 'week', ...week }, 'month', today)
  const weekFrom = (month: Span, today: string) =>
    choosePeriod({ kind: 'month', ...month }, 'week', today)

  test('to Month: this week becomes this month; another week becomes its Thursday’s month', () => {
    expect(monthFrom({ start: '2026-12-21', end: '2026-12-27' }, '2026-12-23')).toEqual({
      kind: 'month',
      start: '2026-12-01',
      end: '2026-12-31',
    })
    expect(monthFrom({ start: '2026-12-28', end: '2027-01-03' }, '2027-01-02')).toEqual({
      kind: 'month',
      start: '2027-01-01',
      end: '2027-01-31',
    })
    expect(monthFrom({ start: '2026-12-28', end: '2027-01-03' }, '2027-01-20')).toEqual({
      kind: 'month',
      start: '2026-12-01',
      end: '2026-12-31',
    })
    expect(monthFrom({ start: '2027-03-29', end: '2027-04-04' }, '2027-01-20')).toEqual({
      kind: 'month',
      start: '2027-04-01',
      end: '2027-04-30',
    })
  })

  test('to Week: this month becomes this week; another month the week holding its 4th', () => {
    expect(weekFrom({ start: '2026-12-01', end: '2026-12-31' }, '2026-12-23')).toEqual({
      kind: 'week',
      start: '2026-12-21',
      end: '2026-12-27',
    })
    expect(weekFrom({ start: '2027-01-01', end: '2027-01-31' }, '2026-12-23')).toEqual({
      kind: 'week',
      start: '2027-01-04',
      end: '2027-01-10',
    })
  })

  test('choosing the kind already shown asks nothing', () => {
    expect(
      choosePeriod(
        { kind: 'month', start: '2026-12-01', end: '2026-12-31' },
        'month',
        '2026-12-23',
      ),
    ).toBeNull()
    expect(
      choosePeriod({ kind: 'week', start: '2026-12-21', end: '2026-12-27' }, 'week', '2027-01-20'),
    ).toBeNull()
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

describe('the load', () => {
  type Report = Values['report.spending']
  const week = { kind: 'week', start: '2026-11-02', end: '2026-11-08' } as const
  const refused = { ok: false, error: 'UNEXPECTED', detail: undefined } as const
  const reportOf = (ids: string[]): Report => ({
    currency: 'CAD',
    spent: ids.map((id) => ({ id, category: 'food', amount: '4.50', mark: 'exact' as const })),
  })
  const earlier = reportOf(['older'])
  const spends = [{ id: 'lunch' }, { id: 'snack' }] as ListedTransaction[]

  /**
   * A bridge that answers at once from fixed values and counts what it is asked: `report` for
   * the shown period, `earlier` for the one before, `spends` for the transactions.
   */
  function answering(
    answers: {
      report: Wire<Report>
      earlier?: Wire<Report>
      spends?: Wire<ListedTransaction[]>
    },
    shown: string = week.start,
  ) {
    const asked: { name: CommandName; input: unknown }[] = []
    const bridge = {
      async invoke(name: CommandName, input: unknown) {
        asked.push({ name, input })
        if (name === 'transaction.get') return answers.spends ?? { ok: true, value: spends }
        const { start } = input as { start: string }
        return start === shown ? answers.report : (answers.earlier ?? { ok: true, value: earlier })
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

    expect(await periodSpending(ask, week)).toEqual({
      ok: true,
      value: { report, earlier, spends },
    })
    expect(asked).toEqual([
      { name: 'report.spending', input: { start: '2026-11-02', end: '2026-11-08' } },
      { name: 'report.spending', input: { start: '2026-10-26', end: '2026-11-01' } },
      { name: 'transaction.get', input: { ids: ['lunch', 'snack'] } },
    ])
  })

  test('a week with no spends never asks for them', async () => {
    const report = reportOf([])
    const { ask, count } = answering({ report: { ok: true, value: report } })

    expect(await periodSpending(ask, week)).toEqual({
      ok: true,
      value: { report, earlier, spends: [] },
    })
    expect(count('report.spending')).toBe(2)
    expect(count('transaction.get')).toBe(0)
  })

  test('the week’s report refused is the answer, and the spends aren’t asked', async () => {
    const { ask, count } = answering({ report: refused })

    expect(await periodSpending(ask, week)).toEqual(refused)
    expect(count('transaction.get')).toBe(0)
  })

  test('the spends refused is the answer', async () => {
    const { ask } = answering({ report: { ok: true, value: reportOf(['lunch']) }, spends: refused })

    expect(await periodSpending(ask, week)).toEqual(refused)
  })

  test('once answered, subscribing, showing and catching up ask nothing more', async () => {
    const { bridge, asked } = answering({ report: { ok: true, value: reportOf(['lunch']) } })
    const spending = query(bridge, ['report.spending', 'transaction.get'], periodSpending)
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

  test('the load for a month asks the month and the month before, then the month’s spends once', async () => {
    const report = reportOf(['january'])
    const { ask, asked } = answering({ report: { ok: true, value: report } }, '2027-01-01')

    expect(
      await periodSpending(ask, {
        kind: 'month',
        start: '2027-01-01',
        end: '2027-01-31',
      }),
    ).toEqual({ ok: true, value: { report, earlier, spends } })
    expect(asked).toEqual([
      { name: 'report.spending', input: { start: '2027-01-01', end: '2027-01-31' } },
      { name: 'report.spending', input: { start: '2026-12-01', end: '2026-12-31' } },
      { name: 'transaction.get', input: { ids: ['january'] } },
    ])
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

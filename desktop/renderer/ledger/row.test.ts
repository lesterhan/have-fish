import { describe, expect, test } from 'vitest'
import type { DayNet, ListedCheck } from '../../shared/commands'
import { canRefile, checksOfRow, columnsOf, daysOf, NARROW_LIST, rowOfDay, wayOf } from './row'

describe('which way a row’s money went', () => {
  test('income is in; a transfer is between; a spend, a start or an other is out', () => {
    expect(wayOf('income')).toBe('in')
    expect(wayOf('transfer')).toBe('between')
    for (const shape of ['spend', 'start', 'other'] as const) expect(wayOf(shape)).toBe('out')
  })

  test('an exchange is between, as it moves between accounts of mine', () => {
    expect(wayOf('exchange')).toBe('between')
  })
})

describe('which rows R can refile', () => {
  test('a spend, a transfer, income or a converted spend can be refiled', () => {
    for (const shape of ['spend', 'transfer', 'income', 'converted'] as const) {
      expect(canRefile(shape), shape).toBe(true)
    }
    expect(canRefile('awaiting')).toBe(true)
  })

  test('an exchange keeps its To', () => {
    expect(canRefile('exchange')).toBe(false)
  })

  test('a start or an other has no To to move', () => {
    for (const shape of ['start', 'other'] as const) expect(canRefile(shape), shape).toBe(false)
  })
})

describe('the days of a list held whole', () => {
  test('a run of rows on one day is a day, in the order they come', () => {
    const rows = ['2026-11-05', '2026-11-05', '2026-11-03', '2026-10-29', '2026-10-29'].map(
      (date) => ({ date }),
    )
    expect(daysOf(rows)).toEqual([
      { date: '2026-11-05', count: 2 },
      { date: '2026-11-03', count: 1 },
      { date: '2026-10-29', count: 2 },
    ])
  })

  test('none is none', () => {
    expect(daysOf([])).toEqual([])
  })
})

describe('the row whose band carries a day', () => {
  test('a day with no rows carries on the next older day that has rows', () => {
    const days = [
      { date: '2026-11-02', count: 0 },
      { date: '2026-10-31', count: 1 },
      { date: '2026-10-20', count: 0 },
      { date: '2026-10-01', count: 1 },
    ]
    expect(rowOfDay(days, '2026-11-02')).toBe(0)
    expect(rowOfDay(days, '2026-10-31')).toBe(0)
    expect(rowOfDay(days, '2026-10-20')).toBe(1)
    expect(rowOfDay(days, '2026-10-01')).toBe(1)
    expect(rowOfDay(days, '2026-10-25')).toBe(-1)
  })

  test('a checked day with no rows and none older with rows has no row', () => {
    const days = [
      { date: '2026-10-31', count: 1 },
      { date: '2026-10-20', count: 0 },
    ]
    expect(rowOfDay(days, '2026-10-20')).toBe(-1)
  })
})

describe('the checks a row shows', () => {
  const days = [
    { date: '2026-11-02', count: 0 },
    { date: '2026-10-31', count: 2 },
    { date: '2026-10-20', count: 0 },
    { date: '2026-10-01', count: 1 },
  ]
  const check = (id: string, date: string): ListedCheck => ({
    id,
    accountId: 'a',
    date,
    path: 'assets:chequing',
    amount: '0.00',
    currency: 'CAD',
    held: '0.00',
    off: null,
  })
  const A = check('A', '2026-11-02')
  const B = check('B', '2026-10-31')
  const C = check('C', '2026-10-31')
  const D = check('D', '2026-10-20')
  const netsOf = (...held: [string, ListedCheck[]][]): Map<string, DayNet> =>
    new Map(held.map(([date, checks]) => [date, { date, net: [], checks }]))
  const nets = netsOf(
    ['2026-11-02', [A]],
    ['2026-10-31', [B, C]],
    ['2026-10-20', [D]],
    ['2026-10-01', []],
  )

  test('a row that starts its day shows the empty day before it and its own', () => {
    expect(checksOfRow(days, nets, 0)).toEqual([A, B, C])
  })

  test('a row that starts no day shows its own day’s checks', () => {
    expect(checksOfRow(days, nets, 1)).toEqual([B, C])
  })

  test('a row carries an empty day whose own day has no checks', () => {
    expect(checksOfRow(days, nets, 2)).toEqual([D])
  })

  test('a row past the last shows no checks', () => {
    expect(checksOfRow(days, nets, 3)).toEqual([])
  })

  test('a day whose net is not held shows no checks', () => {
    const missing = netsOf(['2026-11-02', [A]], ['2026-10-20', [D]])
    expect(checksOfRow(days, missing, 1)).toEqual([])
  })
})

describe('the ledger’s columns', () => {
  test('a list narrower than the narrow list leaves From out; the details still show it', () => {
    expect(columnsOf(NARROW_LIST - 1).cells).toEqual(['amount', 'to', 'description'])
    expect(columnsOf(329).cells).not.toContain('from')
  })

  test('from the narrow list up, From leads, as what happened reads', () => {
    expect(columnsOf(NARROW_LIST).cells).toEqual(['from', 'amount', 'to', 'description'])
  })

  test('a width for each cell, so the headings and rows share them', () => {
    for (const width of [329, 960]) {
      const { cells, template } = columnsOf(width)
      expect(template.split(' ')).toHaveLength(cells.length)
    }
  })
})

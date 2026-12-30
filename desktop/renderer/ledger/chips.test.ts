import { describe, expect, test } from 'vitest'
import type { ListedTransaction } from '../../shared/commands'
import {
  canOpen,
  cardKey,
  closed,
  committing,
  flashed,
  opened,
  putBack,
  refused,
  saved,
  sending,
} from './chips'

const spend: ListedTransaction = {
  id: 'a',
  date: '2026-10-29',
  description: 'Coffee',
  shape: 'spend',
  amounts: [{ amount: '4.50', currency: 'CAD' }],
  simple: { amount: '4.50', currency: 'CAD' },
  from: 'cash',
  to: 'food',
  fromPath: 'assets:cash',
  toPath: 'expenses:food',
  legs: [],
  origin: { source: 'manual', at: 0, here: true, file: null, line: null },
}
/** ¥4,000 for dinner, which a card kept to CAD was charged 36.20 for. */
const DINNER: ListedTransaction = {
  ...spend,
  description: 'Dinner',
  simple: { amount: '4000.00', currency: 'JPY' },
  charged: { amount: '36.20', currency: 'CAD' },
}
/** 100 CAD from wise:cad that arrived in wise:eur as 80 EUR. */
const EXCHANGE: ListedTransaction = {
  ...spend,
  description: 'Wise',
  shape: 'exchange',
  simple: { amount: '80.00', currency: 'EUR' },
  charged: { amount: '100.00', currency: 'CAD' },
  from: 'wise:cad',
  to: 'wise:eur',
}
/** €200 in wise:eur, with nothing said of what it cost: a start of two postings. */
const START: ListedTransaction = {
  ...spend,
  description: 'Starting balance',
  shape: 'start',
  simple: { amount: '200.00', currency: 'EUR' },
  from: null,
  to: null,
  fromPath: null,
  toPath: null,
}
/** 4.50 into chequing from income:unsorted. */
const INCOME: ListedTransaction = {
  ...spend,
  shape: 'income',
  from: 'unsorted',
  to: 'chequing',
  fromPath: 'income:unsorted',
  toPath: 'assets:chequing',
}
/** The same €200, which cost 300 CAD: a start of four postings. */
const COSTED_START: ListedTransaction = {
  ...START,
  cost: { amount: '300.00', currency: 'CAD' },
}
const toOf = (typed: string) => ({ category: typed })
const TODAY = '2026-10-30'

describe('the chip editor', () => {
  test('opening a chip: its editor holds what is saved', () => {
    expect(opened(closed, spend, 'description')).toEqual({
      ...closed,
      part: 'description',
      value: 'Coffee',
    })
    expect(opened(closed, spend, 'to').value).toBe('food')
    // A spend that moves more than one amount has no chips to open.
    expect(opened(closed, { ...spend, simple: null }, 'amount')).toEqual(closed)
  })

  test('opening one clears why the last was refused', () => {
    const was = refused(opened(closed, spend, 'amount'), 'Not an amount')
    expect(opened(was, spend, 'description').error).toBeNull()
  })

  test('Enter on what is saved: nothing to send, and the chip closes', () => {
    const editing = opened(closed, spend, 'amount')
    expect(committing(editing, spend, toOf, TODAY)).toEqual({ unchanged: 'amount' })
  })

  test('Enter on a change: what to send, and while it goes, nothing more', () => {
    const editing = { ...opened(closed, spend, 'amount'), value: '5' }
    expect(committing(editing, spend, toOf, TODAY)).toEqual({
      send: { id: 'a', amount: '5', description: 'Coffee' },
    })
    expect(committing(sending(editing), spend, toOf, TODAY)).toBeNull()
    expect(committing(closed, spend, toOf, TODAY)).toBeNull()
  })

  test('saved: the chip closes and flashes, until its flash ends', () => {
    const done = saved(sending({ ...opened(closed, spend, 'amount'), value: '5' }))
    expect(done).toEqual({ ...closed, justSaved: 'amount' })
    expect(flashed(done, 'amount')).toEqual(closed)
    // Another chip's flash ending leaves this one's.
    expect(flashed(done, 'date')).toBe(done)
  })

  test('refused: the chip stays open with what was typed, and says why', () => {
    const editing = sending({ ...opened(closed, spend, 'amount'), value: 'x' })
    expect(refused(editing, 'Not an amount')).toEqual({
      ...closed,
      part: 'amount',
      value: 'x',
      error: 'Not an amount',
    })
  })

  test('refused with no words leaves the chip open, holding what was typed, with no error', () => {
    const editing = sending({ ...opened(closed, spend, 'to'), value: 'bank:chequing' })
    expect(refused(editing, null)).toEqual({
      ...closed,
      part: 'to',
      value: 'bank:chequing',
      error: null,
      saving: false,
    })
  })

  test('Esc: what was typed goes, and the chip closes', () => {
    const editing = refused({ ...opened(closed, spend, 'amount'), value: 'x' }, 'Not an amount')
    expect(putBack(editing)).toEqual(closed)
  })
})

describe('a spend paid in another currency', () => {
  test('opens its amount chip holding the amount and its code', () => {
    expect(opened(closed, DINNER, 'amount')).toMatchObject({ part: 'amount', value: '4000 JPY' })
  })

  test('opens its charged chip holding the figure it was charged', () => {
    expect(opened(closed, DINNER, 'charged')).toMatchObject({ part: 'charged', value: '36.20' })
  })

  test('a spend that converts nothing has no charged chip to open', () => {
    expect(opened(closed, spend, 'charged')).toBe(closed)
  })

  test('Enter on the charge as it was: nothing to send', () => {
    const editing = opened(closed, DINNER, 'charged')
    expect(committing(editing, DINNER, toOf, TODAY)).toEqual({ unchanged: 'charged' })
  })

  test('opens its other chips: To holds its category', () => {
    expect(opened(closed, DINNER, 'to')).toMatchObject({ part: 'to', value: 'food' })
  })
})

describe('an exchange', () => {
  test.each(['amount', 'charged', 'to'] as const)('keeps its %s chip closed', (part) => {
    expect(opened(closed, EXCHANGE, part)).toBe(closed)
  })

  test('opens its description chip', () => {
    expect(opened(closed, EXCHANGE, 'description')).toMatchObject({ part: 'description' })
  })

  test('opens its date chip', () => {
    expect(opened(closed, EXCHANGE, 'date')).toMatchObject({ part: 'date' })
  })
})

describe('a start that cost me', () => {
  test('keeps its amount chip closed: its cost would be wiped', () => {
    expect(opened(closed, COSTED_START, 'amount')).toBe(closed)
  })

  test.each(['description', 'date'] as const)('opens its %s chip', (part) => {
    expect(opened(closed, COSTED_START, part)).toMatchObject({ part })
  })

  test('a start of two postings opens its amount chip', () => {
    expect(opened(closed, START, 'amount')).toMatchObject({ part: 'amount' })
  })
})

/** A key pressed on `on`: a chip, or a field taking what's typed. */
const press = (key: string, on: 'chip' | 'field' = 'chip', defaultPrevented = false) => ({
  key,
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  defaultPrevented,
  // Only `closest` is read: a field answers for itself, a chip finds no field around it.
  target: {
    closest: (selector: string) => (on === 'field' && selector.includes('input') ? {} : null),
  } as unknown as EventTarget,
})

describe('cardKey', () => {
  test('Enter saves an open chip, and is no key of the card with none open', () => {
    expect(cardKey(opened(closed, spend, 'to'), press('Enter', 'field'))).toBe('commit')
    expect(cardKey(closed, press('Enter'))).toBeNull()
  })

  test("Esc is the card's, a chip open or not; a key the editor took is not", () => {
    expect(cardKey(closed, press('Escape'))).toBe('cancel')
    expect(cardKey(opened(closed, spend, 'to'), press('Escape', 'field'))).toBe('cancel')
    expect(cardKey(closed, press('Escape', 'chip', true))).toBeNull()
  })

  test('P and R with no chip open', () => {
    expect(cardKey(closed, press('p'))).toBe('postings')
    expect(cardKey(closed, press('r'))).toBe('refile')
  })

  test('P and R are letters in a field, and while a chip is changing', () => {
    expect(cardKey(closed, press('r', 'field'))).toBeNull()
    expect(cardKey(opened(closed, spend, 'description'), press('r'))).toBeNull()
  })
})

describe('canOpen', () => {
  test("a spend's into chip opens; an exchange's and a cost's are locked", () => {
    expect(canOpen(spend, 'to')).toBe(true)
    expect(canOpen(EXCHANGE, 'to')).toBe(false)
    expect(canOpen({ ...spend, cost: { amount: '6.00', currency: 'CAD' } }, 'to')).toBe(false)
    expect(canOpen(EXCHANGE, 'description')).toBe(true)
  })

  test('an income row’s from chip opens, holding its source', () => {
    expect(opened(closed, INCOME, 'from')).toMatchObject({ part: 'from', value: 'unsorted' })
    expect(canOpen(INCOME, 'from')).toBe(true)
  })

  test('from stays locked on a spend, an exchange and a start', () => {
    expect(canOpen(spend, 'from')).toBe(false)
    expect(canOpen(EXCHANGE, 'from')).toBe(false)
    expect(canOpen(START, 'from')).toBe(false)
  })
})

import { describe, expect, test } from 'vitest'
import type { Guess } from '../../shared/commands'
import {
  fixingOf,
  fromAsk,
  linesOn,
  pageOf,
  showingOf,
  toAsk,
  toCards,
  toFixing,
  toPage,
  toRefused,
} from './view'

const KEY = '2026-12-01-JPY'
const REFUSED = '2026-12-02-EUR'
const yen: Guess = { date: '2026-12-01', currency: 'JPY', from: null }
const euro: Guess = { date: '2026-12-02', currency: 'EUR', from: null }

describe('toPage', () => {
  test('opens the page of the card by its key', () => {
    expect(toPage(KEY)).toEqual({ at: 'page', key: KEY })
  })
})

describe('toCards', () => {
  test('opens the cards', () => {
    expect(toCards()).toEqual({ at: 'cards' })
  })
})

describe('toAsk', () => {
  test('from the cards remembers the cards', () => {
    expect(toAsk(toCards())).toEqual({ at: 'ask', from: { at: 'cards' } })
  })

  test('from a page remembers that page', () => {
    expect(toAsk(toPage(KEY))).toEqual({ at: 'ask', from: { at: 'page', key: KEY } })
  })

  test('on an ask keeps the same ask', () => {
    expect(toAsk(toAsk(toCards()))).toEqual({ at: 'ask', from: { at: 'cards' } })
  })
})

describe('fromAsk', () => {
  test('on a page’s ask goes back to that page', () => {
    expect(fromAsk(toAsk(toPage(KEY)))).toEqual({ at: 'page', key: KEY })
  })

  test('on the cards’ ask goes back to the cards', () => {
    expect(fromAsk(toAsk(toCards()))).toEqual({ at: 'cards' })
  })

  test('on a view that is not an ask leaves it as it is', () => {
    expect(fromAsk(toPage(KEY))).toEqual({ at: 'page', key: KEY })
  })
})

describe('toRefused', () => {
  test('on the cards opens the refused line’s page', () => {
    expect(toRefused(toCards(), REFUSED)).toEqual({ at: 'page', key: REFUSED })
  })

  test('on a page opens the refused line’s page', () => {
    expect(toRefused(toPage(KEY), REFUSED)).toEqual({ at: 'page', key: REFUSED })
  })

  test('while the ask is up keeps the ask over the refused line’s page', () => {
    expect(toRefused(toAsk(toPage(KEY)), REFUSED)).toEqual({
      at: 'ask',
      from: { at: 'page', key: REFUSED },
    })
  })
})

describe('pageOf', () => {
  test('a page’s key, and null on the cards', () => {
    expect(pageOf(toPage(KEY))).toBe(KEY)
    expect(pageOf(toCards())).toBeNull()
  })

  test('the page under an ask, and null over the cards', () => {
    expect(pageOf(toAsk(toPage(KEY)))).toBe(KEY)
    expect(pageOf(toAsk(toCards()))).toBeNull()
  })
})

describe('showingOf', () => {
  test('a page’s line is shown, and none on the cards', () => {
    expect(showingOf(toPage(KEY))).toBe(KEY)
    expect(showingOf(toCards())).toBeNull()
  })

  test('no line is shown on an ask over a page', () => {
    expect(showingOf(toAsk(toPage(KEY)))).toBeNull()
  })
})

describe('toFixing', () => {
  test('on a page opens its field', () => {
    expect(fixingOf(toFixing(toPage(KEY)))).toBe(KEY)
  })

  test('a page opens with its field shut, and none is open on the cards or an ask', () => {
    expect(fixingOf(toPage(KEY))).toBeNull()
    expect(fixingOf(toCards())).toBeNull()
    expect(fixingOf(toAsk(toFixing(toPage(KEY))))).toBeNull()
  })

  test('on the cards leaves them as they are', () => {
    expect(toFixing(toCards())).toEqual(toCards())
  })
})

describe('linesOn', () => {
  test('every line on the cards', () => {
    expect(linesOn(toCards(), [yen, euro])).toEqual([yen, euro])
  })

  test('only its own line on a page', () => {
    expect(linesOn(toPage('2026-12-02-EUR'), [yen, euro])).toEqual([euro])
  })

  test('none on a sure rate’s page', () => {
    expect(linesOn(toPage('2026-11-30-USD'), [yen, euro])).toEqual([])
  })

  test('the lines of the page under an ask', () => {
    expect(linesOn(toAsk(toPage('2026-12-02-EUR')), [yen, euro])).toEqual([euro])
  })
})

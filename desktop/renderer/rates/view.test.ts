import { describe, expect, test } from 'vitest'
import type { Guess } from '../../shared/commands'
import {
  fromAsk,
  linesOn,
  pageOf,
  showingOf,
  toAsk,
  toCards,
  toPage,
  toRefused,
} from './view'

const KEY = '2026-12-01-JPY'
const REFUSED = '2026-12-02-EUR'
const yen: Guess = { date: '2026-12-01', currency: 'JPY', from: null }
const euro: Guess = { date: '2026-12-02', currency: 'EUR', from: null }

describe('toPage', () => {
  test('toPage opens the page of the card by its key', () => {
    expect(toPage(KEY)).toEqual({ at: 'page', key: KEY })
  })
})

describe('toCards', () => {
  test('toCards opens the cards', () => {
    expect(toCards()).toEqual({ at: 'cards' })
  })
})

describe('toAsk', () => {
  test('toAsk from the cards remembers the cards', () => {
    expect(toAsk(toCards())).toEqual({ at: 'ask', from: { at: 'cards' } })
  })

  test('toAsk from a page remembers that page', () => {
    expect(toAsk(toPage(KEY))).toEqual({ at: 'ask', from: { at: 'page', key: KEY } })
  })

  test('toAsk on an ask keeps the same ask', () => {
    expect(toAsk(toAsk(toCards()))).toEqual({ at: 'ask', from: { at: 'cards' } })
  })
})

describe('fromAsk', () => {
  test('fromAsk on a page’s ask goes back to that page', () => {
    expect(fromAsk(toAsk(toPage(KEY)))).toEqual({ at: 'page', key: KEY })
  })

  test('fromAsk on the cards’ ask goes back to the cards', () => {
    expect(fromAsk(toAsk(toCards()))).toEqual({ at: 'cards' })
  })

  test('fromAsk on a view that is not an ask leaves it as it is', () => {
    expect(fromAsk(toPage(KEY))).toEqual({ at: 'page', key: KEY })
  })
})

describe('toRefused', () => {
  test('toRefused on the cards opens the refused line’s page', () => {
    expect(toRefused(toCards(), REFUSED)).toEqual({ at: 'page', key: REFUSED })
  })

  test('toRefused on a page opens the refused line’s page', () => {
    expect(toRefused(toPage(KEY), REFUSED)).toEqual({ at: 'page', key: REFUSED })
  })

  test('toRefused while the ask is up keeps the ask over the refused line’s page', () => {
    expect(toRefused(toAsk(toPage(KEY)), REFUSED)).toEqual({
      at: 'ask',
      from: { at: 'page', key: REFUSED },
    })
  })
})

describe('pageOf', () => {
  test('pageOf reads a page’s key, and null on the cards', () => {
    expect(pageOf(toPage(KEY))).toBe(KEY)
    expect(pageOf(toCards())).toBeNull()
  })

  test('pageOf reads the page under an ask, and null over the cards', () => {
    expect(pageOf(toAsk(toPage(KEY)))).toBe(KEY)
    expect(pageOf(toAsk(toCards()))).toBeNull()
  })
})

describe('showingOf', () => {
  test('showingOf reads a page’s key, and null on the cards', () => {
    expect(showingOf(toPage(KEY))).toBe(KEY)
    expect(showingOf(toCards())).toBeNull()
  })

  test('showingOf is null on an ask over a page', () => {
    expect(showingOf(toAsk(toPage(KEY)))).toBeNull()
  })
})

describe('linesOn', () => {
  test('linesOn the cards returns every line', () => {
    expect(linesOn(toCards(), [yen, euro])).toEqual([yen, euro])
  })

  test('linesOn a page returns only its own line', () => {
    expect(linesOn(toPage('2026-12-02-EUR'), [yen, euro])).toEqual([euro])
  })

  test('linesOn a sure rate’s page returns none', () => {
    expect(linesOn(toPage('2026-11-30-USD'), [yen, euro])).toEqual([])
  })

  test('linesOn an ask returns the lines of the page under it', () => {
    expect(linesOn(toAsk(toPage('2026-12-02-EUR')), [yen, euro])).toEqual([euro])
  })
})

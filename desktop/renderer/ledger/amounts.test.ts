import type { Mark } from '@have-fish/core/rate-for'
import { describe, expect, test } from 'vitest'
import { copy } from '../../copy'
import type { ListedTransaction, Money } from '../../shared/commands'
import { cellOf, guessed, type HomeFigure, headingOf, lookOf, type Reading } from './amounts'

/** A spend as its row holds it: what it was written in, and its amounts. */
const spend = (
  id: string,
  simple: Money,
): Pick<ListedTransaction, 'id' | 'simple' | 'amounts'> => ({ id, simple, amounts: [simple] })

/** A ¥1,500 spend. */
const yen = spend('y', { amount: '1500.00', currency: 'JPY' })

/** A spend's figure in the home currency. */
const figure = (amount: string, mark: Mark): HomeFigure => ({
  money: { amount, currency: 'CAD' },
  mark,
})

/** A list reading in CAD, flipped or not, with a figure for each spend it names. */
const reading = (inHome: boolean, figures: [string, HomeFigure][] = []): Reading => ({
  inHome,
  currency: 'CAD',
  figures: new Map(figures),
  onflip: () => {},
})

describe('cellOf', () => {
  test('a spend with no reading reads what it was paid in', () => {
    expect(cellOf(yen, undefined)).toEqual({ of: yen.simple, mark: null })
  })

  test('a list in CAD that is not flipped reads what it was paid in', () => {
    expect(cellOf(yen, reading(false, [['y', figure('13.65', 'mine')]]))).toEqual({
      of: yen.simple,
      mark: null,
    })
  })

  test('flipped, a spend reads its figure in the home currency, marked how sure it is', () => {
    expect(cellOf(yen, reading(true, [['y', figure('13.65', 'mine')]]))).toEqual({
      of: { amount: '13.65', currency: 'CAD' },
      mark: 'mine',
    })
  })

  test('flipped, a spend with no rate keeps what it was paid in, marked a guess', () => {
    expect(cellOf(yen, reading(true, [['y', figure('0.00', 'missing')]]))).toEqual({
      of: yen.simple,
      mark: 'missing',
    })
  })

  test('flipped, a spend with no figure reads what it was paid in', () => {
    expect(cellOf(yen, reading(true))).toEqual({ of: yen.simple, mark: null })
  })
})

describe('headingOf', () => {
  test('a list that cannot flip keeps the plain heading', () => {
    expect(headingOf(undefined, 'Amount')).toBe('Amount')
  })

  test('a list as paid heads its column As paid', () => {
    expect(headingOf(reading(false), 'Amount')).toBe(copy.reports.spends.asPaid)
  })

  test('a list in the home currency heads it with its code', () => {
    expect(headingOf(reading(true), 'Amount')).toBe(copy.reports.spends.inHome('CAD'))
  })
})

describe('guessed', () => {
  test('borrowed and missing are guesses, and exact, cost, mine and estimate are not', () => {
    expect(guessed('borrowed')).toBe(true)
    expect(guessed('missing')).toBe(true)
    expect(guessed('exact')).toBe(false)
    expect(guessed('cost')).toBe(false)
    expect(guessed('mine')).toBe(false)
    expect(guessed('estimate')).toBe(false)
    expect(guessed(null)).toBe(false)
  })
})

describe('lookOf', () => {
  test('a guess if borrowed or missing, converted if a sure rate made it, plain for the rest', () => {
    expect(lookOf('exact')).toBe('plain')
    expect(lookOf('cost')).toBe('converted')
    expect(lookOf('mine')).toBe('converted')
    expect(lookOf('estimate')).toBe('converted')
    expect(lookOf('borrowed')).toBe('guessed')
    expect(lookOf('missing')).toBe('guessed')
    expect(lookOf(null)).toBe('plain')
  })
})

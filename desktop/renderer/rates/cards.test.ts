import { describe, expect, test } from 'vitest'
import { copy } from '../../copy'
import type { Guess } from '../../shared/commands'
import {
  type CardMark,
  cardsOf,
  cardWords,
  type Fixed,
  guessLabel,
  headWords,
  leadWords,
  nextToFix,
  type RateCard,
  usedLabel,
} from './cards'
import { guessKey } from './guesses'
import type { LineOutcome } from './outcomes'

describe('usedLabel', () => {
  test('a sure line says what one of it is in home, on its day', () => {
    const line = { date: '2026-11-05', currency: 'JPY', rate: '0.0091', mark: 'cost' as const }
    expect(usedLabel(line, 'CAD', '2026-11-25')).toBe('Rate of 1 JPY in CAD, on Thu 5 Nov:')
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

describe('nextToFix', () => {
  const card = (key: string, mark: CardMark): RateCard => ({
    key,
    date: '2026-10-25',
    currency: 'JPY',
    mark,
    rate: null,
  })

  test('the first card below the key that still needs work', () => {
    const cards = [card('A', 'mine'), card('B', 'missing'), card('C', 'missing')]

    expect(nextToFix(cards, 'A')).toBe('B')
  })

  test('looks below the key before wrapping to the top', () => {
    const cards = [card('A', 'missing'), card('B', 'mine'), card('C', 'missing')]

    expect(nextToFix(cards, 'B')).toBe('C')
  })

  test('wraps to the top when no card below needs work', () => {
    const cards = [card('A', 'missing'), card('B', 'mine')]

    expect(nextToFix(cards, 'B')).toBe('A')
  })

  test('a borrowed card still needs work', () => {
    const cards = [card('A', 'mine'), card('B', 'borrowed')]

    expect(nextToFix(cards, 'A')).toBe('B')
  })

  test('skips sure cards to find none', () => {
    const cards = [card('A', 'mine'), card('B', 'cost'), card('C', 'estimate')]

    expect(nextToFix(cards, 'A')).toBeNull()
  })

  test('null when the key’s own card still needs work', () => {
    const cards = [card('A', 'missing'), card('B', 'missing')]

    expect(nextToFix(cards, 'A')).toBeNull()
  })

  test('null when the key’s card is absent', () => {
    const cards = [card('A', 'mine'), card('B', 'missing')]

    expect(nextToFix(cards, 'Z')).toBeNull()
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
      { icon: 'question-mark', says: 'No rate' },
      { icon: 'arrows-left-right', says: 'Borrowed' },
      { icon: 'receipt', says: "Your EUR's average rate" },
      { icon: 'pencil', says: 'You typed it' },
      { icon: 'world', says: 'Fetched' },
    ])
  })
})

describe("headWords: a guessed card's page, its head", () => {
  const borrowed: Guess = {
    date: '2026-10-23',
    currency: 'EUR',
    from: { date: '2026-10-22', rate: '1.5012' },
  }
  const missing: Guess = { date: '2026-10-25', currency: 'NTD', from: null }

  test('a borrowed card says its day has no rate', () => {
    expect(headWords(borrowed, 'borrowed', 'CAD', '2026-11-25')).toEqual({
      title: 'Borrowed rate',
      why: 'Ledger has no EUR → CAD rate for Fri 23 Oct.',
    })
  })

  test('a missing card says the ledger has no rates for its currency', () => {
    expect(headWords(missing, 'missing', 'CAD', '2026-11-25')).toEqual({
      title: 'Missing rate',
      why: 'Ledger has no rates for NTD → CAD.',
    })
  })

  test('a card fixed here takes its new kind, and says what its day lacked', () => {
    expect(headWords(borrowed, 'mine', 'CAD', '2026-11-25')).toEqual({
      title: 'Your own rate',
      why: 'Ledger had no EUR → CAD rate for Fri 23 Oct.',
    })
    expect(headWords(missing, 'estimate', 'CAD', '2026-11-25').title).toBe('Fetched rate')
  })
})

describe("leadWords: a line's sentence on its page", () => {
  test('a borrowed line says whose rate it uses, its chip the rate', () => {
    const guess: Guess = {
      date: '2026-10-23',
      currency: 'EUR',
      from: { date: '2026-10-22', rate: '1.5012' },
    }
    expect(leadWords(guess, 'borrowed', '2026-11-25')).toEqual({
      before: "Using Thu 22 Oct's rate:",
      after: '',
      chip: '1.5012',
      name: '1.5012, enter your own rate',
      hint: '1.5012',
    })
  })

  test('a missing line asks for a rate, or a fetch, its chip a question', () => {
    expect(
      leadWords({ date: '2026-10-25', currency: 'NTD', from: null }, 'missing', '2026-11-25'),
    ).toEqual({
      before: 'Enter a rate',
      after: ', or fetch one.',
      chip: '?',
      name: 'Enter a rate',
    })
  })

  test('a line fixed here says whose rate its day now has, and nothing after', () => {
    const guess: Guess = { date: '2026-10-23', currency: 'EUR', from: null }
    expect(leadWords(guess, 'mine', '2026-11-25')).toMatchObject({
      before: 'Your rate for Fri 23 Oct:',
      after: '',
    })
    expect(leadWords(guess, 'estimate', '2026-11-25').before).toBe('Rate for Fri 23 Oct:')
  })
})

describe('guessLabel', () => {
  test('a borrowed line says what its field takes, on its day', () => {
    const guess = {
      date: '2026-11-05',
      currency: 'GBP',
      from: { date: '2026-11-02', rate: '1.71' },
    }

    expect(guessLabel(guess, 'CAD', '2026-11-25')).toBe('Rate of 1 GBP in CAD, on Thu 5 Nov:')
  })

  test('a missing currency names the day its rate is written for', () => {
    const guess = { date: '2026-11-05', currency: 'JPY', from: null }

    expect(guessLabel(guess, 'CAD', '2026-11-25')).toBe('Rate of 1 JPY in CAD, on Thu 5 Nov:')
  })

  test('a day of another year says its year', () => {
    const guess = {
      date: '2025-12-29',
      currency: 'JPY',
      from: { date: '2025-12-26', rate: '0.0091' },
    }

    expect(guessLabel(guess, 'CAD', '2026-01-02')).toBe('Rate of 1 JPY in CAD, on Mon 29 Dec 2025:')
  })

  test('money I didn’t buy says the day it came', () => {
    const guess = { date: '2025-12-09', currency: 'JPY', from: null, came: true as const }

    expect(guessLabel(guess, 'CAD', '2026-12-08')).toBe(
      'Rate of 1 JPY in CAD, on Tue 9 Dec 2025, the day this JPY came:',
    )
  })
})

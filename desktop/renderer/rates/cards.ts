// The popover's cards: how each rate stands, and the words its card and its page say.

import { copy } from '../../copy'
import type { Guess } from '../../shared/commands'
import { day } from '../format'

import { guessKey, type UsedLine } from './guesses'
import { isFill, type LineOutcome, type LinesNow } from './outcomes'

/** How a card's rate stands: none, borrowed, or one of the sure marks. */
export type CardMark = 'missing' | 'borrowed' | UsedLine['mark']

/** One card of the popover: a day and currency, its mark, and its rate, null when missing. */
export type RateCard = {
  key: string
  date: string
  currency: string
  mark: CardMark
  rate: string | null
}

/** What a card was last fixed as here: its mark and its rate. */
export type Fixed = Pick<RateCard, 'mark' | 'rate'>

/** Whether a card's rate is still to fix: missing, or borrowed from another day. */
export const isUncertain = (card: Pick<RateCard, 'mark'>): boolean =>
  card.mark === 'missing' || card.mark === 'borrowed'

/** A sure rate's card: its mark and rate, as the figure used it. */
export const usedCard = (line: UsedLine): RateCard => ({ ...line, key: guessKey(line) })

/** What a line's outcome fixes its card as: mine at the rate typed, a fill's own, else null. */
export function fixedAs(one: LineOutcome | undefined, typed: string | undefined): Fixed | null {
  if (one === 'saved') return { mark: 'mine', rate: typed ?? null }
  return isFill(one) ? { mark: one.mark, rate: one.rate } : null
}

/** The popover's cards: each guessed line as fixed here, then each sure rate, in order. */
export function cardsOf(
  lines: readonly Guess[],
  used: readonly UsedLine[],
  now: Pick<LinesNow, 'outcomes' | 'rates'> & { fixed: Readonly<Record<string, Fixed>> },
  guessed: ReadonlySet<string>,
): RateCard[] {
  const lineCards = lines.map((line): RateCard => {
    const key = guessKey(line)
    const at = { key, date: line.date, currency: line.currency }
    const fixed =
      fixedAs(now.outcomes[key], now.rates[key]) ??
      (guessed.has(key) ? null : (now.fixed[key] ?? null))
    if (fixed !== null) return { ...at, ...fixed }
    if (line.from === null) return { ...at, mark: 'missing', rate: null }
    return { ...at, mark: 'borrowed', rate: line.from.rate }
  })
  return [...lineCards, ...used.map(usedCard)]
}

/** Where a sure rate came from, as the popovers word it. */
const whereFrom = (mark: UsedLine['mark'], currency: string): string =>
  mark === 'cost' ? copy.reports.used.cost(currency) : copy.reports.used[mark]

/** A sure rate's line as the popover words it: what one of it is in home, and its source. */
export function usedWords(
  line: UsedLine,
  home: string,
  today: string,
): { label: string; from: string } {
  const label = copy.reports.guesses.rate(line.currency, home, day(line.date, today))
  const from = whereFrom(line.mark, line.currency)
  return { label, from }
}

/** A card's icon, by its mark: one of `renderer/icons/`. */
const MARK_ICON: Record<CardMark, string> = {
  missing: 'question-mark',
  borrowed: 'arrows-left-right',
  mine: 'pencil',
  estimate: 'world',
  cost: 'receipt',
}

/** A card's icon, and what it says to a screen reader: missing, borrowed, or its source. */
export function cardWords(card: RateCard): { icon: string; says: string } {
  const icon = MARK_ICON[card.mark]
  const says =
    card.mark === 'missing'
      ? copy.reports.cards.missing
      : card.mark === 'borrowed'
        ? copy.reports.cards.borrowed
        : whereFrom(card.mark, card.currency)
  return { icon, says }
}

/** A line's sentence on its page, around its caution chip: what the chip shows, its name, and
 *  what its input holds until a rate is typed. */
export type LeadWords = { before: string; after: string; chip: string; name: string; hint?: string }

/** A line's sentence: a borrowed one's says whose rate it uses; a missing one's, what to do. */
export function leadWords(guess: Guess, today: string): LeadWords {
  const { using, fix, enter } = copy.reports.guesses.page
  if (guess.from === null) return { ...enter }
  const { rate, date } = guess.from
  return { before: using(day(date, today)), after: '', chip: rate, name: fix(rate), hint: rate }
}

/** A guessed line's label, and what its field holds until a rate is typed. */
export function guessWords(
  guess: Guess,
  home: string,
  today: string,
): { label: string; hint: string } {
  const { date, currency, from, came } = guess
  const { rate, borrowed, missing } = copy.reports.guesses
  const words = came === true ? copy.reports.guesses.came : rate
  const label = words(currency, home, day(date, today))
  if (from === null) return { label, hint: missing(currency, home) }
  return { label, hint: borrowed(from.rate, day(from.date, today)) }
}

/** A borrowed card's page: that its day has no rate, and whose rate the figure uses; null else. */
export function pageWords(
  guess: Guess,
  home: string,
  today: string,
): { noRate: string; using: string } | null {
  if (guess.from === null) return null
  const { noRate, using } = copy.reports.guesses.page
  return {
    noRate: noRate(guess.currency, home, day(guess.date, today)),
    using: using(day(guess.from.date, today)),
  }
}

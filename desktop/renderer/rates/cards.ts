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

/** The next card still to fix after `key`'s, wrapping; null when `key`'s own still needs work. */
export function nextToFix(cards: readonly RateCard[], key: string): string | null {
  const at = cards.findIndex((card) => card.key === key)
  const own = cards[at]
  if (own === undefined || isUncertain(own)) return null
  const after = [...cards.slice(at + 1), ...cards.slice(0, at)]
  return after.find(isUncertain)?.key ?? null
}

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
  guessed: Pick<ReadonlySet<string>, 'has'>,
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

/** A sure rate's line as its page words it: what one of it is in home, on its day. */
export const usedLabel = (line: UsedLine, home: string, today: string): string =>
  copy.reports.guesses.rate(line.currency, home, day(line.date, today))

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

/** A line's sentence, by its card's mark: a borrowed one says whose rate it uses, a missing one
 *  what to do, and a fixed one whose rate its day now has. */
export function leadWords(guess: Guess, mark: CardMark, today: string): LeadWords {
  const { using, fix, enter, yours, rateFor } = copy.reports.guesses.page
  if (mark === 'missing') return { ...enter }
  const on = day(guess.date, today)
  const own = mark === 'mine' ? yours(on) : rateFor(on)
  if (guess.from === null) return { ...enter, before: own, after: '' }
  const { rate, date } = guess.from
  const before = mark === 'borrowed' ? using(day(date, today)) : own
  return { before, after: '', chip: rate, name: fix(rate), hint: rate }
}

/** A guessed line's label: its input's name, what its field takes. */
export function guessLabel(guess: Guess, home: string, today: string): string {
  const { date, currency, came } = guess
  const words = came === true ? copy.reports.guesses.came : copy.reports.guesses.rate
  return words(currency, home, day(date, today))
}

/** A guessed card's page, its head: what kind of rate the card is now, and why it asked. */
export function headWords(
  guess: Guess,
  mark: CardMark,
  home: string,
  today: string,
): { title: string; why: string } {
  const { missing, page } = copy.reports.guesses
  const on = day(guess.date, today)
  if (mark === 'missing') return { title: page.title.missing, why: missing(guess.currency, home) }
  const why = mark === 'borrowed' ? page.noRate : page.had
  return { title: page.title[mark], why: why(guess.currency, home, on) }
}

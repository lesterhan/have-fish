// What a fetch or Use nearest fills a guessed line with, and the days a fetch asks and missed.

import { copy } from '../../copy'
import type { Fetched, Guess, InputOf, Missed } from '../../shared/commands'
import { day } from '../format'
import { type AskedDay, guessKey } from './guesses'
import type { Fills } from './outcomes'

/** The note under a fetched line: Fetched ✓, or the day its rate is of; Use it's says saved. */
function fetchedNote(one: Fetched, how: 'fetch' | 'use', today: string): string {
  const words = copy.reports.guesses
  const of = day(one.published, today)
  if (how === 'use') return words.savedFrom(of)
  return one.published === one.date ? words.fetched : words.fetchedOf(of)
}

/** The lines a fetch or Use it filled, by key: each rate as it came, and its note. */
export function fetchedFills(
  rates: readonly Fetched[],
  how: 'fetch' | 'use',
  today: string,
): Fills {
  return Object.fromEntries(
    rates.map((one) => [
      guessKey(one),
      { rate: one.rate, note: fetchedNote(one, how, today), mark: 'estimate' },
    ]),
  )
}

/** The borrowed lines Use nearest filled, by key: each at the rate it used, saved from its day. */
export function nearestFills(lines: readonly Guess[], today: string): Fills {
  const { savedFrom } = copy.reports.guesses
  return Object.fromEntries(
    lines.flatMap((line) =>
      line.from === null
        ? []
        : [
            [
              guessKey(line),
              { rate: line.from.rate, note: savedFrom(day(line.from.date, today)), mark: 'mine' },
            ],
          ],
    ),
  )
}

/** The missed day of one line, from what a fetch left: none before one has answered. */
export function missedOn(line: Guess, left: readonly Missed[] | null): Missed[] {
  const key = guessKey(line)
  return (left ?? []).filter((one) => guessKey(one) === key)
}

/** What a fetch asks: the shown lines' days, less each line saved here. */
export function fetchDays(
  days: readonly AskedDay[],
  saved: ReadonlySet<string>,
  shown: readonly Guess[],
): AskedDay[] {
  const keys = new Set(shown.map(guessKey))
  return days.filter((one) => keys.has(guessKey(one)) && !saved.has(guessKey(one)))
}

/** What a fetch of `offered` leaves: the missed days it didn't ask, then what its answer missed. */
export function leftAfterOffer(
  left: readonly Missed[],
  offered: readonly AskedDay[],
  missed: readonly Missed[],
): Missed[] {
  const done = new Set(offered.map(guessKey))
  return [...left.filter((one) => !done.has(guessKey(one))), ...missed]
}

/**
 * Whether the missed days' words are an offer to act on rather than a refusal: no code, an offer.
 */
export const offering = (missed: readonly Missed[]): boolean =>
  missed.every((one) => one.why === 'none') && missed.some((one) => one.offer !== null)

/** The missed days with an older rate, each once: what a line's Use it fetches. */
export const offerOf = (missed: readonly Missed[]): AskedDay[] =>
  missed.flatMap((one) => (one.offer === null ? [] : [{ date: one.date, currency: one.currency }]))

/** The rates the popover's borrowed lines used, as rate.writeAll takes them, in order. */
export function nearestOf(lines: readonly Guess[]): InputOf<'rate.writeAll'>['rates'] {
  return lines.flatMap((line) =>
    line.from === null ? [] : [{ date: line.date, currency: line.currency, rate: line.from.rate }],
  )
}

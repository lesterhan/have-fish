// A guessed line's save: what it sends, what it came to, and what an undo or redo leaves of it.

import { copy } from '../../copy'
import type { Guess, InputOf } from '../../shared/commands'
import { guessKey } from './guesses'

/** A line a call filled: the rate it wrote, its note under the field, and its card's mark. */
export type Fill = { rate: string; note: string; mark: 'mine' | 'estimate' }

/** The lines a call filled, by key. */
export type Fills = Readonly<Record<string, Fill>>

/** What a line's save came to: on its way, saved, refused and why, or filled by a call. */
export type LineOutcome = 'sending' | 'saved' | { refused: string } | Fill

/** Whether an outcome is a call's fill. */
export const isFill = (one: LineOutcome | undefined): one is Fill =>
  typeof one === 'object' && 'rate' in one

/** A line's refusal, if it was refused; null while it waits, once saved or filled, or untried. */
export const refusalOf = (one: LineOutcome | undefined): string | null =>
  typeof one === 'object' && 'refused' in one ? one.refused : null

/** The keys of the lines saved here, typed or filled, from each line's outcome. */
export const savedKeysOf = (outcomes: Readonly<Record<string, LineOutcome>>): Set<string> =>
  new Set(Object.keys(outcomes).filter((key) => outcomes[key] === 'saved' || isFill(outcomes[key])))

/** The note under a saved line: Saved ✓, or how a call filled it; null for any other line. */
export function noteOf(one: LineOutcome | undefined): string | null {
  if (one === 'saved') return copy.reports.guesses.saved
  return isFill(one) ? one.note : null
}

/** The rate a call filled a line with, or null where none did. */
export const filledRate = (one: LineOutcome | undefined): string | null =>
  isFill(one) ? one.rate : null

/** lineSaves' state, as `followGuessed` reads it: what each line came to, and what to give back. */
export type LinesNow = {
  outcomes: Readonly<Record<string, LineOutcome>>
  kept: Readonly<Record<string, Fill>>
  rates: Readonly<Record<string, string>>
}

/** The lines after an undo or redo, and the keys an undo took back, in outcomes' order. */
export type Followed = {
  outcomes: Record<string, LineOutcome>
  kept: Record<string, Fill>
  reset: string[]
}

/**
 * A line saved or filled here that the week guesses again is undone, and kept as it showed; a
 * kept line the week guesses no longer is redone; one typed again is not. A line on its way or
 * refused stays.
 */
export function followGuessed(now: LinesNow, guessed: ReadonlySet<string>): Followed {
  const outcomes: Record<string, LineOutcome> = {}
  const kept: Record<string, Fill> = {}
  const reset: string[] = []
  for (const [key, one] of Object.entries(now.outcomes)) {
    if (!guessed.has(key) || one === 'sending' || refusalOf(one) !== null) {
      outcomes[key] = one
      continue
    }
    reset.push(key)
    kept[key] = isFill(one)
      ? one
      : { rate: now.rates[key] ?? '', note: copy.reports.guesses.saved, mark: 'mine' }
  }
  for (const [key, one] of Object.entries(now.kept)) {
    if (outcomes[key] !== undefined || kept[key] !== undefined) continue
    if (guessed.has(key)) kept[key] = one
    else outcomes[key] = one
  }
  return { outcomes, kept, reset }
}

/** The lines not saved here: what a fetch or Use nearest may still fill. */
export const unsavedLines = (lines: readonly Guess[], saved: ReadonlySet<string>): Guess[] =>
  lines.filter((line) => !saved.has(guessKey(line)))

/** Whether every shown line is saved, so the foot is Done. */
export const allSaved = (shown: readonly Guess[], saved: ReadonlySet<string>): boolean =>
  shown.length > 0 && shown.every((line) => saved.has(guessKey(line)))

/** A line's rate as I typed it, as rate.write takes it. */
export function rateOf(line: Guess, rate: string): InputOf<'rate.write'> {
  return { date: line.date, currency: line.currency, rate }
}

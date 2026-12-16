// The one view the guessed rates popover shows: its cards, a card's page, or Fetch's ask over
// either, and the moves between them. FixRates holds one and draws it.

import type { Guess } from '../../shared/commands'
import { guessKey } from './guesses'

/**
 * The cards; a card's page, by its key, its field opened by its caution chip or not yet; or
 * Fetch's ask, over the view it goes back to.
 */
export type View =
  | { at: 'cards' }
  | { at: 'page'; key: string; fixing?: true }
  | { at: 'ask'; from: View }

/** The cards: where the popover opens, and where ← All rates goes. */
export function toCards(): View {
  return { at: 'cards' }
}

/** The page of the card `key`. */
export function toPage(key: string): View {
  return { at: 'page', key }
}

/** The caution chip pressed: the page's field shows. Anywhere else, the view as it is. */
export function toFixing(view: View): View {
  return view.at === 'page' ? { ...view, fixing: true } : view
}

/** The key of the page whose field its chip opened; null on a page not yet, the cards, an ask. */
export function fixingOf(view: View): string | null {
  return view.at === 'page' && view.fixing === true ? view.key : null
}

/** Fetch's ask over `view`, which Allow and Nevermind go back to; asked again, the same ask. */
export function toAsk(view: View): View {
  return view.at === 'ask' ? view : { at: 'ask', from: view }
}

/** Allow or Nevermind: the view the ask was opened over; any other view stays as it is. */
export function fromAsk(view: View): View {
  return view.at === 'ask' ? view.from : view
}

/** A refusal on the line `key`: its page, so its words show, under the ask while one is up. */
export function toRefused(view: View, key: string): View {
  return view.at === 'ask' ? { at: 'ask', from: toPage(key) } : toPage(key)
}

/** The key of the page the view stands on, under an ask too; null on the cards. */
export function pageOf(view: View): string | null {
  if (view.at === 'ask') return pageOf(view.from)
  return view.at === 'page' ? view.key : null
}

/** The key of the line GuessLines shows: a page's; null on the cards and on the ask. */
export function showingOf(view: View): string | null {
  return view.at === 'page' ? view.key : null
}

/** The lines the foot acts on: every line, its page's own, or none on a sure rate's page. */
export function linesOn(view: View, lines: Guess[]): Guess[] {
  const key = pageOf(view)
  return key === null ? lines : lines.filter((line) => guessKey(line) === key)
}

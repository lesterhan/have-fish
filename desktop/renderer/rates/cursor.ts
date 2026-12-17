// A card's page and field, found by its key: what a field holds, the cursor, and the ask's way
// back.

import { tick } from 'svelte'
import type { Guess } from '../../shared/commands'
import { movedTo, uniformOf } from '../parts/listbox'
import { guessKey } from './guesses'
import { type LineOutcome, unsavedLines } from './outcomes'

/** What a line's field holds, as typed; '' when it holds nothing or isn't drawn. */
export function typedIn(key: string): string {
  const input = document.getElementById(`guess-${key}`)
  return input instanceof HTMLInputElement ? input.value : ''
}

/**
 * The cursor in the field of `key`'s page; on its caution chip while the field waits for it; or
 * on its ← All rates when it has neither.
 */
function focusPage(dialog: HTMLElement | undefined, key: string): void {
  const field = document.getElementById(`guess-${key}`)
  if (field !== null) field.focus()
  else
    (
      dialog?.querySelector<HTMLElement>('li:not([hidden]) [data-fix] button') ??
      dialog?.querySelector<HTMLElement>('[data-back]')
    )?.focus()
}

/** The cursor on the card of `key`, or on the first card in `dialog` when `key` is null. */
function focusCard(dialog: HTMLElement | undefined, key: string | null): void {
  const at = key === null ? '[data-card] button' : `[data-card="${key}"] button`
  const focus = dialog?.querySelector<HTMLElement>(at) ?? dialog
  focus?.focus()
}

/** The arrows on the cards: the cursor to the next or previous stop; an end stays. */
export function walkCards(event: KeyboardEvent): void {
  if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
  const at = event.currentTarget
  if (!(at instanceof HTMLElement)) return
  const dialog = at.closest('[role="dialog"]')
  if (!(dialog instanceof HTMLElement)) return
  const stops = [
    ...dialog.querySelectorAll<HTMLElement>('[data-card] button, [data-section] summary'),
  ].filter((stop) => !stop.matches('details:not([open]) [data-card] button'))
  const to = movedTo(uniformOf(stops.length, 1), stops.indexOf(at), event.key, 0)
  event.preventDefault()
  if (to !== undefined) stops[to]?.focus()
}

/** Back from a page: a rate typed there and not saved is dropped first, then `back` moves on. */
export function leavePage(
  page: string | null,
  outcomes: Readonly<Record<string, LineOutcome>>,
  back: (key: string) => void,
): boolean {
  if (page === null) return false
  if (outcomes[page] === undefined) {
    const input = document.getElementById(`guess-${page}`)
    if (input instanceof HTMLInputElement) input.value = ''
  }
  back(page)
  return true
}

/** The cursor on the page's Next →, or on its ← All rates when there is no card to fix next. */
export function focusOnward(from: Element | null | undefined): void {
  const dialog = from?.closest('[role="dialog"]')
  const to =
    dialog?.querySelector<HTMLElement>('[data-next]') ??
    dialog?.querySelector<HTMLElement>('[data-back]')
  to?.focus()
}

/**
 * The cursor on the open page's field or ← All rates, or with onward its Next → once fixed; on the
 * cards, the first asking, or the first.
 */
export function focusAsking(
  dialog: HTMLElement | undefined,
  page: string | null,
  lines: readonly Guess[],
  saved: ReadonlySet<string>,
  onward = false,
): void {
  if (page !== null) {
    if (onward && saved.has(page)) focusOnward(dialog)
    else focusPage(dialog, page)
    return
  }
  const [first] = unsavedLines(lines, saved)
  focusCard(dialog, first === undefined ? null : guessKey(first))
}

/** The page of `page` set, its field or ← All rates taking the cursor; with none, `key`'s card. */
export async function showPage(
  dialog: HTMLElement | undefined,
  page: string | null,
  key: string,
  set: (page: string | null) => void,
): Promise<void> {
  set(page)
  await tick()
  if (page === null) focusCard(dialog, key)
  else focusPage(dialog, page)
}

/** Back from the ask: the cursor on the Fetch that opened it. */
export async function backToFetch(dialog: HTMLElement | undefined): Promise<void> {
  await tick()
  dialog?.querySelector<HTMLElement>('[data-asks]')?.focus()
}

/**
 * Allowed: the cursor on the dialog, so Escape reaches it while the fetch waits, then the fetch.
 */
export async function afterAllow(
  dialog: HTMLElement | undefined,
  fetch: () => Promise<void>,
): Promise<void> {
  await tick()
  dialog?.focus()
  await fetch()
}

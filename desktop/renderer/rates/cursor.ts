// A card's page and field, found by its key: what a field holds, the cursor, and the ask's way
// back.

import { tick } from 'svelte'
import type { Guess } from '../../shared/commands'
import { guessKey } from './guesses'
import { unsavedLines } from './outcomes'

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
  dialog?.querySelector<HTMLElement>(at)?.focus()
}

/** The cursor on the open page's field or ← All rates; on the cards, the first asking, or the first. */
export function focusAsking(
  dialog: HTMLElement | undefined,
  page: string | null,
  lines: readonly Guess[],
  saved: ReadonlySet<string>,
): void {
  if (page !== null) {
    focusPage(dialog, page)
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

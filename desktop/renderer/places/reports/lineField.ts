// A guessed line's field and card, found by its key: what the field holds, and the cursor.

import { tick } from 'svelte'
import type { Guess } from '../../../shared/commands'
import { guessKey, unsavedLines } from './report'

/** What a line's field holds, as typed; '' when it holds nothing or isn't drawn. */
export function typedIn(key: string): string {
  const input = document.getElementById(`guess-${key}`)
  return input instanceof HTMLInputElement ? input.value : ''
}

/** The cursor on a line's field, or on Done in `dialog` when `key` is null. */
export function focusLine(dialog: HTMLElement | undefined, key: string | null): void {
  const at =
    key === null
      ? dialog?.querySelector<HTMLElement>('[data-done]')
      : document.getElementById(`guess-${key}`)
  at?.focus()
}

/** The cursor on the card of `key`, or on Done in `dialog` when `key` is null. */
export function focusCard(dialog: HTMLElement | undefined, key: string | null): void {
  const at = key === null ? '[data-done]' : `[data-card="${key}"] button`
  dialog?.querySelector<HTMLElement>(at)?.focus()
}

/** The cursor on the open page's field; on the cards, the first card asking, or Done. */
export function focusAsking(
  dialog: HTMLElement | undefined,
  page: Guess | null,
  lines: readonly Guess[],
  saved: ReadonlySet<string>,
): void {
  if (page !== null) {
    focusLine(dialog, guessKey(page))
    return
  }
  const [first] = unsavedLines(lines, saved)
  focusCard(dialog, first === undefined ? null : guessKey(first))
}

/** The page set, then the cursor in its field, or on the card of `key`, or on Done for none. */
export async function showPage(
  dialog: HTMLElement | undefined,
  page: Guess | null,
  key: string | null,
  set: (page: Guess | null) => void,
): Promise<void> {
  set(page)
  await tick()
  if (page === null) focusCard(dialog, key)
  else focusLine(dialog, guessKey(page))
}

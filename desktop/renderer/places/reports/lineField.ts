// A guessed line's field, found by its key: what it holds, and the cursor on it.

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

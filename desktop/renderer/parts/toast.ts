// A toast at the window's foot, shown from anywhere: each onToast listener hears its words or ask.

export const TOAST_MS = 4000

/** An ask's two answers: Yes runs onyes, and either one puts the toast away. */
export type Answers = { yes: string; no: string; onyes: () => void }

/** A toast that waits for its answer: no ✕, and no time to go by itself. */
export type Ask = Answers & { words: string }

const listeners = new Set<(shown: string | Ask) => void>()

/** Shows words, or an ask, in the toast region: each listener hears it. */
export function showToast(shown: string | Ask): void {
  for (const listener of listeners) listener(shown)
}

/** Hears each toast, words or an ask, until the caller stops it: returns what stops hearing. */
export function onToast(listener: (shown: string | Ask) => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

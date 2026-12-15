// A toast at the window's foot, shown from anywhere: each onToast listener hears its words.

export const TOAST_MS = 4000

const listeners = new Set<(words: string) => void>()

/** Shows words in the toast region: each listener hears them. */
export function showToast(words: string): void {
  for (const listener of listeners) listener(words)
}

/** Hears each toast's words until the caller stops it: returns what stops hearing. */
export function onToast(listener: (words: string) => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

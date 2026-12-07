// A guessed rates popover's line saves, and the one queue every call of it waits in.

import type { Guess, Wire } from '../../../shared/commands'
import { wordsFor } from '../../ledger/refusals'
import { type Fills, guessKey, type LineOutcome, refusalOf } from './report'

/** Each line's save, and a queue every call waits in, so none is dropped. */
export function lineSaves(write: (line: Guess, rate: string) => Promise<Wire<{ id: string }>>) {
  let outcomes = $state<Record<string, LineOutcome>>({})
  let filledKeys = $state<ReadonlySet<string>>(new Set())
  let queue: Promise<void> = Promise.resolve()
  let cancelled = false

  /** Runs job after every call before it, so none is dropped while another waits. */
  const queued = (job: () => Promise<void>): Promise<void> => {
    queue = queue.then(job)
    return queue
  }

  return {
    /** What each line's save came to, by key: read here, never set here. */
    get outcomes(): Record<string, LineOutcome> {
      return outcomes
    },
    /** The keys of every line a call filled here, kept once typed over: its line stays split. */
    get filledKeys(): ReadonlySet<string> {
      return filledKeys
    },
    queued,
    /** A line's rate saved, unless it is empty or already has an outcome: true once saved. */
    async save(line: Guess, rate: string): Promise<boolean> {
      const key = guessKey(line)
      if (cancelled || rate.trim() === '' || outcomes[key] !== undefined) return false
      outcomes = { ...outcomes, [key]: 'sending' }
      let saved = false
      await queued(async () => {
        const answered = await write(line, rate)
        if (!answered.ok) {
          outcomes = { ...outcomes, [key]: { refused: wordsFor(answered) } }
          return
        }
        outcomes = { ...outcomes, [key]: 'saved' }
        saved = true
      })
      return saved
    },
    /** A line typed in again: its saved or filled note, or its refusal, goes while it changes. */
    edit(key: string): void {
      const now = outcomes[key]
      if (now === undefined || now === 'sending') return
      outcomes = Object.fromEntries(Object.entries(outcomes).filter(([at]) => at !== key))
    },
    /** A call's refusal, said under the line it was about. */
    refuse(key: string, words: string): void {
      outcomes = { ...outcomes, [key]: { refused: words } }
    },
    /** A call came through: every refusal it settles goes. */
    clearRefusals(): void {
      outcomes = Object.fromEntries(
        Object.entries(outcomes).filter(([, one]) => refusalOf(one) === null),
      )
    },
    /** A call's fills, each into a refused line, or one with no outcome and an empty field. */
    fill(fills: Fills, empty: (key: string) => boolean): void {
      const landing = Object.entries(fills).filter(([key]) => {
        const one = outcomes[key]
        return one === undefined ? empty(key) : refusalOf(one) !== null
      })
      outcomes = { ...outcomes, ...Object.fromEntries(landing) }
      filledKeys = new Set([...filledKeys, ...landing.map(([key]) => key)])
    },
    /** Escape closed the popover: nothing more is sent. */
    cancel(): void {
      cancelled = true
    },
  }
}

/** A popover's saves, as `lineSaves` gives them: what each line came to, and the one queue. */
export type LineSaves = ReturnType<typeof lineSaves>

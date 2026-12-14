// A guessed rates popover's line saves, the one queue every call of it waits in, and what the
// last fetch missed.

import type { Guess, Missed, Wire } from '../../../shared/commands'
import { wordsFor } from '../../ledger/refusals'
import { type Fixed, fixedAs } from '../../rates/cards'
import { guessKey } from '../../rates/guesses'
import {
  type Fill,
  type Fills,
  followGuessed,
  type LineOutcome,
  refusalOf,
} from '../../rates/outcomes'

/** Each line's save, and a queue every call waits in, so none is dropped. */
export function lineSaves(write: (line: Guess, rate: string) => Promise<Wire<{ id: string }>>) {
  let outcomes = $state<Record<string, LineOutcome>>({})
  /** What each line showed when an undo took it back, so a redo can give it again. */
  let kept = $state<Record<string, Fill>>({})
  /** The rate each line saved by typing held, for the fill a redo gives it back as. */
  let rates = $state<Record<string, string>>({})
  /** How many times an undo took each line back: a line's field empties when it rises. */
  let emptied = $state<Record<string, number>>({})
  /** What each line was fixed as before it was typed over: its card keeps it until an undo. */
  let fixed = $state<Record<string, Fixed>>({})
  /** Each day a fetch missed and no later one asked, each once, or null before one answered. */
  let left = $state<Missed[] | null>(null)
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
    /** How many times an undo took each line back, by key: a line's field empties when it rises. */
    get emptied(): Readonly<Record<string, number>> {
      return emptied
    },
    /** The rate each line saved by typing held, by key: read here, never set here. */
    get rates(): Readonly<Record<string, string>> {
      return rates
    },
    /** What each line was fixed as before it was typed over, by key: read here, never set here. */
    get fixed(): Readonly<Record<string, Fixed>> {
      return fixed
    },
    /** Each day a fetch missed and no later one asked, each once, or null before one answered. */
    get left(): Missed[] | null {
      return left
    },
    set left(missed: Missed[] | null) {
      left = missed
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
        rates = { ...rates, [key]: rate.trim() }
        saved = true
      })
      return saved
    },
    /**
     * A line typed over: its note, its refusal and what an undo kept go, so a redo leaves it.
     * What it was fixed as stays, for its card.
     */
    edit(key: string): void {
      const now = outcomes[key]
      if (now !== undefined && now !== 'sending') {
        const was = fixedAs(now, rates[key])
        if (was !== null) fixed = { ...fixed, [key]: was }
        outcomes = Object.fromEntries(Object.entries(outcomes).filter(([at]) => at !== key))
      }
      if (kept[key] !== undefined) {
        kept = Object.fromEntries(Object.entries(kept).filter(([at]) => at !== key))
      }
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
    },
    /**
     * The week's caught-up guesses: a line an undo took back goes, and one a redo gives back
     * comes again. Returns the keys it took back.
     */
    follow(guessed: ReadonlySet<string>): string[] {
      const now = followGuessed({ outcomes, kept, rates }, guessed)
      outcomes = now.outcomes
      kept = now.kept
      if (now.reset.length === 0) return now.reset
      left = null
      const counts = { ...emptied }
      for (const key of now.reset) counts[key] = (counts[key] ?? 0) + 1
      emptied = counts
      return now.reset
    },
    /** Escape closed the popover: nothing more is sent. */
    cancel(): void {
      cancelled = true
    },
  }
}

/** A popover's saves, as `lineSaves` gives them: what each line came to, and the one queue. */
export type LineSaves = ReturnType<typeof lineSaves>

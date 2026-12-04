// A guessed rates popover's line saves, and the one queue every call of it waits in.

import type { Guess, Wire } from '../../../shared/commands'
import { wordsFor } from '../../ledger/refusals'
import { guessKey, type LineOutcome } from './report'

/** Each line's save, and a queue every call waits in, so none is dropped. */
export function lineSaves(write: (line: Guess, rate: string) => Promise<Wire<{ id: string }>>) {
  let outcomes = $state<Record<string, LineOutcome>>({})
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
    queued,
    /** A line's rate saved, unless it is empty, on its way, saved or refused: true once saved. */
    async save(line: Guess, rate: string): Promise<boolean> {
      const key = guessKey(line)
      const now = outcomes[key]
      if (cancelled || rate.trim() === '' || now === 'sending' || now === 'saved') return false
      if (now !== undefined && typeof now === 'object') return false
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
    /** A line typed in again: its saved note or its refusal goes while the text changes. */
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
        Object.entries(outcomes).filter(([, one]) => typeof one !== 'object'),
      )
    },
    /** Escape closed the popover: nothing more is sent. */
    cancel(): void {
      cancelled = true
    },
  }
}

/** A popover's saves, as `lineSaves` gives them: what each line came to, and the one queue. */
export type LineSaves = ReturnType<typeof lineSaves>

// The calls a guessed rates popover sends other than its line saves: the nearest rates, a fetch,
// and Use it on a line. Each is sent through the popover's send, so it waits its turn in the queue.

import type { Bridge, Guess, Missed, Wire } from '../../../shared/commands'
import {
  fetchDays,
  fetchedFills,
  leftAfterOffer,
  nearestFills,
  nearestOf,
  offerOf,
} from '../../rates/fills'
import { type AskedDay, guessKey } from '../../rates/guesses'
import { type Fills, unsavedLines } from '../../rates/outcomes'
import type { LineSaves } from './lineSaves.svelte'

/** What the calls read from the popover, as it stands when each is sent. */
export type RatesNow = {
  /** The lines the foot's calls act on: every line on the overview, the page's own on a page. */
  shown: () => Guess[]
  saved: () => ReadonlySet<string>
  days: () => AskedDay[]
  today: () => string
  saves: LineSaves
  send: Send
}

/** Sends one call after the saves before it, and nothing at all when `call` answers null. */
export type Send = <T>(
  key: string,
  call: () => Promise<Wire<T>> | null,
  took: (value: T) => { fills: Fills; missed: Missed[] | null },
) => Promise<void>

export function rateCalls(bridge: Pick<Bridge, 'invoke'>, now: RatesNow) {
  /** The rates used here as typed rates, in one go: what the field holds isn't read. */
  async function useNearest(): Promise<void> {
    const unsaved = () => unsavedLines(now.shown(), now.saved())
    const [first] = nearestOf(unsaved())
    if (first === undefined) return
    let fills: Fills = {}
    await now.send(
      guessKey(first),
      () => {
        // Read again once the saves before it have landed: a rate typed and not entered is one.
        const rates = nearestOf(unsaved())
        if (rates.length === 0) return null
        fills = nearestFills(unsaved(), now.today())
        return bridge.invoke('rate.writeAll', { rates })
      },
      () => ({ fills, missed: null }),
    )
  }

  /** Allow this once: the rate of each day the foot acts on and not saved, fetched now. */
  async function fetchOnce(): Promise<void> {
    const [first] = unsavedLines(now.shown(), now.saved())
    if (first === undefined) return
    let asked: AskedDay[] = []
    await now.send(
      guessKey(first),
      () => {
        asked = fetchDays(now.days(), now.saved(), now.shown())
        return asked.length === 0 ? null : bridge.invoke('rate.fetch', { days: asked })
      },
      (value) => ({
        fills: fetchedFills(value.fetched, 'fetch', now.today()),
        missed: leftAfterOffer(now.saves.left ?? [], asked, value.missed),
      }),
    )
  }

  /** Use it under a line: the last rate before its day, fetched as the service published it. */
  async function useOffer(line: Guess, missed: readonly Missed[]): Promise<void> {
    const offered = offerOf(missed)
    if (offered.length === 0) return
    await now.send(
      guessKey(line),
      () => bridge.invoke('rate.fetch', { days: offered, last: true }),
      (value) => ({
        fills: fetchedFills(value.fetched, 'use', now.today()),
        missed: leftAfterOffer(now.saves.left ?? [], offered, value.missed),
      }),
    )
  }

  return { useNearest, fetchOnce, useOffer }
}

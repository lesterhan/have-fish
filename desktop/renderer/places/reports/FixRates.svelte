<script lang="ts">
  // The lines an amount guessed, each a GuessLine in its Well: Enter or leaving a field saves its
  // rate and keeps the popover open, until every line is saved and the foot is Done. The nearest
  // button writes, and Fetch (or, lookup off, its Allows) fetches, only the lines not saved, then
  // fills each line it wrote, and a line it missed keeps its reason.
  import { onDestroy, tick, untrack } from 'svelte'
  import { copy } from '../../../copy'
  import type { Guess, InputOf, Missed, Wire } from '../../../shared/commands'
  import { wordsFor } from '../../ledger/refusals'
  import FetchRates from '../../ledger/FetchRates.svelte'
  import Button from '../../parts/Button.svelte'
  import { floating } from '../../parts/floating'
  import Popover from '../../parts/Popover.svelte'
  import { dismiss } from './dismiss'
  import GuessLines from './GuessLines.svelte'
  import { lineSaves } from './lineSaves.svelte'
  import {
    allSaved,
    fetchDays,
    fetchedFills,
    type Fills,
    guessKey,
    leftAfterOffer,
    linesShown,
    nearestFills,
    nearestOf,
    offerOf,
    rateOf,
    savedKeysOf,
    unsavedLines,
  } from './report'

  type Props = {
    /** The lines the amount guessed: a borrowed day and currency once, a missing currency once. */
    lines: Guess[]
    /** Every guessed day and currency behind the amount, each once: what a fetch asks for. */
    days: InputOf<'rate.fetch'>['days']
    /** The figure clicked, which the popover hangs from. */
    anchor: HTMLElement
    /** Today, so a day of another year says its year. */
    today: string
    /** The week's caught-up guesses: a line an undo took back empties, and a redo fills it again. */
    guessed: ReadonlySet<string>
    /** Closed, written or not; `back` when the cursor goes back to the tree. */
    onclose: (back: boolean) => void
  }
  let { lines, days, anchor, today, guessed, onclose }: Props = $props()

  const saves = lineSaves((line, rate) => window.haveFish.invoke('rate.write', rateOf(line, rate)))
  let saving = $state(false)
  let fetcher = $state<FetchRates>()
  let list = $state<GuessLines>()
  // Set as it goes: a call's answer that comes back now has no popover to fill.
  let gone = false

  const savedKeys = $derived(savedKeysOf(saves.outcomes))

  /** The lines shown: each as guessed, a missing currency a line a day once a call filled one. */
  const shown = $derived(linesShown(lines, days, saves.filledKeys))

  // The week's guesses caught up: an undo takes its lines back here, and a redo gives them again.
  $effect(() => {
    const now = guessed
    untrack(() => {
      if (saves.follow(now).length > 0) void list?.followed()
    })
  })

  /** The borrowed lines' rates, as typed rates: what the button writes, in one go. */
  const nearest = $derived(nearestOf(unsavedLines(shown, savedKeys)))

  onDestroy(() => {
    gone = true
  })

  /** Sends one call after the saves before it, and nothing at all when `call` answers null. */
  async function send<T>(
    key: string,
    call: () => Promise<Wire<T>> | null,
    took: (value: T) => { fills: Fills; missed: Missed[] | null },
  ): Promise<void> {
    await saves.queued(async () => {
      const asked = call()
      if (asked === null) return
      saving = true
      const answered = await asked
      if (gone) return
      if (!answered.ok) {
        saving = false
        saves.refuse(key, wordsFor(answered))
        // Disabled while it waited, its button lost the cursor: a refusal gives it to Fetch.
        await tick()
        fetcher?.focus()
        return
      }
      const { fills, missed } = took(answered.value)
      saves.left = missed ?? saves.left
      await list?.settle(fills)
      saving = false
    })
  }

  /** Closing any way but Escape saves what each line has typed first. */
  function close(back: boolean): void {
    for (const line of shown) void saves.save(line, list?.typed(guessKey(line)) ?? '')
    onclose(back)
  }

  /** The rates used here as typed rates, in one go: what the field holds isn't read. */
  async function useNearest(): Promise<void> {
    const [first] = nearest
    if (first === undefined) return
    let fills: Fills = {}
    await send(
      guessKey(first),
      () => {
        if (nearest.length === 0) return null
        fills = nearestFills(unsavedLines(shown, savedKeys), today)
        return window.haveFish.invoke('rate.writeAll', { rates: nearest })
      },
      () => ({ fills, missed: null }),
    )
  }

  /** Allow this once: the published rate for every guessed day behind the amount, fetched now. */
  async function fetchOnce(): Promise<void> {
    const [first] = unsavedLines(shown, savedKeys)
    if (first === undefined) return
    await send(
      guessKey(first),
      () => {
        const ask = { days: fetchDays(saves.left, days, shown, savedKeys) }
        return ask.days.length === 0 ? null : window.haveFish.invoke('rate.fetch', ask)
      },
      (value) => ({ fills: fetchedFills(value.fetched, 'fetch', today), missed: value.missed }),
    )
  }

  /** Use it under a line: the last rate before its days, fetched as the service published it. */
  async function useOffer(line: Guess, missed: readonly Missed[]): Promise<void> {
    const offered = offerOf(missed)
    if (offered.length === 0) return
    await send(
      guessKey(line),
      () => window.haveFish.invoke('rate.fetch', { days: offered, last: true }),
      (value) => ({
        fills: fetchedFills(value.fetched, 'use', today),
        missed: leftAfterOffer(saves.left ?? [], offered, value.missed),
      }),
    )
  }
</script>

<div
  class="layer"
  role="dialog"
  aria-label={copy.reports.guesses.label}
  tabindex="-1"
  use:floating={anchor}
  use:dismiss={{ waiting: () => saving, onclose: close, oncancel: () => saves.cancel() }}
>
  <Popover>
    <div class="body">
      <GuessLines
        bind:this={list}
        {shown}
        saved={savedKeys}
        left={saves.left}
        {days}
        {today}
        {saves}
        busy={saving}
        onuse={useOffer}
      />
      <div class="foot">
        {#if allSaved(shown, savedKeys)}
          <Button onclick={() => close(true)} data-done>{copy.reports.guesses.done}</Button>
        {:else}
          <FetchRates bind:this={fetcher} busy={saving} onfetch={fetchOnce} />
          {#if nearest.length > 0}
            <Button onclick={useNearest} disabled={saving} data-nearest
              >{copy.reports.guesses.nearest}</Button
            >
          {/if}
        {/if}
      </div>
    </div>
  </Popover>
</div>

<style>
  /* Laid over what the figure sits in, as a path picker's options are; floating.ts places it. */
  .layer {
    position: absolute;
    inset-inline-start: 0;
    top: calc(100% + var(--space-1));
    z-index: 2;
    display: grid;
    grid-template-rows: minmax(0, 1fr);
    /* One width, so Fetch's words wrap rather than widen it; as tall as the window has room. */
    inline-size: min(20rem, 90vw);
    max-height: var(--room, none);
  }

  .body {
    overflow-y: auto;
    min-block-size: 0;
  }

  /* Fetch first, as it's always there, then the nearest rates beside it; what Fetch opens grows
     in a row under both, so the nearest rates never move. */
  .foot {
    display: grid;
    grid-template-columns: max-content 1fr;
    column-gap: var(--space-2);
    align-items: start;
    padding: var(--space-2);
  }

  .foot > :global([data-nearest]) {
    grid-column: 2;
    grid-row: 1;
  }

  /* The fold shares the foot's columns: its button in the first, what it opens across both. */
  .foot > :global(details) {
    grid-template-columns: subgrid;
    grid-template-rows: subgrid;
    grid-column: 1 / -1;
    grid-row: 1 / 3;
    row-gap: 0;
  }

  .foot > :global(details::details-content) {
    grid-column: 1 / -1;
  }

  .foot :global(details > .opened) {
    margin-block-start: var(--space-2);
  }
</style>

<script lang="ts">
  // The lines an amount guessed, each a GuessLine in its Well: Enter or leaving a field saves its
  // rate and keeps the popover open, until every line is saved and the foot is Done. The nearest
  // button writes, and Fetch (or, lookup off, its Allows) fetches, only the lines not saved, then
  // fills each line it wrote, and a line it missed keeps its reason. The sure rates the figure
  // used follow the guessed lines, as a plain list; the cursor stays in the lines it saves.
  import { onDestroy, tick, untrack } from 'svelte'
  import { copy } from '../../../copy'
  import type { Guess, InputOf } from '../../../shared/commands'
  import { wordsFor } from '../../ledger/refusals'
  import FetchRates from '../../ledger/FetchRates.svelte'
  import Button from '../../parts/Button.svelte'
  import { floating } from '../../parts/floating'
  import Popover from '../../parts/Popover.svelte'
  import { dismiss } from './dismiss'
  import GuessLines from './GuessLines.svelte'
  import { focusLine, typedIn } from './lineField'
  import { lineSaves } from './lineSaves.svelte'
  import { rateCalls, type Send } from './rateCalls'
  import {
    allSaved,
    type Fills,
    guessKey,
    nearestOf,
    nextAsking,
    rateOf,
    savedKeysOf,
    type UsedLine,
    unsavedLines,
  } from './report'
  import UsedList from './UsedList.svelte'

  type Props = {
    /** The lines the amount guessed: a day and currency once each. */
    lines: Guess[]
    /** The sure rates the figure used: a day and currency once, oldest first. */
    used: UsedLine[]
    /** Every guessed day and currency behind the amount, each once: what a fetch asks for. */
    days: InputOf<'rate.fetch'>['days']
    /** The figure clicked, which the popover hangs from. */
    anchor: HTMLElement
    /** Today, so a day of another year says its year. */
    today: string
    /** The week's caught-up guesses: a line an undo took back empties, a redo fills it. */
    guessed: ReadonlySet<string>
    /** Closed, written or not; `back` when the cursor goes back to the tree. */
    onclose: (back: boolean) => void
  }
  let { lines, used, days, anchor, today, guessed, onclose }: Props = $props()

  const saves = lineSaves((line, rate) => window.haveFish.invoke('rate.write', rateOf(line, rate)))
  let saving = $state(false)
  let fetcher = $state<FetchRates>()
  let layer: HTMLDivElement | undefined
  // Set as it goes: a call's answer that comes back now has no popover to fill.
  let gone = false

  const savedKeys = $derived(savedKeysOf(saves.outcomes))

  /** The lines shown: each as guessed, a day and currency once. */
  const shown = $derived(lines)

  // Track only guessed: follow writes the state it reads, and the layer lands after this runs.
  $effect(() => {
    const now = guessed
    untrack(() => {
      if (saves.follow(now).length > 0) void followed()
    })
  })

  /** The borrowed lines' rates, as typed rates: what the button writes, in one go. */
  const nearest = $derived(nearestOf(unsavedLines(shown, savedKeys)))

  /** The first line still asking, or Done when every line is saved, takes the cursor. */
  function focusFirstAsking(): void {
    const [first] = unsavedLines(shown, savedKeys)
    focusLine(layer, first === undefined ? null : guessKey(first))
  }

  /** A call came through: its fills land, its refusals go, then the first line still asking. */
  async function settle(fills: Fills): Promise<void> {
    saves.fill(fills, (key) => typedIn(key) === '')
    saves.clearRefusals()
    await tick()
    focusFirstAsking()
  }

  /** An undo took lines back: the first still asking takes the cursor, unless the dialog has it. */
  async function followed(): Promise<void> {
    await tick()
    if (layer?.contains(document.activeElement) === true) return
    focusFirstAsking()
  }

  /** A line Enter saved: once the save has landed, the next line still asking takes the cursor. */
  async function entered(key: string): Promise<void> {
    await tick()
    focusLine(layer, nextAsking(shown, savedKeys, key))
  }

  /** A Send whose refusals land where `refused` puts them, the Fetch then taking the cursor. */
  function sender(refused: (key: string, words: string) => void): Send {
    return async (key, call, took) => {
      await saves.queued(async () => {
        const asked = call()
        if (asked === null) return
        saving = true
        const answered = await asked
        if (gone) return
        if (!answered.ok) {
          saving = false
          refused(key, wordsFor(answered))
          // Disabled while it waited, its button lost the cursor: a refusal gives it to Fetch.
          await tick()
          fetcher?.focus()
          return
        }
        const { fills, missed } = took(answered.value)
        saves.left = missed ?? saves.left
        await settle(fills)
        saving = false
      })
    }
  }

  const send = sender((key, words) => saves.refuse(key, words))

  const calls = rateCalls(window.haveFish, {
    shown: () => shown,
    saved: () => savedKeys,
    days: () => days,
    today: () => today,
    saves,
    send,
  })

  onDestroy(() => {
    gone = true
  })

  /** Closing any way but Escape saves what each line has typed first. */
  function close(back: boolean): void {
    for (const line of shown) void saves.save(line, typedIn(guessKey(line)))
    onclose(back)
  }
</script>

<div
  class="layer"
  role="dialog"
  aria-label={copy.reports.guesses.label}
  tabindex="-1"
  bind:this={layer}
  use:floating={anchor}
  use:dismiss={{ waiting: () => saving, onclose: close, oncancel: () => saves.cancel() }}
>
  <Popover>
    <div class="body">
      <GuessLines
        {shown}
        saved={savedKeys}
        left={saves.left}
        {today}
        {saves}
        busy={saving}
        onentered={entered}
        onuse={calls.useOffer}
      />
      {#if used.length > 0}
        <UsedList lines={used} {today} />
      {/if}
      <div class="foot">
        {#if allSaved(shown, savedKeys)}
          <Button onclick={() => close(true)} data-done>{copy.reports.guesses.done}</Button>
        {:else}
          <FetchRates bind:this={fetcher} busy={saving} onfetch={calls.fetchOnce} />
          {#if nearest.length > 0}
            <Button onclick={calls.useNearest} disabled={saving} data-nearest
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

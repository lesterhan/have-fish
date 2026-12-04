<script lang="ts">
  // The lines an amount guessed, each a GuessLine in its Well: Enter or leaving a field saves its
  // rate and keeps the popover open, until every line is saved and the foot is Done. The nearest
  // button writes, and Fetch (or, lookup off, its Allows) fetches, only the lines not saved. A
  // fetch keeps the lines it missed, each with its reason.
  import { onDestroy, onMount, tick } from 'svelte'
  import { copy } from '../../../copy'
  import type { Guess, InputOf, Missed, Wire } from '../../../shared/commands'
  import { wordsFor } from '../../ledger/refusals'
  import FetchRates from '../../ledger/FetchRates.svelte'
  import { missedWords } from '../../ledger/fetchRates'
  import Button from '../../parts/Button.svelte'
  import { floating } from '../../parts/floating'
  import Popover from '../../parts/Popover.svelte'
  import { homeCurrency } from '../../home.svelte'
  import { dismiss } from './dismiss'
  import GuessLine from './GuessLine.svelte'
  import { lineSaves } from './lineSaves.svelte'
  import {
    allSaved,
    askingLines,
    fetchDays,
    guessKey,
    guessWords,
    leftAfterOffer,
    missedOn,
    nearestOf,
    nextAsking,
    offerOf,
    offering,
    rateOf,
    savedKeysOf,
    unsavedLines,
    type LineOutcome,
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
    /** Closed, written or not; `back` when the cursor goes back to the tree. */
    onclose: (back: boolean) => void
  }
  let { lines, days, anchor, today, onclose }: Props = $props()

  const saves = lineSaves((line, rate) => window.haveFish.invoke('rate.write', rateOf(line, rate)))
  let saving = $state(false)
  let fetcher = $state<FetchRates>()
  /** Every day a fetch missed, each once, or null before one has answered. */
  let left = $state<Missed[] | null>(null)
  let layer: HTMLElement | undefined
  // Set as it goes: a write's answer that comes back now has no popover to close.
  let gone = false

  const savedKeys = $derived(savedKeysOf(saves.outcomes))

  /** The lines shown: every one before a fetch, then those it missed and those saved here. */
  const shown = $derived(askingLines(lines, left, days, savedKeys))

  /** The borrowed lines' rates, as typed rates: what the button writes, in one go. */
  const nearest = $derived(nearestOf(unsavedLines(shown, savedKeys)))

  /** A line's refusal, if it was refused; null while it waits, is saved, or was never tried. */
  const refused = (one: LineOutcome | undefined): string | null =>
    one === undefined || typeof one === 'string' ? null : one.refused

  // The first field takes the cursor, so Enter writes without a click.
  onMount(() => {
    layer?.querySelector<HTMLInputElement>('input')?.focus()
  })
  onDestroy(() => {
    gone = true
  })

  /** Sends one call; a fetch's `rest` is what it leaves, and the popover closes at nothing. */
  async function send<T>(
    key: string,
    call: () => Promise<Wire<T>> | null,
    rest?: (value: T) => Missed[],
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
        // Disabled while it waited, Allow lost the cursor: a refusal gives it back, so Esc closes.
        if (rest !== undefined) {
          await tick()
          fetcher?.focus()
        }
        return
      }
      saves.clearRefusals()
      const kept = rest === undefined ? [] : rest(answered.value)
      if (kept.length === 0) {
        saving = false
        close(true)
        return
      }
      left = kept
      await tick()
      layer?.querySelector<HTMLInputElement>('input')?.focus()
      saving = false
    })
  }

  /** A line's rate saved, unless it is empty, already on its way or saved, or Escape closed it. */
  async function saveLine(line: Guess, rate: string): Promise<void> {
    const key = guessKey(line)
    if (!(await saves.save(line, rate)) || gone) return
    // Only while its field still has the cursor: Enter's save, not one a Tab or a click began.
    if (document.activeElement?.id !== `guess-${key}`) return
    await tick()
    const next = nextAsking(shown, savedKeys, key)
    const at =
      next === null
        ? layer?.querySelector<HTMLElement>('[data-done]')
        : document.getElementById(`guess-${next}`)
    at?.focus()
  }

  /** Closing any way but Escape saves what each line has typed first. */
  function close(back: boolean): void {
    for (const line of shown) {
      const input = document.getElementById(`guess-${guessKey(line)}`)
      void saveLine(line, input instanceof HTMLInputElement ? input.value : '')
    }
    onclose(back)
  }

  /** The rates used here as typed rates, in one go: what the field holds isn't read. */
  async function useNearest(): Promise<void> {
    const [first] = nearest
    if (first === undefined) return
    await send(guessKey(first), () => {
      if (nearest.length === 0) return null
      return window.haveFish.invoke('rate.writeAll', { rates: nearest })
    })
  }

  /** Allow this once: the published rate for every guessed day behind the amount, fetched now. */
  async function fetchOnce(): Promise<void> {
    const [first] = shown
    if (first === undefined) return
    await send(
      guessKey(first),
      () => {
        const ask = { days: fetchDays(left, days, shown, savedKeys) }
        return ask.days.length === 0 ? null : window.haveFish.invoke('rate.fetch', ask)
      },
      (v) => v.missed,
    )
  }

  /** Use it under a line: the last rate before its days, fetched as the service published it. */
  async function useOffer(line: Guess, missed: readonly Missed[]): Promise<void> {
    const offered = offerOf(missed)
    if (offered.length === 0) return
    await send(
      guessKey(line),
      () => window.haveFish.invoke('rate.fetch', { days: offered, last: true }),
      (value) => leftAfterOffer(left ?? [], offered, value.missed),
    )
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
      <ul>
        {#each shown as line (guessKey(line))}
          {@const key = guessKey(line)}
          {@const missed = missedOn(line, left, days)}
          {@const words = missed.length === 0 ? null : missedWords(missed, today)}
          {@const field = guessWords(line, homeCurrency.code, today)}
          {@const saved = savedKeys.has(key)}
          <li>
            <!-- A saved line has no reason and no Use it; an older rate is a note. -->
            <GuessLine
              {key}
              {field}
              error={saved
                ? null
                : (refused(saves.outcomes[key]) ?? (offering(missed) ? null : words))}
              offer={saved ? null : offering(missed) ? words : null}
              {saved}
              busy={saving}
              onsave={(rate) => saveLine(line, rate)}
              onedit={() => saves.edit(key)}
              onuse={saved || offerOf(missed).length === 0 ? null : () => useOffer(line, missed)}
            />
          </li>
        {/each}
      </ul>
      <div class="foot">
        {#if allSaved(shown, savedKeys)}
          <Button onclick={() => close(true)} data-done>{copy.reports.guesses.done}</Button>
        {:else}
          <FetchRates bind:this={fetcher} busy={saving} onfetch={fetchOnce} />
          {#if nearest.length > 0}
            <Button onclick={useNearest} disabled={saving} data-nearest>{copy.reports.guesses.nearest}</Button>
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

  ul {
    display: grid;
    gap: var(--space-2);
    margin: 0;
    padding: var(--space-2);
    list-style: none;
  }

  li {
    display: grid;
    gap: var(--space-1);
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

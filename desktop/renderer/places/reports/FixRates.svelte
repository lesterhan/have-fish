<script lang="ts">
  // The lines an amount guessed, each in a Well with a field for its rate: Enter writes it and
  // closes, the nearest button writes every borrowed line, and Fetch (or, lookup off, its Allows)
  // fetches every guessed day. A fetch keeps the lines it missed, each with its reason.
  import { onDestroy, onMount, tick } from 'svelte'
  import { copy } from '../../../copy'
  import type { Guess, InputOf, Missed, Wire } from '../../../shared/commands'
  import { wordsFor } from '../../ledger/refusals'
  import Button from '../../parts/Button.svelte'
  import Field from '../../parts/Field.svelte'
  import Fold from '../../parts/Fold.svelte'
  import { floating } from '../../parts/floating'
  import Popover from '../../parts/Popover.svelte'
  import Well from '../../parts/Well.svelte'
  import { homeCurrency } from '../../home.svelte'
  import {
    askingLines,
    daysToAsk,
    guessKey,
    guessWords,
    leftAfterOffer,
    missedOn,
    missedWords,
    nearestOf,
    offerOf,
    offering,
    rateOf,
  } from './report'
  import { dismiss } from './dismiss'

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

  let error = $state<{ key: string; words: string } | null>(null)
  let saving = $state(false)
  let allow = $state<Button>()
  /** Whether this computer's switch lets a fetch look rates up: off until main says it is on. */
  let lookUp = $state(false)
  /** Every day a fetch missed, each once, or null before one has answered. */
  let left = $state<Missed[] | null>(null)
  let layer: HTMLElement | undefined
  // Set as it goes: a write's answer that comes back now has no popover to close.
  let gone = false

  /** The lines still asking: every one before a fetch, then only those a fetch missed. */
  const shown = $derived(askingLines(lines, left, days))

  /** The borrowed lines' rates, as typed rates: what the button writes, in one go. */
  const nearest = $derived(nearestOf(shown))

  // The first field takes the cursor, so Enter writes without a click; then if a fetch may ask.
  onMount(() => {
    layer?.querySelector<HTMLInputElement>('input')?.focus()
    void askLookUp()
  })
  onDestroy(() => {
    gone = true
  })

  /** Asks main whether this computer looks rates up; the Fold shows until it answers. */
  async function askLookUp(): Promise<void> {
    const asked = await window.haveFish.invoke('settings.rates.get', {})
    if (gone) return
    lookUp = asked.ok && asked.value.on
  }

  /** Sends one call; a fetch's `rest` is what it leaves, and the popover closes at nothing. */
  async function send<T>(
    key: string,
    call: () => Promise<Wire<T>>,
    rest?: (value: T) => Missed[],
  ): Promise<void> {
    if (saving) return
    saving = true
    const answered = await call()
    if (gone) return
    if (!answered.ok) {
      saving = false
      error = { key, words: wordsFor(answered) }
      // Disabled while it waited, Allow lost the cursor: a refusal gives it back, so Esc closes.
      if (rest !== undefined) {
        await tick()
        allow?.focus()
      }
      return
    }
    error = null
    const kept = rest === undefined ? [] : rest(answered.value)
    if (kept.length === 0) {
      saving = false
      onclose(true)
      return
    }
    left = kept
    await tick()
    layer?.querySelector<HTMLInputElement>('input')?.focus()
    saving = false
  }

  /** Enter in a field: the rate typed there is written for that day and currency. */
  async function write(line: Guess, event: KeyboardEvent & { currentTarget: HTMLInputElement }) {
    if (event.key !== 'Enter') return
    const rate = event.currentTarget.value
    await send(guessKey(line), () => window.haveFish.invoke('rate.write', rateOf(line, rate)))
  }

  /** The rates used here as typed rates, in one go: what the field holds isn't read. */
  async function useNearest(): Promise<void> {
    const [first] = nearest
    if (first === undefined) return
    await send(guessKey(first), () => window.haveFish.invoke('rate.writeAll', { rates: nearest }))
  }

  /** Allow this once: the published rate for every guessed day behind the amount, fetched now. */
  async function fetchOnce(): Promise<void> {
    const [first] = shown
    if (first === undefined) return
    const ask = { days: daysToAsk(left, days) }
    await send(guessKey(first), () => window.haveFish.invoke('rate.fetch', ask), (v) => v.missed)
  }

  /** Always allow: turns this computer’s lookup on, then fetches as Allow this once does. */
  async function fetchAlways(): Promise<void> {
    if (saving) return
    const set = await window.haveFish.invoke('settings.rates.set', { on: true })
    if (gone) return
    lookUp = set.ok
    await fetchOnce()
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
  use:dismiss={{ waiting: () => saving, onclose }}
>
  <Popover>
    <div class="body">
      <ul>
        {#each shown as line (guessKey(line))}
          {@const key = guessKey(line)}
          {@const missed = missedOn(line, left, days)}
          {@const words = missed.length === 0 ? null : missedWords(missed, today)}
          {@const field = guessWords(line, homeCurrency.code, today)}
          {@const offered = offering(missed)}
          <li>
            <!-- An older rate is an offer, said as a note; anything else missed is a refusal. -->
            {#snippet offer()}{words}{/snippet}
            <Well>
              <Field
                id={`guess-${key}`}
                label={field.label}
                error={error?.key === key ? error.words : offered ? null : words}
                note={offered ? offer : undefined}
                figures
              >
                {#snippet children(describedby)}
                  <input
                    id={`guess-${key}`}
                    aria-describedby={describedby}
                    autocomplete="off"
                    spellcheck="false"
                    placeholder={field.hint}
                    onkeydown={(event) => write(line, event)}
                  />
                {/snippet}
              </Field>
              {#if offerOf(missed).length > 0}
                <Button onclick={() => useOffer(line, missed)} disabled={saving}
                  >{copy.reports.fetch.use}</Button
                >
              {/if}
            </Well>
          </li>
        {/each}
      </ul>
      <div class="foot">
        {#if lookUp}
          <Button bind:this={allow} onclick={fetchOnce} disabled={saving}
            ><span class="swap">
              <span class:shown={!saving}>{copy.reports.fetch.open}</span>
              <span class:shown={saving}>{copy.reports.fetch.fetching}</span>
            </span>
            <span aria-hidden="true">{copy.reports.fetch.globe}</span></Button
          >
        {:else}
          <Fold summary={`${copy.reports.fetch.open} ${copy.reports.fetch.globe}`}>
            <p>{copy.reports.fetch.from}</p>
            <p>{copy.reports.fetch.sent}</p>
            <ul class="data">
              {#each copy.reports.fetch.data as one (one)}<li>{one}</li>{/each}
            </ul>
            <div class="allow">
              <Button bind:this={allow} onclick={fetchOnce} disabled={saving}
                >{copy.reports.fetch.once}</Button
              >
              <Button onclick={fetchAlways} disabled={saving}>{copy.reports.fetch.always}</Button>
            </div>
          </Fold>
        {/if}
        {#if nearest.length > 0}
          <Button onclick={useNearest} disabled={saving} data-nearest>{copy.reports.guesses.nearest}</Button>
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

  p {
    margin: 0;
  }

  /* Both words in one cell, the other hidden, so Fetching… doesn't change the button's width. */
  .swap {
    display: grid;
  }

  .swap > span {
    grid-area: 1 / 1;
    visibility: hidden;
  }

  .swap > .shown {
    visibility: visible;
  }

  /* What a fetch sends, a bullet each, under the words that say so. */
  .data {
    display: block;
    margin: 0;
    padding: 0 0 0 var(--space-4);
    list-style: disc;
  }

  .data li {
    display: list-item;
  }

  .allow {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }
</style>

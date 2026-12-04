<script lang="ts">
  // The lines an amount guessed, each a GuessLine in its Well: Enter or leaving a field saves its
  // rate and keeps the popover open, until every line is saved and the foot is Done. The nearest
  // button writes, and Fetch (or, lookup off, its Allows) fetches, only the lines not saved. A
  // fetch keeps the lines it missed, each with its reason.
  import { onDestroy, onMount, tick } from 'svelte'
  import { copy } from '../../../copy'
  import type { Guess, InputOf, Missed, Wire } from '../../../shared/commands'
  import { wordsFor } from '../../ledger/refusals'
  import Button from '../../parts/Button.svelte'
  import Fold from '../../parts/Fold.svelte'
  import { floating } from '../../parts/floating'
  import Popover from '../../parts/Popover.svelte'
  import { homeCurrency } from '../../home.svelte'
  import { dismiss } from './dismiss'
  import GuessLine from './GuessLine.svelte'
  import {
    allSaved,
    askingLines,
    fetchDays,
    guessKey,
    guessWords,
    leftAfterOffer,
    missedOn,
    missedWords,
    nearestOf,
    nextAsking,
    offerOf,
    offering,
    rateOf,
    savedKeysOf,
    unsavedLines,
    type LineOutcome,
  } from './report'
  type Props = { lines: Guess[]; days: InputOf<'rate.fetch'>['days']; anchor: HTMLElement; today: string; onclose: (back: boolean) => void }
  let { lines, days, anchor, today, onclose }: Props = $props()
  let outcomes = $state<Record<string, LineOutcome>>({})
  let saving = $state(false)
  let allow = $state<Button>()
  let lookUp = $state(false)
  let left = $state<Missed[] | null>(null)
  let layer: HTMLElement | undefined
  let gone = false
  let cancelled = false
  let queue: Promise<void> = Promise.resolve()
  const savedKeys = $derived(savedKeysOf(outcomes))
  /** The lines shown: every one before a fetch, then those it missed and those saved here. */
  const shown = $derived(askingLines(lines, left, days, savedKeys))
  const nearest = $derived(nearestOf(unsavedLines(shown, savedKeys)))
  onMount(() => { layer?.querySelector<HTMLInputElement>('input')?.focus(); void askLookUp() })
  onDestroy(() => void (gone = true))
  async function askLookUp(): Promise<void> {
    const asked = await window.haveFish.invoke('settings.rates.get', {})
    if (!gone) lookUp = asked.ok && asked.value.on
  }
  /** A line's refusal, if it was refused; null while it waits, is saved, or was never tried. */
  const refused = (one: LineOutcome | undefined): string | null =>
    one === undefined || typeof one === 'string' ? null : one.refused
  /** Runs job after every call before it, so none is dropped while another waits. */
  function queued(job: () => Promise<void>): Promise<void> {
    return (queue = queue.then(job))
  }
  /** Sends one call; a fetch's `rest` is what it leaves, and the popover closes at nothing. */
  function send<T>(key: string, call: () => Promise<Wire<T>> | null, rest?: (one: T) => Missed[]) {
    return queued(async () => {
      const asked = call()
      if (asked === null) return
      saving = true
      const answered = await asked
      if (gone) return
      if (!answered.ok) {
        saving = false
        outcomes = { ...outcomes, [key]: { refused: wordsFor(answered) } }
        // A disabled Allow lost the cursor as it waited: a refusal gives it back, so Esc closes.
        if (rest !== undefined) {
          await tick()
          allow?.focus()
        }
        return
      }
      outcomes = Object.fromEntries(Object.entries(outcomes).filter(([, one]) => typeof one !== 'object'))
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
  function saveLine(line: Guess, rate: string): void {
    const key = guessKey(line)
    const now = outcomes[key]
    if (cancelled || rate.trim() === '' || now === 'sending' || now === 'saved') return
    // A refusal stands until the text is typed over: a blur doesn't send it again.
    if (refused(now) !== null) return
    outcomes = { ...outcomes, [key]: 'sending' }
    void queued(async () => {
      const answered = await window.haveFish.invoke('rate.write', rateOf(line, rate))
      if (!answered.ok) {
        outcomes = { ...outcomes, [key]: { refused: wordsFor(answered) } }
        return
      }
      outcomes = { ...outcomes, [key]: 'saved' }
      if (gone) return
      await tick()
      const next = nextAsking(shown, savedKeys, key)
      const at = next === null ? layer?.querySelector<HTMLElement>('[data-done]') : document.getElementById(`guess-${next}`)
      at?.focus()
    })
  }
  function edit(key: string): void {
    if (outcomes[key] === 'sending' || outcomes[key] === undefined) return
    outcomes = Object.fromEntries(Object.entries(outcomes).filter(([at]) => at !== key))
  }
  /** Closing any way but Escape saves what each line has typed first. */
  function close(back: boolean): void {
    for (const line of shown) {
      const field = document.getElementById(`guess-${guessKey(line)}`)
      saveLine(line, field instanceof HTMLInputElement ? field.value : '')
    }
    onclose(back)
  }
  async function useNearest(): Promise<void> {
    const [first] = nearest
    if (first === undefined) return
    await send(guessKey(first), () => window.haveFish.invoke('rate.writeAll', { rates: nearest }))
  }
  async function fetchOnce(): Promise<void> {
    const [first] = shown
    if (first === undefined) return
    await send(guessKey(first), () => {
      const ask = { days: fetchDays(left, days, shown, savedKeys) }
      return ask.days.length === 0 ? null : window.haveFish.invoke('rate.fetch', ask)
    }, (one) => one.missed)
  }
  async function fetchAlways(): Promise<void> {
    if (saving) return
    const set = await window.haveFish.invoke('settings.rates.set', { on: true })
    if (!gone) lookUp = set.ok
    await fetchOnce()
  }
  async function useOffer(line: Guess, missed: readonly Missed[]): Promise<void> {
    const offered = offerOf(missed)
    if (offered.length === 0) return
    await send(guessKey(line), () => window.haveFish.invoke('rate.fetch', { days: offered, last: true }), (one) => leftAfterOffer(left ?? [], offered, one.missed))
  }
</script>

<div
  class="layer"
  role="dialog"
  aria-label={copy.reports.guesses.label}
  tabindex="-1"
  bind:this={layer}
  use:floating={anchor}
  use:dismiss={{ waiting: () => saving, onclose: close, oncancel: () => (cancelled = true) }}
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
            <!-- A saved line has no reason and no Use it; an older rate is an offer, said as a note. -->
            <GuessLine
              {key}
              {field}
              error={saved ? null : (refused(outcomes[key]) ?? (offering(missed) ? null : words))}
              offer={saved ? null : offering(missed) ? words : null}
              {saved}
              busy={saving}
              onsave={(rate) => saveLine(line, rate)}
              onedit={() => edit(key)}
              onuse={saved || offerOf(missed).length === 0 ? null : () => useOffer(line, missed)}
            />
          </li>
        {/each}
      </ul>
      <div class="foot">
        {#if allSaved(shown, savedKeys)}
          <Button onclick={() => close(true)} data-done>{copy.reports.guesses.done}</Button>
        {:else if lookUp}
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

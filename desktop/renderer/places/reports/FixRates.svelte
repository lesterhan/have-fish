<script lang="ts">
  // The cards a figure's rates stand on: a guessed line's card opens its page, where Enter or
  // leaving its field saves its rate. The nearest button writes, and Fetch (or, lookup off, its
  // Allows) fetches, only the lines not saved, then fills each line it wrote; a line it missed
  // keeps its reason on its page. Done once every line is saved.
  import { onDestroy, onMount, tick, untrack } from 'svelte'
  import { copy } from '../../../copy'
  import type { Guess, InputOf } from '../../../shared/commands'
  import { wordsFor } from '../../ledger/refusals'
  import FetchRates from '../../ledger/FetchRates.svelte'
  import Button from '../../parts/Button.svelte'
  import { floating } from '../../parts/floating'
  import Popover from '../../parts/Popover.svelte'
  import CardList from './CardList.svelte'
  import CardWhy from './CardWhy.svelte'
  import { dismiss } from './dismiss'
  import GuessLines from './GuessLines.svelte'
  import { focusAsking, showPage, typedIn } from './lineField'
  import { lineSaves } from './lineSaves.svelte'
  import { rateCalls, type Send } from './rateCalls'
  import {
    allSaved,
    cardsOf,
    type Fills,
    guessKey,
    lineOf,
    nearestOf,
    rateOf,
    savedKeysOf,
    type UsedLine,
    unsavedLines,
  } from './report'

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
    /** After a save: the fields' own undo has nothing left to take back. */
    forgetTyping: () => void
  }
  let { lines, used, days, anchor, today, guessed, onclose, forgetTyping }: Props = $props()

  const saves = lineSaves((line, rate) => window.haveFish.invoke('rate.write', rateOf(line, rate)))
  let saving = $state(false)
  let layer: HTMLDivElement | undefined
  /** The line whose page is open; null shows the cards. */
  let page = $state<Guess | null>(null)
  // Set as it goes: a call's answer that comes back now has no popover to fill.
  let gone = false

  const savedKeys = $derived(savedKeysOf(saves.outcomes))

  // Track only guessed: follow writes the state it reads, and the layer lands after this runs.
  $effect(() => {
    const now = guessed
    untrack(() => {
      if (saves.follow(now).length > 0) void followed()
    })
  })

  /** The borrowed rates the foot's Use nearest writes: every line's, or the page's line's. */
  const nearest = $derived(nearestOf(unsavedLines(page === null ? lines : [page], savedKeys)))

  /** The cards: the lines as fixed here so far, then the sure rates, in the order they opened. */
  const cards = $derived(cardsOf(lines, used, saves, guessed))

  /** A call came through: its fills land, its refusals go, then the cursor where it belongs. */
  async function settle(fills: Fills): Promise<void> {
    saves.fill(fills, (key) => typedIn(key) === '')
    saves.clearRefusals()
    await tick()
    focusAsking(layer, page, lines, savedKeys)
  }

  /** An undo took lines back: the cursor goes where it belongs, unless the dialog has it. */
  async function followed(): Promise<void> {
    await tick()
    if (layer?.contains(document.activeElement) === true) return
    focusAsking(layer, page, lines, savedKeys)
  }

  /** A Send whose refusals land where `refused` puts them, then the cursor where it belongs. */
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
          // A refusal's line has its page open: the cursor goes to its field.
          await tick()
          focusAsking(layer, page, lines, savedKeys)
          return
        }
        const { fills, missed } = took(answered.value)
        saves.left = missed ?? saves.left
        await settle(fills)
        saving = false
      })
    }
  }

  // A refusal lands on its line, whose page opens so its words show.
  const send = sender((key, words) => {
    saves.refuse(key, words)
    page = lineOf(lines, key)
  })

  /** A card's page opened, its field taking the cursor; or the cards, the one left taking it. */
  async function show(line: Guess | null, key: string): Promise<void> {
    await showPage(layer, line, key, (to) => (page = to))
  }

  const calls = rateCalls(window.haveFish, {
    shown: () => (page === null ? lines : [page]),
    saved: () => savedKeys,
    days: () => days,
    today: () => today,
    saves,
    send,
  })

  onDestroy(() => {
    gone = true
  })

  // The cards take the cursor on the dialog, so Escape reaches it, until a card is chosen.
  onMount(() => layer?.focus())

  /** Closing any way but Escape saves what each line has typed first. */
  function close(back: boolean): void {
    for (const line of lines) void saves.save(line, typedIn(guessKey(line)))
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
  use:dismiss={{
    waiting: () => saving,
    onclose: close,
    oncancel: () => saves.cancel(),
    onlost: () => focusAsking(layer, page, lines, savedKeys),
  }}
>
  <Popover>
    <div class="body">
      {#if page !== null}
        {@const key = guessKey(page)}
        {@const card = cards.find((one) => one.key === key)}
        <div class="back">
          <Button onclick={() => show(null, key)} data-back>{copy.reports.cards.back}</Button>
        </div>
        {#if card !== undefined}<CardWhy {card} line={page} {today} />{/if}
      {:else}
        <CardList
          {cards}
          {today}
          paged={new Set(lines.map(guessKey))}
          onopen={(key) => show(lineOf(lines, key), key)}
        />
      {/if}
      <GuessLines
        {lines}
        saved={savedKeys}
        left={saves.left}
        {today}
        {saves}
        busy={saving}
        showing={page === null ? null : guessKey(page)}
        {forgetTyping}
        onuse={calls.useOffer}
      />
      <div class="foot" data-foot hidden={page !== null && savedKeys.has(guessKey(page))}>
        <!-- A page keeps Fetch mounted as the foot hides: a removed control drops the cursor. -->
        {#if page === null && allSaved(lines, savedKeys)}
          <Button onclick={() => close(true)} data-done>{copy.reports.guesses.done}</Button>
        {:else}
          <FetchRates busy={saving} onfetch={calls.fetchOnce} />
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

  .foot[hidden] {
    display: none;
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

  .back {
    padding: var(--space-2) var(--space-2) 0;
  }
</style>

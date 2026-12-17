<script lang="ts">
  // The cards a figure's rates stand on, each opening its page: a guessed line's holds its field,
  // saved by Enter or leaving it; a sure rate's says where it came from. Use nearest writes, and
  // Fetch (lookup off, once its ask allows) fetches, only the lines not saved, then fills each
  // line it wrote; a line it missed keeps its reason on its page. The foot goes once all are saved.
  import { onDestroy, onMount, tick, untrack } from 'svelte'
  import { copy } from '../../copy'
  import type { Guess } from '../../shared/commands'
  import { wordsFor } from '../ledger/refusals'
  import FetchAsk from '../ledger/FetchAsk.svelte'
  import FetchRates from '../ledger/FetchRates.svelte'
  import Button from '../parts/Button.svelte'
  import { floating } from '../parts/floating'
  import { moreUnder } from '../parts/moreUnder'
  import Popover from '../parts/Popover.svelte'
  import CardFrom from './CardFrom.svelte'
  import CardList from './CardList.svelte'
  import { cardsOf } from './cards'
  import CardWhy from './CardWhy.svelte'
  import { afterAllow, backToFetch, focusAsking, leavePage, showPage, typedIn } from './cursor'
  import { dismiss } from './dismiss'
  import { nearestOf } from './fills'
  import { guessKey, lineOf, readAgain, type UsedLine } from './guesses'
  import GuessLines from './GuessLines.svelte'
  import { lineSaves } from './lineSaves.svelte'
  import { type Fills, rateOf, savedKeysOf, unsavedLines } from './outcomes'
  import { rateCalls, type Send } from './rateCalls'
  import { fromAsk, linesOn, pageOf, toAsk, toCards, toFixing, toPage, toRefused } from './view'

  type Props = {
    /** The lines the amount guessed as it opened: a day and currency once each. */
    lines: Guess[]
    /** The sure rates the figure used: a day and currency once, oldest first. */
    used: UsedLine[]
    /** The figure clicked, which the popover hangs from. */
    anchor: HTMLElement
    /** Today, so a day of another year says its year. */
    today: string
    /** The week's caught-up guesses, by key: an undo empties a line, a redo fills it. */
    guessed: ReadonlyMap<string, Guess>
    /** Closed, written or not; `back` when the cursor goes back to the tree. */
    onclose: (back: boolean) => void
    /** After a save: the fields' own undo has nothing left to take back. */
    forgetTyping: () => void
  }
  let { lines: opened, used, anchor, today, guessed, onclose, forgetTyping }: Props = $props()
  const lines = $derived(readAgain(opened, guessed))

  const saves = lineSaves((line, rate) => window.haveFish.invoke('rate.write', rateOf(line, rate)))
  let saving = $state(false)
  let layer: HTMLDivElement | undefined
  /** The cards, a card's page, or Fetch's ask over either: what the body shows, one at a time. */
  let view = $state(toCards())
  /** Whether the certain cards are unfolded, kept while a card's page is open. */
  let certainOpen = $state(false)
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

  /** The lines the foot acts on: every line, its page's own, or none on a sure rate's page. */
  const shown = $derived(linesOn(view, lines))
  /** The borrowed rates the foot's Use nearest writes: those of the lines it acts on. */
  const nearest = $derived(nearestOf(unsavedLines(shown, savedKeys)))

  /** The guessed lines' cards, uncertain when the popover opened: fixed, they keep their place. */
  const openedUncertain = $derived(new Set(lines.map(guessKey)))

  /** The cards: the lines as fixed here so far, then the sure rates, in the order they opened. */
  const cards = $derived(cardsOf(lines, used, saves, guessed))

  /** A card's page opened, ← All rates taking the cursor; or the cards, the one left taking it. */
  async function show(to: string | null, from: string): Promise<void> {
    await showPage(layer, to, from, (key) => (view = key === null ? toCards() : toPage(key)))
  }

  /** A call came through: its fills land, its refusals go, then the cursor where it belongs. */
  async function settle(fills: Fills): Promise<void> {
    saves.fill(fills, (key) => typedIn(key) === '')
    saves.clearRefusals()
    await tick()
    focusAsking(layer, pageOf(view), lines, savedKeys)
  }

  /** An undo took lines back: the cursor goes where it belongs, unless the dialog has it. */
  async function followed(): Promise<void> {
    await tick()
    if (layer?.contains(document.activeElement) === true) return
    focusAsking(layer, pageOf(view), lines, savedKeys)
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
          focusAsking(layer, pageOf(view), lines, savedKeys)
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
    view = toRefused(view, key)
  })

  const calls = rateCalls(window.haveFish, {
    shown: () => shown,
    saved: () => savedKeys,
    today: () => today,
    saves,
    send,
  })

  onDestroy(() => {
    gone = true
  })

  // The cursor on the first card still to fix, so the arrows and Escape start there.
  onMount(() => focusAsking(layer, null, lines, savedKeys))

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
    onlost: () => focusAsking(layer, pageOf(view), lines, savedKeys),
    onback: () => leavePage(pageOf(view), saves.outcomes, (key) => void show(null, key)),
  }}
>
  <Popover glass>
    <div class="body" use:moreUnder>
      {#if view.at === 'ask'}
        <FetchAsk
          onallow={() => {
            view = fromAsk(view)
            void afterAllow(layer, calls.fetchOnce)
          }}
          onback={() => {
            view = fromAsk(view)
            void backToFetch(layer)
          }}
        />
      {:else if view.at === 'page'}
        {@const key = view.key}
        {@const line = lineOf(lines, key)}
        {@const sure = lineOf(used, key)}
        {@const card = cards.find((one) => one.key === key)}
        <div class="back">
          <Button id="rates-back" variant="quiet" onclick={() => show(null, key)} data-back>
            {copy.reports.cards.back}
          </Button>
        </div>
        {#if line !== null && card !== undefined}
          <CardWhy {card} {line} {today} />
        {:else if sure !== null}
          <CardFrom line={sure} {today} />
        {/if}
      {:else}
        <CardList
          {cards}
          {today}
          onopen={(key) => show(key, key)}
          bind:certainOpen
          {openedUncertain}
        />
      {/if}
      <GuessLines
        {lines}
        saved={savedKeys}
        left={saves.left}
        {today}
        {saves}
        busy={saving}
        {view}
        onfix={() => (view = toFixing(view))}
        {forgetTyping}
        onuse={calls.useOffer}
      />
      {#if view.at !== 'ask'}
        <div
          class="foot"
          data-foot
          hidden={unsavedLines(shown, savedKeys).length === 0}
        >
          <!-- Fetch stays mounted as the foot hides: a removed control drops the cursor. -->
          <FetchRates busy={saving} onfetch={calls.fetchOnce} onask={() => (view = toAsk(view))} />
          {#if nearest.length > 0}
            <Button onclick={calls.useNearest} disabled={saving} data-nearest
              >{pageOf(view) === null
                ? copy.reports.guesses.nearest
                : copy.reports.guesses.keep}</Button
            >
          {/if}
        </div>
      {/if}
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

  /* Fetch first, as it's always there, then the nearest rates beside it. */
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

  /* With the foot gone, the cards or the page keep the room it left under them. */
  .body:has(> .foot[hidden]) {
    padding-block-end: var(--space-2);
  }

  .foot > :global([data-nearest]) {
    grid-column: 2;
    grid-row: 1;
  }

  /* The quiet button's own padding puts its words on the box's edge below. */
  .back {
    padding: var(--space-2) 0 0;
  }

  /* Scrolls only when the room is short: a thin bar, and the last line fading out while more is
     under it (`moreUnder` marks it). */
  .body {
    scrollbar-width: thin;
    scrollbar-color: var(--color-border) transparent;
  }

  .body:global([data-more]) {
    mask-image: linear-gradient(to bottom, rgb(0 0 0 / 1) calc(100% - var(--space-8)), transparent);
  }
</style>

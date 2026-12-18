<script lang="ts">
  // The rates a converted figure used, read-only: its title and a card a day and currency, each
  // opening a page that says where its rate came from. Escape on a page goes back to the cards;
  // on the cards, Escape or a click away shuts it.
  import { onMount } from 'svelte'
  import { copy } from '../../copy'
  import Button from '../parts/Button.svelte'
  import { dismiss } from '../parts/dismiss'
  import Popover from '../parts/Popover.svelte'
  import { floating } from '../parts/floating'
  import { moreUnder } from '../parts/moreUnder'
  import CardFrom from './CardFrom.svelte'
  import CardList from './CardList.svelte'
  import { usedCard } from './cards'
  import { focusAsking, leavePage, showPage } from './cursor'
  import { lineOf, type UsedLine } from './guesses'

  type Props = {
    /** The sure rates the figure used: a day and currency once, oldest first. */
    lines: UsedLine[]
    /** The figure clicked, which the popover hangs from. */
    anchor: HTMLElement
    /** Today, so a day of another year says its year. */
    today: string
    /** Closed, by Escape or a click away; `back` when the cursor goes back to the tree. */
    onclose: (back: boolean) => void
  }
  let { lines, anchor, today, onclose }: Props = $props()

  let layer: HTMLDivElement | undefined
  /** The key of the card whose page is open; null shows the cards. */
  let page = $state<string | null>(null)
  const cards = $derived(lines.map(usedCard))
  /** A card's page opened, ← All rates taking the cursor; or the cards, the one left taking it. */
  async function show(to: string | null, from: string): Promise<void> {
    await showPage(layer, to, from, (key) => (page = key))
  }

  // The cursor on the first card, so the arrows and Escape start there.
  onMount(() => focusAsking(layer, null, [], new Set()))
</script>

<div
  class="layer"
  role="dialog"
  aria-label={copy.reports.used.label}
  tabindex="-1"
  bind:this={layer}
  use:floating={anchor}
  use:dismiss={{
    waiting: () => false,
    onclose,
    onback: () => leavePage(page, {}, (key) => void show(null, key)),
  }}
>
  <Popover glass>
    <div class="body" data-body use:moreUnder>
      {#if page === null}
        <div class="cards">
          <CardList {cards} {today} onopen={(key) => show(key, key)} />
        </div>
      {:else}
        {@const key = page}
        {@const line = lineOf(lines, key)}
        <div class="back">
          <Button id="rates-back" onclick={() => show(null, key)} data-back
            >{copy.reports.cards.back}</Button
          >
        </div>
        {#if line !== null}<CardFrom {line} {today} />{/if}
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
    /* One width, as the guessed rates' popover: its words wrap rather than widen it. */
    inline-size: min(20rem, 90vw);
    max-height: var(--room, none);
  }

  .body {
    overflow-y: auto;
    min-block-size: 0;
  }

  /* No foot: nothing here to act on, so a click away or Escape shuts it. */
  .cards {
    padding-block-end: var(--space-2);
  }

  .back {
    padding: var(--space-2) var(--space-2) 0;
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

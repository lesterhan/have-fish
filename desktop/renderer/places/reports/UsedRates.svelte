<script lang="ts">
  // The rates a converted figure used, read-only: a line a day and currency, each saying what
  // one of it is in home and where the rate came from.
  import { onMount } from 'svelte'
  import { copy } from '../../../copy'
  import { homeCurrency } from '../../home.svelte'
  import Popover from '../../parts/Popover.svelte'
  import { floating } from '../../parts/floating'
  import { dismiss } from './dismiss'
  import { guessKey, type UsedLine, usedWords } from './report'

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

  // The layer takes the cursor so Escape reaches dismiss: no field here asks for it.
  onMount(() => {
    layer?.focus()
  })
</script>

<div
  class="layer"
  role="dialog"
  aria-label={copy.reports.used.label}
  tabindex="-1"
  bind:this={layer}
  use:floating={anchor}
  use:dismiss={{ waiting: () => false, onclose }}
>
  <Popover>
    <ul>
      {#if homeCurrency.code !== null}
        {#each lines as line (guessKey(line))}
          {@const words = usedWords(line, homeCurrency.code, today)}
          <li data-used>
            {words.label} {line.rate} <span class="from">{words.from}</span>
          </li>
        {/each}
      {/if}
    </ul>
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

  /* Popover is a flex column that clips: the list shrinks and scrolls inside it. */
  ul {
    margin: 0;
    padding: var(--space-2);
    list-style: none;
    display: grid;
    gap: var(--space-2);
    min-block-size: 0;
    overflow-y: auto;
  }

  .from {
    color: var(--color-muted);
  }
</style>

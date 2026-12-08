<script lang="ts">
  // A line a day and currency, each saying what one of it is in home and where the rate came
  // from: the sure rates a figure used, drawn by either popover.
  import { homeCurrency } from '../../home.svelte'
  import { guessKey, type UsedLine, usedWords } from './report'

  type Props = {
    /** The sure rates the figure used: a day and currency once, oldest first. */
    lines: UsedLine[]
    /** Today, so a day of another year says its year. */
    today: string
  }
  let { lines, today }: Props = $props()
</script>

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

<style>
  /* In the read-only popover the list scrolls itself; in FixRates, .body scrolls it. */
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

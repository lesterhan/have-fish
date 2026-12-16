<script lang="ts">
  // A sure card's page, its head: where its rate came from, as its title, and the rate as its
  // day's label words it; a cost's says where to see what the currency cost me.
  import { copy } from '../../copy'
  import { homeCurrency } from '../home.svelte'
  import { usedCard, usedWords } from './cards'
  import type { UsedLine } from './guesses'
  import PageHead from './PageHead.svelte'

  type Props = {
    /** The sure rate the card stands for. */
    line: UsedLine
    /** Today, so a day of another year says its year. */
    today: string
  }
  let { line, today }: Props = $props()

  const card = $derived(usedCard(line))
</script>

{#if homeCurrency.code !== null}
  {@const words = usedWords(line, homeCurrency.code, today)}
  <div>
    <PageHead {card} title={copy.reports.guesses.page.title[line.mark]}>
      <p data-label>{words.label} {line.rate}</p>
    </PageHead>
    {#if line.mark === 'cost'}<p data-where>{copy.reports.used.costsIn(line.currency)}</p>{/if}
  </div>
{/if}

<style>
  /* No foot follows a sure page, so it keeps its own room at the bottom. */
  div {
    display: grid;
    gap: var(--space-2);
    padding-block-end: var(--space-2);
  }

  p {
    margin: 0;
    padding-inline: var(--space-2);
  }
</style>

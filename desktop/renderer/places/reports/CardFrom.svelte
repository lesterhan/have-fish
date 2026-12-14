<script lang="ts">
  // A sure card's page, its head: the card, its rate as its day's label words it, and where
  // it came from; a cost's says where to see what the currency cost me.
  import { copy } from '../../../copy'
  import { homeCurrency } from '../../home.svelte'
  import { usedCard, usedWords } from '../../rates/cards'
  import type { UsedLine } from '../../rates/guesses'
  import CardFace from './CardFace.svelte'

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
  <div data-page={card.key}>
    <CardFace {card} {today} />
    <p data-label>{words.label} {line.rate}</p>
    <p data-from>{words.from}</p>
    {#if line.mark === 'cost'}<p data-where>{copy.reports.used.costsIn(line.currency)}</p>{/if}
  </div>
{/if}

<style>
  div {
    display: grid;
    gap: var(--space-1);
    padding: var(--space-2);
  }

  p {
    margin: 0;
  }
</style>

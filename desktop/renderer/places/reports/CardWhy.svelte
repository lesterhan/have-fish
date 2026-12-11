<script lang="ts">
  // A card's page, its head: the card as it stands, and why its line asks.
  import type { Guess } from '../../../shared/commands'
  import { homeCurrency } from '../../home.svelte'
  import { guessWords, type RateCard } from '../../rates/cards'
  import CardFace from './CardFace.svelte'

  type Props = {
    /** The card, as it stands now. */
    card: RateCard
    /** Its line, whose hint says why it asks. */
    line: Guess
    /** Today, so a day of another year says its year. */
    today: string
  }
  let { card, line, today }: Props = $props()
</script>

{#if homeCurrency.code !== null}
  <div data-page={card.key}>
    <CardFace {card} {today} />
    <p data-why>{guessWords(line, homeCurrency.code, today).hint}</p>
  </div>
{/if}

<style>
  div {
    display: grid;
    gap: var(--space-1);
    padding: var(--space-2) var(--space-2) 0;
  }

  p {
    margin: 0;
  }
</style>

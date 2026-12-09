<script lang="ts">
  // The popover's title, and a card a day and currency: its day, its mark and its rate.
  import { copy } from '../../../copy'
  import { homeCurrency } from '../../home.svelte'
  import Day from '../../parts/Day.svelte'
  import { cardWords, type RateCard } from './report'

  type Props = {
    /** The cards, in the order they show. */
    cards: RateCard[]
    /** Today, so a day of another year says its year. */
    today: string
  }
  let { cards, today }: Props = $props()
</script>

{#if homeCurrency.code !== null}
  <h2>{copy.reports.cards.title(homeCurrency.code)}</h2>
  <ul>
    {#each cards as card (card.key)}
      {@const words = cardWords(card)}
      <li data-card={card.key} data-mark={card.mark}>
        <span>{card.currency}</span>
        <Day date={card.date} {today} />
        <span role="img" aria-label={words.says}>{words.icon}</span>
        {#if card.rate !== null}<span data-rate>{card.rate}</span>{/if}
      </li>
    {/each}
  </ul>
{/if}

<style>
  h2 {
    margin: 0;
    padding: var(--space-2) var(--space-2) 0;
    font-size: var(--text-sentence);
  }

  ul {
    display: grid;
    gap: var(--space-1);
    margin: 0;
    padding: var(--space-2);
    list-style: none;
  }

  li {
    display: flex;
    gap: var(--space-2);
  }
</style>

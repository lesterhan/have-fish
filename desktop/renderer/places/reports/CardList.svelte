<script lang="ts">
  // The popover's title, and a card a day and currency, each opening its page.
  import { copy } from '../../../copy'
  import { homeCurrency } from '../../home.svelte'
  import type { RateCard } from '../../rates/cards'
  import CardFace from './CardFace.svelte'

  type Props = {
    /** The cards, in the order they show. */
    cards: RateCard[]
    /** Today, so a day of another year says its year. */
    today: string
    /** A card clicked, by its key. */
    onopen: (key: string) => void
  }
  let { cards, today, onopen }: Props = $props()
</script>

{#if homeCurrency.code !== null}
  <h2>{copy.reports.cards.title(homeCurrency.code)}</h2>
  <ul>
    {#each cards as card (card.key)}
      <li data-card={card.key} data-mark={card.mark}>
        <button type="button" id={`card-${card.key}`} onclick={() => onopen(card.key)}>
          <CardFace {card} {today} />
        </button>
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

  button {
    display: flex;
    gap: var(--space-2);
    padding: 0;
    border: 0;
    background: none;
    font: inherit;
    color: inherit;
    text-align: start;
    cursor: pointer;
  }
</style>

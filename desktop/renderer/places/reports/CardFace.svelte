<script lang="ts">
  // One card: its currency, its day, its mark's icon with its words, and its rate.
  import Day from '../../parts/Day.svelte'
  import { cardWords, type RateCard } from '../../rates/cards'

  type Props = {
    /** The card. */
    card: RateCard
    /** Today, so a day of another year says its year. */
    today: string
  }
  let { card, today }: Props = $props()

  const words = $derived(cardWords(card))
</script>

<span>{card.currency}</span>
<Day date={card.date} {today} />
<span role="img" aria-label={words.says}>{words.icon}</span>
{#if card.rate !== null}<span data-rate>{card.rate}</span>{/if}

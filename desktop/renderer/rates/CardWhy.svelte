<script lang="ts">
  // A guessed card's page, its head: what kind of rate it is now, and why its line asked. Its
  // line's sentence and chip come under it, with the line.
  import type { Guess } from '../../shared/commands'
  import { homeCurrency } from '../home.svelte'
  import { headWords, type RateCard } from './cards'
  import PageHead from './PageHead.svelte'

  type Props = {
    /** The card, as it stands now. */
    card: RateCard
    /** Its line, whose words say why it asks. */
    line: Guess
    /** Today, so a day of another year says its year. */
    today: string
  }
  let { card, line, today }: Props = $props()
</script>

{#if homeCurrency.code !== null}
  {@const head = headWords(line, card.mark, homeCurrency.code, today)}
  <PageHead {card} title={head.title}>
    <p data-why>{head.why}</p>
  </PageHead>
{/if}

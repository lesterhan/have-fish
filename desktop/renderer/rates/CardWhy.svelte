<script lang="ts">
  // A guessed card's page, its head: what kind of rate it is, and why its line asks. Its
  // line's sentence and chip, or its field, come under it, with the line.
  import { copy } from '../../copy'
  import type { Guess } from '../../shared/commands'
  import { homeCurrency } from '../home.svelte'
  import { pageWords, type RateCard } from './cards'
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

  const { title } = copy.reports.guesses.page
</script>

{#if homeCurrency.code !== null}
  {@const said = pageWords(line, homeCurrency.code, today)}
  {#if said !== null}
    <PageHead card={{ ...card, mark: 'borrowed' }} title={title.borrowed}>
      <p>{said.noRate}</p>
    </PageHead>
  {:else}
    <PageHead card={{ ...card, mark: 'missing' }} title={title.missing}>
      <p data-why>{copy.reports.guesses.missing(line.currency, homeCurrency.code)}</p>
    </PageHead>
  {/if}
{/if}


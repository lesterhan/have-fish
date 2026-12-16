<script lang="ts">
  // A card's page, its head: why its line asks. A borrowed card's is its kind and what that
  // means, as one heading; its line's sentence and chip come under it, with the line.
  import { copy } from '../../copy'
  import type { Guess } from '../../shared/commands'
  import { homeCurrency } from '../home.svelte'
  import Icon from '../parts/Icon.svelte'
    import { guessWords, pageWords, type RateCard } from './cards'

  type Props = {
    /** The card, as it stands now. */
    card: RateCard
    /** Its line, whose hint says why it asks. */
    line: Guess
    /** Today, so a day of another year says its year. */
    today: string
  }
  let { card, line, today }: Props = $props()

  const words = copy.reports.guesses.page
</script>

{#if homeCurrency.code !== null}
  {@const said = pageWords(line, homeCurrency.code, today)}
  {#if said !== null}
    <div class="borrowed" data-page={card.key}>
      <header>
        <h3 class="kind"><Icon name="arrows-left-right" size={16} />{words.borrowed}</h3>
        <p class="sub">{said.noRate}</p>
      </header>
    </div>
  {:else}
    <div data-page={card.key}>
      <p data-why>{guessWords(line, homeCurrency.code, today).hint}</p>
    </div>
  {/if}
{/if}

<style>
  div {
    display: grid;
    gap: var(--space-1);
    padding: var(--space-2) var(--space-2) 0;
  }

  .borrowed {
    gap: var(--space-2);
  }


  /* What kind of rate this is and what that means, as one heading: the tile's raised look,
     faint, warmed by the caution as its tile is. */
  header {
    --tile: color-mix(in oklab, var(--color-caution) 6%, var(--color-card));
    display: grid;
    gap: var(--space-1);
    padding: var(--space-2);
    border: var(--border-width) solid color-mix(in srgb, var(--color-caution) 25%, transparent);
    border-radius: var(--radius-card);
    background: linear-gradient(
      to bottom,
      color-mix(in oklab, white 8%, var(--tile)),
      color-mix(in oklab, black 4%, var(--tile))
    );
    box-shadow: inset 0 1px 0 rgb(255 255 255 / 0.2);
  }

  .kind {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    margin: 0;
    font-size: var(--text-sentence);
    font-weight: var(--weight-label);
  }

  .kind :global(svg) {
    color: var(--color-caution);
  }


  .sub {
    color: var(--color-muted);
  }


  p {
    margin: 0;
  }
</style>

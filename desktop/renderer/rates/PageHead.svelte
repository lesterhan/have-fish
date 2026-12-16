<script lang="ts">
  // A card's page, its heading: the mark's icon and what kind of rate it is, with what that
  // means under it, in one faint box. A rate still to fix is warmed by the caution.
  import type { Snippet } from 'svelte'
  import Icon from '../parts/Icon.svelte'
  import { cardWords, isUncertain, type RateCard } from './cards'

  type Props = {
    /** The card the page is for: its mark picks the icon, the title and the tone. */
    card: RateCard
    /** What kind of rate it is, in words. */
    title: string
    /** What that means: a line or two under the title. */
    children: Snippet
  }
  let { card, title, children }: Props = $props()
</script>

<header data-page={card.key} class:caution={isUncertain(card)}>
  <h3 data-kind><Icon name={cardWords(card).icon} size={16} />{title}</h3>
  {@render children()}
</header>

<style>
  /* The tile's raised look, faint; neutral for a sure rate. */
  header {
    --tile: var(--color-card);
    --edge: var(--color-border);
    --mark: var(--color-muted);
    display: grid;
    gap: var(--space-1);
    margin: var(--space-2) var(--space-2) 0;
    padding: var(--space-2);
    border: var(--border-width) solid var(--edge);
    border-radius: var(--radius-card);
    background: linear-gradient(
      to bottom,
      color-mix(in oklab, white 8%, var(--tile)),
      color-mix(in oklab, black 4%, var(--tile))
    );
    box-shadow: inset 0 1px 0 rgb(255 255 255 / 0.2);
    color: var(--color-muted);
  }

  .caution {
    --tile: color-mix(in oklab, var(--color-caution) 6%, var(--color-card));
    --edge: color-mix(in srgb, var(--color-caution) 25%, transparent);
    --mark: var(--color-caution);
  }

  h3 {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    margin: 0;
    color: var(--color-text);
    font-size: var(--text-sentence);
    font-weight: var(--weight-label);
  }

  h3 :global(svg) {
    color: var(--mark);
  }

  header :global(p) {
    margin: 0;
  }
</style>

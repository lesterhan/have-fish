<script lang="ts">
  // The popover's title, then its cards in two sections: the uncertain rates, missing or
  // borrowed, marked as still to fix; then the certain ones, folded away under a heading that
  // opens them while there are uncertain ones to fix. A card a day and currency, each opening its
  // page; a section with no cards isn't drawn.
  import { copy } from '../../copy'
  import { homeCurrency } from '../home.svelte'
  import Icon from '../parts/Icon.svelte'
  import CardFace from './CardFace.svelte'
  import { isUncertain, type RateCard } from './cards'

  type Props = {
    /** The cards, in the order they show. */
    cards: RateCard[]
    /** Today, so a day of another year says its year. */
    today: string
    /** A card clicked, by its key. */
    onopen: (key: string) => void
    /** Whether the certain cards are unfolded: held by the popover, so a page and back keeps it. */
    certainOpen?: boolean
  }
  let { cards, today, onopen, certainOpen = $bindable(false) }: Props = $props()

  const uncertain = $derived(cards.filter(isUncertain))
  /** The sections with cards: the certain folded away under the uncertain, which need you. */
  const sections = $derived(
    [
      { id: 'uncertain', title: copy.reports.cards.uncertain, cards: uncertain, folds: false },
      {
        id: 'certain',
        title: copy.reports.cards.certain,
        cards: cards.filter((card) => !isUncertain(card)),
        folds: uncertain.length > 0,
      },
    ].filter((section) => section.cards.length > 0),
  )
</script>

{#snippet pages(list: RateCard[])}
  <ul>
    {#each list as card (card.key)}
      <li data-card={card.key} data-mark={card.mark}>
        <button type="button" id={`card-${card.key}`} onclick={() => onopen(card.key)}>
          <CardFace {card} {today} />
        </button>
      </li>
    {/each}
  </ul>
{/snippet}

{#if homeCurrency.code !== null}
  <h2>{copy.reports.cards.title(homeCurrency.code)}</h2>
  {#each sections as section (section.id)}
    <section aria-labelledby={`cards-${section.id}`} data-section={section.id}>
      {#if section.folds}
        <details bind:open={certainOpen}>
          <summary>
            <h3 id={`cards-${section.id}`}>{section.title}</h3>
            <span class="count">{section.cards.length}</span>
            <Icon name="chevron-down" />
          </summary>
          {@render pages(section.cards)}
        </details>
      {:else}
        <h3 id={`cards-${section.id}`}>{section.title}</h3>
        {@render pages(section.cards)}
      {/if}
    </section>
  {/each}
{/if}

<style>
  h2 {
    margin: 0;
    padding: var(--space-2) var(--space-2) 0;
    font-size: var(--text-sentence);
  }

  /* Each section a heading over its cards, straight on the popover, inset as the title is. */
  section {
    display: grid;
    gap: var(--space-2);
    padding: var(--space-2) var(--space-2) 0;
  }

  h3 {
    margin: 0;
    font-size: var(--text-small);
    font-weight: var(--weight-label);
    color: var(--color-muted);
  }

  details {
    display: grid;
    gap: var(--space-2);
    interpolate-size: allow-keywords;
  }

  /* The certain cards grow from nothing to their height, as a Fold's answer does. */
  details::details-content {
    block-size: 0;
    overflow: clip;
    transition:
      block-size var(--duration-open) var(--ease-out),
      content-visibility var(--duration-open) allow-discrete;
  }

  details[open]::details-content {
    block-size: auto;
    transition: block-size var(--duration-open) var(--ease-out);
  }

  /* The heading opens them: its count and a chevron beside it, which turns when open. */
  summary {
    display: flex;
    align-items: center;
    gap: var(--space-1);
    color: var(--color-muted);
    list-style: none;
    cursor: pointer;
  }

  summary::-webkit-details-marker {
    display: none;
  }

  summary:hover,
  summary:hover h3 {
    color: var(--color-text);
  }

  .count {
    padding: 0 var(--space-1);
    border-radius: var(--radius-pill);
    background: var(--color-band);
    font-size: var(--text-small);
  }

  summary :global(.icon) {
    transition: rotate var(--duration-open) var(--ease-out);
  }

  details[open] summary :global(.icon) {
    rotate: 180deg;
  }

  /* The cards as a calendar's pages, one size, as many to a row as fit. */
  ul {
    display: grid;
    grid-template-columns: repeat(auto-fill, 5.5rem);
    gap: var(--space-2);
    margin: 0;
    padding: 0;
    list-style: none;
  }

  li {
    display: grid;
  }

  /* The button is the tile it holds: its look is CardFace's; here only what pressing does. */
  button {
    display: grid;
    padding: 0;
    border: 0;
    border-radius: calc(2 * var(--radius-card));
    background: none;
    font: inherit;
    color: inherit;
    cursor: pointer;
  }

  button:hover > :global(.tile) {
    border-color: var(--color-accent);
  }

  button:active > :global(.tile) {
    translate: 0 1px;
    box-shadow: var(--shadow-pressed);
  }
</style>

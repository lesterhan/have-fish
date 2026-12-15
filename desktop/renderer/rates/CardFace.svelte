<script lang="ts">
  // One card, as a skill's icon: its mark large in a disc that says how the rate stands, then
  // its currency and symbol, its month and day, and its rate when it has one; a day of another
  // year wears the year on its disc, as a skill wears its level. Words, not a lone number, so
  // it reads as a date.
  import { dayParts, symbolOf } from '../format'
  import Icon from '../parts/Icon.svelte'
  import { cardWords, isUncertain, type RateCard } from './cards'

  type Props = {
    /** The card. */
    card: RateCard
    /** Today, so a day of another year says its year. */
    today: string
  }
  let { card, today }: Props = $props()

  const words = $derived(cardWords(card))
  const symbol = $derived(symbolOf(card.currency))
  const parts = $derived(dayParts(card.date))
  const otherYear = $derived(card.date.slice(0, 4) !== today.slice(0, 4))
</script>

<span class="tile" class:uncertain={isUncertain(card)}>
  <span class="badge">
    <span class="disc" role="img" aria-label={words.says}><Icon name={words.icon} size={20} /></span>
    {#if otherYear}<span class="year">{parts.year}</span>{/if}
  </span>
  <span class="currency">{card.currency}{#if symbol !== null}&nbsp;{symbol}{/if}</span>
  <time class="date" datetime={card.date}>{parts.month} · {parts.day}</time>
  {#if card.rate !== null}<span class="rate" data-rate>{card.rate}</span>{/if}
</span>

<style>
  /* A raised tile, one size: lit from above and shaded below, and bevelled, so it stands off what
     holds it with no shadow under it. Twice a card's radius, so it is as round as its disc. */
  .tile {
    --tile: var(--color-card);
    display: grid;
    justify-items: center;
    align-content: start;
    box-sizing: border-box;
    inline-size: 5.5rem;
    padding: var(--space-2) var(--space-1);
    border: var(--border-width) solid color-mix(in srgb, var(--color-border) 60%, transparent);
    border-radius: calc(2 * var(--radius-card));
    background: linear-gradient(
      to bottom,
      color-mix(in oklab, white 22%, var(--tile)),
      var(--tile) 55%,
      color-mix(in oklab, black 12%, var(--tile))
    );
    box-shadow:
      inset 0 1px 0 rgb(255 255 255 / 0.35),
      inset 0 -1px 0 rgb(0 0 0 / 0.14);
  }

  /* Still to fix: the tile warmed by the caution, its disc in the caution's tint, ringed and
     marked in the caution. */
  .tile.uncertain {
    --tile: color-mix(in oklab, var(--color-caution) 14%, var(--color-card));
    --disc: var(--color-caution-tint);
    --mark: var(--color-caution);
    border-color: color-mix(in srgb, var(--color-caution) 55%, transparent);
  }

  /* The mark in a disc of its state's tint, ringed in its ink: what the card needs, at a glance. */
  .disc {
    display: grid;
    place-items: center;
    inline-size: 2.25rem;
    block-size: 2.25rem;
    border: 2px solid var(--mark, var(--color-border));
    border-radius: 50%;
    background: var(--disc, var(--color-band));
    color: var(--mark, var(--color-muted));
  }

  /* Clear of the year's pill, on every tile alike so their lines line up. */
  .currency {
    padding-block-start: var(--space-2);
    font-size: var(--text-small);
    font-weight: var(--weight-label);
  }

  .date {
    font-size: var(--text-small);
    font-weight: var(--weight-strong);
  }

  .badge {
    position: relative;
  }

  /* A pill over the disc's foot, ringed as the disc is. */
  .year {
    position: absolute;
    inset-block-end: -0.35rem;
    inset-inline-start: 50%;
    translate: -50% 0;
    padding: 0 var(--space-1);
    border: var(--border-width) solid var(--mark, var(--color-border));
    border-radius: var(--radius-pill);
    background: var(--color-background);
    font-size: var(--text-cap);
    line-height: 1.3;
    color: var(--mark, var(--color-muted));
  }

  .rate {
    font-family: var(--font-figures);
    font-size: var(--text-small);
    color: var(--color-muted);
  }
</style>

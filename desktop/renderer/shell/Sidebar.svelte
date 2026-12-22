<script lang="ts">
  // The places, each with its icon and keycap: down the left, or across the top below the narrow
  // width. Collapsed, it keeps only the icons; the narrow width always shows the words.
  import { copy } from '../../copy'
  import { PLACES, type Place, SHOW } from './places'
  import { ariaShortcut, MAC } from '../shortcuts'
  import Icon from '../parts/Icon.svelte'
  import Keys from '../parts/Keys.svelte'
  import Tooltip from '../parts/Tooltip.svelte'

  type Props = {
    current: Place
    ongo: (place: Place) => void
    /** Icons only. Not saved: the app opens expanded. */
    collapsed?: boolean
  }
  let { current, ongo, collapsed = $bindable(false) }: Props = $props()

  const ICON = {
    ledger: 'list-details',
    accounts: 'building-bank',
    reports: 'chart-pie',
    import: 'file-import',
    settings: 'settings',
  } as const satisfies Record<Place, string>

  /** Each button, for its tooltip: folded, it says what the icon alone can't. */
  let toggleButton = $state<HTMLButtonElement>()
  const placeButtons = $state<Partial<Record<Place, HTMLButtonElement>>>({})

  const toggle = $derived(collapsed ? copy.app.places.expand : copy.app.places.collapse)
</script>

<nav aria-label={copy.app.places.label} class:collapsed>
  <button
    bind:this={toggleButton}
    type="button"
    class="toggle"
    aria-label={toggle}
    aria-expanded={!collapsed}
    onclick={() => (collapsed = !collapsed)}
  >
    <Icon
      name={collapsed ? 'layout-sidebar-left-expand' : 'layout-sidebar-left-collapse'}
      size={16}
    />
  </button>
  <!-- The toggle has no words either way, so its tooltip shows expanded too. -->
  <Tooltip for={toggleButton} text={toggle} />
  {#each PLACES as p (p)}
    <button
      bind:this={placeButtons[p]}
      type="button"
      class="place"
      aria-current={current === p ? 'page' : undefined}
      aria-keyshortcuts={ariaShortcut(SHOW[p], MAC)}
      onclick={() => ongo(p)}
    >
      <Icon name={ICON[p]} size={16} />
      <span class="word">{copy.app.places[p]}</span>
      <span class="keys"><Keys action={SHOW[p]} /></span>
    </button>
    <Tooltip for={placeButtons[p]} text={copy.app.places[p]} action={SHOW[p]} off={!collapsed} />
  {/each}
</nav>

<style>
  nav {
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
    inline-size: 176px;
    box-sizing: border-box;
    padding: var(--space-3) var(--space-2);
    border-inline-end: var(--border-width) solid var(--color-rule);
    background: var(--color-sidebar);
    /* Folding slides the width; the rows are clipped by it, never re-laid out. */
    overflow: hidden;
    transition: inline-size var(--duration-slide) var(--ease-out);
  }

  nav.collapsed {
    /* An icon's square, and the padding either side. */
    inline-size: calc(16px + 4 * var(--space-2));
  }

  button {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    /* One height expanded or collapsed, so the rows don't move when it folds. */
    block-size: var(--space-8);
    /* The icon's own margin, the same folded or not, so it stays put. */
    padding: 0 var(--space-2);
    border: none;
    border-radius: var(--radius-control);
    font: inherit;
    font-size: var(--text-quiet);
    color: var(--color-text);
    background: transparent;
    text-align: start;
    white-space: nowrap;
    overflow: hidden;
    cursor: pointer;
  }

  .word {
    flex: 1;
  }

  /* Folded, the words and caps fade as the width covers them; still there for a screen reader. */
  .word,
  .keys {
    transition: opacity var(--duration-slide) var(--ease-out);
  }

  .collapsed .word,
  .collapsed .keys {
    opacity: 0;
  }

  .toggle {
    align-self: start;
    margin-block-end: var(--space-2);
    color: var(--color-muted);
  }

  button:hover {
    background: var(--color-band);
  }

  button[aria-current='page'] {
    font-weight: var(--weight-label);
    background: var(--color-selected);
    /* A hairline accent border, so the place reads against the sidebar. */
    box-shadow: inset 0 0 0 1px var(--color-accent);
  }

  /* NARROW in narrow.ts: the places go across the top, as words, whether collapsed or not. */
  @media (max-width: 44rem) {
    nav,
    nav.collapsed {
      flex-direction: row;
      inline-size: auto;
      padding: var(--space-2) var(--space-3);
      border-inline-end: none;
      border-block-end: var(--border-width) solid var(--color-rule);
      overflow-x: auto;
    }

    nav :global(.icon),
    .toggle {
      display: none;
    }

    nav {
      transition: none;
    }

    .collapsed .word,
    .collapsed .keys {
      opacity: 1;
    }
  }
</style>

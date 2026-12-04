<script lang="ts">
  // A question folded away until it's opened: its summary, a button with a chevron, asks it, and
  // what answers it opens under, in a panel raised off what it sits in. Closed again, it wasn't
  // asked.
  import type { Snippet } from 'svelte'
  import Icon from './Icon.svelte'

  type Props = {
    summary: string
    open?: boolean
    /** Opened or closed, as the element says. */
    ontoggle?: (open: boolean) => void
    children: Snippet
  }
  let { summary, open = $bindable(false), ontoggle, children }: Props = $props()

  let details: HTMLDetailsElement

  /** Whether it's open now: `open` follows the toggle event, which can come later (see #592). */
  export function opened(): boolean {
    return details?.open ?? open
  }
</script>

<details bind:this={details} bind:open ontoggle={(e) => ontoggle?.(e.currentTarget.open)}>
  <summary>{summary}<Icon name="chevron-down" /></summary>
  <div class="opened">{@render children()}</div>
</details>

<style>
  details {
    display: grid;
    gap: var(--space-2);
  }

  /* As a plain Button looks: a summary can't hold a button, so it wears one. */
  summary {
    display: inline-flex;
    align-items: center;
    justify-self: start;
    gap: var(--space-2);
    padding: var(--space-1) var(--space-3);
    border: var(--border-width) solid var(--color-border);
    border-radius: var(--radius-control);
    color: var(--color-text);
    background: var(--color-background);
    white-space: nowrap;
    list-style: none;
    cursor: pointer;
  }

  summary::-webkit-details-marker {
    display: none;
  }

  summary:hover,
  details[open] > summary {
    border-color: var(--color-accent);
  }

  summary :global(.icon) {
    transition: rotate var(--duration-open) var(--ease-out);
  }

  details[open] > summary :global(.icon) {
    rotate: 180deg;
  }

  .opened {
    display: grid;
    gap: var(--space-2);
    justify-items: start;
    padding: var(--space-2);
    border: var(--border-width) solid var(--color-rule);
    border-radius: var(--radius-control);
    background: var(--color-background);
    box-shadow: var(--shadow-pop);
  }
</style>

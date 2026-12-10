<script lang="ts">
  // One figure of the tree, marked by how sure it is: a guessed or converted one opens its rates,
  // and says so when the pointer rests on it.
  import type { Snippet } from 'svelte'
  import { copy } from '../../../copy'
  import type { Look } from '../../ledger/amounts'
  import Tooltip from '../../parts/Tooltip.svelte'

  type Props = {
    /** How sure the figure is, as `lookOf` reads its mark. */
    look: Look
    /** A figure that opens, clicked: its element, which its rates' popover opens from. */
    onopen: (anchor: HTMLElement) => void
    /** The figure's amount, drawn as the tree draws it. */
    children: Snippet
  }
  let { look, onopen, children }: Props = $props()

  /** The figure that opens, for its tooltip. */
  let button = $state<HTMLButtonElement>()
</script>

{#if look === 'plain'}<span data-look={look}>{@render children()}</span
  >{:else}<button
    bind:this={button}
    type="button"
    tabindex="-1"
    class={look}
    data-guessed={look === 'guessed' ? true : undefined}
    data-converted={look === 'converted' ? true : undefined}
    data-look={look}
    onclick={(event) => {
      event.stopPropagation()
      if (button !== undefined) onopen(button)
    }}>{@render children()}</button
  ><Tooltip for={button} text={copy.reports.tree.look[look]} />{/if}

<style>
  .guessed,
  .converted {
    padding: 0;
    border: 0;
    background: none;
    font: inherit;
    color: inherit;
    cursor: pointer;
    text-align: inherit;
  }

  .guessed {
    text-decoration: underline wavy var(--color-error);
  }

  .converted {
    text-decoration: underline dotted var(--color-muted);
  }
</style>

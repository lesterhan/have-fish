<script lang="ts">
  // An action's shortcut as a keycap per key, no `+` between them. The control it labels carries
  // `aria-keyshortcuts`, so the caps are hidden from a screen reader, which would say it twice.
  // It takes the ink of where it sits, which the contract checks; a fainter one would be a token
  // (see #607).
  import type { KeyedActionId } from '../../shared/actions'
  import { MAC, shortcutCaps } from '../shortcuts'

  /** An action's shortcut; or `key`, a list's own key that no menu has, such as Enter. */
  let { action, key }: { action: KeyedActionId; key?: never } | { action?: never; key: string } =
    $props()

  const caps = $derived(action ? shortcutCaps(action, MAC) : [key])
</script>

<span class="keys" aria-hidden="true">
  {#each caps as cap, i (i)}{#if i > 0}{' '}{/if}<kbd class:named={(cap ?? '').length > 1}
      >{cap}</kbd
    >{/each}
</span>

<style>
  /* The caps sit in a row, a hair apart, centred on the words beside them. */
  .keys {
    display: inline-flex;
    align-items: center;
    vertical-align: middle;
    gap: 3px;
    white-space: nowrap;
  }

  kbd {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    box-sizing: border-box;
    block-size: 17px;
    min-inline-size: 1.35em;
    padding: 0 var(--space-1);
    border: var(--border-width) solid color-mix(in oklab, currentColor 28%, transparent);
    border-block-end-width: 2px;
    border-block-end-color: color-mix(in oklab, currentColor 45%, transparent);
    border-block-start-color: color-mix(in oklab, currentColor 22%, transparent);
    border-radius: var(--radius-chip);
    font-family: var(--font-figures);
    font-size: var(--text-key);
    font-variant-numeric: tabular-nums;
    line-height: 1;
    white-space: nowrap;
  }

  /* A key is lit from above: its top edge catches the light and its bottom lies in shadow. On a
     dark surface that means the light edge is the top one, or a brighter bottom reads as sunk. */
  @media (prefers-color-scheme: dark) {
    kbd {
      border-block-start-color: color-mix(in oklab, currentColor 55%, transparent);
      border-block-end-color: color-mix(in oklab, currentColor 25%, transparent);
    }
  }

  /* A key spelled out — Ctrl, Shift, Enter, Esc, Tab — steps back: a smaller letter in a tighter
     cap, so it takes less of the row than a single key that does the work. */
  kbd.named {
    min-inline-size: 0;
    padding: 0 3px;
    font-size: var(--text-cap);
  }
</style>

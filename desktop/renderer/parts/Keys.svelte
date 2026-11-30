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

  /* One cap wherever it sits, drawn as a line icon in the ink around it: the cap's outline, and
     inside it the face's bottom edge, so it reads as a key on any surface with nothing to tune. */
  kbd {
    --line: color-mix(in oklab, currentColor 55%, transparent);
    --skirt: 1.5px;
    position: relative;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    box-sizing: border-box;
    block-size: 17px;
    min-inline-size: 1.35em;
    padding: 0 var(--space-1) var(--skirt);
    border: var(--border-width) solid var(--line);
    border-radius: var(--radius-chip);
    overflow: hidden;
    font-family: var(--font-figures);
    font-size: var(--text-key);
    font-variant-numeric: tabular-nums;
    line-height: 1;
    white-space: nowrap;
  }

  /* The skirt filled with a tint of the ink, lips and all: the face's shape casts it on what's
     around it, and the cap's round corners clip it. */
  kbd::before {
    content: '';
    position: absolute;
    inset: 0 0 var(--skirt);
    border-radius: 0 0 var(--radius-chip) var(--radius-chip);
    box-shadow: 0 0 0 var(--skirt) color-mix(in oklab, currentColor 22%, transparent);
    pointer-events: none;
  }

  /* The face's bottom edge, curving up into the sides a skirt's height above the base. */
  kbd::after {
    content: '';
    position: absolute;
    inset: 0 0 var(--skirt);
    border-block-end: var(--border-width) solid var(--line);
    border-radius: 0 0 var(--radius-chip) var(--radius-chip);
    pointer-events: none;
  }

  /* A key spelled out — Ctrl, Shift, Enter, Esc, Tab — steps back: a smaller letter in a tighter
     cap, so it takes less of the row than a single key that does the work. */
  kbd.named {
    min-inline-size: 0;
    padding-inline: 3px;
    font-size: var(--text-cap);
  }
</style>

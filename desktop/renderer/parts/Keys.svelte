<script lang="ts">
  // An action's shortcut as a keycap per key, no `+` between them. The control it labels carries
  // `aria-keyshortcuts`, so the caps are hidden from a screen reader, which would say it twice.
  // It takes the ink of where it sits, which the contract checks; a fainter one would be a token
  // (see #607).
  import type { KeyedActionId } from '../../shared/actions'
  import { MAC, shortcutCaps } from '../shortcuts'

  /** An action's shortcut; or `key`, a list's own key that no menu has, such as Enter. */
  let {
    action,
    key,
    accent = false,
  }: ({ action: KeyedActionId; key?: never } | { action?: never; key: string }) & {
    /** On the accent, whose ink runs against the scheme: a plain cap, with no light on it. */
    accent?: boolean
  } = $props()

  const caps = $derived(action ? shortcutCaps(action, MAC) : [key])
</script>

<span class="keys" class:accent aria-hidden="true">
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

  /* A key on a light surface: a white face, a line of the surface light along its top edge and
     the shadow at the bottom, so it stands up off the surface it sits on. */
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
    border-radius: var(--radius-chip);
    box-shadow: inset 0 1px 0 var(--color-background);
    background: var(--color-background);
    font-family: var(--font-figures);
    font-size: var(--text-key);
    font-variant-numeric: tabular-nums;
    line-height: 1;
    white-space: nowrap;
  }

  /* On a dark surface the surface light is the top edge itself: the top lip catches it and the
     bottom falls away into the surface. A face one step up would flatten it. */
  @media (prefers-color-scheme: dark) {
    kbd {
      border-block-start-color: color-mix(in oklab, currentColor 55%, transparent);
      border-block-end-color: color-mix(in oklab, currentColor 25%, transparent);
      box-shadow: none;
      background: none;
    }
  }

  /* The accent's ink runs against the scheme — light on Latte's purple, dark on Mocha's lavender
     — so no edge can be the lit one in both. There, the cap is its outline and nothing else. */
  .accent kbd {
    border-block-start-color: color-mix(in oklab, currentColor 28%, transparent);
    border-block-end-width: var(--border-width);
    border-block-end-color: color-mix(in oklab, currentColor 28%, transparent);
    box-shadow: none;
    background: none;
  }

  /* A key spelled out — Ctrl, Shift, Enter, Esc, Tab — steps back: a smaller letter in a tighter
     cap, so it takes less of the row than a single key that does the work. */
  kbd.named {
    min-inline-size: 0;
    padding: 0 3px;
    font-size: var(--text-cap);
  }
</style>

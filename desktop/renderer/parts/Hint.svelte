<script lang="ts">
  // A key's hint on a row: its cap, then an icon for what it does. The word stays for a screen
  // reader, the icon says it on screen.
  import type { KeyedActionId } from '../../shared/actions'
  import Icon from './Icon.svelte'
  import Keys from './Keys.svelte'

  let {
    action,
    key,
    icon,
    word,
    small = false,
  }: ({ action: KeyedActionId; key?: never } | { action?: never; key: string }) & {
    icon: string
    word: string
    /** Beside a cell's own text rather than at the row's end: a smaller icon. */
    small?: boolean
  } = $props()
</script>

<span class="hint">
  {#if action}<Keys {action} />{:else}<Keys key={key as string} />{/if}<Icon
    name={icon}
    size={small ? 12 : 14}
  /><span
    class="word">{word}</span
  >
</span>

<style>
  .hint {
    display: inline-flex;
    align-items: center;
    gap: var(--space-1);
    font-size: var(--text-small);
    color: var(--color-muted);
    white-space: nowrap;
  }

  .word {
    position: absolute;
    inline-size: 1px;
    block-size: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }
</style>

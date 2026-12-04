<script lang="ts">
  // A section set into what holds it, so a person can take it on by itself: a hard edge, faint
  // top and left, and bottom and right halfway to a control's border. No shadow: what holds it
  // already floats.
  import type { Snippet } from 'svelte'

  let { children }: { children: Snippet } = $props()
</script>

<div class="well">{@render children()}</div>

<style>
  .well {
    display: grid;
    gap: var(--space-2);
    padding: var(--space-2);
    border: var(--border-width) solid;
    border-color: var(--color-rule)
      color-mix(in srgb, var(--color-border) 50%, var(--color-rule))
      color-mix(in srgb, var(--color-border) 50%, var(--color-rule)) var(--color-rule);
    border-radius: var(--radius-control);
    background: var(--color-background);
  }
</style>

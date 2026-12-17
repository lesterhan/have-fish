<script lang="ts">
  // A rate still to fix, as a chip in the caution's orange: what an orange chip means, taught
  // where it first shows. Pressed, it asks for the rate in its place.
  type Props = {
    /** The rate it stands for, in figures. */
    rate: string
    /** Its accessible name: what pressing it does. */
    label: string
    onfix: () => void
  }
  let { rate, label, onfix }: Props = $props()
</script>

<button type="button" class="chip" aria-label={label} onclick={onfix}>{rate}</button>

<style>
  /* Chip's look at rest, as a field: the caution's tint over the caution's dotted line. */
  .chip {
    margin: 0;
    padding: var(--space-1) var(--space-2);
    border: none;
    border-block-end: calc(2 * var(--border-width)) dotted var(--color-caution);
    border-radius: var(--radius-control) var(--radius-control) 0 0;
    background: var(--color-caution-tint);
    font: inherit;
    font-family: var(--font-figures);
    font-variant-numeric: tabular-nums;
    font-weight: 600;
    color: inherit;
    cursor: default;
  }

  .chip:hover {
    border-block-end-style: solid;
  }

  .chip:focus-visible {
    outline: 2px solid var(--color-accent);
    outline-offset: 2px;
  }
</style>

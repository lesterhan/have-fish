<script lang="ts">
  // A floating layer where you read from it: opaque, or glass the window shows through, lifted,
  // and fading in 4px down. The place that shows it decides where it sits; this part owns how it
  // looks and moves.
  import type { Snippet } from 'svelte'

  type Props = {
    children: Snippet
    /** Glass, as the palette is: the window blurred through it, and its rows drawn for glass. */
    glass?: boolean
  }
  let { children, glass = false }: Props = $props()
</script>

<div class="popover" data-glass={glass ? '' : undefined}>{@render children()}</div>

<style>
  /* A column whose list shrinks to the room its layer has, and scrolls. */
  .popover {
    display: flex;
    flex-direction: column;
    min-block-size: 0;
    border: var(--border-width) solid var(--color-accent);
    border-radius: var(--radius-control);
    background: var(--color-background);
    box-shadow: var(--shadow-pop);
    overflow: hidden;
    animation: pop var(--duration-pop) var(--ease-out);
  }

  /* Glass's edge: a faint hairline, and the light catching along its top. */
  .popover[data-glass] {
    position: relative;
    border-color: var(--color-glass-edge);
    background: var(--color-glass);
    backdrop-filter: var(--glass-filter);
  }

  /* The light glinting off glass's top edge: brightest at the middle, gone by the corners. */
  .popover[data-glass]::before {
    content: '';
    position: absolute;
    inset-block-start: 0;
    inset-inline: 0;
    block-size: 1px;
    background: linear-gradient(to right, transparent, var(--color-glass-shine), transparent);
    pointer-events: none;
  }

  @keyframes pop {
    from {
      opacity: 0;
      translate: 0 calc(-1 * var(--space-1));
    }
  }
</style>

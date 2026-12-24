<script lang="ts">
  // A question folded away until it's opened: its summary, a button with a chevron, asks it, and
  // what answers it opens under, in a Well. Closed again, it wasn't asked, unless a caller keeps
  // what was answered and says it in the summary, as the Import place does.
  import type { Snippet } from 'svelte'
  import Icon from './Icon.svelte'
  import Well from './Well.svelte'

  type Props = {
    summary: string
    open?: boolean
    /** While held and open, a press on its line is refused, so the fold never closes. */
    held?: boolean
    /** Opened or closed, as the element says. */
    ontoggle?: (open: boolean) => void
    children: Snippet
  }
  let { summary, open = $bindable(false), held = false, ontoggle, children }: Props = $props()

  let details: HTMLDetailsElement
  let line: HTMLElement | undefined
  let inert = $state(false)

  /** Whether it's open now: `open` follows the toggle event, which can come later (see #592). */
  export function opened(): boolean {
    return details?.open ?? open
  }

  /** Puts the cursor on its line. */
  export function focus() {
    line?.focus()
  }

  function pressed(event: MouseEvent) {
    if (held && details.open) {
      event.preventDefault()
      return
    }
    // A press closes before its toggle event runs, so the content goes inert now.
    inert = details.open
  }

  function toggled(event: Event & { currentTarget: HTMLDetailsElement }) {
    inert = !event.currentTarget.open
    ontoggle?.(event.currentTarget.open)
  }
</script>

<details bind:this={details} bind:open ontoggle={toggled}>
  <summary bind:this={line} onclick={pressed}>{summary}<Icon name="chevron-down" /></summary>
  <div class="opened" {inert}><Well>{@render children()}</Well></div>
</details>

<style>
  details {
    display: grid;
    gap: var(--space-2);
    interpolate-size: allow-keywords;
  }

  /* What opens grows from nothing to its height, so what holds the fold (a popover, a pane) grows
     with it rather than jumping; closing shrinks it back. */
  details::details-content {
    block-size: 0;
    overflow: clip;
    transition:
      block-size var(--duration-open) var(--ease-out),
      content-visibility var(--duration-open) allow-discrete;
  }

  /* Opening shows what it holds at once, so a field in it can take the cursor on the toggle; only
     closing keeps it shown until it has shrunk. */
  details[open]::details-content {
    block-size: auto;
    transition: block-size var(--duration-open) var(--ease-out);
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
    white-space: normal;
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
  }

  /* Opened, the panel drops into place from just under the button. On the open state, since a
     closed fold's content is still drawn, hidden, and would play it unseen. */
  details[open] > .opened {
    animation: unfold var(--duration-open) var(--ease-out);
  }

  @keyframes unfold {
    from {
      opacity: 0;
      translate: 0 calc(-1 * var(--space-1));
    }
  }
</style>

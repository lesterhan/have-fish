<script lang="ts" module>
  /** The pointer rests this long before the first tooltip shows, so passing over shows nothing. */
  const WAIT = 600
  /** Within this long of one hiding, the next shows at once: moving along a row of icons. */
  const WARM = 500

  /** When a tooltip last hid, shared by every tooltip. */
  let hiddenAt = Number.NEGATIVE_INFINITY
</script>

<script lang="ts">
  // What a control is, shown beside the pointer and following it: its name, and its shortcut's
  // caps when it has one. It waits for the pointer to rest, unless one has just shown, and goes
  // when the pointer leaves or presses. From the keyboard it shows at once, beside the control.
  // The control keeps its `aria-label`; the tooltip is for the eye, so a screen reader skips it.
  import type { KeyedActionId } from '../../shared/actions'
  import { beside } from './floating'
  import Keys from './Keys.svelte'

  type Props = {
    /** The control it names. */
    for: HTMLElement | null | undefined
    text: string
    /** The shortcut that does the same, shown as caps after the name. */
    action?: KeyedActionId
    /** Shows nothing, as when the words are already on screen. */
    off?: boolean
    /** Held open beside the control, as the parts sheet shows it. */
    open?: boolean
  }
  let { for: control, text, action, off = false, open = false }: Props = $props()

  let at = $state<{ x: number; y: number } | null>(null)

  $effect(() => {
    const node = control
    if (!node) return
    let pointer = { x: 0, y: 0 }
    let timer: ReturnType<typeof setTimeout> | undefined
    const enter = (e: PointerEvent) => {
      pointer = { x: e.clientX, y: e.clientY }
      if (performance.now() - hiddenAt < WARM) at = pointer
      else timer = setTimeout(() => (at = pointer), WAIT)
    }
    const move = (e: PointerEvent) => {
      pointer = { x: e.clientX, y: e.clientY }
      if (at) at = pointer
    }
    const hide = () => {
      clearTimeout(timer)
      if (at && !off) hiddenAt = performance.now()
      at = null
    }
    const edge = () => {
      const box = node.getBoundingClientRect()
      at = { x: box.right, y: box.top + box.height / 2 }
    }
    const focus = () => {
      if (node.matches(':focus-visible')) edge()
    }
    if (open) {
      edge()
      return
    }
    node.addEventListener('pointerenter', enter)
    node.addEventListener('pointermove', move)
    node.addEventListener('pointerleave', hide)
    node.addEventListener('pointerdown', hide)
    node.addEventListener('focusin', focus)
    node.addEventListener('focusout', hide)
    return () => {
      clearTimeout(timer)
      node.removeEventListener('pointerenter', enter)
      node.removeEventListener('pointermove', move)
      node.removeEventListener('pointerleave', hide)
      node.removeEventListener('pointerdown', hide)
      node.removeEventListener('focusin', focus)
      node.removeEventListener('focusout', hide)
    }
  })
</script>

{#if at && !off}
  {@const { x, y } = at}
  <div class="tooltip" aria-hidden="true" {@attach (node) => void beside(node, x, y)}>
    {text}
    {#if action}<Keys {action} />{/if}
  </div>
{/if}

<style>
  /* Small and lifted, like a popover's look at a label's size; never in the pointer's way. */
  .tooltip {
    z-index: 10;
    display: flex;
    align-items: center;
    gap: var(--space-2);
    padding: var(--space-1) var(--space-2);
    border: var(--border-width) solid var(--color-border);
    border-radius: var(--radius-control);
    font-size: var(--text-small);
    color: var(--color-text);
    background: var(--color-background);
    box-shadow: var(--shadow-pop);
    white-space: nowrap;
    pointer-events: none;
    animation: show var(--duration-pop) var(--ease-out);
  }

  @keyframes show {
    from {
      opacity: 0;
    }
  }
</style>

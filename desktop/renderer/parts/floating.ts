// Puts a floating layer under its field, fixed to the window: the field's row or card clips what
// is inside it, and a picker must be able to spill over both. Floating UI places it and follows
// the field as the list scrolls, the window resizes, or the field itself changes size; with no
// room below, it flips above. `below` is where the layer starts when that isn't the field's own
// bottom: the composer's whole line, so it clears the ring. `--room` is the height it has.

import {
  autoUpdate,
  computePosition,
  flip,
  offset,
  shift,
  size,
  type VirtualElement,
} from '@floating-ui/dom'

/** An element bound with `bind:this`: undefined until drawn, and null once it's gone. */
type Bound = HTMLElement | null | undefined

export type Anchor = Bound | { field: Bound; below: Bound }

/** The gap between the field and its layer, and the least it keeps from the window's edge. */
const GAP = 4
const EDGE = 8

/** What the layer hangs from: the field, or a box as wide as the field and as tall as `below`. */
function referenceOf(anchor: Anchor): HTMLElement | VirtualElement | null {
  if (anchor instanceof HTMLElement) return anchor
  if (anchor === undefined || anchor === null) return null
  const { field, below } = anchor
  if (!(field instanceof HTMLElement)) return null
  if (!(below instanceof HTMLElement)) return field
  return {
    contextElement: field,
    getBoundingClientRect() {
      const at = field.getBoundingClientRect()
      const line = below.getBoundingClientRect()
      return new DOMRect(at.left, line.top, at.width, line.height)
    },
  }
}

/** Whether what a layer hangs from is in the page. */
function connected(reference: HTMLElement | VirtualElement): boolean {
  return reference instanceof HTMLElement
    ? reference.isConnected
    : reference.contextElement?.isConnected !== false
}

export function floating(node: HTMLElement, anchor: Anchor) {
  node.style.position = 'fixed'
  let stop = () => {}

  function follow(next: Anchor) {
    stop()
    const reference = referenceOf(next)
    if (reference === null) {
      stop = () => {}
      return
    }
    const place = async () => {
      // Hanging from nothing for now (its figure redrawn), it stays where it was.
      if (!connected(reference)) return
      // Measured whole, without last time's cap: capped to the room on one side, it would fit
      // there and never flip. The cap is back before a frame is drawn, so a list keeps its scroll.
      node.style.removeProperty('--room')
      if (node.getClientRects().length === 0) return
      const { x, y } = await computePosition(reference, node, {
        strategy: 'fixed',
        placement: 'bottom-start',
        middleware: [
          offset(GAP),
          flip({ padding: EDGE }),
          size({
            padding: EDGE,
            apply({ availableHeight, rects }) {
              node.style.minInlineSize = `${rects.reference.width}px`
              node.style.setProperty('--room', `${Math.max(0, availableHeight)}px`)
            },
          }),
        ],
      })
      node.style.insetInlineStart = `${x}px`
      node.style.top = `${y}px`
    }
    // While an ancestor animates its translate (a card opening), it is the box a fixed layer
    // is placed in; when the animation ends the window is again, so the layer is placed again.
    const ended = (event: AnimationEvent) => {
      if (event.target instanceof Node && event.target.contains(node)) void place()
    }
    document.addEventListener('animationend', ended, true)
    const unwatch = autoUpdate(reference, node, () => void place())
    stop = () => {
      unwatch()
      document.removeEventListener('animationend', ended, true)
    }
  }

  follow(anchor)
  return {
    update: follow,
    destroy: () => stop(),
  }
}

/** Between the pointer and a layer that follows it: clear of the arrow, near enough to read. */
const BESIDE = 14

/**
 * Puts a fixed layer beside a point, the pointer's or a corner of a field: to its right, flipped
 * to its left at the window's edge, and slid up or down to stay inside it.
 */
export async function beside(node: HTMLElement, x: number, y: number) {
  node.style.position = 'fixed'
  const point = {
    getBoundingClientRect: () => new DOMRect(x, y, 0, 0),
  }
  const at = await computePosition(point, node, {
    strategy: 'fixed',
    placement: 'right',
    middleware: [offset(BESIDE), flip({ padding: EDGE }), shift({ padding: EDGE })],
  })
  node.style.insetInlineStart = `${at.x}px`
  node.style.top = `${at.y}px`
}

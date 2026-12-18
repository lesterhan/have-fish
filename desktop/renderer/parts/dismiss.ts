// How a popover closes, as an action on its layer: Escape on a page goes back
// first, then Escape, the cursor leaving it, or a click outside while a write waits. A disabled
// control's blur, while it waits, comes with no focusout of the click after it, so that click is
// caught on the window.
// A control hidden under the cursor, as a page's foot is once its line saves, closes nothing: the
// cursor goes where the popover's onlost puts it.

/** While a write waits, what closes the popover, and what Escape does first. */
export type Dismissing = {
  waiting: () => boolean
  onclose: (back: boolean) => void
  oncancel?: () => void
  /** Escape on a page: back to its cards, true; false where there is no page to leave. */
  onback?: () => boolean
  /** A control holding the cursor was hidden: the cursor goes where it belongs. */
  onlost?: () => void
}

/** Where a click lands: in the popover, on a control outside it, or on nothing. */
type Click = 'in' | 'control' | 'nothing'

/** Where a click at `target` lands, `layer` being the popover's. */
function clickOf(target: EventTarget | null, layer: Node): Click {
  if (target instanceof Node && layer.contains(target)) return 'in'
  const control =
    target instanceof Element && target.closest('button, input, select, textarea, a, [tabindex]')
  return control === null || control === false ? 'nothing' : 'control'
}

/** What a blur out of the popover means: stay, hand the cursor on, close back, or close away. */
type Leaving = 'stay' | 'lost' | 'back' | 'away'

/**
 * What a cursor leaving `layer` means, with `target` what had it and `next` where it went: stay
 * while it went into the popover, or while an answer took the control away or disabled it; lost
 * while a save hid it in a popover still shown, so the cursor is handed on rather than the
 * popover closed. A place hidden whole hides the popover too, and that is leaving it. Back when
 * it went to nothing, or to what holds the popover, as a panel takes a click on its blank.
 */
function leaveOf(target: EventTarget | null, next: EventTarget | null, layer: Element): Leaving {
  if (next instanceof Node && layer.contains(next)) return 'stay'
  if (target instanceof Node && !target.isConnected) return 'stay'
  const hid = target instanceof Element && !target.checkVisibility()
  if (hid && layer.checkVisibility()) return 'lost'
  if (target instanceof HTMLElement && target.matches(':disabled')) return 'stay'
  return next === null || (next instanceof Node && next.contains(layer)) ? 'back' : 'away'
}

/** How a popover closes: Escape, the cursor leaving it, or a click outside while a write waits. */
export function dismiss(layer: HTMLElement, how: Dismissing) {
  let current = how

  function keydown(event: KeyboardEvent) {
    if (event.key === 'Escape') {
      if (!current.waiting() && current.onback?.() === true) return
      current.oncancel?.()
      current.onclose(true)
    }
  }

  // A click on another control keeps the cursor there, one on nothing gives its opener the cursor,
  // and a window that lost the cursor keeps the popover as it was.
  function focusout(event: FocusEvent) {
    if (!document.hasFocus()) return
    const leaving = leaveOf(event.target, event.relatedTarget, layer)
    if (leaving === 'lost') current.onlost?.()
    else if (leaving !== 'stay') current.onclose(leaving === 'back')
  }

  function pointerdown(event: PointerEvent) {
    if (!current.waiting()) return
    const click = clickOf(event.target, layer)
    if (click === 'in') return
    // Nothing takes the cursor: the click mustn't put it on the page after its opener has it.
    if (click === 'nothing') event.preventDefault()
    current.onclose(click === 'nothing')
  }

  layer.addEventListener('keydown', keydown)
  layer.addEventListener('focusout', focusout)
  window.addEventListener('pointerdown', pointerdown, true)
  return {
    update(next: Dismissing) {
      current = next
    },
    destroy() {
      layer.removeEventListener('keydown', keydown)
      layer.removeEventListener('focusout', focusout)
      window.removeEventListener('pointerdown', pointerdown, true)
    },
  }
}

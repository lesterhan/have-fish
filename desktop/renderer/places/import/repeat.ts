// A press that swaps the screen holds its point until the pointer moves or a key is pressed.

/** px, the platforms' double-click distance. */
export const SLOP = 4

export type Point = { x: number; y: number }

/** Whether `at` lies within SLOP of `from` on both axes; false when nothing is held. */
export function repeats(from: Point | null, at: Point): boolean {
  if (from === null) return false
  return Math.abs(at.x - from.x) <= SLOP && Math.abs(at.y - from.y) <= SLOP
}

/** Holds the point of a pointer press on a [data-swap], dropping a repeat there. */
export function holdRepeats(node: HTMLElement): () => void {
  let held: Point | null = null
  const doc = node.ownerDocument
  const point = (event: MouseEvent): Point => ({ x: event.clientX, y: event.clientY })
  const release = () => {
    held = null
  }
  const drop = (event: MouseEvent): boolean => {
    if (held === null || !repeats(held, point(event))) return false
    event.preventDefault()
    event.stopPropagation()
    return true
  }
  const onMove = (event: PointerEvent) => {
    if (held !== null && !repeats(held, point(event))) release()
  }
  const onClick = (event: MouseEvent) => {
    if (event.detail === 0) return
    if (drop(event)) return
    release()
    const target = event.target
    if (target instanceof Element && target.closest('[data-swap]') !== null) held = point(event)
  }
  node.addEventListener('mousedown', drop, true)
  node.addEventListener('click', onClick, true)
  node.addEventListener('pointermove', onMove, true)
  doc.addEventListener('keydown', release, true)
  return () => {
    node.removeEventListener('mousedown', drop, true)
    node.removeEventListener('click', onClick, true)
    node.removeEventListener('pointermove', onMove, true)
    doc.removeEventListener('keydown', release, true)
  }
}

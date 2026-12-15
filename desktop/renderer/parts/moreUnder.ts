// Marks a scrolling box `data-more` while there is more of it under what shows, so its style can
// fade its last line. Followed on scroll, when the box or anything in it changes size, and when
// what it holds changes; nothing animates, so a wait for the window to settle never waits on it.

/** Whether a box scrolled `top` down, `shown` tall, holding `whole`, has more under what shows. */
export const hasMoreUnder = (top: number, shown: number, whole: number): boolean =>
  top + shown < whole - 1

export function moreUnder(node: HTMLElement): { destroy: () => void } {
  const update = () => {
    node.toggleAttribute(
      'data-more',
      hasMoreUnder(node.scrollTop, node.clientHeight, node.scrollHeight),
    )
  }
  const sizes = new ResizeObserver(update)
  const watch = () => {
    sizes.disconnect()
    sizes.observe(node)
    for (const child of node.children) sizes.observe(child)
  }
  const changes = new MutationObserver(() => {
    watch()
    update()
  })
  node.addEventListener('scroll', update, { passive: true })
  changes.observe(node, { childList: true, subtree: true })
  watch()
  update()
  return {
    destroy() {
      node.removeEventListener('scroll', update)
      sizes.disconnect()
      changes.disconnect()
    },
  }
}

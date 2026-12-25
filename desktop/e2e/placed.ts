// Where a thing sits in the window: on top at its centre, inside the window, its centre, the
// rows wholly inside a scroll box, and wholly on top.

import type { Locator } from 'playwright-core'
import { expect } from 'vitest'

/** Scrolls the target into view, then polls that its box's centre is on it. */
export async function onTop(target: Locator): Promise<void> {
  await target.scrollIntoViewIfNeeded()
  await expect
    .poll(() =>
      target.evaluate((element) => {
        const box = element.getBoundingClientRect()
        const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2)
        return hit !== null && (hit === element || element.contains(hit))
      }),
    )
    .toBe(true)
}

/** Checks a reason and its button stay inside the window, on top at its centre. */
export async function insideWindow(target: Locator): Promise<void> {
  await expect.poll(() => target.count()).toBe(1)
  await expect.poll(() => target.isVisible()).toBe(true)
  const height = target.page().viewportSize()?.height ?? 800
  await expect
    .poll(async () => {
      const box = await target.boundingBox()
      return box !== null && box.y >= 0 && box.y + box.height <= height
    })
    .toBe(true)
  await onTop(target)
}

/** The centre of a locator's box, failing when it has none. */
export async function centreOf(target: Locator): Promise<{ x: number; y: number }> {
  const box = await target.boundingBox()
  if (box === null) throw new Error('expected a box')
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
}

/** Body rows wholly inside a scroll box, read in one evaluate on the locator. */
export async function whollyInside(box: Locator): Promise<number> {
  return await box.evaluate((element) => {
    const area = element.getBoundingClientRect()
    return [...element.querySelectorAll('tbody tr')].filter((row) => {
      const rect = row.getBoundingClientRect()
      return rect.top >= area.top && rect.bottom <= area.bottom
    }).length
  })
}

/**
 * Whether the middle of each of the target's four edges, 1 px inside, hits it: nothing lies
 * over any side of it.
 */
export async function wholeOnTop(target: Locator): Promise<boolean> {
  return await target.evaluate((element) => {
    const box = element.getBoundingClientRect()
    const points: [number, number][] = [
      [box.left + 1, box.top + box.height / 2],
      [box.right - 1, box.top + box.height / 2],
      [box.left + box.width / 2, box.top + 1],
      [box.left + box.width / 2, box.bottom - 1],
    ]
    return points.every(([x, y]) => {
      const hit = document.elementFromPoint(x, y)
      return hit !== null && (hit === element || element.contains(hit))
    })
  })
}

// The rows' box's count of transfers with no row, as the e2e reads it: its line, the box's
// inner edges, and whether a picker and Import stay put and uncovered as the count changes.

import type { Locator, Page } from 'playwright-core'
import { expect } from 'vitest'
import { confirm, rowsBox } from './statement'

/** The container query's limit, 15.1rem, in px. */
export const STUCK = 241.6
export const countLine = (box: Locator) => box.locator('[aria-live="polite"]')
export const countText = (box: Locator) => countLine(box).innerText()
export const boxHeight = (box: Locator) =>
  box.evaluate((element) => {
    const style = getComputedStyle(element)
    return (
      element.getBoundingClientRect().height -
      Number.parseFloat(style.borderTopWidth) -
      Number.parseFloat(style.borderBottomWidth)
    )
  })
export const innerBox = (box: Locator) =>
  box.evaluate((element) => {
    const rect = element.getBoundingClientRect()
    const style = getComputedStyle(element)
    const top = rect.top + Number.parseFloat(style.borderTopWidth)
    return { top, bottom: top + element.clientHeight }
  })

export type Still = { pickerMoved: number; importMoved: number | null; uncovered: boolean }

export async function still(
  page: Page,
  picker: Locator,
  pick: () => Promise<void>,
  into: string[],
): Promise<Still> {
  const box = rowsBox(page)
  const button = confirm(page, into)
  const beforePicker = await picker.boundingBox()
  const beforeImport = (await button.count()) > 0 ? await button.boundingBox() : null
  const beforeText = await countText(box)
  await pick()
  await expect.poll(() => countText(box)).not.toBe(beforeText)
  const afterPicker = await picker.boundingBox()
  const afterImport = (await button.count()) > 0 ? await button.boundingBox() : null
  if (beforePicker === null || afterPicker === null) throw new Error('expected a picker box')
  const uncovered = await picker.evaluate((element) => {
    const rect = element.getBoundingClientRect()
    const at = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2)
    return at !== null && (at === element || element.contains(at))
  })
  return {
    pickerMoved: afterPicker.y - beforePicker.y,
    importMoved:
      beforeImport !== null && afterImport !== null ? afterImport.y - beforeImport.y : null,
    uncovered,
  }
}

export async function toEdge(page: Page, picker: Locator): Promise<void> {
  const box = rowsBox(page)
  const inner = await innerBox(box)
  const height = await boxHeight(box)
  const line = await countLine(box).evaluate((element) => {
    const rect = element.parentElement?.getBoundingClientRect()
    return rect === undefined ? null : { top: rect.top, bottom: rect.bottom }
  })
  const stuck = height >= STUCK && line !== null && Math.abs(line.bottom - inner.bottom) <= 1
  const desired = (stuck && line !== null ? line.top : inner.bottom) - 2
  const pickerBox = await picker.boundingBox()
  if (pickerBox === null) throw new Error('expected a picker box')
  const scrollTop = await box.evaluate((element) => element.scrollTop)
  const max = await box.evaluate((element) => element.scrollHeight - element.clientHeight)
  const target = Math.min(max, Math.max(0, scrollTop + (pickerBox.y + pickerBox.height - desired)))
  await box.evaluate((element, top) => {
    element.scrollTop = top
  }, target)
  await box.evaluate(
    () =>
      new Promise<void>((resolve) => {
        requestAnimationFrame(() => resolve())
      }),
  )
}

export async function boxAt(page: Page, px: number): Promise<void> {
  const box = rowsBox(page)
  const viewport = page.viewportSize()
  if (viewport === null) throw new Error('expected a viewport')
  const now = await boxHeight(box)
  const height = Math.round(viewport.height + (px - now))
  await page.setViewportSize({ width: viewport.width, height })
  await expect.poll(async () => Math.abs((await boxHeight(box)) - px)).toBeLessThanOrEqual(0.5)
}

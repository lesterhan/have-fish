// A ledger row's landing light, as the batch, Show in the Ledger and undo e2e files read it.

import type { Page } from 'playwright-core'
import { selectedRow } from './app'

/** How many ledger rows are lit where they land. */
export const lit = (page: Page) => page.locator('ol[aria-label=Ledger] li[data-landed]').count()

/** The selected ledger row's edge, as computed: the ring while it lights, its edge at rest. */
export const selectedEdge = (page: Page) =>
  selectedRow(page).evaluate((li) => getComputedStyle(li).boxShadow)

/**
 * Reads the selected row's edge while its light runs, waits for every animation to end, and reads
 * it again: the two differ while the light shows.
 */
export async function litThenRests(page: Page): Promise<[string, string]> {
  await page.waitForFunction(
    () => document.querySelectorAll('ol[aria-label=Ledger] li[data-landed]').length === 1,
  )
  const whileLit = await selectedEdge(page)
  await page.waitForFunction(() => document.getAnimations().length === 0)
  const atRest = await selectedEdge(page)
  return [whileLit, atRest]
}

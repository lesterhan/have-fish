// A ledger row's landing light, as the batch, Show in the Ledger and undo e2e files read it.

import type { Page } from 'playwright-core'
import { expect } from 'vitest'
import { selectedRow } from './app'

const LIT = 'ol[aria-label=Ledger] li[data-landed]'

/** How many ledger rows are lit where they land. */
export const lit = (page: Page) => page.locator(LIT).count()

/** The selected ledger row's edge, as computed: the ring while it lights, its edge at rest. */
export const selectedEdge = (page: Page) =>
  selectedRow(page).evaluate((li) => getComputedStyle(li).boxShadow)

/** The animation each lit Ledger row runs, top to bottom. */
export const lights = (page: Page) =>
  page.locator(LIT).evaluateAll((lis) =>
    lis.map((li) =>
      li
        .getAnimations()
        .map((a) => (a instanceof CSSAnimation ? a.animationName : ''))
        .join(),
    ),
  )

/** The selected row's edge while its light runs, then once every animation has ended. */
export async function litThenRests(page: Page): Promise<[string, string]> {
  await expect.poll(() => lit(page)).toBe(1)
  const whileLit = await selectedEdge(page)
  await page.waitForFunction(() => document.getAnimations().length === 0)
  const atRest = await selectedEdge(page)
  return [whileLit, atRest]
}

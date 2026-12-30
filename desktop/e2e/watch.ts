// Notes, from now on, what an e2e test catches appearing in the page: a picker and words.

import type { Page } from 'playwright-core'

export type Seen = { picker: boolean; words: boolean }

/** Notes, from now on, a picker whose name holds `picker`, and any text matching `words`. */
export async function watch(page: Page, picker: string, words: string): Promise<void> {
  await page.evaluate(
    ([name, pattern]) => {
      const seen = { picker: false, words: false }
      ;(window as unknown as { seen: Seen }).seen = seen
      const check = () => {
        for (const select of document.querySelectorAll('select[aria-label]')) {
          if ((select.getAttribute('aria-label') ?? '').includes(name)) seen.picker = true
        }
        if (new RegExp(pattern).test(document.body.textContent ?? '')) seen.words = true
      }
      new MutationObserver(check).observe(document, { childList: true, subtree: true })
      check()
    },
    [picker, words] as const,
  )
}

export const seenBy = (page: Page): Promise<Seen> =>
  page.evaluate(() => (window as unknown as { seen: Seen }).seen)

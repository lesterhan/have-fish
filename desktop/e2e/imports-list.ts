// The imports list on the Import place: its lines, the one open, moving to and deleting one.

import type { Locator, Page } from 'playwright-core'
import { expect } from 'vitest'
import { copy } from '../copy'
import { region } from './statement'

export const importsList = (page: Page) =>
  page.getByRole('listbox', { name: copy.imports.list.label })
export const importOptions = (page: Page) => importsList(page).getByRole('option')
export const importLines = (page: Page) =>
  importOptions(page).evaluateAll((items) =>
    items.map((row) =>
      [...row.querySelectorAll(':scope > [data-cell]')]
        .map((cell) => cell.textContent?.trim() ?? '')
        .join(' | '),
    ),
  )

export const selectedLine = (list: Locator) => list.locator('[role=option][aria-selected=true]')
export const opened = (page: Page) => page.locator(`ol[aria-label="${copy.imports.opened.label}"]`)
export const openedSelected = (page: Page) => selectedLine(opened(page))

/** Focuses the Imports list and moves to the option with `file` and, when given, `account`. */
export async function selectImport(page: Page, file: string, account?: string): Promise<void> {
  const list = importsList(page)
  await list.focus()
  for (let i = 0; i < 5; i++) {
    const line = selectedLine(list)
    const text = await line.innerText()
    const holdsAccount =
      account === undefined || (await line.locator('[data-cell=account]').innerText()) === account
    if (text.includes(file) && holdsAccount) break
    await page.keyboard.press('ArrowDown')
  }
}

export async function pressDelete(page: Page, file: string, account?: string): Promise<void> {
  await selectImport(page, file, account)
  await page.keyboard.press('Delete')
}

/** Selects the option named for `file` with the arrows, and opens it, waiting for its rows. */
export async function openImport(page: Page, file: string): Promise<void> {
  await selectImport(page, file)
  const sorted = (await selectedLine(importsList(page)).innerText()).includes(
    copy.imports.list.sorted,
  )
  await page.keyboard.press('Enter')
  await expect.poll(() => region(page).locator('h1').innerText()).toBe(file)
  if (sorted) {
    await expect
      .poll(() => region(page).getByText(copy.imports.opened.empty, { exact: true }).count())
      .toBe(1)
  } else {
    await expect.poll(() => openedSelected(page).count()).toBe(1)
  }
}

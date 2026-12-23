// The drivers the import e2e files share for a statement on the Import place: dropping a file,
// mapping its columns, and confirming it.

import type { Locator, Page } from 'playwright-core'
import { expect } from 'vitest'
import { copy } from '../copy'
import { addAccount, cellsOf, goTo } from './app'

export const JULY = 'Date,Amount,Description\n2026-07-14,-12.50,Coffee\n2026-07-15,1500,Salary'

export const region = (page: Page) => page.getByRole('region', { name: copy.imports.title })
export const dropTarget = (page: Page) => region(page).getByRole('button').first()
export const table = (page: Page) => page.getByRole('table', { name: copy.imports.preview.label })

/**
 * Dispatch dragover then drop on the drop target with one file, as a person drops it. With
 * `button`, one evaluate clicks it just before the drop so both run in one page task.
 */
export async function dropFile(
  page: Page,
  name: string,
  text: string,
  button?: Locator,
): Promise<void> {
  const pressed = button === undefined ? null : await button.elementHandle()
  try {
    await dropTarget(page).evaluate(
      (element, dropped) => {
        if (dropped.pressed !== null) (dropped.pressed as HTMLElement).click()
        const data = new DataTransfer()
        data.items.add(new File([dropped.text], dropped.name, { type: 'text/csv' }))
        const accepted = element.dispatchEvent(
          new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: data }),
        )
        if (accepted) throw new Error('dragover was not prevented')
        element.dispatchEvent(
          new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: data }),
        )
      },
      { name, text, pressed },
    )
  } finally {
    await pressed?.dispose()
  }
}

/** Pick the account and each column by its label, then wait for the mapping to be applied. */
export async function mapTo(
  page: Page,
  account: string,
  columns: { date?: string; amount?: string; description?: string; currency?: string } = {},
): Promise<void> {
  const choose = (label: string, value: string) =>
    page.getByRole('combobox', { name: label }).selectOption({ label: value })
  await expect
    .poll(() => page.getByRole('combobox', { name: copy.imports.account.label }).count())
    .toBe(1)
  await choose(copy.imports.account.label, account)
  await choose(copy.imports.columns.date, columns.date ?? 'Date')
  await choose(copy.imports.columns.amount, columns.amount ?? 'Amount')
  await choose(copy.imports.columns.description, columns.description ?? 'Description')
  if (columns.currency !== undefined) {
    await choose(copy.imports.columns.currency, columns.currency)
  }
}

/** With wise:czk ready, on the Import place. */
export async function onImport(page: Page): Promise<void> {
  await addAccount(page, 'wise:czk', 'bank', 'CZK')
  await goTo(page, 'Import')
}

/** Pick a column by the picker's exact label. */
export async function pickColumn(page: Page, label: string, column: string): Promise<void> {
  await page.getByRole('combobox', { name: label, exact: true }).selectOption({ label: column })
}

/** One row of the preview, by its description. */
export function rowAt(page: Page, description: string): Locator {
  return table(page)
    .locator('tbody tr')
    .filter({ has: page.getByText(description, { exact: true }) })
    .first()
}

/** The row's cells, read inside a poll. */
export async function cellsAt(page: Page, description: string): Promise<string[]> {
  const [cells] = await cellsOf(rowAt(page, description))
  return cells ?? []
}

/** The option a picker shows as selected. */
export const selectedOption = (page: Page, label: string, option: string) =>
  page
    .getByRole('combobox', { name: label, exact: true })
    .getByRole('option', { name: option, exact: true, selected: true })

/** The switch that reads the amounts as a card's statement writes them. */
export const owedSwitch = (page: Page) =>
  page.getByRole('switch', { name: copy.imports.liability.label })

/** The confirm button on this place. */
export const confirm = (page: Page) =>
  page.getByRole('button', { name: copy.imports.confirm('wise:czk'), exact: true })

/** Drop a file, map it into wise:czk, confirm it, and wait for the written words. */
export async function confirmFile(
  page: Page,
  name: string,
  text: string,
  words: string,
): Promise<void> {
  await dropFile(page, name, text)
  await mapTo(page, 'wise:czk')
  await expect.poll(() => confirm(page).count()).toBe(1)
  await confirm(page).click()
  await expect
    .poll(() => region(page).getByRole('button', { name: words, exact: true }).count())
    .toBe(1)
}

/** Preview July into wise:czk, confirm it, and wait for the written words. */
export async function confirmJuly(page: Page): Promise<void> {
  const words = copy.imports.written('july.csv', 'wise:czk', {
    written: 2,
    skipped: 0,
    other: 0,
  })
  await confirmFile(page, 'july.csv', JULY, words)
}

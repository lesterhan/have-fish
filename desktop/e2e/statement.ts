// The drivers the import e2e files share on the Import place: dropping a file, mapping its
// columns, confirming it, and the imports it lists.

import type { Locator, Page } from 'playwright-core'
import { expect } from 'vitest'
import { copy } from '../copy'
import { anAccount } from '../main/ledger/fixtures'
import { addAccount, aHome, cellsOf, goTo, pickPath, selectedRow, writeInto } from './app'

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

/** Opens each closed group in the Import place by pressing its line. */
export async function openGroups(page: Page): Promise<void> {
  const closed = region(page).locator('details:not([open]) > summary')
  while ((await closed.count()) > 0) await closed.first().click()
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
  if (columns.currency !== undefined) await openGroups(page)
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
  await openGroups(page)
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

/** The confirm button on this place, named for the accounts it writes into. */
export const confirm = (page: Page, names: readonly string[] = ['wise:czk']) =>
  page.getByRole('button', {
    name: copy.imports.confirm(copy.imports.accounts(names)),
    exact: true,
  })

/** The stop's button that keeps Currency at None. */
export const keepNone = (page: Page) =>
  page.getByRole('button', { name: copy.imports.mixed.keep, exact: true })

/** The button that says every row on one side, or a Fee in column's codes, is right. */
export const yes = (page: Page) => page.getByRole('button', { name: copy.imports.yes, exact: true })

/** The button that says a word's rows moved no money. */
export const noMoney = (page: Page, word: string, rows: number) =>
  page.getByRole('button', { name: copy.imports.waits.noMoney(word, rows), exact: true })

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

export const AUG = 'Date,Amount,Description\n2026-08-02,-3.00,Tea'
export const augWords = copy.imports.written('aug.csv', 'wise:czk', {
  written: 1,
  skipped: 0,
  other: 0,
})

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

/** A home with a category to refile into, since a list's refile picks an existing path. */
export function homeWithFood(): string {
  const home = aHome()
  writeInto(home, [anAccount({ path: 'expenses:food', kind: 'category' })])
  return home
}

export async function refile(page: Page, description: string): Promise<void> {
  const list = 'ol[aria-label=Ledger]'
  await page.locator(list).focus()
  await page.keyboard.press('End')
  await expect.poll(async () => await selectedRow(page).innerText()).toContain(description)
  await page.keyboard.press('r')
  await expect.poll(() => page.locator(`${list} input[name=to]`).isVisible()).toBe(true)
  await pickPath(page, `${list} input[name=to]`, 'food')
  await expect
    .poll(() => page.locator(`${list} li`, { hasText: description }).innerText())
    .toContain('food')
}

export const selectedLine = (list: Locator) => list.locator('[role=option][aria-selected=true]')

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

/** Selects the option named for `file` with the arrows, and opens it. */
export async function openImport(page: Page, file: string): Promise<void> {
  await selectImport(page, file)
  await page.keyboard.press('Enter')
  await expect.poll(() => region(page).locator('h1').innerText()).toBe(file)
}

export const EACH = [
  'Date,Amount,Currency,Description,Direction,Got,Got in,Charge',
  '2026-07-13,100.00,CAD,Gift,IN,,,',
  '2026-07-14,250.00,CZK,Bakery,OUT,,,',
  '2026-07-15,20.00,CAD,Museum,OUT,15.00,EUR,0.50',
  '2026-07-16,1000.00,CZK,Salary,IN,,,',
  '2026-07-17,12.00,EUR,Tram,OUT,,,',
  '2026-07-18,50.00,EUR,Prize,IN,,,',
].join('\n')

export async function threeAccounts(page: Page): Promise<void> {
  await addAccount(page, 'wise:cad', 'bank', 'CAD')
  await addAccount(page, 'wise:eur', 'bank', 'EUR')
  await onImport(page)
}

export async function eachReady(page: Page, into = 'wise:czk', text = EACH): Promise<void> {
  await dropFile(page, 'each.csv', text)
  await mapTo(page, into, { currency: 'Currency' })
  await pickColumn(page, copy.imports.columns.direction, 'Direction')
  await pickColumn(page, copy.imports.direction.out, 'OUT')
  await pickColumn(page, copy.imports.columns.paid, 'Got')
  await pickColumn(page, copy.imports.columns.paidIn, 'Got in')
  await pickColumn(page, copy.imports.columns.fee, 'Charge')
  await pickColumn(page, copy.imports.fee.label, copy.imports.fee.top)
}

export function rowSelect(page: Page, code: string) {
  return page.getByRole('combobox', { name: copy.imports.to.row(code), exact: true })
}

export async function importEach(
  page: Page,
  names: readonly string[],
  counts: Parameters<typeof copy.imports.written>[2],
): Promise<void> {
  const words = copy.imports.written('each.csv', copy.imports.accounts(names), counts)
  await confirm(page, names).click()
  await expect
    .poll(() => region(page).getByRole('button', { name: words, exact: true }).count())
    .toBe(1)
}

export async function eachWritten(page: Page): Promise<void> {
  await rowSelect(page, 'CAD').selectOption({ label: 'wise:cad' })
  await rowSelect(page, 'EUR').selectOption({ label: 'wise:eur' })
  await importEach(page, ['wise:czk', 'wise:cad', 'wise:eur'], {
    written: 6,
    skipped: 0,
    other: 0,
    neither: 0,
    fees: 1,
  })
}

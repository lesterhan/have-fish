// The drivers the import e2e files share on the Import place: dropping a file, mapping its
// columns, confirming it, and the imports it lists.

import type { Locator, Page } from 'playwright-core'
import { expect } from 'vitest'
import { copy } from '../copy'
import { anAccount } from '../main/ledger/fixtures'
import { addAccount, aHome, cellsOf, goTo, pickPath, selectedRow, writeInto } from './app'

export const JULY = 'Date,Amount,Description\n2026-07-14,-12.50,Coffee\n2026-07-15,1500,Salary'
export const IN = 'Date,Amount,Description\n2026-07-14,12.50,Coffee\n2026-07-15,40.00,Gift'
export const FORTY = [
  'Date,Amount,Description',
  ...Array.from(
    { length: 40 },
    (_, i) => `2026-07-${String((i % 28) + 1).padStart(2, '0')},${i + 1}.00,Row ${i + 1}`,
  ),
].join('\n')

export const region = (page: Page) => page.getByRole('region', { name: copy.imports.title })
export const dropTarget = (page: Page) => region(page).locator('button[aria-keyshortcuts="Enter"]')
export const table = (page: Page) => page.getByRole('table', { name: copy.imports.preview.label })
export const rowsBox = (page: Page) =>
  page.getByRole('region', { name: copy.imports.preview.label })
export const seeRows = (page: Page) =>
  page.getByRole('button', { name: copy.imports.setup.see, exact: true })
export const changeSetup = (page: Page) =>
  page.getByRole('button', { name: copy.imports.rows.change, exact: true })
export const stepHeading = (page: Page) => region(page).getByRole('heading', { level: 2 })
const nextButton = (page: Page) =>
  page.getByRole('button', { name: copy.imports.setup.next, exact: true })
export const forward = (page: Page) => nextButton(page).or(seeRows(page))
const backButton = (page: Page) =>
  page.getByRole('button', { name: copy.imports.setup.back, exact: true })
const stillToPick = (page: Page) => page.getByText(/^Still to pick:/)

async function stayedError(page: Page, heading: string): Promise<Error> {
  const still = await stillToPick(page).allInnerTexts()
  const tail = still.length === 0 ? '' : `, ${still.join('; ')}`
  return new Error(`setup stayed on ${heading}${tail}`)
}

async function pressBack(page: Page, heading: Locator): Promise<void> {
  const before = await heading.innerText()
  await backButton(page).click()
  const moved = await expect
    .poll(async () => (await heading.innerText()) !== before, { timeout: 3_000 })
    .toBe(true)
    .then(() => true)
    .catch(() => false)
  if (!moved) throw await stayedError(page, before)
}

/** On the setup screen, at the chosen control when given, else on the first step. */
export async function toSetup(page: Page, shown?: Locator): Promise<void> {
  if (await changeSetup(page).isVisible()) {
    await changeSetup(page).click()
    await expect.poll(() => stepHeading(page).isVisible()).toBe(true)
  }
  const heading = stepHeading(page)
  if (shown === undefined) {
    while (await backButton(page).isVisible()) await pressBack(page, heading)
    return
  }
  if (await shown.isVisible()) return
  while (await backButton(page).isVisible()) {
    await pressBack(page, heading)
    if (await shown.isVisible()) return
  }
  for (;;) {
    if (await shown.isVisible()) return
    const before = await heading.innerText()
    if (!(await nextButton(page).isVisible())) throw await stayedError(page, before)
    await nextButton(page).click()
    const moved = await expect
      .poll(async () => (await shown.isVisible()) || (await heading.innerText()) !== before, {
        timeout: 3_000,
      })
      .toBe(true)
      .then(() => true)
      .catch(() => false)
    if (!moved) throw await stayedError(page, await heading.innerText())
  }
}

/** On the rows: Next while nothing is missing, then See the rows. */
export async function toRows(page: Page): Promise<void> {
  if (await rowsBox(page).isVisible()) return
  const heading = stepHeading(page)
  if ((await stillToPick(page).count()) > 0)
    throw await stayedError(page, await heading.innerText())
  while (await nextButton(page).isVisible()) {
    const before = await heading.innerText()
    await nextButton(page).click()
    const moved = await expect
      .poll(async () => (await heading.innerText()) !== before, { timeout: 3_000 })
      .toBe(true)
      .then(() => true)
      .catch(() => false)
    if (!moved) throw await stayedError(page, await heading.innerText())
    if ((await stillToPick(page).count()) > 0) {
      throw await stayedError(page, await heading.innerText())
    }
  }
  if ((await stillToPick(page).count()) > 0)
    throw await stayedError(page, await heading.innerText())
  await seeRows(page).click()
  await rowsBox(page).waitFor({ state: 'visible' })
}

async function endOnRows(page: Page): Promise<void> {
  if ((await stillToPick(page).count()) === 0) await toRows(page)
}

/** Picks Into, Date, Amount and Description on step 1 and stays there. */
export async function pickBasics(
  page: Page,
  account: string,
  columns: { date?: string; amount?: string; description?: string } = {},
): Promise<void> {
  const choose = (label: string, value: string) =>
    page.getByRole('combobox', { name: label, exact: true }).selectOption({ label: value })
  await expect
    .poll(() => page.getByRole('combobox', { name: copy.imports.account.label }).count())
    .toBe(1)
  await choose(copy.imports.account.label, account)
  await choose(copy.imports.columns.date, columns.date ?? 'Date')
  await choose(copy.imports.columns.amount, columns.amount ?? 'Amount')
  await choose(copy.imports.columns.description, columns.description ?? 'Description')
}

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
  if (
    button === undefined &&
    ((await changeSetup(page).isVisible()) || (await backButton(page).isVisible()))
  ) {
    await toSetup(page)
  }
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
  await toSetup(page)
  await pickBasics(page, account, columns)
  if (columns.currency !== undefined) {
    const currency = page.getByRole('combobox', {
      name: copy.imports.columns.currency,
      exact: true,
    })
    await toSetup(page, currency)
    await currency.selectOption({ label: columns.currency })
  }
  await endOnRows(page)
}

/** With wise:czk ready, on the Import place. */
export async function onImport(page: Page): Promise<void> {
  await addAccount(page, 'wise:czk', 'bank', 'CZK')
  await goTo(page, 'Import')
}

/** Pick a column by the picker's exact label and the words the option shows. */
export async function pickColumn(page: Page, label: string, column: string): Promise<void> {
  const picker = page.getByRole('combobox', { name: label, exact: true })
  await toSetup(page, picker)
  await picker.selectOption({ label: column })
  await endOnRows(page)
}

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

/** The centre of a locator's box, failing when it has none. */
export async function centreOf(target: Locator): Promise<{ x: number; y: number }> {
  const box = await target.boundingBox()
  if (box === null) throw new Error('expected a box')
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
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

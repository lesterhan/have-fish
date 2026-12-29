// The drivers the import e2e files share on the Import place: dropping a file, mapping its
// columns and confirming it.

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
/** The paragraph on Import that holds these words. */
export const barAt = (page: Page, words: string) =>
  region(page).locator('p').filter({ hasText: words })
export const dropTarget = (page: Page) => region(page).locator('button[aria-keyshortcuts="Enter"]')
export const table = (page: Page) =>
  page.getByRole('table', { name: copy.imports.preview.label, exact: true })
export const rowsBox = (page: Page) =>
  page.getByRole('region', { name: copy.imports.preview.label, exact: true })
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

/** Presses Back or Next and waits for the heading to change, or throws with what the step says. */
async function pressTo(page: Page, button: Locator): Promise<void> {
  const heading = stepHeading(page)
  const before = await heading.innerText()
  await button.click()
  const moved = await expect
    .poll(async () => (await heading.innerText()) !== before, { timeout: 3_000 })
    .toBe(true)
    .then(() => true)
    .catch(() => false)
  if (!moved) throw await stayedError(page, before)
}

/** On the setup screen, at the chosen control when given, else on the first step. */
export async function toSetup(page: Page, shown?: Locator): Promise<void> {
  await stepHeading(page).or(changeSetup(page)).waitFor()
  if (await changeSetup(page).isVisible()) await changeSetup(page).click()
  await expect.poll(() => stepHeading(page).isVisible()).toBe(true)
  if (shown === undefined) {
    while (await backButton(page).isVisible()) await pressTo(page, backButton(page))
    return
  }
  if (await shown.isVisible()) return
  while (await backButton(page).isVisible()) {
    await pressTo(page, backButton(page))
    if (await shown.isVisible()) return
  }
  while (!(await shown.isVisible())) {
    if (!(await nextButton(page).isVisible()))
      throw await stayedError(page, await stepHeading(page).innerText())
    await pressTo(page, nextButton(page))
  }
}

const NONE_ANSWERS = [
  [copy.imports.columns.currency, copy.imports.columns.noCurrency],
  [copy.imports.columns.paid, copy.imports.columns.noPaid],
  [copy.imports.columns.paidIn, copy.imports.columns.noPaidIn],
  [copy.imports.columns.fee, copy.imports.columns.noFee],
  [copy.imports.columns.feeIn, copy.imports.columns.noFeeIn],
  [copy.imports.columns.status, copy.imports.columns.noStatus],
] as const

/** On the step drawn, answers None for each asking picker still showing Choose a column. */
export async function answerNone(page: Page): Promise<void> {
  for (const [label, noneWords] of NONE_ANSWERS) {
    const picker = page.getByRole('combobox', { name: label, exact: true })
    if (!(await picker.isVisible())) continue
    if ((await selectedOption(page, label, copy.imports.columns.choose).count()) === 0) continue
    await picker.selectOption({ label: noneWords })
    await expect.poll(() => selectedOption(page, label, noneWords).count()).toBe(1)
  }
}

/**
 * On the rows: answers None for each picker the step drawn leaves at Choose a column, Next while
 * nothing is missing, then See the rows.
 */
export async function toRows(page: Page): Promise<void> {
  if (await rowsBox(page).isVisible()) return
  for (;;) {
    await answerNone(page)
    if ((await stillToPick(page).count()) > 0)
      throw await stayedError(page, await stepHeading(page).innerText())
    if (!(await nextButton(page).isVisible())) break
    await pressTo(page, nextButton(page))
  }
  await seeRows(page).click()
  await rowsBox(page).waitFor({ state: 'visible' })
}

async function endOnRows(page: Page): Promise<void> {
  await answerNone(page)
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
 * Dispatch dragover then drop on the drop target with one file, as a person drops it, wherever
 * the setup stands. With `button`, one evaluate clicks it just before the drop so both run in
 * one page task.
 */
export async function dropHere(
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

/**
 * Drop one file on the Import place: back on step 1 first if the setup is further on, as on main.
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
  await dropHere(page, name, text, button)
}

/**
 * Pick the account and each column by its label, wait for the mapping to be applied, and end by
 * answering None for each picker the step drawn leaves at Choose a column.
 */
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

/**
 * Pick a column by the picker's exact label and the words the option shows, ending by answering
 * None for each picker the step drawn leaves at Choose a column.
 */
export async function pickColumn(page: Page, label: string, column: string): Promise<void> {
  const picker = page.getByRole('combobox', { name: label, exact: true })
  await toSetup(page, picker)
  await picker.selectOption({ label: column })
  await endOnRows(page)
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

const inside = (
  box: { x: number; y: number; width: number; height: number },
  w: number,
  h: number,
) => box.x >= 0 && box.y >= 0 && box.x + box.width <= w && box.y + box.height <= h

/** Whether all of `target` sits inside the viewport, polled until it does. */
export async function inView(page: Page, target: Locator): Promise<void> {
  const viewport = page.viewportSize()
  if (viewport === null) throw new Error('expected a viewport size')
  await expect
    .poll(async () => {
      const rect = await target.boundingBox()
      return rect !== null && inside(rect, viewport.width, viewport.height)
    })
    .toBe(true)
}

/** The page's own vertical scroll, -1 when it has none. */
export const scrolledTo = (page: Page) =>
  page.evaluate(() => document.scrollingElement?.scrollTop ?? -1)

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

/** The button that says the rows' sides, or a Fee in column's codes, are right. */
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

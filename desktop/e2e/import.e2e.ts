// Importing a bank statement: the preview read through the mapping before anything is saved,
// the rows written into the account once I confirm, and the imports listed.

import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Locator, Page } from 'playwright-core'
import { describe, expect, test } from 'vitest'
import { copy } from '../copy'
import { anAccount } from '../main/ledger/fixtures'
import { anImport } from '../main/ledger/imports.fixtures'
import {
  addAccount,
  aHome,
  cellsOf,
  focusedLabel,
  focusedText,
  goTo,
  keptHome,
  launch,
  openChip,
  pickPath,
  rows,
  selectedRow,
  shownDay,
  spendCells,
  writeInto,
} from './app'

const NAV = 'nav[aria-label=Places]'
const COMMA = 'Date,Amount,Description\n2026-07-14,-12.50,Coffee'
const JULY = 'Date,Amount,Description\n2026-07-14,-12.50,Coffee\n2026-07-15,1500,Salary'
const STATEMENT =
  'Date,Date Processed,Description,Amount\n28 Nov 2024,28 Nov 2024,Coffee,12.50\n02 Dec 2024,03 Dec 2024,Payment,-40.00'
const OTHER =
  'Date,Amount,Description,Currency\n2026-07-14,-10.00,Coffee,CZK\n2026-07-15,-20.00,Tea,EUR'
const yearRow = (n: number) => `2026-07-14,-${(n % 900) + 1}.00,Row ${n}`
const YEAR = [
  'Date,Amount,Description',
  ...Array.from({ length: 3000 }, (_, i) => yearRow(i + 1)),
].join('\n')

const region = (page: Page) => page.getByRole('region', { name: copy.imports.title })
const dropTarget = (page: Page) => region(page).getByRole('button').first()
const table = (page: Page) => page.getByRole('table', { name: copy.imports.preview.label })
const current = (page: Page) => page.locator(`${NAV} [aria-current=page]`).innerText()

/**
 * Dispatch dragover then drop on the drop target with one file, as a person drops it. With
 * `button`, one evaluate clicks it just before the drop so both run in one page task.
 */
async function dropFile(page: Page, name: string, text: string, button?: Locator): Promise<void> {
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
async function mapTo(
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

const selectedLabel = async (page: Page, label: string): Promise<string> =>
  (
    await page
      .getByRole('combobox', { name: label })
      .evaluate((element) => (element as HTMLSelectElement).selectedOptions[0]?.textContent ?? '')
  ).trim()

/** With wise:czk ready, on the Import place. */
async function onImport(page: Page): Promise<void> {
  await addAccount(page, 'wise:czk', 'bank', 'CZK')
  await goTo(page, 'Import')
}

/** Drop July's statement and map it into wise:czk, waiting for its rows. */
async function previewJuly(page: Page): Promise<void> {
  await dropFile(page, 'july.csv', JULY)
  await mapTo(page, 'wise:czk')
  await expect.poll(() => table(page).locator('tbody tr').count()).toBe(2)
}

/** Drop the card statement and map it into `account`, waiting for its two rows. */
async function previewCard(page: Page, account: string): Promise<void> {
  await dropFile(page, 'card.csv', STATEMENT)
  await mapTo(page, account)
  await expect.poll(() => table(page).locator('tbody tr').count()).toBe(2)
}

/** Drop the year of 3,000 rows and map it into wise:czk, waiting for its summary. */
async function previewYear(page: Page): Promise<void> {
  await dropFile(page, 'year.csv', YEAR)
  await mapTo(page, 'wise:czk')
  await expect
    .poll(() => page.getByText(copy.imports.preview.summary('year.csv', 3000)).count(), {
      timeout: 15_000,
    })
    .toBe(1)
}

/** The confirm button on this place. */
const confirm = (page: Page) =>
  page.getByRole('button', { name: copy.imports.confirm('wise:czk'), exact: true })

/** The switch that reads the amounts as a card's statement writes them. */
const owedSwitch = (page: Page) => page.getByRole('switch', { name: copy.imports.liability.label })

/** Drop a file, map it into wise:czk, confirm it, and wait for the written words. */
async function confirmFile(page: Page, name: string, text: string, words: string): Promise<void> {
  await dropFile(page, name, text)
  await mapTo(page, 'wise:czk')
  await expect.poll(() => confirm(page).count()).toBe(1)
  await confirm(page).click()
  await expect
    .poll(() => region(page).getByRole('button', { name: words, exact: true }).count())
    .toBe(1)
}

/** Preview July into wise:czk, confirm it, and wait for the written words. */
async function confirmJuly(page: Page): Promise<void> {
  const words = copy.imports.written('july.csv', 'wise:czk', {
    written: 2,
    skipped: 0,
    other: 0,
  })
  await confirmFile(page, 'july.csv', JULY, words)
}

const AUG = 'Date,Amount,Description\n2026-08-02,-3.00,Tea'
const augWords = copy.imports.written('aug.csv', 'wise:czk', {
  written: 1,
  skipped: 0,
  other: 0,
})
const THREE =
  'Date,Amount,Description\n2026-08-01,-3.00,Milk\n2026-08-02,-4.00,Bread\n2026-08-03,-5.00,Tea'
const threeWords = copy.imports.written('three.csv', 'wise:czk', {
  written: 3,
  skipped: 0,
  other: 0,
})
const importsList = (page: Page) => page.getByRole('listbox', { name: copy.imports.list.label })
const importOptions = (page: Page) => importsList(page).getByRole('option')
const importLines = (page: Page) =>
  importOptions(page).evaluateAll((items) =>
    items.map((row) =>
      [...row.querySelectorAll(':scope > [data-cell]')]
        .map((cell) => cell.textContent?.trim() ?? '')
        .join(' | '),
    ),
  )

const julyDays = () => copy.app.days.span(shownDay('2026-07-14'), shownDay('2026-07-15'))
const juneDays = () => copy.app.days.span(shownDay('2026-06-01'), shownDay('2026-06-30'))
const augDays = () => shownDay('2026-08-02')

/** A home with a category to refile into, since a list's refile picks an existing path. */
function homeWithFood(): string {
  const home = aHome()
  writeInto(home, [anAccount({ path: 'expenses:food', kind: 'category' })])
  return home
}

async function refile(page: Page, description: string): Promise<void> {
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

const CARD = `section[aria-label="${copy.imports.opened.card}"]`
const opened = (page: Page) => page.locator(`ol[aria-label="${copy.imports.opened.label}"]`)
const left = (page: Page) => region(page).locator('header p').innerText()
const openedOut = (page: Page) =>
  spendCells(opened(page).locator('[role=option]')).then((all) => all.map((cell) => cell[1] ?? ''))
const selectedOption = (list: Locator) => list.locator('[role=option][aria-selected=true]')
const openedSelected = (page: Page) => selectedOption(opened(page))

/** Focuses the Imports list, selects the option named for `file` with the arrows, and opens it. */
async function openImport(page: Page, file: string): Promise<void> {
  const list = importsList(page)
  await list.focus()
  for (let i = 0; i < 5; i++) {
    if ((await selectedOption(list).innerText()).includes(file)) break
    await page.keyboard.press('ArrowDown')
  }
  await page.keyboard.press('Enter')
  await expect.poll(() => region(page).locator('h1').innerText()).toBe(file)
}

/** R on the selected opened row, a path typed, Enter: saves and the row leaves the list. */
async function refileOpened(page: Page, path: string): Promise<void> {
  await page.keyboard.press('r')
  await expect.poll(() => opened(page).locator('input[name=to]').isVisible()).toBe(true)
  await page.keyboard.type(path)
  await page.keyboard.press('Enter')
}

/** Imports three.csv into wise:czk on the Import place. */
async function threeReady(page: Page): Promise<void> {
  await onImport(page)
  await confirmFile(page, 'three.csv', THREE, threeWords)
}

/** Imports three.csv and opens it from the Imports list. */
async function openThree(page: Page): Promise<void> {
  await threeReady(page)
  await openImport(page, 'three.csv')
}

describe('Import, a bank statement before it is imported', () => {
  test('Ctrl+I opens Import on the drop target with its Enter keycap', async () => {
    const { page, press } = await launch(aHome())

    press('ctrl+i')

    await expect.poll(() => current(page)).toMatch(/^Import\s+Ctrl\s+I$/)
    await expect.poll(() => focusedText(page)).toMatch(/^Drop a bank statement/)
    const button = region(page).getByRole('button', {
      name: copy.imports.drop.prompt,
      exact: true,
    })
    await expect.poll(() => button.count()).toBe(1)
    await expect.poll(() => button.locator('kbd').allInnerTexts()).toEqual(['Enter'])
  })

  test('Enter on the drop target picks a CSV and shows the columns', async () => {
    const home = aHome()
    const { page, press } = await launch(home)
    // Intercepts the picker well before Enter: started just before it, the key can win (see #807).
    page.on('filechooser', () => {})
    await addAccount(page, 'wise:czk', 'bank', 'CZK')
    writeFileSync(join(home, 'july.csv'), COMMA)

    press('ctrl+i')
    await expect.poll(() => focusedText(page)).toMatch(/^Drop a bank statement/)
    const chooser = page.waitForEvent('filechooser')
    await page.keyboard.press('Enter')
    await (await chooser).setFiles(join(home, 'july.csv'))

    for (const label of [
      copy.imports.account.label,
      copy.imports.columns.date,
      copy.imports.columns.amount,
      copy.imports.columns.description,
      copy.imports.columns.currency,
    ]) {
      await expect.poll(() => page.getByRole('combobox', { name: label }).count()).toBe(1)
    }
  })

  test('dropping a CSV shows the columns', async () => {
    const { page } = await launch(aHome())
    await onImport(page)

    await dropFile(page, 'july.csv', COMMA)

    for (const label of [
      copy.imports.account.label,
      copy.imports.columns.date,
      copy.imports.columns.amount,
      copy.imports.columns.description,
      copy.imports.columns.currency,
    ]) {
      await expect.poll(() => page.getByRole('combobox', { name: label }).count()).toBe(1)
    }
  })

  test('a dropped statement shows its rows, money out apart from money in', async () => {
    const { page } = await launch(aHome())
    await onImport(page)

    await previewJuly(page)

    const rowsCells = await cellsOf(table(page).locator('tbody tr'))
    const [coffeeCells, salaryCells] = rowsCells
    if (coffeeCells === undefined || salaryCells === undefined) {
      throw new Error('expected two rows')
    }
    expect(coffeeCells[0]).toBe(shownDay('2026-07-14'))
    expect(coffeeCells[1]).toBe('Coffee')
    expect(coffeeCells[2]).toBe('12.50 CZK')
    expect(coffeeCells[3]).toBe('')
    expect(salaryCells[0]).toBe(shownDay('2026-07-15'))
    expect(salaryCells[1]).toBe('Salary')
    expect(salaryCells[2]).toBe('')
    expect(salaryCells[3]).toBe('+1,500.00 CZK')
    await expect
      .poll(() => page.getByText(copy.imports.preview.summary('july.csv', 2)).count())
      .toBe(1)
  })

  test('previewing a statement writes nothing to the ledger', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await previewJuly(page)

    await goTo(page, 'Ledger')

    expect(await rows(page)).toEqual([])
  })

  test('a PDF is refused on the drop target, and a CSV after it shows the columns', async () => {
    const { page } = await launch(aHome())
    await onImport(page)

    await dropFile(page, 'statement.pdf', 'not a statement')
    const refused = copy.imports.drop.notCsv('statement.pdf')
    await expect
      .poll(() => region(page).getByRole('button', { name: refused, exact: true }).count())
      .toBe(1)
    expect(await page.getByRole('combobox').count()).toBe(0)
    await expect.poll(() => focusedText(page)).toContain(refused)

    await dropFile(page, 'july.csv', COMMA)
    await expect
      .poll(() => page.getByRole('combobox', { name: copy.imports.columns.date }).count())
      .toBe(1)
  })

  test('a file with two columns of one name is refused on the drop target', async () => {
    const { page } = await launch(aHome())
    await goTo(page, 'Import')

    await dropFile(page, 'twice.csv', 'Date,Amount,Amount\n2026-07-14,1,2')

    await expect
      .poll(() =>
        region(page)
          .getByRole('button', {
            name: copy.imports.drop.repeated('twice.csv', 'Amount'),
            exact: true,
          })
          .count(),
      )
      .toBe(1)
  })

  test('a header with no rows is refused on the drop target', async () => {
    const { page } = await launch(aHome())
    await goTo(page, 'Import')

    await dropFile(page, 'empty.csv', 'Date,Amount,Description')

    await expect
      .poll(() =>
        region(page)
          .getByRole('button', {
            name: copy.imports.drop.empty('empty.csv'),
            exact: true,
          })
          .count(),
      )
      .toBe(1)
  })

  test('a bad date refuses the file and names its line under unread', async () => {
    const { page } = await launch(aHome())
    await onImport(page)

    await dropFile(
      page,
      'july.csv',
      'Date,Amount,Description\n2026-07-14,-1,a\n14/07/2026,-2,b\n2026-07-16,-3,c',
    )
    await mapTo(page, 'wise:czk')

    await expect.poll(() => page.getByText(copy.imports.preview.unread('july.csv')).count()).toBe(1)
    await expect
      .poll(() => page.getByText(copy.imports.lines.date(3, '14/07/2026')).count())
      .toBe(1)
    expect(await table(page).count()).toBe(0)
  })

  test('a row in another currency says in its description it will not be written', async () => {
    const { page } = await launch(aHome())
    await onImport(page)

    await dropFile(page, 'july.csv', OTHER)
    await mapTo(page, 'wise:czk', { currency: 'Currency' })
    await expect.poll(() => table(page).locator('tbody tr').count()).toBe(2)

    const [czk] = await cellsOf(table(page).locator('tbody tr').filter({ hasText: 'Coffee' }))
    if (czk === undefined) throw new Error('expected the coffee row')
    expect(czk[1]).toBe('Coffee')
    const [eur] = await cellsOf(table(page).locator('tbody tr').filter({ hasText: 'Tea' }))
    if (eur === undefined) throw new Error('expected the tea row')
    expect(eur[1]).toContain(copy.imports.preview.other('EUR', 'CZK'))
  })

  test('picking None for Currency puts every row back in the account currency', async () => {
    const { page } = await launch(aHome())
    await onImport(page)

    await dropFile(page, 'july.csv', OTHER)
    await mapTo(page, 'wise:czk', { currency: 'Currency' })
    await expect.poll(() => table(page).locator('tbody tr').count()).toBe(2)

    await page
      .getByRole('combobox', { name: copy.imports.columns.currency })
      .selectOption({ label: copy.imports.columns.noCurrency })

    const teaRow = table(page).locator('tbody tr').filter({ hasText: 'Tea' })
    await expect.poll(async () => (await cellsOf(teaRow))[0]?.[1]).toBe('Tea')
  })

  test('the preview follows the account picked to its currency', async () => {
    const { page } = await launch(aHome())
    await addAccount(page, 'wise:czk', 'bank', 'CZK')
    await addAccount(page, 'yen', 'bank', 'JPY')
    await goTo(page, 'Import')

    await dropFile(page, 'ramen.csv', 'Date,Amount,Description\n2026-07-14,-1500.50,Ramen')
    await mapTo(page, 'wise:czk')
    await expect.poll(() => table(page).locator('tbody tr').count()).toBe(1)

    await page
      .getByRole('combobox', { name: copy.imports.account.label })
      .selectOption({ label: 'yen' })

    await expect
      .poll(() => page.getByText(copy.imports.lines.fits(2, '-1500.50', 'JPY')).count())
      .toBe(1)
    expect(await table(page).count()).toBe(0)
  })

  test('dropping another CSV resets the columns and keeps the account', async () => {
    const { page } = await launch(aHome())
    await addAccount(page, 'wise:czk', 'bank', 'CZK')
    await addAccount(page, 'yen', 'bank', 'JPY')
    await goTo(page, 'Import')

    await dropFile(page, 'july.csv', JULY)
    await expect
      .poll(() => selectedLabel(page, copy.imports.account.label))
      .toBe(copy.imports.account.choose)
    await mapTo(page, 'wise:czk')
    await expect.poll(() => table(page).locator('tbody tr').count()).toBe(2)

    await dropFile(page, 'again.csv', 'Date,Amount,Description\n2026-07-16,-3.00,Tea')

    for (const label of [
      copy.imports.columns.date,
      copy.imports.columns.amount,
      copy.imports.columns.description,
    ]) {
      await expect.poll(() => selectedLabel(page, label)).toBe(copy.imports.columns.choose)
    }
    await expect.poll(() => selectedLabel(page, copy.imports.account.label)).toBe('wise:czk')
    expect(await table(page).count()).toBe(0)
  })

  test('with no account holding one currency, Import says to add one', async () => {
    const { page } = await launch(aHome())
    await addAccount(page, 'cash', 'cash')
    await goTo(page, 'Import')

    await dropFile(page, 'july.csv', COMMA)

    await expect.poll(() => page.getByText(copy.imports.account.none).count()).toBe(1)
    expect(await page.getByRole('combobox', { name: copy.imports.account.label }).count()).toBe(0)
  })

  test('a year of 3,000 rows previews with its last row in view', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await previewYear(page)
    const last = table(page).locator('tbody tr').last()
    await last.scrollIntoViewIfNeeded()
    await expect.poll(async () => (await cellsOf(last))[0]?.[1]).toContain('Row 3000')
  })
})

describe("Import, writing a statement's rows", () => {
  test('writes July into wise:czk and shows what was written on the drop target', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await previewJuly(page)
    const words = copy.imports.written('july.csv', 'wise:czk', {
      written: 2,
      skipped: 0,
      other: 0,
    })

    await confirm(page).click()

    await expect
      .poll(() => region(page).getByRole('button', { name: words, exact: true }).count())
      .toBe(1)
    await expect.poll(() => focusedText(page)).toContain(words)
    expect(await table(page).count()).toBe(0)
  })

  test('shows the written rows in the Ledger, newest first', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await confirmJuly(page)

    await goTo(page, 'Ledger')

    await expect
      .poll(() => rows(page))
      .toEqual([
        `${shownDay('2026-07-15')} | Salary | +1,500.00 CZK`,
        `${shownDay('2026-07-14')} | Coffee | 12.50 CZK`,
      ])
  })

  test('says nothing new when July is imported again', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await confirmJuly(page)
    await previewJuly(page)
    const words = copy.imports.written('july.csv', 'wise:czk', {
      written: 0,
      skipped: 2,
      other: 0,
    })

    await confirm(page).click()

    await expect
      .poll(() => region(page).getByRole('button', { name: words, exact: true }).count())
      .toBe(1)
    await goTo(page, 'Ledger')
    await expect.poll(() => rows(page)).toHaveLength(2)
  })

  test('writes only the CZK row and leaves the EUR row out', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await dropFile(page, 'other.csv', OTHER)
    await mapTo(page, 'wise:czk', { currency: 'Currency' })
    await expect.poll(() => table(page).locator('tbody tr').count()).toBe(2)
    const words = copy.imports.written('other.csv', 'wise:czk', {
      written: 1,
      skipped: 0,
      other: 1,
    })

    await confirm(page).click()

    await expect
      .poll(() => region(page).getByRole('button', { name: words, exact: true }).count())
      .toBe(1)
    await goTo(page, 'Ledger')
    await expect.poll(() => rows(page)).toEqual([`${shownDay('2026-07-14')} | Coffee | 10.00 CZK`])
  })

  test('undoes the import in one step from the drop target', async () => {
    const { page, press } = await launch(aHome())
    await onImport(page)
    await confirmJuly(page)

    press('ctrl+z')

    await expect.poll(() => current(page)).toMatch(/^Ledger/)
    await expect.poll(() => rows(page)).toEqual([])
  })

  test('shows no confirm button for a file it cannot read', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await dropFile(
      page,
      'bad.csv',
      'Date,Amount,Description\n2026-07-14,-1.00,Coffee\n14/07/2026,-2.00,Tea',
    )
    await mapTo(page, 'wise:czk')

    await expect.poll(() => page.getByText(copy.imports.preview.unread('bad.csv')).count()).toBe(1)
    await expect.poll(() => confirm(page).count()).toBe(0)
  })

  test('writes a year of 3,000 rows', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await previewYear(page)
    const words = copy.imports.written('year.csv', 'wise:czk', {
      written: 3000,
      skipped: 0,
      other: 0,
    })

    await confirm(page).click()

    await expect
      .poll(() => region(page).getByRole('button', { name: words, exact: true }).count(), {
        timeout: 15_000,
      })
      .toBe(1)
  })

  test('sends only one write when the year is confirmed twice', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await previewYear(page)
    const words = copy.imports.written('year.csv', 'wise:czk', {
      written: 3000,
      skipped: 0,
      other: 0,
    })

    await confirm(page).evaluate((button) => {
      const control = button as HTMLElement
      control.click()
      control.click()
    })
    await keptHome(page)

    await expect
      .poll(() => region(page).getByRole('button', { name: words, exact: true }).count(), {
        timeout: 15_000,
      })
      .toBe(1)
  })

  test('keeps a file dropped while the write is sent open', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await previewYear(page)
    const words = copy.imports.written('year.csv', 'wise:czk', {
      written: 3000,
      skipped: 0,
      other: 0,
    })

    await dropFile(page, 'july.csv', JULY, confirm(page))
    await keptHome(page)

    await expect
      .poll(() => region(page).getByRole('button', { name: words, exact: true }).count())
      .toBe(1)
    await expect
      .poll(() => page.getByRole('combobox', { name: copy.imports.columns.date }).count())
      .toBe(1)
  })

  test('names the account written into when another is picked while it is sent', async () => {
    const { page } = await launch(aHome())
    await addAccount(page, 'fio:czk', 'bank', 'CZK')
    await onImport(page)
    await previewJuly(page)
    const accountSelect = await page
      .getByRole('combobox', { name: copy.imports.account.label })
      .elementHandle()
    if (accountSelect === null) throw new Error('expected the account select')
    const words = copy.imports.written('july.csv', 'wise:czk', {
      written: 2,
      skipped: 0,
      other: 0,
    })

    try {
      await confirm(page).evaluate((button, select) => {
        ;(button as HTMLElement).click()
        const account = select as HTMLSelectElement
        const option = [...account.options].find((one) => one.textContent?.trim() === 'fio:czk')
        if (option === undefined) throw new Error('expected the fio:czk option')
        account.value = option.value
        account.dispatchEvent(new Event('change', { bubbles: true }))
      }, accountSelect)
    } finally {
      await accountSelect.dispose()
    }
    await keptHome(page)

    await expect
      .poll(() => region(page).getByRole('button', { name: words, exact: true }).count())
      .toBe(1)
    await expect.poll(() => focusedText(page)).toContain(words)
    expect(await table(page).count()).toBe(0)
  })
})

describe('Import, a card statement as what I owe', () => {
  test('a card statement shows its charges out and payments in with the switch on', async () => {
    const { page } = await launch(aHome())
    await addAccount(page, 'visa', 'card', 'CZK')
    await onImport(page)

    await previewCard(page, 'visa')

    await expect.poll(() => owedSwitch(page).isChecked()).toBe(true)
    const [coffeeCells, paymentCells] = await cellsOf(table(page).locator('tbody tr'))
    if (coffeeCells === undefined || paymentCells === undefined) {
      throw new Error('expected two rows')
    }
    expect(coffeeCells[0]).toBe(shownDay('2024-11-28'))
    expect(coffeeCells[1]).toBe('Coffee')
    expect(coffeeCells[2]).toBe('12.50 CZK')
    expect(coffeeCells[3]).toBe('')
    expect(paymentCells[0]).toBe(shownDay('2024-12-02'))
    expect(paymentCells[1]).toBe('Payment')
    expect(paymentCells[2]).toBe('')
    expect(paymentCells[3]).toBe('+40.00 CZK')
  })

  test("a bank account shows the card statement's positive amounts as money in", async () => {
    const { page } = await launch(aHome())
    await addAccount(page, 'visa', 'card', 'CZK')
    await onImport(page)

    await previewCard(page, 'wise:czk')

    await expect.poll(() => owedSwitch(page).isChecked()).toBe(false)
    const [coffeeCells] = await cellsOf(
      table(page).locator('tbody tr').filter({ hasText: 'Coffee' }),
    )
    if (coffeeCells === undefined) throw new Error('expected the coffee row')
    expect(coffeeCells[2]).toBe('')
    expect(coffeeCells[3]).toBe('+12.50 CZK')
  })

  test('flipping the switch flips the preview at once', async () => {
    const { page } = await launch(aHome())
    await addAccount(page, 'visa', 'card', 'CZK')
    await onImport(page)
    await previewCard(page, 'visa')
    const coffee = () => table(page).locator('tbody tr').filter({ hasText: 'Coffee' })

    await owedSwitch(page).click()

    await expect.poll(() => owedSwitch(page).isChecked()).toBe(false)
    await expect.poll(async () => (await cellsOf(coffee()))[0]?.[2]).toBe('')
    await expect.poll(async () => (await cellsOf(coffee()))[0]?.[3]).toBe('+12.50 CZK')
  })

  test('a column change after a flip keeps the hand choice', async () => {
    const { page } = await launch(aHome())
    await addAccount(page, 'visa', 'card', 'CZK')
    await onImport(page)
    await previewCard(page, 'visa')
    await owedSwitch(page).click()
    await expect.poll(() => owedSwitch(page).isChecked()).toBe(false)

    await page
      .getByRole('combobox', { name: copy.imports.columns.date })
      .selectOption({ label: 'Date Processed' })

    await expect.poll(() => owedSwitch(page).isChecked()).toBe(false)
    const payment = () => table(page).locator('tbody tr').filter({ hasText: 'Payment' })
    await expect.poll(async () => (await cellsOf(payment()))[0]?.[0]).toBe(shownDay('2024-12-03'))
  })

  test('an account change after a flip keeps the hand choice', async () => {
    const { page } = await launch(aHome())
    await addAccount(page, 'visa', 'card', 'CZK')
    await onImport(page)
    await previewCard(page, 'visa')
    await owedSwitch(page).click()
    await expect.poll(() => owedSwitch(page).isChecked()).toBe(false)
    const account = page.getByRole('combobox', { name: copy.imports.account.label })

    await account.selectOption({ label: 'wise:czk' })
    await expect.poll(() => owedSwitch(page).isChecked()).toBe(false)
    await account.selectOption({ label: 'visa' })
    await expect.poll(() => owedSwitch(page).isChecked()).toBe(false)
  })

  test('a new file follows the card again', async () => {
    const { page } = await launch(aHome())
    await addAccount(page, 'visa', 'card', 'CZK')
    await onImport(page)
    await previewCard(page, 'visa')
    await owedSwitch(page).click()
    await expect.poll(() => owedSwitch(page).isChecked()).toBe(false)

    await dropFile(page, 'card.csv', STATEMENT)
    await expect.poll(() => selectedLabel(page, copy.imports.account.label)).toBe('visa')
    await mapTo(page, 'visa')

    await expect.poll(() => owedSwitch(page).isChecked()).toBe(true)
  })

  test('imports a card statement with the switch on and shows its charges as spends', async () => {
    const { page, press } = await launch(aHome())
    await addAccount(page, 'visa', 'card', 'CZK')
    await onImport(page)
    await previewCard(page, 'visa')
    await expect.poll(() => owedSwitch(page).isChecked()).toBe(true)
    const words = copy.imports.written('card.csv', 'visa', {
      written: 2,
      skipped: 0,
      other: 0,
    })

    await page.getByRole('button', { name: copy.imports.confirm('visa'), exact: true }).click()

    await expect
      .poll(() => region(page).getByRole('button', { name: words, exact: true }).count())
      .toBe(1)
    press('ctrl+1')
    await expect.poll(() => current(page)).toMatch(/^Ledger/)
    await expect
      .poll(() => rows(page))
      .toEqual([
        `${shownDay('2024-12-02')} | Payment | +40.00 CZK`,
        `${shownDay('2024-11-28')} | Coffee | 12.50 CZK`,
      ])
  })

  test('imports a card statement with the switch off and reads its rows signed', async () => {
    const { page, press } = await launch(aHome())
    await addAccount(page, 'visa', 'card', 'CZK')
    await onImport(page)
    await previewCard(page, 'visa')
    await owedSwitch(page).click()
    await expect.poll(() => owedSwitch(page).isChecked()).toBe(false)
    const words = copy.imports.written('card.csv', 'visa', {
      written: 2,
      skipped: 0,
      other: 0,
    })

    await page.getByRole('button', { name: copy.imports.confirm('visa'), exact: true }).click()

    await expect
      .poll(() => region(page).getByRole('button', { name: words, exact: true }).count())
      .toBe(1)
    press('ctrl+1')
    await expect.poll(() => current(page)).toMatch(/^Ledger/)
    await expect
      .poll(() => rows(page))
      .toEqual([
        `${shownDay('2024-12-02')} | Payment | 40.00 CZK`,
        `${shownDay('2024-11-28')} | Coffee | +12.50 CZK`,
      ])
  })
})

describe('Import, the list of imports', () => {
  test('lists each import newest first with its account, days and rows left', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await confirmJuly(page)
    await confirmFile(page, 'aug.csv', AUG, augWords)

    await expect
      .poll(() => importLines(page))
      .toEqual([
        `aug.csv | wise:czk | ${augDays()} | ${copy.imports.list.left(1)}`,
        `july.csv | wise:czk | ${julyDays()} | ${copy.imports.list.left(2)}`,
      ])
  })

  test('lists a finished import after an open one', async () => {
    const home = aHome()
    const czk = anAccount({ path: 'assets:wise:czk', kind: 'bank', currency: 'CZK' })
    const june = anImport({
      file: 'june.csv',
      accountId: czk.id,
      state: 'finished',
      from: '2026-06-01',
      to: '2026-06-30',
    })
    writeInto(home, [czk, june])
    const { page } = await launch(home)
    await goTo(page, 'Import')
    await confirmJuly(page)

    await expect
      .poll(() => importLines(page))
      .toEqual([
        `july.csv | wise:czk | ${julyDays()} | ${copy.imports.list.left(2)}`,
        `june.csv | wise:czk | ${juneDays()} | ${copy.imports.list.finished}`,
      ])
  })

  test('counts a row down after refiling Coffee in the Ledger', async () => {
    const { page } = await launch(homeWithFood())
    await onImport(page)
    await confirmJuly(page)
    await confirmFile(page, 'aug.csv', AUG, augWords)
    await goTo(page, 'Ledger')
    await refile(page, 'Coffee')
    await goTo(page, 'Import')

    await expect
      .poll(() => importLines(page))
      .toEqual([
        `aug.csv | wise:czk | ${augDays()} | ${copy.imports.list.left(1)}`,
        `july.csv | wise:czk | ${julyDays()} | ${copy.imports.list.left(1)}`,
      ])
  })

  test('keeps the rows left after a restart', async () => {
    const home = homeWithFood()
    const first = await launch(home)
    await onImport(first.page)
    await confirmJuly(first.page)
    await confirmFile(first.page, 'aug.csv', AUG, augWords)
    await goTo(first.page, 'Ledger')
    await refile(first.page, 'Coffee')
    await first.quit()

    const again = await launch(home)
    await goTo(again.page, 'Import')
    await expect
      .poll(() => importLines(again.page))
      .toEqual([
        `aug.csv | wise:czk | ${augDays()} | ${copy.imports.list.left(1)}`,
        `july.csv | wise:czk | ${julyDays()} | ${copy.imports.list.left(1)}`,
      ])
  })

  test('hides the list while a statement is read and shows it again after confirming', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await confirmFile(page, 'aug.csv', AUG, augWords)

    await dropFile(page, 'july.csv', JULY)
    await expect
      .poll(() => page.getByRole('combobox', { name: copy.imports.columns.date }).count())
      .toBe(1)
    expect(await importsList(page).count()).toBe(0)

    await mapTo(page, 'wise:czk')
    await expect.poll(() => confirm(page).count()).toBe(1)
    await confirm(page).click()
    await expect
      .poll(() => importLines(page))
      .toEqual([
        `july.csv | wise:czk | ${julyDays()} | ${copy.imports.list.left(2)}`,
        `aug.csv | wise:czk | ${augDays()} | ${copy.imports.list.left(1)}`,
      ])
  })

  test('draws no list of imports on a fresh ledger', async () => {
    const { page } = await launch(aHome())
    await goTo(page, 'Import')

    await expect.poll(() => importsList(page).count()).toBe(0)
  })

  test('keeps the list under the drop target when a dropped file is refused', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await confirmFile(page, 'aug.csv', AUG, augWords)

    await dropFile(page, 'notes.txt', 'not a statement')
    const refused = copy.imports.drop.notCsv('notes.txt')
    await expect
      .poll(() => region(page).getByRole('button', { name: refused, exact: true }).count())
      .toBe(1)
    await expect
      .poll(() => importLines(page))
      .toEqual([`aug.csv | wise:czk | ${augDays()} | ${copy.imports.list.left(1)}`])
  })

  test('says nothing left to sort when a one-row import is refiled', async () => {
    const { page } = await launch(homeWithFood())
    await onImport(page)
    await confirmFile(page, 'aug.csv', AUG, augWords)
    await goTo(page, 'Ledger')
    await refile(page, 'Tea')
    await goTo(page, 'Import')

    await expect
      .poll(() => importLines(page))
      .toEqual([`aug.csv | wise:czk | ${augDays()} | ${copy.imports.list.sorted}`])
  })

  test('says no account is here yet when its import names a missing one', async () => {
    const home = aHome()
    writeInto(home, [anImport({ file: 'aug.csv' })])
    const { page } = await launch(home)
    await goTo(page, 'Import')

    await expect
      .poll(async () => (await cellsOf(importOptions(page)))[0]?.[1])
      .toBe(copy.imports.list.noAccount)
  })
})

describe('Import, sorting the rows an import left', () => {
  test('opens an import and shows its rows left to sort', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await confirmJuly(page)

    await openImport(page, 'july.csv')

    await expect
      .poll(() => left(page))
      .toBe(copy.imports.opened.line('wise:czk', copy.imports.list.left(2)))
    await expect.poll(() => openedOut(page)).toEqual(['Salary', 'Coffee'])
    await expect.poll(() => focusedText(page)).toContain('Salary')
    await expect.poll(() => focusedText(page)).not.toContain('july.csv')
  })

  test('refiling a row with R selects the row below', async () => {
    const { page } = await launch(homeWithFood())
    await openThree(page)
    await page.keyboard.press('ArrowDown')
    await expect.poll(() => openedSelected(page).innerText()).toContain('Bread')

    await refileOpened(page, 'food')

    await expect.poll(() => openedOut(page)).toEqual(['Tea', 'Milk'])
    await expect.poll(() => openedSelected(page).innerText()).toContain('Milk')
    await expect
      .poll(() => left(page))
      .toBe(copy.imports.opened.line('wise:czk', copy.imports.list.left(2)))
  })

  test('undoing a refile in an opened import selects the row again', async () => {
    const { page } = await launch(homeWithFood())
    await openThree(page)
    await page.keyboard.press('ArrowDown')
    await refileOpened(page, 'food')
    await expect.poll(() => openedOut(page)).toEqual(['Tea', 'Milk'])

    await page.keyboard.press('Control+z')

    await expect.poll(() => current(page)).toMatch(/^Import/)
    await expect.poll(() => openedOut(page)).toEqual(['Tea', 'Bread', 'Milk'])
    await expect.poll(() => openedSelected(page).innerText()).toContain('Bread')
    await expect
      .poll(() => left(page))
      .toBe(copy.imports.opened.line('wise:czk', copy.imports.list.left(3)))
  })

  test('Esc goes back to the list with the import selected', async () => {
    const { page } = await launch(homeWithFood())
    await threeReady(page)
    await confirmFile(page, 'aug.csv', AUG, augWords)
    await openImport(page, 'three.csv')
    await refileOpened(page, 'food')
    await expect.poll(() => openedOut(page)).toEqual(['Bread', 'Milk'])

    await page.keyboard.press('Escape')

    await expect.poll(() => opened(page).count()).toBe(0)
    await expect.poll(() => focusedLabel(page)).toBe(copy.imports.list.label)
    await expect.poll(() => selectedOption(importsList(page)).innerText()).toContain('three.csv')
    await expect
      .poll(() => selectedOption(importsList(page)).innerText())
      .toContain(copy.imports.list.left(2))
    await expect.poll(() => dropTarget(page).innerText()).toContain(augWords)
  })

  test('undoing the opened import goes back to the list with another selected', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await confirmFile(page, 'aug.csv', AUG, augWords)
    await confirmJuly(page)
    await openImport(page, 'july.csv')

    await page.keyboard.press('Control+z')

    await expect.poll(() => current(page)).toMatch(/^Import/)
    await expect.poll(() => region(page).locator('h1').innerText()).toBe(copy.imports.title)
    await expect.poll(() => opened(page).count()).toBe(0)
    await expect.poll(() => focusedLabel(page)).toBe(copy.imports.list.label)
    await expect.poll(() => selectedOption(importsList(page)).innerText()).toContain('aug.csv')
  })

  test('undoing the last import leaves the drop target holding the cursor', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await confirmJuly(page)
    await openImport(page, 'july.csv')

    await page.keyboard.press('Control+z')

    await expect.poll(() => current(page)).toMatch(/^Import/)
    await expect.poll(() => region(page).locator('h1').innerText()).toBe(copy.imports.title)
    await expect.poll(() => opened(page).count()).toBe(0)
    await expect.poll(() => focusedLabel(page)).toBe('BUTTON')
    await expect
      .poll(() => focusedText(page))
      .toContain(copy.imports.written('july.csv', 'wise:czk', { written: 2, skipped: 0, other: 0 }))
  })

  test('says nothing is left to sort when the last row leaves', async () => {
    const { page } = await launch(homeWithFood())
    await onImport(page)
    await confirmFile(page, 'aug.csv', AUG, augWords)
    await openImport(page, 'aug.csv')

    await refileOpened(page, 'food')

    await expect.poll(() => openedOut(page)).toEqual([])
    await expect
      .poll(() => region(page).getByText(copy.imports.opened.empty, { exact: true }).count())
      .toBe(1)
    await expect
      .poll(() => left(page))
      .toBe(copy.imports.opened.line('wise:czk', copy.imports.list.sorted))
  })

  test('Enter on an income row opens its card', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await confirmJuly(page)
    await openImport(page, 'july.csv')

    await page.keyboard.press('Enter')

    await expect.poll(() => page.locator(CARD).count()).toBe(1)
    await expect.poll(() => page.locator(CARD).innerText()).toContain('Salary')
  })

  test('picking a source from the card’s From chip leaves the list', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await confirmJuly(page)
    await openImport(page, 'july.csv')
    await page.keyboard.press('Enter')
    await expect.poll(() => page.locator(CARD).count()).toBe(1)

    await openChip(page, 'from', CARD)
    await page.keyboard.type('salary')
    await page.keyboard.press('Enter')

    await expect.poll(() => openedOut(page)).toEqual(['Coffee'])
    await expect.poll(() => openedSelected(page).innerText()).toContain('Coffee')
    await expect.poll(() => focusedText(page)).toContain('Coffee')
    await expect.poll(() => focusedText(page)).not.toContain('july.csv')
    await expect
      .poll(() => left(page))
      .toBe(copy.imports.opened.line('wise:czk', copy.imports.list.left(1)))
  })

  test('opens a year import and shows its 3,000 rows', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await previewYear(page)
    const words = copy.imports.written('year.csv', 'wise:czk', {
      written: 3000,
      skipped: 0,
      other: 0,
    })
    await confirm(page).click()
    await expect
      .poll(() => region(page).getByRole('button', { name: words, exact: true }).count(), {
        timeout: 15_000,
      })
      .toBe(1)

    await openImport(page, 'year.csv')

    await expect
      .poll(() => opened(page).getByRole('option').first().getAttribute('aria-setsize'))
      .toBe('3000')
    await expect.poll(() => page.getByRole('alert').count()).toBe(0)
    await expect
      .poll(() => left(page))
      .toBe(copy.imports.opened.line('wise:czk', copy.imports.list.left(3000)))
  })

  test('each opened import shows only its own rows', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await confirmJuly(page)
    await confirmFile(page, 'aug.csv', AUG, augWords)

    await openImport(page, 'aug.csv')
    await expect.poll(() => openedOut(page)).toEqual(['Tea'])

    await page.keyboard.press('Escape')
    await expect.poll(() => opened(page).count()).toBe(0)
    await openImport(page, 'july.csv')
    await expect.poll(() => openedOut(page)).toEqual(['Salary', 'Coffee'])
  })
})

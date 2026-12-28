// The Import place's two screens: the setup's pickers, then its rows and the questions they ask.

import type { Locator, Page } from 'playwright-core'
import { describe, expect, test } from 'vitest'
import { copy } from '../copy'
import {
  accountLines,
  addAccount,
  aHome,
  descriptionOf,
  focusedId,
  focusedLabel,
  focusedText,
  goTo,
  launch,
} from './app'
import { EACH, eachReady, rowSelect, threeAccounts } from './each'
import { importsList } from './imports-list'
import { centreOf, insideWindow, whollyInside } from './placed'
import {
  changeSetup,
  confirm,
  confirmJuly,
  dropFile,
  dropTarget,
  FORTY,
  forward,
  IN,
  JULY,
  keepNone,
  mapTo,
  onImport,
  pickColumn,
  region,
  rowsBox,
  seeRows,
  selectedOption,
  stepHeading,
  table,
  toRows,
  toSetup,
  yes,
} from './statement'

const FOUR = [
  EACH,
  '2026-07-19,8.00,USD,Coffee,OUT,,,',
  '2026-07-20,30.00,USD,Refund,IN,,,',
  '2026-07-21,90.00,CZK,Pharmacy,OUT,,,',
  '2026-07-22,4.50,EUR,Bus,OUT,,,',
  '2026-07-23,15.00,CAD,Lunch,OUT,,,',
  '2026-07-24,60.00,USD,Books,OUT,,,',
].join('\n')
const MIXED =
  'Date,Amount,Currency,Description\n2026-07-14,-10.00,CZK,Coffee\n2026-07-15,-20.00,EUR,Tea'
const REDO = 'Date,Amount,Gross,Description\n2026-07-14,5.00,6.00,Gift\n2026-07-15,7.00,8.00,Prize'
const FEE_MISSING =
  'Date,Amount,Description,Charge\n2026-07-14,-12.50,Coffee,0.50\n2026-07-15,-3.00,Tea,'
const UNREAD = 'Date,Amount,Description\n2026-13-40,-1.00,Coffee'
const BALANCE = 'Date,Amount,Description,Balance\n2026-08-02,-3.00,Tea,10.00'

const current = (page: Page) =>
  page.locator('nav[aria-label=Places] [aria-current=page]').innerText()

/** Scrollers in the Import place, whether the one is The rows and whether the page scrolls. */
async function importScrollers(page: Page) {
  return await page.evaluate(
    ({ label, title }) => {
      const place = document.querySelector(`section[aria-label="${title}"]`)
      const all = place === null ? [] : [place, ...place.querySelectorAll('*')]
      const scrollers = all.filter((element): element is HTMLElement => {
        if (!(element instanceof HTMLElement)) return false
        const style = getComputedStyle(element)
        const scrolls = style.overflowY === 'auto' || style.overflowY === 'scroll'
        return scrolls && element.scrollHeight > element.clientHeight
      })
      const pageScroll = document.scrollingElement
      return {
        count: scrollers.length,
        isRows:
          scrollers.length === 1 &&
          scrollers[0]?.getAttribute('role') === 'region' &&
          scrollers[0]?.getAttribute('aria-label') === label,
        pageScrolls: pageScroll !== null && pageScroll.scrollHeight > innerHeight,
      }
    },
    { label: copy.imports.preview.label, title: copy.imports.title },
  )
}

async function accountsAtWindow(page: Page): Promise<void> {
  await addAccount(page, 'wise:usd', 'bank', 'USD')
  await threeAccounts(page)
  await page.setViewportSize({ width: 1280, height: 800 })
}

async function jarAccounts(page: Page): Promise<void> {
  await addAccount(page, 'jar:cad', 'bank', 'CAD')
  await addAccount(page, 'jar:eur', 'bank', 'EUR')
  await onImport(page)
}

async function waitingAtWindow(page: Page): Promise<void> {
  await addAccount(page, 'jar:usd', 'bank', 'USD')
  await jarAccounts(page)
  await page.setViewportSize({ width: 1280, height: 800 })
}

async function julyMappedOnSetup(page: Page): Promise<void> {
  await onImport(page)
  await dropFile(page, 'july.csv', JULY)
  await mapTo(page, 'wise:czk')
  await toSetup(page, seeRows(page))
  await seeRows(page).focus()
}

async function julyWritten(page: Page): Promise<void> {
  await expect.poll(() => confirm(page).count()).toBe(1)
  await confirm(page).click()
  const words = copy.imports.written('july.csv', 'wise:czk', {
    written: 2,
    skipped: 0,
    other: 0,
  })
  await expect
    .poll(() => region(page).getByRole('button', { name: words, exact: true }).count())
    .toBe(1)
}

type Box = { x: number; y: number; width: number; height: number }

async function boxOf(target: Locator): Promise<Box> {
  const box = await target.boundingBox()
  if (box === null) throw new Error('expected a box')
  return box
}

async function misses(target: Locator, box: Box): Promise<boolean> {
  const other = await target.boundingBox()
  if (other === null) return false
  return (
    other.x >= box.x + box.width ||
    other.x + other.width <= box.x ||
    other.y >= box.y + box.height ||
    other.y + other.height <= box.y
  )
}

async function rowsWithChoosers(
  page: Page,
): Promise<{ at: { x: number; y: number }; choosers: () => number }> {
  await onImport(page)
  await dropFile(page, 'july.csv', JULY)
  await mapTo(page, 'wise:czk')
  const at = await centreOf(changeSetup(page))
  let choosers = 0
  page.on('filechooser', () => {
    choosers += 1
  })
  return { at, choosers: () => choosers }
}

describe('Import, the setup and the rows on screens of their own', () => {
  test('shows the setup with the file name, its pickers and Next for a dropped file', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await dropFile(page, 'july.csv', JULY)

    await expect.poll(() => region(page).locator('h1').innerText()).toBe('july.csv')
    for (const label of [
      copy.imports.account.label,
      copy.imports.columns.date,
      copy.imports.columns.amount,
      copy.imports.columns.description,
    ]) {
      await expect
        .poll(() => region(page).getByRole('combobox', { name: label }).isVisible())
        .toBe(true)
    }
    await expect.poll(() => table(page).count()).toBe(0)
    await expect.poll(() => confirm(page).count()).toBe(0)
    await expect.poll(() => forward(page).count()).toBe(1)
  })

  test('puts the cursor on the first missing picker after a drop', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await dropFile(page, 'july.csv', JULY)

    await expect.poll(() => focusedId(page)).toBe('import-date')
  })

  test('says The fee is is still to pick and stays on the setup when Next is pressed', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await dropFile(page, 'fee-missing.csv', FEE_MISSING)
    await mapTo(page, 'wise:czk')
    await pickColumn(page, copy.imports.columns.fee, 'Charge')

    await expect
      .poll(() => page.getByText(copy.imports.setup.missing([copy.imports.fee.label])).count())
      .toBe(1)
    await forward(page).click()
    await expect.poll(() => table(page).count()).toBe(0)
    await expect.poll(() => focusedId(page)).toBe('import-fee-on')
  })

  test("shows the rows' screen with the file's name, where it goes and the rows alone", async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await dropFile(page, 'july.csv', JULY)
    await mapTo(page, 'wise:czk')

    await expect.poll(() => region(page).locator('h1').innerText()).toBe('july.csv')
    const intoText = copy.imports.rows.into(copy.imports.accounts(['wise:czk']))
    await expect
      .poll(() => region(page).locator('p').filter({ hasText: intoText }).first().innerText())
      .toBe(intoText)
    await expect.poll(() => table(page).locator('tbody tr').count()).toBe(2)
    await expect.poll(() => page.getByText('Coffee', { exact: true }).count()).toBe(1)
    await expect.poll(() => page.getByText('Salary', { exact: true }).count()).toBe(1)
    await expect.poll(() => confirm(page).count()).toBe(1)
    await expect.poll(() => region(page).getByRole('combobox').count()).toBe(0)
    await expect.poll(() => dropTarget(page).isVisible()).toBe(false)
    await expect
      .poll(() => page.getByRole('listbox', { name: copy.imports.list.label }).count())
      .toBe(0)
  })

  test("puts the cursor on the rows' box after Enter on See the rows and scrolls it with the arrows", async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await dropFile(page, 'forty.csv', FORTY)
    await mapTo(page, 'wise:czk')
    await toSetup(page, seeRows(page))
    await seeRows(page).focus()
    await page.keyboard.press('Enter')

    await expect.poll(() => focusedLabel(page)).toBe(copy.imports.preview.label)
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('ArrowDown')
    await expect
      .poll(async () => (await rowsBox(page).evaluate((element) => element.scrollTop)) > 0)
      .toBe(true)
  })

  test('never imports when Enter is pressed on See the rows', async () => {
    const { page } = await launch(aHome())
    await julyMappedOnSetup(page)
    await page.keyboard.press('Enter')

    await julyWritten(page)
  })

  test('never imports when Enter is held on See the rows', async () => {
    const { page } = await launch(aHome())
    await julyMappedOnSetup(page)
    await page.keyboard.down('Enter')
    await page.keyboard.down('Enter')
    await page.keyboard.down('Enter')
    await page.keyboard.up('Enter')

    await julyWritten(page)
  })

  test('never imports when Enter is pressed twice on See the rows', async () => {
    const { page } = await launch(aHome())
    await julyMappedOnSetup(page)
    await page.keyboard.press('Enter')
    await page.keyboard.press('Enter')

    await julyWritten(page)
  })

  test("keeps the drop target's Enter out of reach on the rows", async () => {
    const { page, press } = await launch(aHome())
    await onImport(page)
    await dropFile(page, 'july.csv', JULY)
    await mapTo(page, 'wise:czk')
    let choosers = 0
    page.on('filechooser', () => {
      choosers += 1
    })
    press('ctrl+i')
    await expect.poll(() => focusedLabel(page)).toBe(copy.imports.preview.label)
    await page.keyboard.press('Enter')
    await expect.poll(() => choosers).toBe(0)
    await expect.poll(() => table(page).locator('tbody tr').count()).toBe(2)
    await confirm(page).click()
    const words = copy.imports.written('july.csv', 'wise:czk', {
      written: 2,
      skipped: 0,
      other: 0,
    })
    await expect
      .poll(() => region(page).getByRole('button', { name: words, exact: true }).count())
      .toBe(1)
  })

  test("tabs from the rows' box to Import and back to Change setup", async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await dropFile(page, 'july.csv', JULY)
    await mapTo(page, 'wise:czk')
    await expect.poll(() => focusedLabel(page)).toBe(copy.imports.preview.label)
    await page.keyboard.press('Tab')
    await expect.poll(() => focusedText(page)).toBe(copy.imports.confirm('wise:czk'))
    await page.keyboard.press('Shift+Tab')
    await page.keyboard.press('Shift+Tab')
    await expect.poll(() => focusedText(page)).toBe(copy.imports.rows.change)
  })

  test("tabs from the rows' box to the question's answer, then its Go to", async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await dropFile(page, 'in.csv', IN)
    await mapTo(page, 'wise:czk')
    await expect.poll(() => focusedLabel(page)).toBe(copy.imports.preview.label)
    await page.keyboard.press('Tab')
    await expect.poll(() => focusedText(page)).toBe(copy.imports.yes)
    await page.keyboard.press('Tab')
    await expect
      .poll(() => focusedText(page))
      .toBe(copy.imports.rows.goTo(copy.imports.columns.direction))
  })

  test("tabs from the rows' box to the accounts line's Go to", async () => {
    const { page } = await launch(aHome())
    await jarAccounts(page)
    await eachReady(page)
    await expect.poll(() => focusedLabel(page)).toBe(copy.imports.preview.label)
    await page.keyboard.press('Tab')
    await expect
      .poll(() => focusedText(page))
      .toBe(copy.imports.rows.goTo(copy.imports.to.row('CAD')))
  })

  test('keeps the question unanswered when Enter is held and pressed twice on See the rows', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await dropFile(page, 'in.csv', IN)
    await mapTo(page, 'wise:czk')
    await toSetup(page, seeRows(page))
    await seeRows(page).focus()
    await page.keyboard.down('Enter')
    await page.keyboard.down('Enter')
    await page.keyboard.down('Enter')
    await page.keyboard.up('Enter')
    await page.keyboard.press('Enter')
    await page.keyboard.press('Enter')

    await expect.poll(() => page.getByText(copy.imports.waits.side(false, 2)).count()).toBe(1)
    await expect.poll(() => yes(page).count()).toBe(1)
    await expect.poll(() => confirm(page).count()).toBe(0)
    await expect.poll(() => focusedLabel(page)).toBe(copy.imports.preview.label)
  })

  test('keeps every pick when I press Change setup and brings the rows back', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await dropFile(page, 'july.csv', JULY)
    await mapTo(page, 'wise:czk')
    await changeSetup(page).click()

    await expect
      .poll(() => selectedOption(page, copy.imports.account.label, 'wise:czk').count())
      .toBe(1)
    for (const [label, option] of [
      [copy.imports.columns.date, 'Date'],
      [copy.imports.columns.amount, 'Amount'],
      [copy.imports.columns.description, 'Description'],
    ] as const) {
      await expect.poll(() => selectedOption(page, label, option).count()).toBe(1)
    }
    await expect.poll(() => focusedId(page)).toBe('import-account')
    await expect.poll(() => table(page).count()).toBe(0)
    await toRows(page)
    await expect.poll(() => table(page).locator('tbody tr').count()).toBe(2)
    await expect.poll(() => page.getByText('Coffee', { exact: true }).count()).toBe(1)
    await expect.poll(() => page.getByText('Salary', { exact: true }).count()).toBe(1)
  })

  test('keeps the answer to the money question through Change setup', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await dropFile(page, 'in.csv', IN)
    await mapTo(page, 'wise:czk')
    await yes(page).click()
    await expect.poll(() => confirm(page).count()).toBe(1)
    await toSetup(page)
    await toRows(page)
    await expect.poll(() => page.getByText(copy.imports.waits.side(false, 2)).count()).toBe(0)
    await expect.poll(() => yes(page).count()).toBe(0)
    await expect.poll(() => confirm(page).count()).toBe(1)
  })

  test('asks the money question again when Amount changes after an answer', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await dropFile(page, 'redo.csv', REDO)
    await mapTo(page, 'wise:czk')
    await expect.poll(() => page.getByText(copy.imports.waits.side(false, 2)).count()).toBe(1)
    await yes(page).click()
    await expect.poll(() => confirm(page).count()).toBe(1)
    await toSetup(page)
    await pickColumn(page, copy.imports.columns.amount, 'Gross')

    await expect.poll(() => page.getByText(copy.imports.waits.side(false, 2)).count()).toBe(1)
    await expect.poll(() => yes(page).count()).toBe(1)
  })

  test("goes to the first waiting currency's picker from the accounts line", async () => {
    const { page } = await launch(aHome())
    await jarAccounts(page)
    await eachReady(page)
    await toRows(page)
    await expect
      .poll(() => page.getByText(copy.imports.waits.accounts(['CAD', 'EUR'])).count())
      .toBe(1)
    const goToChange = page.getByRole('button', {
      name: copy.imports.rows.goTo(copy.imports.to.row('CAD')),
      exact: true,
    })
    await expect.poll(() => goToChange.count()).toBe(1)
    await goToChange.click()
    await expect.poll(() => focusedId(page)).toBe('import-to-cad')
  })

  test('goes to Currency from the mixed stop', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await dropFile(page, 'mixed.csv', MIXED)
    await mapTo(page, 'wise:czk')
    await expect
      .poll(() => page.getByRole('button', { name: copy.imports.mixed.keep }).count())
      .toBe(1)
    const goToCurrency = page.getByRole('button', {
      name: copy.imports.rows.goTo(copy.imports.columns.currency),
      exact: true,
    })
    await expect.poll(() => goToCurrency.count()).toBe(1)
    await goToCurrency.click()
    await expect.poll(() => focusedId(page)).toBe('import-currency')
    await expect
      .poll(() => stepHeading(page).innerText())
      .toBe(copy.imports.setup.steps.title(3, 4, copy.imports.setup.steps.currencies))
  })

  test('goes to In or out from the money question', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await dropFile(page, 'in.csv', IN)
    await mapTo(page, 'wise:czk')
    await expect.poll(() => page.getByText(copy.imports.waits.side(false, 2)).count()).toBe(1)
    await expect.poll(() => yes(page).count()).toBe(1)
    const goToDirection = page.getByRole('button', {
      name: copy.imports.rows.goTo(copy.imports.columns.direction),
      exact: true,
    })
    await expect.poll(() => goToDirection.count()).toBe(1)
    await goToDirection.click()
    await expect.poll(() => focusedId(page)).toBe('import-direction')
    await expect
      .poll(() => stepHeading(page).innerText())
      .toBe(copy.imports.setup.steps.title(2, 4, copy.imports.setup.steps.direction))
  })

  test("moves the cursor to the accounts line's words after answering the money question", async () => {
    const { page } = await launch(aHome())
    await jarAccounts(page)
    await dropFile(page, 'each.csv', EACH)
    await mapTo(page, 'wise:czk', { currency: 'Currency' })
    await expect.poll(() => page.getByText(copy.imports.waits.side(false, 6)).count()).toBe(1)
    await yes(page).click()
    await expect.poll(() => focusedText(page)).toBe(copy.imports.waits.accounts(['CAD', 'EUR']))
  })

  test("keeps the rows' screen when I leave Import and come back", async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await dropFile(page, 'july.csv', JULY)
    await mapTo(page, 'wise:czk')
    await expect.poll(() => table(page).locator('tbody tr').count()).toBe(2)
    await goTo(page, 'Ledger')
    await goTo(page, 'Import')
    await expect.poll(() => focusedLabel(page)).toBe(copy.imports.preview.label)
    await expect.poll(() => page.getByText('Coffee', { exact: true }).count()).toBe(1)
  })

  test('keeps the setup and its pick when I leave Import and come back', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await dropFile(page, 'july.csv', JULY)
    await pickColumn(page, copy.imports.columns.date, 'Date')
    await goTo(page, 'Ledger')
    await goTo(page, 'Import')
    await expect.poll(() => forward(page).isVisible()).toBe(true)
    await expect.poll(() => selectedOption(page, copy.imports.columns.date, 'Date').count()).toBe(1)
    await expect.poll(() => focusedId(page)).toBe('import-amount')
  })

  test('puts a nothing-new preview away on Escape', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await confirmJuly(page)
    await dropFile(page, 'july.csv', JULY)
    await mapTo(page, 'wise:czk')
    await expect
      .poll(() => page.getByText(copy.imports.preview.nothingNew('july.csv', 2)).count())
      .toBe(1)
    await page.keyboard.press('Escape')

    await expect.poll(() => dropTarget(page).isVisible()).toBe(true)
    await expect.poll(() => importsList(page).isVisible()).toBe(true)
    await expect.poll(() => region(page).locator('h1').innerText()).toBe(copy.imports.title)
  })

  test('puts the file away after Import and opens the next on the setup', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await dropFile(page, 'july.csv', JULY)
    await mapTo(page, 'wise:czk')
    await confirm(page).click()

    const words = copy.imports.written('july.csv', 'wise:czk', {
      written: 2,
      skipped: 0,
      other: 0,
    })
    await expect.poll(() => dropTarget(page).innerText()).toContain(words)
    await expect.poll(() => importsList(page).isVisible()).toBe(true)
    await expect.poll(() => region(page).locator('h1').innerText()).toBe(copy.imports.title)
    await dropFile(page, 'aug.csv', BALANCE)
    await expect.poll(() => region(page).locator('h1').innerText()).toBe('aug.csv')
    await expect.poll(() => forward(page).isVisible()).toBe(true)
    await expect.poll(() => table(page).count()).toBe(0)
  })

  test("keeps the rows' screen through undo and shows Import again", async () => {
    const { page, press } = await launch(aHome())
    await onImport(page)
    await confirmJuly(page)
    await dropFile(page, 'july.csv', JULY)
    await mapTo(page, 'wise:czk')
    await expect
      .poll(() => page.getByText(copy.imports.preview.nothingNew('july.csv', 2)).count())
      .toBe(1)
    press('ctrl+z')
    await expect.poll(() => current(page)).toMatch(/^Ledger/)
    await goTo(page, 'Import')
    await expect.poll(() => region(page).locator('h1').innerText()).toBe('july.csv')
    await expect.poll(() => confirm(page).count()).toBe(1)
    await expect
      .poll(() => page.getByText(copy.imports.preview.nothingNew('july.csv', 2)).count())
      .toBe(0)
  })

  test('keeps the setup when Into is picked again after its account is undone', async () => {
    const { page, press } = await launch(aHome())
    await threeAccounts(page)
    await dropFile(page, 'july.csv', JULY)
    await mapTo(page, 'wise:czk')
    press('ctrl+z')
    await expect.poll(() => current(page)).toMatch(/^Accounts/)
    await expect
      .poll(async () => (await accountLines(page)).some((line) => line.includes(':czk')))
      .toBe(false)
    await goTo(page, 'Import')
    await expect
      .poll(() =>
        page.getByText(copy.imports.setup.missing([copy.imports.account.label])).isVisible(),
      )
      .toBe(true)
    await expect
      .poll(() => stepHeading(page).innerText())
      .toBe(copy.imports.setup.steps.title(4, 4, copy.imports.setup.steps.status))
    await expect.poll(() => focusedId(page)).toBe('import-status')
    await seeRows(page).click()
    await expect
      .poll(() => stepHeading(page).innerText())
      .toBe(copy.imports.setup.steps.title(1, 4, copy.imports.setup.steps.basics))
    await expect.poll(() => focusedId(page)).toBe('import-account')

    await page
      .getByRole('combobox', { name: copy.imports.account.label })
      .selectOption({ label: 'wise:cad' })

    await expect.poll(() => table(page).count()).toBe(0)
    await expect.poll(() => focusedId(page)).toBe('import-account')
    await toRows(page)
    await rowsBox(page).waitFor({ state: 'visible' })
    await expect.poll(() => region(page).locator('h1').innerText()).toBe('july.csv')
    await expect.poll(() => table(page).locator('tbody tr').count()).toBe(2)
  })

  test('shows the setup with Into still to pick when its account is undone', async () => {
    const { page, press } = await launch(aHome())
    await addAccount(page, 'wise:czk', 'bank', 'CZK')
    await goTo(page, 'Import')
    await dropFile(page, 'july.csv', JULY)
    await mapTo(page, 'wise:czk')
    press('ctrl+z')
    await expect.poll(() => current(page)).toMatch(/^Accounts/)
    await expect
      .poll(async () => (await accountLines(page)).some((line) => line.includes(':czk')))
      .toBe(false)
    await goTo(page, 'Import')
    await expect
      .poll(() =>
        page.getByText(copy.imports.setup.missing([copy.imports.account.label])).isVisible(),
      )
      .toBe(true)
    await expect.poll(() => seeRows(page).isVisible()).toBe(true)
    await expect.poll(() => table(page).count()).toBe(0)
  })

  test('shows the unread lines on the rows screen with no Import', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await dropFile(page, 'july.csv', UNREAD)
    await mapTo(page, 'wise:czk')

    await expect.poll(() => page.getByText(copy.imports.preview.unread('july.csv')).count()).toBe(1)
    await expect
      .poll(() => page.getByText(copy.imports.lines.date(2, '2026-13-40')).count())
      .toBe(1)
    await expect.poll(() => changeSetup(page).isVisible()).toBe(true)
    await expect.poll(() => confirm(page).count()).toBe(0)
  })

  test('shows at least ten rows of a four-currency file at 1280 by 800', async () => {
    const { page } = await launch(aHome())
    await accountsAtWindow(page)
    await eachReady(page, 'wise:czk', FOUR)
    await pickColumn(page, copy.imports.to.row('CAD'), 'wise:cad')
    await pickColumn(page, copy.imports.to.row('EUR'), 'wise:eur')
    await pickColumn(page, copy.imports.to.row('USD'), 'wise:usd')
    await toRows(page)

    await expect.poll(() => whollyInside(rowsBox(page))).toBeGreaterThanOrEqual(10)
  })

  test('shows ten rows and the questions inside the window at 1280 by 800', async () => {
    const { page } = await launch(aHome())
    await waitingAtWindow(page)
    await dropFile(page, 'four.csv', FOUR)
    await mapTo(page, 'wise:czk', { currency: 'Currency' })
    await toRows(page)

    const sideWords = copy.imports.waits.side(false, 12)
    const accountsWords = copy.imports.waits.accounts(['CAD', 'EUR', 'USD'])
    await expect.poll(() => page.getByText(sideWords).count()).toBe(1)
    await expect.poll(() => page.getByText(accountsWords).count()).toBe(1)
    await expect.poll(() => whollyInside(rowsBox(page))).toBeGreaterThanOrEqual(10)
    for (const target of [
      yes(page),
      page.getByRole('button', {
        name: copy.imports.rows.goTo(copy.imports.columns.direction),
        exact: true,
      }),
      page.getByText(accountsWords),
      page.getByRole('button', {
        name: copy.imports.rows.goTo(copy.imports.to.row('CAD')),
        exact: true,
      }),
    ]) {
      await insideWindow(target)
    }
  })

  test("has one scroll box on the rows' screen and no page scroll", async () => {
    const { page } = await launch(aHome())
    await accountsAtWindow(page)
    await dropFile(page, 'forty.csv', FORTY)
    await mapTo(page, 'wise:czk')
    await toRows(page)

    await expect
      .poll(() => importScrollers(page))
      .toEqual({
        count: 1,
        isRows: true,
        pageScrolls: false,
      })
  })

  test("keeps the rows' box at least 7.5rem tall at the smallest window", async () => {
    const { page } = await launch(aHome())
    await page.setViewportSize({ width: 360, height: 400 })
    await threeAccounts(page)
    await dropFile(page, 'wise statement of every currency for July 2026.csv', EACH)
    await mapTo(page, 'wise:czk', { currency: 'Currency' })
    const firstReason = page.getByText(copy.imports.waits.side(false, 6))
    await expect.poll(() => firstReason.count()).toBe(1)

    await expect
      .poll(async () => (await rowsBox(page).boundingBox())?.height ?? 0)
      .toBeGreaterThanOrEqual(120)
    await expect.poll(() => whollyInside(rowsBox(page))).toBeGreaterThanOrEqual(1)
    await expect
      .poll(async () => {
        const box = await rowsBox(page).boundingBox()
        const first = await firstReason.boundingBox()
        return box !== null && first !== null && box.y + box.height <= first.y
      })
      .toBe(true)
  })

  test('keeps the forward button and Import in place at 360 by 400 with every account suggested', async () => {
    const { page } = await launch(aHome())
    await page.setViewportSize({ width: 360, height: 400 })
    await addAccount(page, 'wise:usd', 'bank', 'USD')
    await threeAccounts(page)
    await eachReady(page, 'wise:czk', FOUR)
    await toSetup(page)
    const first = await forward(page).boundingBox()
    if (first === null) throw new Error('expected a box')
    await toSetup(page, rowSelect(page, 'CAD'))
    await expect
      .poll(() => descriptionOf(rowSelect(page, 'CAD')))
      .toBe(copy.imports.to.suggested('CAD'))
    const fifth = await forward(page).boundingBox()
    if (fifth === null) throw new Error('expected a box')
    expect(Math.abs(fifth.x - first.x)).toBeLessThanOrEqual(1)
    expect(Math.abs(fifth.y - first.y)).toBeLessThanOrEqual(1)
    await toRows(page)
    await insideWindow(confirm(page, ['wise:czk', 'wise:cad', 'wise:eur', 'wise:usd']))
    await expect
      .poll(async () => (await rowsBox(page).boundingBox())?.height ?? 0)
      .toBeGreaterThanOrEqual(120)
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollHeight)).toBe(400)
  })

  test('holds the point of two clicks on See the rows so they never import', async () => {
    const { page } = await launch(aHome())
    await julyMappedOnSetup(page)
    const at = await centreOf(seeRows(page))
    await page.mouse.click(at.x, at.y)
    await expect.poll(() => rowsBox(page).isVisible()).toBe(true)
    await page.mouse.click(at.x, at.y)

    await expect.poll(() => rowsBox(page).isVisible()).toBe(true)
    await expect.poll(() => focusedLabel(page)).toBe(copy.imports.preview.label)
    await expect.poll(() => confirm(page).count()).toBe(1)
    await julyWritten(page)
  })

  test('takes a click on Import after the pointer moves to it', async () => {
    const { page } = await launch(aHome())
    await julyMappedOnSetup(page)
    const see = await centreOf(seeRows(page))
    await page.mouse.click(see.x, see.y)
    await expect.poll(() => rowsBox(page).isVisible()).toBe(true)
    const at = await centreOf(confirm(page))
    await page.mouse.move(at.x, at.y)
    await page.mouse.click(at.x, at.y)

    const words = copy.imports.written('july.csv', 'wise:czk', {
      written: 2,
      skipped: 0,
      other: 0,
    })
    await expect
      .poll(() => region(page).getByRole('button', { name: words, exact: true }).count())
      .toBe(1)
  })

  test('keeps Import clear of the See the rows box at 1280 by 800', async () => {
    const { page } = await launch(aHome())
    await page.setViewportSize({ width: 1280, height: 800 })
    await julyMappedOnSetup(page)
    const see = await boxOf(seeRows(page))
    await toRows(page)

    await expect.poll(() => misses(confirm(page), see)).toBe(true)
  })

  test('keeps every question button clear of the See the rows box at 1280 by 800', async () => {
    const { page } = await launch(aHome())
    await waitingAtWindow(page)
    await dropFile(page, 'four.csv', FOUR)
    await mapTo(page, 'wise:czk', { currency: 'Currency' })
    await toSetup(page, seeRows(page))
    const seeFour = await boxOf(seeRows(page))
    await toRows(page)
    const goTo = (label: string) =>
      page.getByRole('button', { name: copy.imports.rows.goTo(label), exact: true })
    for (const target of [
      yes(page),
      goTo(copy.imports.columns.direction),
      goTo(copy.imports.to.row('CAD')),
    ]) {
      await expect.poll(() => misses(target, seeFour)).toBe(true)
    }

    await dropFile(page, 'mixed.csv', MIXED)
    await mapTo(page, 'wise:czk')
    await toSetup(page, seeRows(page))
    const seeMixed = await boxOf(seeRows(page))
    await toRows(page)
    for (const target of [keepNone(page), goTo(copy.imports.columns.currency)]) {
      await expect.poll(() => misses(target, seeMixed)).toBe(true)
    }
  })

  test('lets the hold go when the pointer moves away and back', async () => {
    const { page } = await launch(aHome())
    const { at, choosers } = await rowsWithChoosers(page)
    await page.mouse.click(at.x, at.y)
    await expect.poll(() => forward(page).isVisible()).toBe(true)
    await page.mouse.move(at.x + 20, at.y)
    await page.mouse.move(at.x, at.y)
    await page.mouse.click(at.x, at.y)

    await expect.poll(choosers).toBe(1)
  })

  test('lets the hold go on a key press', async () => {
    const { page } = await launch(aHome())
    const { at, choosers } = await rowsWithChoosers(page)
    await page.mouse.click(at.x, at.y)
    await expect.poll(() => forward(page).isVisible()).toBe(true)
    await page.keyboard.press('Shift')
    await page.mouse.click(at.x, at.y)

    await expect.poll(choosers).toBe(1)
  })

  test('holds the point of a double-click on See the rows', async () => {
    const { page } = await launch(aHome())
    await julyMappedOnSetup(page)
    const at = await centreOf(seeRows(page))
    await page.mouse.dblclick(at.x, at.y)

    await expect.poll(() => focusedLabel(page)).toBe(copy.imports.preview.label)
    await julyWritten(page)
  })

  test('holds the point of two clicks on Change setup so the file chooser stays closed', async () => {
    const { page } = await launch(aHome())
    const { at, choosers } = await rowsWithChoosers(page)
    await page.mouse.click(at.x, at.y)
    await expect.poll(() => forward(page).isVisible()).toBe(true)
    await page.mouse.click(at.x, at.y)

    await expect.poll(() => focusedId(page)).toBe('import-account')
    await expect.poll(choosers).toBe(0)
  })

  test('holds the point of a double-click on Go to so the cursor stays on its picker', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await dropFile(page, 'in.csv', IN)
    await mapTo(page, 'wise:czk')
    await toRows(page)
    const at = await centreOf(
      page.getByRole('button', {
        name: copy.imports.rows.goTo(copy.imports.columns.direction),
        exact: true,
      }),
    )
    await page.mouse.dblclick(at.x, at.y)

    await expect
      .poll(() => stepHeading(page).innerText())
      .toBe(copy.imports.setup.steps.title(2, 4, copy.imports.setup.steps.direction))
    await expect.poll(() => focusedId(page)).toBe('import-direction')
  })

  test("keeps the currency pickers' size and place when one has a note", async () => {
    const { page } = await launch(aHome())
    await page.setViewportSize({ width: 1280, height: 800 })
    await threeAccounts(page)
    await dropFile(page, 'four.csv', FOUR)
    await mapTo(page, 'wise:czk', { currency: 'Currency' })
    const picker = (code: string) =>
      page.getByRole('combobox', { name: copy.imports.to.row(code), exact: true })
    await toSetup(page, picker('USD'))
    await expect
      .poll(() => descriptionOf(picker('USD')))
      .toContain(copy.imports.to.noAccount('USD'))
    await expect
      .poll(async () => {
        const [cad, eur, usd] = await Promise.all([
          picker('CAD').boundingBox(),
          picker('EUR').boundingBox(),
          picker('USD').boundingBox(),
        ])
        if (cad === null || eur === null || usd === null) return false
        const near = (one: number, two: number) => Math.abs(one - two) <= 1
        return (
          near(cad.height, usd.height) &&
          near(eur.height, usd.height) &&
          near(cad.y, usd.y) &&
          near(eur.y, usd.y)
        )
      })
      .toBe(true)
  })

  test('walks both screens and back with the keyboard alone', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await dropFile(page, 'july.csv', JULY)
    await mapTo(page, 'wise:czk')
    await toSetup(page)
    await page
      .getByRole('combobox', { name: copy.imports.columns.description, exact: true })
      .focus()
    await expect.poll(() => focusedId(page)).toBe('import-description')
    await page.keyboard.press('Tab')
    await expect.poll(() => focusedText(page)).toBe(copy.imports.setup.next)
    await page.keyboard.press('Enter')
    await expect.poll(() => focusedId(page)).toBe('import-liability')
    await page.keyboard.press('Enter')
    await expect.poll(() => focusedId(page)).toBe('import-currency')
    await page.keyboard.press('Enter')
    await expect.poll(() => focusedId(page)).toBe('import-status')
    await page.keyboard.press('Enter')

    await expect.poll(() => focusedLabel(page)).toBe(copy.imports.preview.label)
    await page.keyboard.press('Shift+Tab')
    await expect.poll(() => focusedText(page)).toBe(copy.imports.rows.change)
    await page.keyboard.press('Enter')
    await expect.poll(() => focusedId(page)).toBe('import-account')
  })
})

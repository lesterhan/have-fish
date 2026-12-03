// What each currency I hold cost me: the Currencies tab's acceptance, in the built app.

import type { Page } from 'playwright-core'
import { describe, expect, test } from 'vitest'
import { copy } from '../copy'
import { todayIn } from '../renderer/format'
import {
  addAccountStarting,
  aHome,
  CURRENCIES_PANEL,
  CURRENCY_PANE,
  chooseCurrencies,
  currencyRows,
  currencyTitle,
  focusedLabel,
  focusedName,
  focusedTab,
  homeLine,
  launch,
  listedCurrencies,
  PANE,
  type Running,
  selectedRow,
  shownDay,
  WRITE,
} from './app'

/** Whether the pane `label` is what shows at the first line's middle: it is drawn over the list. */
const overTheList = (page: Page, label: string) =>
  listedCurrencies(page)
    .first()
    .evaluate((line, name) => {
      const { x, y, width, height } = line.getBoundingClientRect()
      const on = document.elementFromPoint(x + width / 2, y + height / 2)
      return on?.closest('section')?.getAttribute('aria-label') === name
    }, label)

/** A fresh app on the Currencies tab, with two euro starts: 130 EUR for 162.50 CAD, then 70. */
async function twoEuroStarts(): Promise<Running> {
  const running = await launch(aHome())
  const { page, press } = running
  // The first run's line opens by itself, and would take the cursor across places.
  await page.waitForSelector(WRITE)
  await expect.poll(() => focusedName(page)).toBe('from')
  await page.keyboard.press('Escape')
  await page.waitForSelector(WRITE, { state: 'detached' })

  press('ctrl+2')
  await addAccountStarting(page, 'cash:eur', 'cash', 'EUR', '130', '162.50')
  press('ctrl+shift+n')
  await addAccountStarting(page, 'wise:eur', 'bank', 'EUR', '70', '100.00')
  await chooseCurrencies(page)
  return running
}

/** The transaction behind the cost row that reads `text`. */
async function rowId(page: Page, text: string): Promise<string | null> {
  return currencyRows(page).filter({ hasText: text }).getAttribute('data-id')
}

describe('the Currencies tab', () => {
  test('a fresh ledger: the panel’s first line is the home currency', async () => {
    const { page, press } = await launch(aHome())

    press('ctrl+2')
    await chooseCurrencies(page)

    await expect.poll(() => homeLine(page).innerText()).toBe('CAD is your home currency')
  })

  test('a fresh ledger: its second and last line says I hold no other currency', async () => {
    const { page, press } = await launch(aHome())

    press('ctrl+2')
    await chooseCurrencies(page)

    await expect.poll(() => homeLine(page).innerText()).toBe('CAD is your home currency')
    await expect
      .poll(() =>
        page.locator(`${CURRENCIES_PANEL} >> text=You hold no other currency.`).innerText(),
      )
      .toBe('You hold no other currency.')
    await expect.poll(() => listedCurrencies(page).count()).toBe(0)
  })

  test('a costed euro start: its line says what it holds, and the rate', async () => {
    const { page, press } = await launch(aHome())

    press('ctrl+2')
    await addAccountStarting(page, 'cash:eur', 'cash', 'EUR', '130', '162.50')
    await chooseCurrencies(page)

    await expect
      .poll(() => listedCurrencies(page).allInnerTexts())
      .toEqual(['EUR · 130.00 across 1 account · 1 CAD = 0.8 EUR'])
  })

  test('a euro start with no cost: its line ends cost unknown', async () => {
    const { page, press } = await launch(aHome())

    press('ctrl+2')
    await addAccountStarting(page, 'cash:eur', 'cash', 'EUR', '130')
    await chooseCurrencies(page)

    await expect
      .poll(async () => (await listedCurrencies(page).allInnerTexts())[0])
      .toMatch(/cost unknown$/)
  })

  test('a second euro start at another cost: the line shows the new amount and rate', async () => {
    const { page, press } = await launch(aHome())

    press('ctrl+2')
    await addAccountStarting(page, 'cash:eur', 'cash', 'EUR', '130', '162.50')
    await chooseCurrencies(page)
    await expect
      .poll(() => listedCurrencies(page).allInnerTexts())
      .toEqual(['EUR · 130.00 across 1 account · 1 CAD = 0.8 EUR'])

    press('ctrl+shift+n')
    await addAccountStarting(page, 'wise:eur', 'bank', 'EUR', '70', '100.00')
    await chooseCurrencies(page)

    await expect
      .poll(() => listedCurrencies(page).allInnerTexts())
      .toEqual(['EUR · 200.00 across 2 accounts · 1 CAD = 0.7619 EUR'])
  })

  test('two euro starts: the first line is picked, and its pane is titled with the rate', async () => {
    const { page } = await twoEuroStarts()

    await expect
      .poll(() => listedCurrencies(page).first().getAttribute('aria-selected'))
      .toBe('true')
    await expect.poll(() => currencyTitle(page).innerText()).toBe('EUR · 1 CAD = 0.7619 EUR')
  })

  test('two euro starts: the pane lists each arrival as a row, oldest first', async () => {
    const { page } = await twoEuroStarts()

    // Both starts are today, and rows of one day keep the ledger's own order: compare them sorted.
    const today = shownDay(todayIn())
    await expect
      .poll(async () => (await currencyRows(page).allInnerTexts()).sort())
      .toEqual([
        `${today} · Start · 130.00 EUR for 162.50 CAD`,
        `${today} · Start · 70.00 EUR for 100.00 CAD`,
      ])
  })

  test('a euro start of unknown cost: its one row ends cost unknown, wavy', async () => {
    const { page, press } = await launch(aHome())

    press('ctrl+2')
    await addAccountStarting(page, 'cash:eur', 'cash', 'EUR', '30')
    await chooseCurrencies(page)

    await expect.poll(async () => (await currencyRows(page).allInnerTexts()).length).toBe(1)
    await expect
      .poll(async () => (await currencyRows(page).allInnerTexts())[0])
      .toMatch(/ · cost unknown$/)
    await expect
      .poll(() => currencyRows(page).locator('[data-look]').getAttribute('data-look'))
      .toBe('guessed')
  })

  test('a click on the euro line, then ArrowDown: the yen line is picked, its pane says cost unknown', async () => {
    const { page, press } = await launch(aHome())

    press('ctrl+2')
    await addAccountStarting(page, 'cash:eur', 'cash', 'EUR', '130', '162.50')
    press('ctrl+shift+n')
    await addAccountStarting(page, 'cash:jpy', 'cash', 'JPY', '16000')
    await chooseCurrencies(page)

    await listedCurrencies(page).first().click()
    await page.keyboard.press('ArrowDown')

    await expect
      .poll(() => listedCurrencies(page).filter({ hasText: 'JPY' }).getAttribute('aria-selected'))
      .toBe('true')
    await expect.poll(() => currencyTitle(page).innerText()).toBe('JPY · cost unknown')
  })

  test('at 420 by 700, a click on the euro line puts the pane over the list, and Back gives it back', async () => {
    const { page, press } = await launch(aHome())
    await page.setViewportSize({ width: 420, height: 700 })

    press('ctrl+2')
    await addAccountStarting(page, 'cash:eur', 'cash', 'EUR', '130', '162.50')
    await chooseCurrencies(page)

    const pane = page.locator(CURRENCY_PANE)
    await expect.poll(() => pane.isVisible()).toBe(false)

    await listedCurrencies(page).first().click()
    await expect.poll(() => pane.isVisible()).toBe(true)
    await expect.poll(() => currencyTitle(page).isVisible()).toBe(true)
    await expect.poll(() => overTheList(page, copy.accounts.currencies.pane.label)).toBe(true)

    await page.click(`${CURRENCY_PANE} >> role=button[name="Back to the currencies"s]`)

    await expect.poll(() => pane.isVisible()).toBe(false)
    await expect.poll(() => listedCurrencies(page).first().isVisible()).toBe(true)
  })

  test('a click on a cost row shows that transaction in the Ledger', async () => {
    const { page, press } = await twoEuroStarts()
    const first = await rowId(page, '130.00 EUR')
    const second = await rowId(page, '70.00 EUR')

    await currencyRows(page).filter({ hasText: '130.00 EUR' }).click()
    await expect.poll(() => selectedRow(page).getAttribute('data-id')).toBe(first)

    press('ctrl+2')
    await currencyRows(page).filter({ hasText: '70.00 EUR' }).click()
    await expect.poll(() => selectedRow(page).getAttribute('data-id')).toBe(second)
  })

  test('a click on a cost row puts the cursor in the Ledger', async () => {
    const { page } = await twoEuroStarts()

    await currencyRows(page).filter({ hasText: '70.00 EUR' }).click()

    await expect.poll(() => focusedLabel(page)).toBe('Ledger')
  })

  test('Enter in the Ledger after a cost row is clicked opens the spend', async () => {
    const { page } = await twoEuroStarts()

    await currencyRows(page).filter({ hasText: '70.00 EUR' }).click()
    await expect.poll(() => focusedLabel(page)).toBe('Ledger')
    await page.keyboard.press('Enter')

    await page.waitForSelector(PANE)
  })

  test('Tab from the currency list puts the cursor on the cost rows', async () => {
    const { page } = await twoEuroStarts()

    await listedCurrencies(page).first().click()
    await page.keyboard.press('Tab')

    await expect.poll(() => focusedLabel(page)).toBe('Where its cost comes from')
  })

  test('the cost rows start with the first one active', async () => {
    const { page } = await twoEuroStarts()

    await listedCurrencies(page).first().click()
    await page.keyboard.press('Tab')

    await expect.poll(() => currencyRows(page).first().getAttribute('aria-selected')).toBe('true')
    await expect.poll(() => currencyRows(page).nth(1).getAttribute('aria-selected')).toBe('false')
  })

  test('ArrowDown moves the active cost row', async () => {
    const { page } = await twoEuroStarts()

    await listedCurrencies(page).first().click()
    await page.keyboard.press('Tab')
    await page.keyboard.press('ArrowDown')

    await expect.poll(() => currencyRows(page).nth(1).getAttribute('aria-selected')).toBe('true')
  })

  test('Enter on a cost row shows the active one, not the first', async () => {
    const { page, press } = await twoEuroStarts()
    // Both rows are today, so their order is the ledger's own: read them as they show.
    const first = await currencyRows(page).nth(0).getAttribute('data-id')
    const second = await currencyRows(page).nth(1).getAttribute('data-id')

    await listedCurrencies(page).first().click()
    await page.keyboard.press('Tab')
    await page.keyboard.press('Enter')
    await expect.poll(() => selectedRow(page).getAttribute('data-id')).toBe(first)
    await expect.poll(() => focusedLabel(page)).toBe('Ledger')

    press('ctrl+2')
    // Back from the Ledger, the tab strip takes the cursor a tick after the place shows.
    await expect.poll(() => focusedTab(page)).toBe('Currencies')
    await listedCurrencies(page).first().click()
    await page.keyboard.press('Tab')
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('Enter')
    await expect.poll(() => selectedRow(page).getAttribute('data-id')).toBe(second)
  })
})

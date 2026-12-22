// The home currency, chosen in the built app: Settings' list of every currency, Reports totalling
// in it, every amount in a list saying a code only when it isn't home, and a chip's field always.
//
// With none, every amount says its code, and nothing converts: the week's figures and the header
// say each currency apart, the spends beside the tree are what I paid, and Currencies says why.

import { randomUUID } from 'node:crypto'
import { CURRENCIES } from '@have-fish/core/currencies'
import type { Page } from 'playwright-core'
import { describe, expect, test } from 'vitest'
import { copy } from '../copy'
import { anAccount, MANUAL } from '../main/ledger/fixtures'
import {
  aHome,
  BEHIND,
  CURRENCIES_PANEL,
  CURRENCY_PANE,
  chooseCurrencies,
  chooseHome,
  currencyTitle,
  daysAgo,
  descriptionOf,
  fromWallet,
  goTo,
  launch,
  listedCurrencies,
  openChip,
  openSpend,
  PANE,
  REPORT_TREE,
  reportSums,
  reportTree,
  spendCells,
  treeRow,
  writeInto,
} from './app'

/** 10 EUR from purse and 4.50 CAD from wallet, today, at 1440 by 900, home `chosen`. */
async function aWeekInTwoCurrencies(chosen: string | null = 'CAD'): Promise<Page> {
  const { page } = await launch(aHome(chosen))
  await fromWallet(page, 'purse', 'EUR', '10')
  await fromWallet(page, 'wallet', 'CAD', '4.50')
  await page.setViewportSize({ width: 1440, height: 900 })
  return page
}

/** The week in two currencies, with None chosen in Settings, back on the Ledger. */
async function aWeekWithNoHome(): Promise<Page> {
  const page = await aWeekInTwoCurrencies()
  await chooseHome(page, null)
  return page
}

/** Ctrl+Z with the Ledger's list holding the cursor. */
async function undoInTheLedger(page: Page): Promise<void> {
  await page.locator('ol[aria-label=Ledger]').focus()
  await page.keyboard.press('Control+z')
}

/** The Home currency select on Settings. */
const pickerOn = (page: Page) => page.getByRole('combobox', { name: copy.settings.home })

/** A home whose ledger spent 10.00 EUR to food and took 10.00 EUR back the same day. */
function aWeekInNothing(): string {
  const home = aHome()
  const purse = anAccount({ path: 'assets:cash:purse', kind: 'cash', currency: 'EUR' })
  const food = anAccount({ path: 'expenses:food', kind: 'category' })
  const line = (from: string, to: string) => ({
    type: 'transaction' as const,
    id: randomUUID(),
    date: daysAgo(0),
    description: '',
    postings: [
      { accountId: from, amount: '-10.00', currency: 'EUR' },
      { accountId: to, amount: '10.00', currency: 'EUR' },
    ],
    ruleId: null,
    deletedAt: null,
    origin: MANUAL,
  })
  writeInto(home, [purse, food, line(purse.id, food.id), line(food.id, purse.id)])
  return home
}

/** What each spend's row says it was, in the order the Ledger lists them. */
const amountsOnTheLedger = (page: Page) =>
  spendCells(page.locator('ol[aria-label=Ledger] [role=option]')).then((all) =>
    all.map(([, , amount]) => amount ?? ''),
  )

/** The Ledger's row whose Amount reads `amount`, not the day's band inside a row. */
const spendReading = (page: Page, amount: string) =>
  page
    .locator('ol[aria-label=Ledger] [role=option]')
    .filter({ has: page.locator('[data-cell=amount]', { hasText: amount }) })

/** The week's tree with no home: nothing counted, each spend in its own currency. */
const NO_HOME_TREE = ['Unsorted | 4.50 CAD + 10.00 EUR | – | + 4.50 CAD + 10.00 EUR']

describe('the home currency, chosen in Settings', () => {
  test('a home that chose CAD holds it', async () => {
    const { page } = await launch(aHome())
    await goTo(page, 'Settings')

    await expect.poll(() => pickerOn(page).inputValue()).toBe('CAD')
  })

  test('the select says what the home currency does', async () => {
    const { page } = await launch(aHome())
    await goTo(page, 'Settings')

    await expect.poll(() => descriptionOf(pickerOn(page))).toBe(copy.settings.homeNote)
  })

  test('before a pick, the week counts the CAD spend and names the EUR one', async () => {
    const page = await aWeekInTwoCurrencies()
    await goTo(page, 'Reports')

    await expect
      .poll(() => reportTree(page))
      .toEqual(['Unsorted | 4.50 + 10.00 EUR | – | 4.50 more + 10.00 EUR'])
  })

  test('after a pick, the week counts the EUR spend and names CAD', async () => {
    const page = await aWeekInTwoCurrencies()
    await chooseHome(page, 'EUR')
    await goTo(page, 'Reports')

    await expect
      .poll(() => reportTree(page))
      .toEqual(['Unsorted | 10.00 + 4.50 CAD | – | 10.00 more + 4.50 CAD'])
  })

  test('after a pick, the Ledger reads the EUR spend bare and CAD’s code', async () => {
    const page = await aWeekInTwoCurrencies()

    await chooseHome(page, 'EUR')

    await expect.poll(() => amountsOnTheLedger(page)).toEqual(['4.50 CAD', '10.00'])
  })

  test('Ctrl+Z takes the pick back, and Settings holds CAD again', async () => {
    const page = await aWeekInTwoCurrencies()
    await chooseHome(page, 'EUR')

    await undoInTheLedger(page)
    await goTo(page, 'Settings')

    await expect.poll(() => pickerOn(page).inputValue()).toBe('CAD')
  })

  test('after the undo, the week counts the CAD spend again', async () => {
    const page = await aWeekInTwoCurrencies()
    await chooseHome(page, 'EUR')
    await undoInTheLedger(page)

    await goTo(page, 'Reports')

    await expect
      .poll(() => reportTree(page))
      .toEqual(['Unsorted | 4.50 + 10.00 EUR | – | 4.50 more + 10.00 EUR'])
  })

  test('a pick is in the ledger, and read again after a restart', async () => {
    const home = aHome()
    const first = await launch(home)
    await chooseHome(first.page, 'EUR')
    await first.quit()

    const { page } = await launch(home)
    await goTo(page, 'Settings')

    await expect.poll(() => pickerOn(page).inputValue()).toBe('EUR')
  })

  test('with EUR home, the open amount chip of a CAD spend says CAD', async () => {
    const page = await aWeekInTwoCurrencies()
    await chooseHome(page, 'EUR')
    await openSpend(spendReading(page, '4.50 CAD'))
    await openChip(page, 'amount')
    await expect.poll(() => page.inputValue(`${PANE} input[name=amount]`)).toBe('4.50 CAD')
  })

  test('with EUR home, a bare amount keeps a euro spend in euros', async () => {
    const page = await aWeekInTwoCurrencies()
    await chooseHome(page, 'EUR')
    await openSpend(spendReading(page, '10.00'))
    await openChip(page, 'amount')
    await page.fill(`${PANE} input[name=amount]`, '11')
    await page.press(`${PANE} input[name=amount]`, 'Enter')
    await expect.poll(() => amountsOnTheLedger(page)).toContain('11.00')
  })
})

describe('no home currency', () => {
  test('None is the first option, above the codes', async () => {
    const { page } = await launch(aHome())
    await goTo(page, 'Settings')

    await expect
      .poll(() => pickerOn(page).locator('option').allTextContents())
      .toEqual([copy.settings.none, ...CURRENCIES])
  })

  test('Settings holds None after the pick', async () => {
    const page = await aWeekWithNoHome()
    await goTo(page, 'Settings')

    await expect.poll(() => pickerOn(page).inputValue()).toBe('')
  })

  test('None is in the ledger, and read again after a restart', async () => {
    const home = aHome()
    const first = await launch(home)
    await chooseHome(first.page, null)
    await first.quit()

    const { page } = await launch(home)
    await goTo(page, 'Settings')

    await expect.poll(() => pickerOn(page).inputValue()).toBe('')
  })

  test('Settings says what none does', async () => {
    const page = await aWeekWithNoHome()
    await goTo(page, 'Settings')

    await expect.poll(() => descriptionOf(pickerOn(page))).toBe(copy.settings.noneNote)
  })

  test('the week counts nothing, each spend in its own currency', async () => {
    const page = await aWeekWithNoHome()
    await goTo(page, 'Reports')

    await expect.poll(() => reportTree(page)).toEqual(NO_HOME_TREE)
  })

  test('the header counts nothing, each spend in its own currency', async () => {
    const page = await aWeekWithNoHome()
    await goTo(page, 'Reports')

    await expect
      .poll(() => reportSums(page))
      .toBe('Spent 4.50 CAD + 10.00 EUR, against – last week')
  })

  test('no figure is marked, and none opens a guessed rate', async () => {
    const page = await aWeekWithNoHome()
    await goTo(page, 'Reports')
    await expect.poll(() => reportTree(page)).toEqual(NO_HOME_TREE)

    await expect.poll(() => page.locator('[data-guessed]').count()).toBe(0)
  })

  test('Ctrl+Z after None puts CAD back in Settings', async () => {
    const page = await aWeekInTwoCurrencies()
    await chooseHome(page, null)
    await undoInTheLedger(page)
    await goTo(page, 'Settings')

    await expect.poll(() => pickerOn(page).inputValue()).toBe('CAD')
  })

  test('after undoing None, the week counts the CAD spend again', async () => {
    const page = await aWeekInTwoCurrencies()
    await chooseHome(page, null)
    await undoInTheLedger(page)

    await goTo(page, 'Reports')

    await expect
      .poll(() => reportTree(page))
      .toEqual(['Unsorted | 4.50 + 10.00 EUR | – | 4.50 more + 10.00 EUR'])
  })

  test('the Ledger says every code', async () => {
    const page = await aWeekWithNoHome()

    await expect.poll(() => amountsOnTheLedger(page)).toEqual(['4.50 CAD', '10.00 EUR'])
  })

  test('the spends list has no Amount toggle', async () => {
    const page = await aWeekWithNoHome()
    await goTo(page, 'Reports')
    await expect.poll(() => reportTree(page)).toEqual(NO_HOME_TREE)

    await expect.poll(() => page.locator('[data-headings] button').count()).toBe(0)
  })

  test('the spends beside the tree are what I paid', async () => {
    const page = await aWeekWithNoHome()
    await goTo(page, 'Reports')

    await expect
      .poll(() =>
        spendCells(page.locator(`${BEHIND} [role=option]`)).then((all) =>
          all.map(([, , amount]) => amount ?? '').sort(),
        ),
      )
      .toEqual(['10.00 EUR', '4.50 CAD'])
  })

  test('a figure netting to nothing in every currency reads the dash', async () => {
    const { page } = await launch(aWeekInNothing())
    await page.setViewportSize({ width: 1440, height: 900 })
    await chooseHome(page, null)
    await goTo(page, 'Reports')

    await expect.poll(() => reportTree(page)).toEqual(['expenses food | – | – | same'])
  })

  test('with no home and no account, no other currency is said', async () => {
    const { page } = await launch(aHome())
    await chooseHome(page, null)
    await goTo(page, 'Accounts')
    await chooseCurrencies(page)
    await expect
      .poll(() => page.locator(CURRENCIES_PANEL).getByText(copy.accounts.currencies.noHome).count())
      .toBe(1)

    await expect
      .poll(() => page.locator(CURRENCIES_PANEL).getByText(copy.accounts.currencies.none).count())
      .toBe(0)
  })

  test('C with none leaves nothing flipped for a home chosen later', async () => {
    const page = await aWeekWithNoHome()
    await goTo(page, 'Reports')
    const row = treeRow(page, 'Unsorted')
    await row.click()
    await expect.poll(() => row.getAttribute('aria-selected')).toBe('true')
    await page.locator(REPORT_TREE).focus()
    await page.keyboard.press('c')
    await chooseHome(page, 'CAD')
    await goTo(page, 'Reports')

    await expect
      .poll(() => page.getByRole('button', { name: copy.reports.spends.asPaid }).count())
      .toBe(1)
  })

  test('Currencies says why under its head', async () => {
    const page = await aWeekWithNoHome()
    await goTo(page, 'Accounts')
    await chooseCurrencies(page)

    await expect
      .poll(() => page.locator(CURRENCIES_PANEL).getByText(copy.accounts.currencies.noHome).count())
      .toBe(1)
  })

  test('each currency I hold has a line, with no cost', async () => {
    const page = await aWeekWithNoHome()
    await goTo(page, 'Accounts')
    await chooseCurrencies(page)

    await expect
      .poll(() => listedCurrencies(page).allInnerTexts())
      .toEqual(['CAD · 4.50 owed across 1 account', 'EUR · 10.00 owed across 1 account'])
  })

  test('a currency’s pane says its code alone', async () => {
    const page = await aWeekWithNoHome()
    await goTo(page, 'Accounts')
    await chooseCurrencies(page)

    await expect.poll(() => currencyTitle(page).innerText()).toBe('CAD')
  })

  test('a currency’s pane has no day rates', async () => {
    const page = await aWeekWithNoHome()
    await goTo(page, 'Accounts')
    await chooseCurrencies(page)
    await expect.poll(() => currencyTitle(page).innerText()).toBe('CAD')

    await expect
      .poll(() =>
        page
          .locator(CURRENCY_PANE)
          .getByText(copy.accounts.currencies.rates.label, { exact: true })
          .count(),
      )
      .toBe(0)
  })
})

describe('a ledger that never chose one', () => {
  test('Settings holds None on a ledger that never chose', async () => {
    const { page } = await launch(aHome(null))
    await goTo(page, 'Settings')

    await expect.poll(() => pickerOn(page).inputValue()).toBe('')
    await expect.poll(() => descriptionOf(pickerOn(page))).toBe(copy.settings.noneNote)
  })

  test('the week counts nothing on a ledger that never chose', async () => {
    const page = await aWeekInTwoCurrencies(null)
    await goTo(page, 'Reports')

    await expect.poll(() => reportTree(page)).toEqual(NO_HOME_TREE)
  })

  test('Ctrl+Z puts None back after a ledger’s first CAD', async () => {
    const { page } = await launch(aHome(null))
    await chooseHome(page, 'CAD')

    await undoInTheLedger(page)
    await goTo(page, 'Settings')

    await expect.poll(() => pickerOn(page).inputValue()).toBe('')
  })
})

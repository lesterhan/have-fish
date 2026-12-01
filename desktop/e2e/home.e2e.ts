// The home currency, chosen in the built app: Settings' list of every currency, Reports totalling
// in it, and every amount saying a code only when it isn't the ledger's home.

import type { Page } from 'playwright-core'
import { describe, expect, test } from 'vitest'
import { copy } from '../copy'
import {
  aHome,
  chooseHome,
  fromWallet,
  goTo,
  launch,
  openChip,
  openSpend,
  PANE,
  rows,
  treeRow,
} from './app'

/** 10 EUR from purse and 4.50 from a CAD wallet, today, the window at 1440 by 900. */
async function aWeekInTwoCurrencies(): Promise<Page> {
  const { page } = await launch(aHome())
  await fromWallet(page, 'purse', 'EUR', '10')
  await fromWallet(page, 'wallet', 'CAD', '4.50')
  await page.setViewportSize({ width: 1440, height: 900 })
  return page
}

/** The Home currency select on Settings. */
const pickerOn = (page: Page) => page.getByRole('combobox', { name: copy.settings.home })

/** What `cell` of the Unsorted row reads, its white space read as one space. */
const unsortedCell = (page: Page, cell: string) =>
  treeRow(page, 'Unsorted')
    .locator(`[data-cell=${cell}]`)
    .evaluate((element) => (element.textContent ?? '').replace(/\s+/g, ' ').trim())

/** What each spend's row says it was, in the order the ledger lists them. */
const amountsOnTheLedger = (page: Page) =>
  rows(page).then((all) => all.map((line) => line.split(' | ')[2] ?? '').sort())

/** What the select says it is described by, read out: the note under it. */
const describedBy = (page: Page) =>
  pickerOn(page).evaluate((element) =>
    (element.getAttribute('aria-describedby') ?? '')
      .split(' ')
      .map((id) => document.getElementById(id)?.textContent?.trim() ?? '')
      .join(' ')
      .trim(),
  )

describe('the home currency, chosen in Settings', () => {
  test('a fresh home holds CAD', async () => {
    const { page } = await launch(aHome())
    await goTo(page, 'Settings')

    await expect.poll(() => pickerOn(page).inputValue()).toBe('CAD')
  })

  test('the select says what the home currency does', async () => {
    const { page } = await launch(aHome())
    await goTo(page, 'Settings')

    await expect.poll(() => describedBy(page)).toBe(copy.settings.homeNote)
  })

  test('before a pick, the week counts the CAD spend and names the EUR one', async () => {
    const page = await aWeekInTwoCurrencies()
    await goTo(page, 'Reports')

    await expect.poll(() => unsortedCell(page, 'shown')).toBe('4.50 + 10.00 EUR')
  })

  test('after a pick, the week counts the EUR spend and names CAD', async () => {
    const page = await aWeekInTwoCurrencies()
    await chooseHome(page, 'EUR')
    await goTo(page, 'Reports')

    await expect.poll(() => unsortedCell(page, 'shown')).toBe('10.00 + 4.50 CAD')
  })

  test('after a pick, the Ledger reads the EUR spend bare and CAD’s code', async () => {
    const page = await aWeekInTwoCurrencies()

    await chooseHome(page, 'EUR')

    await expect.poll(() => amountsOnTheLedger(page)).toEqual(['10.00', '4.50 CAD'])
  })

  test('Ctrl+Z takes the pick back, and Settings holds CAD again', async () => {
    const page = await aWeekInTwoCurrencies()
    await chooseHome(page, 'EUR')

    await page.locator('ol[aria-label=Ledger]').focus()
    await page.keyboard.press('Control+z')
    await goTo(page, 'Settings')

    await expect.poll(() => pickerOn(page).inputValue()).toBe('CAD')
  })

  test('after the undo, the week counts the CAD spend again', async () => {
    const page = await aWeekInTwoCurrencies()
    await chooseHome(page, 'EUR')
    await page.locator('ol[aria-label=Ledger]').focus()
    await page.keyboard.press('Control+z')

    await goTo(page, 'Reports')

    await expect.poll(() => unsortedCell(page, 'shown')).toBe('4.50 + 10.00 EUR')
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

  test('with EUR home, a bare amount in a field is still CAD', async () => {
    const page = await aWeekInTwoCurrencies()
    await chooseHome(page, 'EUR')
    const wallet = page
      .locator('ol[aria-label=Ledger] [role=option]')
      .filter({ hasText: '4.50 CAD' })
    await openSpend(wallet)

    await openChip(page, 'amount')
    await expect.poll(() => page.inputValue(`${PANE} input[name=amount]`)).toBe('4.50')
    await page.press(`${PANE} input[name=amount]`, 'Enter')

    await expect.poll(() => amountsOnTheLedger(page)).toEqual(['10.00', '4.50 CAD'])
  })
})

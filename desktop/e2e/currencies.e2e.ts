// What each currency I hold cost me: the Currencies tab's acceptance, in the built app.

import { randomUUID } from 'node:crypto'
import type { Locator, Page } from 'playwright-core'
import { describe, expect, test } from 'vitest'
import { copy } from '../copy'
import { anAccount, MANUAL } from '../main/ledger/fixtures'
import { todayIn } from '../renderer/format'
import {
  addAccountStarting,
  aHome,
  allowAlways,
  allowOnce,
  aRateService,
  CURRENCIES_PANEL,
  CURRENCY_PANE,
  chooseCurrencies,
  currencyRows,
  currencyTitle,
  dayRates,
  daysAgo,
  fetchButton,
  fetchThatAsks,
  focusedLabel,
  focusedName,
  focusedText,
  fromWallet,
  goTo,
  homeLine,
  launch,
  listedCurrencies,
  PANE,
  RATE_FIELD,
  type Running,
  ratesSwitchIn,
  reportTree,
  selectedRow,
  shownDay,
  toastIn,
  twoFrames,
  typedRate,
  WRITE,
  writeInto,
} from './app'
import { lit, litThenRests } from './light'

/** Whether the pane `label` is what shows at the first line's middle: it is drawn over the list. */
const overTheList = (page: Page, label: string) =>
  listedCurrencies(page)
    .first()
    .evaluate((line, name) => {
      const { x, y, width, height } = line.getBoundingClientRect()
      const on = document.elementFromPoint(x + width / 2, y + height / 2)
      return on?.closest('section')?.getAttribute('aria-label') === name
    }, label)

/** The picked currency's pane, as the examples' `pane(page)` names it. */
const pane = (page: Page) => page.locator(CURRENCY_PANE)

/** A fresh app, its first run's line closed: it would take the cursor across places. */
async function aClosedFirstRun(extra: Record<string, string> = {}): Promise<Running> {
  const running = await launch(aHome(), extra)
  const { page } = running
  await page.waitForSelector(WRITE)
  await expect.poll(() => focusedName(page)).toBe('from')
  await page.keyboard.press('Escape')
  await page.waitForSelector(WRITE, { state: 'detached' })
  return running
}

/** A fresh app on the Currencies tab, with two euro starts: 130 EUR for 162.50 CAD, then 70. */
async function twoEuroStarts(): Promise<Running> {
  const running = await aClosedFirstRun()
  const { page, press } = running
  press('ctrl+2')
  await addAccountStarting(page, 'cash:eur', 'cash', 'EUR', '130', '162.50')
  press('ctrl+shift+n')
  await addAccountStarting(page, 'wise:eur', 'bank', 'EUR', '70', '100.00')
  await chooseCurrencies(page)
  return running
}

/** Forty euro arrivals, one a day back from yesterday: more than the cost list draws. */
function manyEuroArrivals(): string {
  const home = aHome()
  const cad = anAccount({ path: 'assets:cash:cad', kind: 'cash', currency: 'CAD' })
  const eur = anAccount({ path: 'assets:cash:eur', kind: 'cash', currency: 'EUR' })
  const via = anAccount({ path: 'equity:conversion', kind: 'conversion' })
  const docs: object[] = [cad, eur, via]
  for (let n = 1; n <= 40; n++) {
    docs.push({
      type: 'transaction' as const,
      id: randomUUID(),
      date: daysAgo(n),
      description: '',
      postings: [
        { accountId: cad.id, amount: '-10.00', currency: 'CAD' },
        { accountId: via.id, amount: '10.00', currency: 'CAD' },
        { accountId: via.id, amount: '-7.00', currency: 'EUR' },
        { accountId: eur.id, amount: '7.00', currency: 'EUR' },
      ],
      deletedAt: null,
      origin: MANUAL,
    })
  }
  writeInto(home, docs)
  return home
}

/** 130 EUR for 162.50 CAD, and rates typed for today, 1.5, and a week back, 1.45. */
async function euroRates(): Promise<Running> {
  const running = await aClosedFirstRun()
  const { page, press } = running
  press('ctrl+2')
  await addAccountStarting(page, 'cash:eur', 'cash', 'EUR', '130', '162.50')
  await typedRate(page, daysAgo(7), 'EUR', '1.45')
  await typedRate(page, daysAgo(0), 'EUR', '1.5')
  await chooseCurrencies(page)
  return running
}

/** 100 EUR started with no cost today, and 1.45 typed for `day`: what that start is worth. */
async function worthStart(day: string, extra: Record<string, string> = {}): Promise<Running> {
  const running = await aClosedFirstRun(extra)
  const { page, press } = running
  press('ctrl+2')
  await addAccountStarting(page, 'cash:eur', 'cash', 'EUR', '100')
  await typedRate(page, day, 'EUR', '1.45')
  await chooseCurrencies(page)
  return running
}

/** 150 EUR spent from a purse today, past 100 EUR started with no cost, worth 1.45 today. */
async function owedPastWorth(): Promise<Running> {
  const running = await aClosedFirstRun()
  const { page, press } = running
  await fromWallet(page, 'purse', 'EUR', '150')
  await typedRate(page, daysAgo(0), 'EUR', '1.45')
  press('ctrl+2')
  await addAccountStarting(page, 'cash:eur', 'cash', 'EUR', '100')
  await chooseCurrencies(page)
  return running
}

/** 10 EUR spent from a purse today, on the tab; 1.40 typed `typed` days back, when given. */
async function euroSpend(
  extra: Record<string, string> = {},
  typed: number | null = null,
): Promise<Running> {
  const running = await aClosedFirstRun(extra)
  const { page, press } = running
  await fromWallet(page, 'purse', 'EUR', '10')
  if (typed !== null) await typedRate(page, daysAgo(typed), 'EUR', '1.40')
  press('ctrl+2')
  await chooseCurrencies(page)
  return running
}

/** The first day rate's field opened as the keys open it: a click on its row, then Enter. */
async function openField(page: Page): Promise<void> {
  await dayRates(page).first().click()
  await page.keyboard.press('Enter')
  await page.locator(RATE_FIELD).waitFor()
}

/** The transaction behind the cost row that reads `text`. */
async function rowId(page: Page, text: string): Promise<string | null> {
  return currencyRows(page).filter({ hasText: text }).getAttribute('data-id')
}

/** The popover showing a cost row's transaction. */
const peekOf = (page: Page) => page.getByRole('dialog', { name: copy.spends.peek.label })
/** What the popover's amount chip reads. */
const peekAmount = (page: Page) => peekOf(page).locator('[id$="-chip-amount"]').innerText()
/** Show in the Ledger, in the popover. */
const ledgerButton = (page: Page) =>
  peekOf(page).getByRole('button', { name: copy.spends.peek.ledger })

/** The two cost amounts, 130.00 EUR and 70.00 EUR, in the order they draw. */
async function costAmountsInOrder(page: Page): Promise<[string, string]> {
  const firstId = await currencyRows(page).first().getAttribute('data-id')
  return (await rowId(page, '130.00 EUR')) === firstId
    ? ['130.00 EUR', '70.00 EUR']
    : ['70.00 EUR', '130.00 EUR']
}

/** Whether the popover hangs under `row`: at its bottom within 8px, its right edge within 1px. */
async function hangsUnder(page: Page, row: Locator): Promise<boolean> {
  const popover = await peekOf(page).boundingBox()
  const box = await row.boundingBox()
  if (popover === null || box === null) return false
  return (
    popover.y >= box.y + box.height &&
    popover.y <= box.y + box.height + 8 &&
    Math.abs(popover.x + popover.width - (box.x + box.width)) <= 1
  )
}

/** A cost row's transaction shown by a click on the row reading `text`. */
async function peekAt(page: Page, text: string): Promise<void> {
  await currencyRows(page).filter({ hasText: text }).click()
  await peekOf(page).waitFor()
}

/** The first cost row's transaction shown by the keys: the euro line, Tab, Enter. */
async function peekByKeys(page: Page): Promise<void> {
  await listedCurrencies(page).first().click()
  await page.keyboard.press('Tab')
  await page.keyboard.press('Enter')
  await peekOf(page).waitFor()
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
})

describe('a cost row’s transaction, shown where I am', () => {
  test('a click on a cost row shows its transaction on glass under it', async () => {
    const { page } = await twoEuroStarts()
    const [, second] = await costAmountsInOrder(page)

    await peekAt(page, second)

    await expect.poll(() => peekOf(page).isVisible()).toBe(true)
    await expect.poll(() => peekAmount(page)).toBe(second)
    await expect
      .poll(() => hangsUnder(page, currencyRows(page).filter({ hasText: second })))
      .toBe(true)
  })

  test('a click on a cost row puts the cursor on Show in the Ledger', async () => {
    const { page } = await twoEuroStarts()

    await peekAt(page, '70.00 EUR')

    await expect.poll(() => focusedText(page)).toBe(copy.spends.peek.ledger)
  })

  test('the currency pane stays behind the popover, and the Ledger is not shown', async () => {
    const { page } = await twoEuroStarts()

    await peekAt(page, '70.00 EUR')

    await expect.poll(() => page.locator(CURRENCY_PANE).isVisible()).toBe(true)
    await expect.poll(() => page.locator('ol[aria-label=Ledger]').isVisible()).toBe(false)
  })

  test('the popover is glass', async () => {
    const { page } = await twoEuroStarts()

    await peekAt(page, '70.00 EUR')

    await expect.poll(() => peekOf(page).locator('[data-glass]').count()).toBe(1)
  })

  test('clicking the other cost row swaps one popover for that row’s', async () => {
    const { page } = await twoEuroStarts()
    const [first, other] = await costAmountsInOrder(page)

    await peekAt(page, other)
    await peekAt(page, first)

    await expect.poll(() => peekOf(page).count()).toBe(1)
    await expect.poll(() => peekAmount(page)).toBe(first)
  })

  test('the keys open the active cost row, and the next after Escape', async () => {
    const { page } = await twoEuroStarts()
    const [first, second] = await costAmountsInOrder(page)

    await peekByKeys(page)
    await expect.poll(() => peekAmount(page)).toBe(first)

    await page.keyboard.press('Escape')
    await expect.poll(() => peekOf(page).count()).toBe(0)
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('Enter')
    await expect.poll(() => peekAmount(page)).toBe(second)
  })

  test('Enter on a cost row a wheel scrolled away shows it and brings the row back', async () => {
    const { page, press } = await launch(manyEuroArrivals())
    press('ctrl+2')
    await chooseCurrencies(page)
    await listedCurrencies(page).first().click()
    await page.keyboard.press('Tab')
    const first = await currencyRows(page).first().getAttribute('data-id')
    await currencyRows(page).first().hover()
    await page.mouse.wheel(0, 5000)
    await expect.poll(() => page.locator(`#cost-${first}`).count()).toBe(0)

    await page.keyboard.press('Enter')

    await expect.poll(() => peekOf(page).isVisible()).toBe(true)
    const row = page.locator(`#cost-${first}`)
    await expect.poll(() => row.isVisible()).toBe(true)
    await expect.poll(() => hangsUnder(page, row)).toBe(true)
  })

  test('Enter on a cost row puts the cursor on Show in the Ledger', async () => {
    const { page } = await twoEuroStarts()

    await peekByKeys(page)

    await expect.poll(() => focusedText(page)).toBe(copy.spends.peek.ledger)
  })

  test('Escape closes the popover and gives the cost rows the cursor', async () => {
    const { page } = await twoEuroStarts()

    await peekByKeys(page)
    await page.keyboard.press('Escape')

    await expect.poll(() => peekOf(page).count()).toBe(0)
    await expect.poll(() => focusedLabel(page)).toBe(copy.accounts.currencies.pane.rows)
  })

  test('a click on nothing closes the popover and gives the cost rows the cursor', async () => {
    const { page } = await twoEuroStarts()
    const [, second] = await costAmountsInOrder(page)

    await peekAt(page, second)
    await homeLine(page).click()

    await expect.poll(() => peekOf(page).count()).toBe(0)
    await expect.poll(() => focusedLabel(page)).toBe(copy.accounts.currencies.pane.rows)
    await expect
      .poll(() => currencyRows(page).filter({ hasText: second }).getAttribute('aria-selected'))
      .toBe('true')
  })

  test('a click on another control closes the popover and leaves the cursor there', async () => {
    const { page } = await twoEuroStarts()

    await peekAt(page, '70.00 EUR')
    await listedCurrencies(page).first().click()

    await expect.poll(() => peekOf(page).count()).toBe(0)
    await expect.poll(() => focusedLabel(page)).toBe(copy.accounts.currencies.label)
  })

  test('the sentence in the popover is read only', async () => {
    const { page } = await twoEuroStarts()

    await peekAt(page, '70.00 EUR')
    const all = peekOf(page).getByRole('button')
    const enabled = peekOf(page).getByRole('button', { disabled: false })

    await expect.poll(() => all.count()).toBeGreaterThan(1)
    await expect.poll(() => enabled.count()).toBe(1)
    await expect.poll(() => enabled.innerText()).toBe(copy.spends.peek.ledger)
  })

  test('a click on a locked part leaves the popover open as it was', async () => {
    const { page } = await twoEuroStarts()

    await peekAt(page, '70.00 EUR')
    await peekOf(page).locator('[id$="-chip-amount"]').click({ force: true })

    await expect.poll(() => peekOf(page).isVisible()).toBe(true)
    await expect.poll(() => peekAmount(page)).toBe('70.00 EUR')
  })

  test('Show in the Ledger selects that transaction there, for either row', async () => {
    const { page, press } = await twoEuroStarts()
    const first = await rowId(page, '130.00 EUR')
    const second = await rowId(page, '70.00 EUR')

    await peekAt(page, '130.00 EUR')
    await ledgerButton(page).click()
    await expect.poll(() => selectedRow(page).getAttribute('data-id')).toBe(first)

    press('ctrl+2')
    await peekAt(page, '70.00 EUR')
    await ledgerButton(page).click()
    await expect.poll(() => selectedRow(page).getAttribute('data-id')).toBe(second)
  })

  test('Enter on the popover’s button selects the first cost row', async () => {
    const { page } = await twoEuroStarts()
    const first = await currencyRows(page).first().getAttribute('data-id')

    await peekByKeys(page)
    await page.keyboard.press('Enter')

    await expect.poll(() => selectedRow(page).getAttribute('data-id')).toBe(first)
  })

  test('Show in the Ledger puts the cursor in the Ledger', async () => {
    const { page } = await twoEuroStarts()

    await peekAt(page, '70.00 EUR')
    await ledgerButton(page).click()

    await expect.poll(() => focusedLabel(page)).toBe(copy.spends.list.label)
  })

  test('Show in the Ledger lights the row it selects, a ring that fades', async () => {
    const { page } = await twoEuroStarts()
    const id = await rowId(page, '130.00 EUR')

    await peekAt(page, '130.00 EUR')
    await ledgerButton(page).click()

    await expect.poll(() => selectedRow(page).getAttribute('data-id')).toBe(id)
    const [whileLit, atRest] = await litThenRests(page)
    expect(whileLit).not.toBe(atRest)
  })

  test('Show in the Ledger lights its row once, then no row is lit', async () => {
    const { page } = await twoEuroStarts()
    const id = await rowId(page, '130.00 EUR')

    await peekAt(page, '130.00 EUR')
    await ledgerButton(page).click()
    await litThenRests(page)

    await expect.poll(() => lit(page)).toBe(0)
    expect(await page.evaluate(() => document.getAnimations().length)).toBe(0)
    await expect.poll(() => selectedRow(page).getAttribute('data-id')).toBe(id)
  })

  test('Show in the Ledger lights the same row again once its light has gone', async () => {
    const { page, press } = await twoEuroStarts()
    const id = await rowId(page, '130.00 EUR')

    await peekAt(page, '130.00 EUR')
    await ledgerButton(page).click()
    await litThenRests(page)
    await expect.poll(() => lit(page)).toBe(0)

    press('ctrl+2')
    await peekAt(page, '130.00 EUR')
    await ledgerButton(page).click()
    await expect.poll(() => lit(page)).toBe(1)
    await expect.poll(() => selectedRow(page).getAttribute('data-id')).toBe(id)
  })

  test('Enter in the Ledger after Show in the Ledger opens the spend', async () => {
    const { page } = await twoEuroStarts()

    await peekAt(page, '70.00 EUR')
    await ledgerButton(page).click()
    await expect.poll(() => focusedLabel(page)).toBe(copy.spends.list.label)
    await page.keyboard.press('Enter')

    await page.waitForSelector(PANE)
  })
})

describe('a currency’s day rates', () => {
  test('the rates the ledger holds, newest first', async () => {
    const { page } = await euroRates()
    const today = shownDay(daysAgo(0))
    const weekBack = shownDay(daysAgo(7))

    await expect
      .poll(() => dayRates(page).allInnerTexts())
      .toEqual([
        `${today} · 1 CAD = 0.6667 EUR · typed`,
        `${weekBack} · 1 CAD = 0.6897 EUR · typed`,
      ])
  })

  test('a currency with no rates says where they come from', async () => {
    const { page, press } = await aClosedFirstRun()

    press('ctrl+2')
    await addAccountStarting(page, 'cash:eur', 'cash', 'EUR', '130', '162.50')
    await chooseCurrencies(page)

    await expect
      .poll(() =>
        page
          .locator(`${CURRENCY_PANE} >> text=Rates you type or fetch in Reports show here.`)
          .isVisible(),
      )
      .toBe(true)
    await expect.poll(() => dayRates(page).count()).toBe(0)
  })

  test('Tab from the cost rows puts the cursor on the day rates', async () => {
    const { page } = await euroRates()

    await listedCurrencies(page).first().click()
    await page.keyboard.press('Tab')
    await page.keyboard.press('Tab')

    await expect.poll(() => focusedLabel(page)).toBe('Day rates')
  })

  test('the day rates start with the first one active', async () => {
    const { page } = await euroRates()

    await listedCurrencies(page).first().click()
    await page.keyboard.press('Tab')
    await page.keyboard.press('Tab')

    await expect.poll(() => dayRates(page).first().getAttribute('aria-selected')).toBe('true')
    await expect.poll(() => dayRates(page).nth(1).getAttribute('aria-selected')).toBe('false')
  })

  test('Enter opens the first row’s field with its rate', async () => {
    const { page } = await euroRates()
    await openField(page)

    await expect.poll(() => page.locator(RATE_FIELD).inputValue()).toBe('0.6667')
  })

  test('Enter opens the field with the cursor in it', async () => {
    const { page } = await euroRates()
    await openField(page)

    await expect.poll(() => focusedName(page)).toBe('rate')
  })

  test('Enter opens the active row, not the first', async () => {
    const { page } = await euroRates()

    await dayRates(page).first().click()
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('Enter')

    await expect.poll(() => page.locator(RATE_FIELD).inputValue()).toBe('0.6897')
  })

  test('a click selects a row, and a second click opens its field', async () => {
    const { page } = await euroRates()

    await dayRates(page).nth(1).click()
    await expect.poll(() => dayRates(page).nth(1).getAttribute('aria-selected')).toBe('true')
    await expect.poll(() => page.locator(RATE_FIELD).count()).toBe(0)

    await dayRates(page).nth(1).click()
    await expect.poll(() => page.locator(RATE_FIELD).isVisible()).toBe(true)
    await expect.poll(() => page.locator(RATE_FIELD).inputValue()).toBe('0.6897')
  })

  test('Enter in the field writes the rate as typed', async () => {
    const { page } = await euroRates()
    const today = shownDay(daysAgo(0))
    const weekBack = shownDay(daysAgo(7))
    await openField(page)

    await page.fill(RATE_FIELD, '0.7')
    await page.keyboard.press('Enter')

    await expect
      .poll(() => dayRates(page).allInnerTexts())
      .toEqual([`${today} · 1 CAD = 0.7 EUR · typed`, `${weekBack} · 1 CAD = 0.6897 EUR · typed`])
  })

  test('the field closes and the cursor goes back to the list', async () => {
    const { page } = await euroRates()
    await openField(page)

    await page.fill(RATE_FIELD, '0.7')
    await page.keyboard.press('Enter')

    await expect.poll(() => page.locator(RATE_FIELD).count()).toBe(0)
    await expect.poll(() => focusedLabel(page)).toBe('Day rates')
  })

  test('Esc writes nothing and closes the field', async () => {
    const { page } = await euroRates()
    const today = shownDay(daysAgo(0))
    await openField(page)

    await page.fill(RATE_FIELD, '0.9')
    await page.keyboard.press('Escape')

    await expect.poll(() => page.locator(RATE_FIELD).count()).toBe(0)
    await expect
      .poll(() => dayRates(page).first().innerText())
      .toBe(`${today} · 1 CAD = 0.6667 EUR · typed`)
  })

  test('Esc gives the cursor back to the list', async () => {
    const { page } = await euroRates()
    await openField(page)

    await page.fill(RATE_FIELD, '0.9')
    await page.keyboard.press('Escape')

    await expect.poll(() => focusedLabel(page)).toBe('Day rates')
  })

  test('Esc forgets what was typed, so opening the field again reads the rate', async () => {
    const { page } = await euroRates()
    await openField(page)

    await page.fill(RATE_FIELD, '0.9')
    await page.keyboard.press('Escape')
    await page.keyboard.press('Enter')

    await expect.poll(() => page.locator(RATE_FIELD).inputValue()).toBe('0.6667')
  })

  test('typing into the opened field replaces the selected rate', async () => {
    const { page } = await euroRates()
    await openField(page)

    await page.keyboard.type('0.8')

    await expect.poll(() => page.locator(RATE_FIELD).inputValue()).toBe('0.8')
  })

  test('a click on the row whose field is open puts the cursor back in it', async () => {
    const { page } = await euroRates()
    await openField(page)

    await dayRates(page).first().click()

    await expect.poll(() => focusedName(page)).toBe('rate')
    await expect.poll(() => page.locator(RATE_FIELD).count()).toBe(1)
    await expect.poll(() => page.locator(RATE_FIELD).inputValue()).toBe('0.6667')
  })

  test('Enter with the field as it opened writes nothing', async () => {
    const { page } = await launch(aHome())
    const line = 'Unsorted | 1,450.00 | – | 1,450.00 more'
    await fromWallet(page, 'purse', 'EUR', '1000')
    await typedRate(page, daysAgo(0), 'EUR', '1.45')
    await page.setViewportSize({ width: 1440, height: 900 })
    await goTo(page, 'Reports')
    await expect.poll(() => reportTree(page)).toEqual([line])

    await goTo(page, 'Accounts')
    await chooseCurrencies(page)
    await openField(page)
    await expect.poll(() => page.locator(RATE_FIELD).inputValue()).toBe('0.6897')
    await page.keyboard.press('Enter')

    await expect.poll(() => page.locator(RATE_FIELD).count()).toBe(0)
    await expect.poll(() => focusedLabel(page)).toBe('Day rates')

    await goTo(page, 'Reports')
    await expect.poll(() => reportTree(page)).toEqual([line])
  })

  test('a rate it can’t read says why and keeps what was typed', async () => {
    const { page } = await euroRates()
    await openField(page)

    await page.fill(RATE_FIELD, 'abc')
    await page.keyboard.press('Enter')

    await expect
      .poll(() => page.locator(`${CURRENCY_PANE} >> role=alert`).innerText())
      .toBe(copy.errors.codes.RATE_INVALID)
    await expect.poll(() => page.locator(RATE_FIELD).inputValue()).toBe('abc')
  })

  test('reaching another row closes the field and keeps what was typed', async () => {
    const { page } = await euroRates()
    const today = shownDay(daysAgo(0))
    await openField(page)
    await page.fill(RATE_FIELD, '0.9')

    await dayRates(page).nth(1).click()
    await expect.poll(() => page.locator(RATE_FIELD).count()).toBe(0)

    await dayRates(page).first().click()
    await dayRates(page).first().click()
    await expect.poll(() => page.locator(RATE_FIELD).inputValue()).toBe('0.9')
    await expect
      .poll(() => dayRates(page).first().innerText())
      .toBe(`${today} · 1 CAD = 0.6667 EUR · typed`)
  })

  test('a rate changed here converts the week in Reports', async () => {
    const { page } = await launch(aHome())
    const today = shownDay(daysAgo(0))
    await fromWallet(page, 'purse', 'EUR', '10')
    await typedRate(page, daysAgo(0), 'EUR', '1.45')
    await page.setViewportSize({ width: 1440, height: 900 })
    await goTo(page, 'Reports')

    await expect.poll(() => reportTree(page)).toEqual(['Unsorted | 14.50 | – | 14.50 more'])

    await goTo(page, 'Accounts')
    await chooseCurrencies(page)
    await openField(page)
    await page.fill(RATE_FIELD, '0.8')
    await page.keyboard.press('Enter')
    await expect
      .poll(() => dayRates(page).first().innerText())
      .toBe(`${today} · 1 CAD = 0.8 EUR · typed`)

    await goTo(page, 'Reports')
    await expect.poll(() => reportTree(page)).toEqual(['Unsorted | 12.50 | – | 12.50 more'])
  })
})

describe('removing a day’s rate', () => {
  /** euroRates(), then Delete on today's row: a click on it, then the key. */
  async function todayRemoved(): Promise<Running> {
    const running = await euroRates()
    await dayRates(running.page).first().click()
    running.press('Delete')
    await expect.poll(() => dayRates(running.page).count()).toBe(1)
    return running
  }

  test('Delete on the list removes the rate, with nothing to confirm', async () => {
    const { page, press } = await euroRates()
    const weekBack = shownDay(daysAgo(7))

    await dayRates(page).first().click()
    press('Delete')

    await expect
      .poll(() => dayRates(page).allInnerTexts())
      .toEqual([`${weekBack} · 1 CAD = 0.6897 EUR · typed`])
  })

  test('after the removal the cursor stays on the day rates', async () => {
    const { page } = await todayRemoved()

    await expect.poll(() => focusedLabel(page)).toBe('Day rates')
  })

  test('the row below the one removed becomes active', async () => {
    const { page, press } = await euroRates()
    await typedRate(page, daysAgo(14), 'EUR', '1.4')
    await expect.poll(() => dayRates(page).count()).toBe(3)

    await dayRates(page).nth(1).click()
    press('Delete')

    await expect.poll(() => dayRates(page).count()).toBe(2)
    await expect.poll(() => dayRates(page).nth(1).getAttribute('aria-selected')).toBe('true')
  })

  test('Ctrl+Z puts the rate back in its place', async () => {
    const { page, press } = await todayRemoved()
    const today = shownDay(daysAgo(0))
    const weekBack = shownDay(daysAgo(7))

    press('ctrl+z')

    await expect
      .poll(() => dayRates(page).allInnerTexts())
      .toEqual([
        `${today} · 1 CAD = 0.6667 EUR · typed`,
        `${weekBack} · 1 CAD = 0.6897 EUR · typed`,
      ])
  })

  test('after Ctrl+Z the active row stays where Delete left it', async () => {
    const { page, press } = await todayRemoved()

    press('ctrl+z')

    await expect.poll(() => dayRates(page).count()).toBe(2)
    await expect.poll(() => dayRates(page).nth(1).getAttribute('aria-selected')).toBe('true')
    await expect.poll(() => dayRates(page).nth(0).getAttribute('aria-selected')).toBe('false')
  })

  test('removing the last rate puts the cursor on the cost rows', async () => {
    const { page, press } = await todayRemoved()

    press('Delete')

    await expect.poll(() => dayRates(page).count()).toBe(0)
    await expect.poll(() => focusedLabel(page)).toBe(copy.accounts.currencies.pane.rows)
  })

  test('Ctrl+Z brings the last rate back', async () => {
    const { page, press } = await todayRemoved()
    const weekBack = shownDay(daysAgo(7))
    press('Delete')
    await expect.poll(() => dayRates(page).count()).toBe(0)

    press('ctrl+z')

    await expect
      .poll(() => dayRates(page).allInnerTexts())
      .toEqual([`${weekBack} · 1 CAD = 0.6897 EUR · typed`])
  })

  test('Delete in the rate field deletes text, never a rate', async () => {
    const { page, press } = await euroRates()
    await openField(page)

    press('Delete')

    await expect.poll(() => page.locator(RATE_FIELD).inputValue()).toBe('')
    await page.waitForTimeout(400)
    expect(await dayRates(page).count()).toBe(2)
  })

  test('a rate removed with its field open comes back closed', async () => {
    const { page, press } = await euroRates()
    await openField(page)

    await page.keyboard.press('Shift+Tab')
    await expect.poll(() => focusedLabel(page)).toBe('Day rates')
    press('Delete')
    await expect.poll(() => dayRates(page).count()).toBe(1)

    press('ctrl+z')
    await expect.poll(() => dayRates(page).count()).toBe(2)
    await twoFrames(page)
    expect(await page.locator(RATE_FIELD).count()).toBe(0)
  })

  test('a rate removed with its field open comes back without what was typed', async () => {
    const { page, press } = await euroRates()
    await openField(page)
    await page.fill(RATE_FIELD, '0.9')
    await page.keyboard.press('Shift+Tab')
    await expect.poll(() => focusedLabel(page)).toBe('Day rates')
    press('Delete')
    await expect.poll(() => dayRates(page).count()).toBe(1)

    press('ctrl+z')
    await expect.poll(() => dayRates(page).count()).toBe(2)
    await dayRates(page).first().click()
    await dayRates(page).first().click()

    await expect.poll(() => page.locator(RATE_FIELD).inputValue()).toBe('0.6667')
  })

  test('a rate removed here converts the week in Reports at the next one', async () => {
    const { page, press } = await launch(aHome())
    await fromWallet(page, 'purse', 'EUR', '10')
    await typedRate(page, daysAgo(0), 'EUR', '1.45')
    await typedRate(page, daysAgo(1), 'EUR', '1.40')
    await page.setViewportSize({ width: 1440, height: 900 })
    await goTo(page, 'Reports')
    await expect.poll(() => reportTree(page)).toEqual(['Unsorted | 14.50 | – | 14.50 more'])

    await goTo(page, 'Accounts')
    await chooseCurrencies(page)
    await dayRates(page).first().click()
    press('Delete')
    await expect
      .poll(() => dayRates(page).first().innerText())
      .toBe(`${shownDay(daysAgo(0))} · rate of ${shownDay(daysAgo(1))}`)

    await goTo(page, 'Reports')
    await expect.poll(() => reportTree(page)).toEqual(['Unsorted | 14.00 | – | 14.00 more'])
  })
})

describe('a currency’s days with no rate', () => {
  test('a spend with no rate shows as a gap row', async () => {
    const { page } = await euroSpend()

    await expect
      .poll(() => dayRates(page).allInnerTexts())
      .toEqual([`${shownDay(daysAgo(0))} · no rate`])
  })

  test('the gap’s words are the guessed ones', async () => {
    const { page } = await euroSpend()

    await expect
      .poll(() => dayRates(page).locator('[data-look="guessed"]').allInnerTexts())
      .toEqual(['no rate'])
  })

  test('a day that borrowed a rate names the day it took', async () => {
    const { page } = await euroSpend({}, 1)

    await expect
      .poll(() => dayRates(page).allInnerTexts())
      .toEqual([
        `${shownDay(daysAgo(0))} · rate of ${shownDay(daysAgo(1))}`,
        `${shownDay(daysAgo(1))} · 1 CAD = 0.7143 EUR · typed`,
      ])
  })

  test('only the borrowed words are wavy', async () => {
    const { page } = await euroSpend({}, 1)

    await expect
      .poll(() => dayRates(page).locator('[data-look="guessed"]').allInnerTexts())
      .toEqual([`rate of ${shownDay(daysAgo(1))}`])
  })

  test('a gap’s field opens empty', async () => {
    const { page } = await euroSpend()

    await openField(page)

    await expect.poll(() => page.locator(RATE_FIELD).inputValue()).toBe('')
  })

  test('Enter writes what’s typed as its day’s rate', async () => {
    const { page } = await euroSpend()
    await openField(page)
    await page.fill(RATE_FIELD, '0.7')
    await page.keyboard.press('Enter')

    await expect
      .poll(() => dayRates(page).allInnerTexts())
      .toEqual([`${shownDay(daysAgo(0))} · 1 CAD = 0.7 EUR · typed`])
  })

  test('Enter with nothing typed writes nothing', async () => {
    const { page } = await euroSpend()
    await openField(page)
    await page.keyboard.press('Enter')

    await expect.poll(() => page.locator(RATE_FIELD).count()).toBe(0)
    await expect
      .poll(() => dayRates(page).allInnerTexts())
      .toEqual([`${shownDay(daysAgo(0))} · no rate`])
  })

  test('Delete on a gap does nothing', async () => {
    const { page, press } = await euroSpend()
    await dayRates(page).first().click()
    press('Delete')
    await page.waitForTimeout(400)

    await expect
      .poll(() => dayRates(page).allInnerTexts())
      .toEqual([`${shownDay(daysAgo(0))} · no rate`])
    expect(await page.locator(`${CURRENCY_PANE} >> role=alert`).count()).toBe(0)
  })

  test('a spend written while the pane is hidden shows its day too', async () => {
    const { page } = await euroSpend()
    await expect
      .poll(() => dayRates(page).allInnerTexts())
      .toEqual([`${shownDay(daysAgo(0))} · no rate`])

    await goTo(page, 'Ledger')
    await fromWallet(page, 'purse', 'EUR', '5', daysAgo(3), false)
    await goTo(page, 'Accounts')
    await chooseCurrencies(page)

    await expect
      .poll(() => dayRates(page).allInnerTexts())
      .toEqual([`${shownDay(daysAgo(0))} · no rate`, `${shownDay(daysAgo(3))} · no rate`])
  })

  test('a gap puts Fetch under the day rates', async () => {
    const { page } = await euroSpend()

    await expect.poll(() => fetchThatAsks(pane(page)).count()).toBe(1)
  })

  test('the pane’s Fetch asks as a question too', async () => {
    const { page } = await euroSpend()

    await expect
      .poll(() => fetchThatAsks(pane(page)).innerText())
      .toBe(`${copy.reports.fetch.question} ${copy.reports.fetch.globe}`)
  })

  test('a currency with no gap has no Fetch', async () => {
    const { page } = await euroRates()
    await expect.poll(() => dayRates(page).count()).toBe(2)

    await expect.poll(() => fetchThatAsks(pane(page)).count()).toBe(0)
    await expect.poll(() => fetchButton(pane(page)).count()).toBe(0)
  })

  test('a switch set elsewhere holds in the pane', async () => {
    const { page } = await euroSpend()
    await expect.poll(() => fetchThatAsks(pane(page)).count()).toBe(1)

    const rates = await ratesSwitchIn(page)
    await rates.click()
    await expect.poll(() => rates.isChecked()).toBe(true)

    await goTo(page, 'Accounts')
    await chooseCurrencies(page)

    await expect.poll(() => fetchButton(pane(page)).count()).toBe(1)
    await expect.poll(() => fetchThatAsks(pane(page)).count()).toBe(0)
  })
})

// A packaged build always asks frankfurter.dev, whatever HAVE_FISH_RATES_URL says.
describe.skipIf(process.env.E2E_APP)('fetching a currency’s missing rates', () => {
  test('nothing is sent until I allow it', async () => {
    const service = await aRateService('1.45')
    const { page } = await euroSpend(service.env)

    await fetchThatAsks(pane(page)).click()

    await expect.poll(() => pane(page).getByText(copy.reports.fetch.from).count()).toBe(1)
    expect(await service.asked()).toBe(0)
  })

  test('Allow writes the day', async () => {
    const service = await aRateService('1.45')
    const { page } = await euroSpend(service.env)

    await allowOnce(pane(page))

    await expect
      .poll(() => dayRates(page).allInnerTexts())
      .toEqual([`${shownDay(daysAgo(0))} · 1 CAD = 0.6897 EUR · fetched`])
    expect(await toastIn(page).innerText()).toBe('')
  })

  test('one press asks the service once for every day', async () => {
    const service = await aRateService('1.45')
    const { page, press } = await aClosedFirstRun(service.env)
    await fromWallet(page, 'purse', 'EUR', '10')
    await fromWallet(page, 'purse', 'EUR', '5', daysAgo(3), false)
    press('ctrl+2')
    await chooseCurrencies(page)

    await allowOnce(pane(page))

    await expect
      .poll(() => dayRates(page).allInnerTexts())
      .toEqual([
        `${shownDay(daysAgo(0))} · 1 CAD = 0.6897 EUR · fetched`,
        `${shownDay(daysAgo(3))} · 1 CAD = 0.6897 EUR · fetched`,
      ])
    expect(await service.asked()).toBe(1)
  })

  test('a borrowed day is fetched, and the typed one stays', async () => {
    const service = await aRateService('1.45')
    const { page } = await euroSpend(service.env, 1)

    await allowOnce(pane(page))

    await expect
      .poll(() => dayRates(page).allInnerTexts())
      .toEqual([
        `${shownDay(daysAgo(0))} · 1 CAD = 0.6897 EUR · fetched`,
        `${shownDay(daysAgo(1))} · 1 CAD = 0.7143 EUR · typed`,
      ])
  })

  test('a start worth another day’s rate loses its borrowed mark', async () => {
    const service = await aRateService('1.45')
    const { page } = await worthStart(daysAgo(1), service.env)

    await allowOnce(pane(page))

    await expect
      .poll(() => currencyRows(page).allInnerTexts())
      .toEqual([`${shownDay(daysAgo(0))} · Start · 100.00 EUR worth 145.00 CAD`])
  })

  test('the answer puts the cursor on the day rates', async () => {
    const service = await aRateService('1.45')
    const { page } = await euroSpend(service.env)

    await allowOnce(pane(page))
    await expect
      .poll(() => dayRates(page).allInnerTexts())
      .toEqual([`${shownDay(daysAgo(0))} · 1 CAD = 0.6897 EUR · fetched`])

    await expect.poll(() => focusedLabel(page)).toBe('Day rates')
  })

  test('with no gap left, Fetch goes', async () => {
    const service = await aRateService('1.45')
    const { page } = await euroSpend(service.env)

    await allowOnce(pane(page))
    await expect
      .poll(() => dayRates(page).allInnerTexts())
      .toEqual([`${shownDay(daysAgo(0))} · 1 CAD = 0.6897 EUR · fetched`])

    await expect.poll(() => fetchThatAsks(pane(page)).count()).toBe(0)
  })

  test('a fetch that missed everything says why', async () => {
    const service = await aRateService('1.45', 200, { EUR: { status: 500 } })
    const { page } = await euroSpend(service.env)

    await allowOnce(pane(page))

    await expect
      .poll(() =>
        pane(page).getByRole('alert').getByText(copy.errors.codes.RATES_NOT_FETCHED).count(),
      )
      .toBe(1)
  })

  test('a missed day stays a gap row', async () => {
    const service = await aRateService('1.45', 200, { EUR: { status: 500 } })
    const { page } = await euroSpend(service.env)

    await allowOnce(pane(page))
    await expect
      .poll(() =>
        pane(page).getByRole('alert').getByText(copy.errors.codes.RATES_NOT_FETCHED).count(),
      )
      .toBe(1)

    await expect
      .poll(() => dayRates(page).allInnerTexts())
      .toEqual([`${shownDay(daysAgo(0))} · no rate`])
  })

  test('a fetch’s words close the open field so the notice shows', async () => {
    const service = await aRateService('1.45', 200, { EUR: { status: 500 } })
    const { page } = await euroSpend(service.env)
    await openField(page)
    await page.fill(RATE_FIELD, '0.9')

    await allowOnce(pane(page))
    await expect
      .poll(() =>
        pane(page).getByRole('alert').getByText(copy.errors.codes.RATES_NOT_FETCHED).count(),
      )
      .toBe(1)

    await expect.poll(() => page.locator(RATE_FIELD).count()).toBe(0)
  })

  test('Always allow turns the switch on', async () => {
    const service = await aRateService('1.45', 200, { EUR: { status: 500 } })
    const { page } = await euroSpend(service.env)

    await allowAlways(pane(page))
    await expect
      .poll(() =>
        pane(page).getByRole('alert').getByText(copy.errors.codes.RATES_NOT_FETCHED).count(),
      )
      .toBe(1)

    await expect.poll(() => toastIn(page).innerText()).toContain(copy.reports.fetch.allowed)

    const rates = await ratesSwitchIn(page)

    await expect.poll(() => rates.isChecked()).toBe(true)
  })

  test('Always allow leaves the button in place of the fold', async () => {
    const service = await aRateService('1.45', 200, { EUR: { status: 500 } })
    const { page } = await euroSpend(service.env)

    await allowAlways(pane(page))
    await expect
      .poll(() =>
        pane(page).getByRole('alert').getByText(copy.errors.codes.RATES_NOT_FETCHED).count(),
      )
      .toBe(1)

    await expect.poll(() => fetchButton(pane(page)).count()).toBe(1)
    await expect.poll(() => fetchThatAsks(pane(page)).count()).toBe(0)
  })

  test('with the switch on, the button fetches', async () => {
    const service = await aRateService('1.45')
    const { page } = await euroSpend(service.env)

    const rates = await ratesSwitchIn(page)
    await rates.click()
    await expect.poll(() => rates.isChecked()).toBe(true)
    await goTo(page, 'Accounts')
    await chooseCurrencies(page)
    await fetchButton(pane(page)).click()

    await expect
      .poll(() => dayRates(page).allInnerTexts())
      .toEqual([`${shownDay(daysAgo(0))} · 1 CAD = 0.6897 EUR · fetched`])
  })

  test('the pane never takes the last published rate without asking', async () => {
    const service = await aRateService('1.45', 200, { EUR: { end: daysAgo(10) } })
    const { page } = await euroSpend(service.env)

    await allowOnce(pane(page))

    await expect
      .poll(() =>
        pane(page)
          .getByRole('alert')
          .getByText(copy.reports.fetch.older('EUR', shownDay(daysAgo(10)), '1.45'))
          .count(),
      )
      .toBe(1)
    await expect
      .poll(() => dayRates(page).allInnerTexts())
      .toEqual([`${shownDay(daysAgo(0))} · no rate`])
  })
})

describe('money I didn’t buy, in its currency’s pane', () => {
  test('a start with no cost reads what it was worth that day', async () => {
    const { page } = await worthStart(daysAgo(0))

    await expect
      .poll(() => currencyRows(page).allInnerTexts())
      .toEqual([`${shownDay(daysAgo(0))} · Start · 100.00 EUR worth 145.00 CAD`])
  })

  test('the title and the line take its worth into the rate', async () => {
    const { page } = await worthStart(daysAgo(0))

    await expect.poll(() => currencyTitle(page).innerText()).toBe('EUR · 1 CAD = 0.6897 EUR')
    await expect
      .poll(() => listedCurrencies(page).allInnerTexts())
      .toEqual(['EUR · 100.00 across 1 account · 1 CAD = 0.6897 EUR'])
  })

  test('worth at its own day’s rate is drawn plain everywhere', async () => {
    const { page } = await worthStart(daysAgo(0))

    await expect.poll(() => currencyRows(page).count()).toBe(1)
    await expect.poll(() => currencyRows(page).locator('[data-look]').count()).toBe(0)
    await expect.poll(() => currencyTitle(page).locator('[data-look]').count()).toBe(0)
    await expect.poll(() => listedCurrencies(page).locator('[data-look]').count()).toBe(0)
  })

  test('worth at another day’s rate names that day', async () => {
    const { page } = await worthStart(daysAgo(1))

    await expect
      .poll(() => currencyRows(page).allInnerTexts())
      .toEqual([
        `${shownDay(daysAgo(0))} · Start · 100.00 EUR worth 145.00 CAD · rate of ${shownDay(daysAgo(1))}`,
      ])
  })

  test('the borrowed day is drawn wavy, and only it', async () => {
    const { page } = await worthStart(daysAgo(1))

    await expect
      .poll(() => currencyRows(page).locator('[data-look="guessed"]').allInnerTexts())
      .toEqual([`rate of ${shownDay(daysAgo(1))}`])
  })

  test('borrowed worth draws the rate wavy in the title and the line', async () => {
    const { page } = await worthStart(daysAgo(1))

    await expect
      .poll(() => currencyTitle(page).locator('[data-look="guessed"]').allInnerTexts())
      .toEqual(['1 CAD = 0.6897 EUR'])
    await expect
      .poll(() => listedCurrencies(page).locator('[data-look="guessed"]').allInnerTexts())
      .toEqual(['1 CAD = 0.6897 EUR'])
  })

  test('Enter on a borrowed row, then on Show in the Ledger, shows its transaction there', async () => {
    const { page } = await worthStart(daysAgo(1))
    await expect.poll(() => currencyRows(page).count()).toBe(1)
    const id = await currencyRows(page).first().getAttribute('data-id')

    await peekByKeys(page)
    await page.keyboard.press('Enter')

    await expect.poll(() => selectedRow(page).getAttribute('data-id')).toBe(id)
    await expect.poll(() => focusedLabel(page)).toBe('Ledger')
  })

  test('euros owed past what I didn’t buy read cost unknown', async () => {
    const { page } = await owedPastWorth()

    await expect
      .poll(() => listedCurrencies(page).allInnerTexts())
      .toEqual(['EUR · 50.00 owed across 2 accounts · cost unknown'])
  })

  test('euros owed past what I didn’t buy are drawn plain', async () => {
    const { page } = await owedPastWorth()
    await expect.poll(() => listedCurrencies(page).count()).toBe(1)

    await expect.poll(() => listedCurrencies(page).locator('[data-look]').count()).toBe(0)
  })
})

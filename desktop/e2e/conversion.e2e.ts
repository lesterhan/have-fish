// A yen spend a card kept to CAD paid, in the built app: the line asks what the card was charged,
// the row reads the yen, the card says the dollars and the rate, and the card owes the dollars,
// and Reports counts them.

import { randomUUID } from 'node:crypto'
import { calendarDateAt } from '@have-fish/core/calendar-date'
import type { Locator, Page } from 'playwright-core'
import { describe, expect, test } from 'vitest'
import { copy } from '../copy'
import { anAccount, aRate, MANUAL } from '../main/ledger/fixtures'
import {
  AMOUNT,
  type Answers,
  accountLines,
  addAccount,
  aHome,
  allowAlways,
  allowButton,
  allowOnce,
  aRateService,
  askIn,
  BEHIND,
  boxOf,
  CONVERTED,
  chip,
  chooseHome,
  convertedLine,
  daysAgo,
  descriptionOf,
  fetchButton,
  fetchThatAsks,
  focusedAsks,
  focusedDescription,
  focusedId,
  focusedIn,
  focusedLabel,
  focusedName,
  focusedText,
  fromWallet,
  goTo,
  headingsOver,
  launch,
  nevermindButton,
  openChip,
  openComposer,
  openSelected,
  PANE,
  pickPath,
  REPORT_TREE,
  type Running,
  ratesSwitchIn,
  reportSums,
  reportTree,
  rows,
  shownDay,
  spendCells,
  treeRow,
  twoFrames,
  WRITE,
  writeInto,
} from './app'

const CHARGED = `${WRITE} input[name=charged]`
/** The charged chip's field, open in the card. */
const CHARGED_FIELD = `${PANE} input[name=charged]`
/** Long enough for a saved chip's flash to end: its tick sits in the line until then. */
const PAST_FLASH = { timeout: 5_000 }

const ZONE = Intl.DateTimeFormat().resolvedOptions().timeZone
const today = () => calendarDateAt(Date.now(), ZONE)

/** A fresh app with visa, a card kept to CAD. */
async function withVisa(): Promise<Page> {
  const { page } = await launch(aHome())
  await addAccount(page, 'visa', 'card', 'CAD')
  return page
}

/** The line open, From visa, and `amount` typed in the amount, where the cursor stays. */
async function fromVisa(page: Page, amount: string) {
  await openComposer(page)
  await pickPath(page, `${WRITE} input[name=from]`, 'visa')
  await page.locator(AMOUNT).focus()
  await page.keyboard.type(amount)
}

/** ¥4,000 for dinner from visa, charged 36.20: typed, Tab by Tab, saved, and the line closed. */
async function writeDinner(page: Page) {
  await fromVisa(page, '4000 jpy')
  await page.keyboard.press('Tab')
  await page.keyboard.type('36.20')
  await page.keyboard.press('Tab')
  await page.keyboard.type('Dinner')
  await page.keyboard.press('Enter')
  await page.keyboard.press('Escape')
  await page.waitForSelector(WRITE, { state: 'detached' })
}

/** A fresh app with the dinner written, its row shown. */
async function aDinner(): Promise<Page> {
  const page = await withVisa()
  await writeDinner(page)
  await expect.poll(() => rows(page)).toHaveLength(1)
  return page
}

/** 8,400 JPY from visa, its charge left to wait for the statement. */
async function aWaitingLunch(): Promise<Page> {
  const page = await withVisa()
  await fromVisa(page, '8400 jpy')
  await page.keyboard.press('Tab')
  await page.keyboard.press('Tab')
  await page.keyboard.type('Lunch')
  await page.keyboard.press('Enter')
  await page.keyboard.press('Escape')
  await page.waitForSelector(WRITE, { state: 'detached' })
  await expect.poll(() => rows(page)).toHaveLength(1)
  return page
}

/** The selected spend's card open, `part`'s chip opened, `typed` in its field, and Enter. */
async function change(page: Page, part: string, typed: string) {
  await openSelected(page)
  await openChip(page, part)
  await page.fill(`${PANE} input[name=${part}]`, typed)
  await page.press(`${PANE} input[name=${part}]`, 'Enter')
}

/**
 * ¥1,500 from a cash wallet kept to JPY, no rate anywhere: unsorted, and worth nothing in CAD.
 * `on` is its day, today when left out; a second spend from the wallet passes `addWallet` false.
 */
async function yenFromCash(page: Page, on = '', addWallet = true) {
  await fromWallet(page, 'suica', 'JPY', '1500', on, addWallet)
}

/** The popover of the guessed rates behind a figure. */
const guesses = (page: Page) => page.getByRole('dialog', { name: copy.reports.guesses.label })

/** The popover of the sure rates a converted figure used. */
const used = (page: Page) => page.getByRole('dialog', { name: copy.reports.used.label })

/** The Unsorted row's `cell` converted figure clicked, and the popover it opens. */
async function openUsed(page: Page, cell: string): Promise<Locator> {
  await treeRow(page, 'Unsorted').locator(`[data-cell=${cell}] [data-converted]`).click()
  return used(page)
}

/** The tree's Unsorted row, its only one here, selected with ↓. */
async function selectUnsorted(page: Page) {
  await page.keyboard.press('ArrowDown')
  await expect.poll(() => treeRow(page, 'Unsorted').getAttribute('aria-selected')).toBe('true')
}

/** The Unsorted row's `cell` figure clicked, and the popover it opens. */
async function openFigure(page: Page, cell: string): Promise<Locator> {
  await treeRow(page, 'Unsorted').locator(`[data-cell=${cell}] [data-guessed]`).click()
  return guesses(page)
}

/** The popover's rate fields of `currency`, or every one when left out. */
const rateField = (popover: Locator, currency?: string): Locator =>
  currency === undefined
    ? popover.getByRole('textbox')
    : popover.getByRole('textbox', { name: asking(currency) })

/** The button that writes every borrowed line at the figures the popover showed. */
const nearestButton = (popover: Locator) =>
  popover.getByRole('button', { name: copy.reports.guesses.nearest })

/** A rate typed and Enter, in the field shown or `currency`'s on `on`, its page opened if none. */
async function writeRate(popover: Locator, rate: string, currency?: string, on?: string) {
  if ((await popover.getByRole('textbox').count()) === 0) await openCard(popover, currency, on)
  const field =
    currency !== undefined && on !== undefined
      ? dayField(popover, currency, on)
      : rateField(popover, currency)
  await field.fill(rate)
  await field.press('Enter')
}

/** The popover's fields' labels, in order, the hidden ones too. */
const labelsOf = (popover: Locator) => popover.locator('label').allInnerTexts()

/** The note under a line's field that says it was saved: one, or none. */
const savedUnder = (popover: Locator, currency?: string): Locator => {
  const lines = popover.getByRole('listitem')
  if (currency === undefined) return lines.getByText(copy.reports.guesses.saved)
  // The field is found from the page: a filter's `has` is re-rooted inside each line.
  const field = popover.page().getByRole('textbox', { name: asking(currency) })
  return lines.filter({ has: field }).getByText(copy.reports.guesses.saved)
}

/** A line's field by its currency and day: a missing currency has one a day. */
const dayField = (popover: Locator, currency: string, on: string) =>
  popover.getByRole('textbox', {
    name: copy.reports.guesses.rate(currency, 'CAD', shownDay(on)),
    exact: true,
  })

/** A rate written as writeRate does, then, once saved, the popover closed with Escape. */
async function writeAndClose(
  popover: Locator,
  rate: string,
  currency?: string,
  on?: string,
): Promise<void> {
  await writeRate(popover, rate, currency, on)
  await expect.poll(() => savedUnder(popover, currency).count()).toBe(1)
  await popover.page().keyboard.press('Escape')
  await expect.poll(() => popover.count()).toBe(0)
}

/** A line's label for `currency`, in whichever home and on whichever day. */
const asking = (currency: string) => {
  const quoted = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const parts = copy.reports.guesses.rate(currency, '\0', '\0').split('\0')
  return new RegExp(`^${parts.map(quoted).join('.+')}$`)
}

/** A borrowed line, as its label and the hint its field holds: its day, and where its rate came from. */
const borrowedLine = (on: string, rate: string, from: string) => ({
  label: copy.reports.guesses.rate('JPY', 'CAD', shownDay(on)),
  hint: copy.reports.guesses.borrowed(rate, shownDay(from)),
})

/** The popover's fields, each as its label and the hint it holds until a rate is typed. */
const fieldsOf = (popover: Locator) =>
  rateField(popover).evaluateAll((all) =>
    all.map((one) => ({
      label: (one as HTMLInputElement).labels?.[0]?.innerText ?? '',
      hint: (one as HTMLInputElement).placeholder,
    })),
  )

/** Each of `found`'s texts, its white space read as one space. */
const textsOf = (found: Locator) =>
  found.evaluateAll((all) => all.map((one) => (one.textContent ?? '').replace(/\s+/g, ' ').trim()))

/** The tooltip reading `words`, as the pointer rests on the figure that says them. */
const tooltip = (page: Page, words: string) => page.getByText(words, { exact: true })

/** The tooltip reading `words` shown. */
async function expectSaid(page: Page, words: string) {
  await expect.poll(() => tooltip(page, words).isVisible()).toBe(true)
}

/** No tooltip reading `words` anywhere. */
async function expectUnsaid(page: Page, words: string) {
  await expect.poll(() => tooltip(page, words).count()).toBe(0)
}

/** The popover's cards, each as its key, its mark and its rate, null when it shows none. */
const cardsIn = (popover: Locator) =>
  popover.locator('[data-card]').evaluateAll((all) =>
    all.map((one) => ({
      key: (one as HTMLElement).dataset.card,
      mark: (one as HTMLElement).dataset.mark,
      rate: one.querySelector('[data-rate]')?.textContent ?? null,
    })),
  )

/** A card's button: of `currency` on `on`, its currency's only card, or the popover's only one. */
const cardButton = (currency?: string, on?: string) =>
  on !== undefined && currency !== undefined
    ? `[data-card="${on}-${currency}"] button`
    : currency !== undefined
      ? `[data-card$="-${currency}"] button`
      : '[data-card] button'

/** A card's button clicked, by its currency and day, and its page's one field shown. */
async function openCard(popover: Locator, currency?: string, on?: string): Promise<void> {
  await popover.locator(cardButton(currency, on)).click()
  await expect.poll(() => popover.getByRole('textbox').count()).toBe(1)
}

/** A sure card's button clicked, by its currency and day, and its page's source shown. */
async function openSure(popover: Locator, currency?: string, on?: string): Promise<void> {
  await popover.locator(cardButton(currency, on)).click()
  await expect.poll(() => popover.locator('[data-from]').count()).toBe(1)
}

/** Back from a card's page to the cards. */
const allRates = (popover: Locator) =>
  popover.getByRole('button', { name: copy.reports.cards.back }).click()

/** The foot's buttons: Fetch's, Use nearest, Done or Close, never a card. */
const footButtons = (popover: Locator) => popover.locator('[data-foot]').getByRole('button')

/** How `figure` is underlined: its line, its style and its colour, as painted. */
const underlineOf = (figure: Locator) =>
  figure.evaluate((element) => {
    const painted = getComputedStyle(element)
    return {
      line: painted.textDecorationLine,
      style: painted.textDecorationStyle,
      colour: painted.textDecorationColor,
    }
  })

/** The colour `token` paints, as getComputedStyle writes it. */
async function paintOf(page: Page, token: string): Promise<string> {
  return page.evaluate((name) => {
    const span = document.createElement('span')
    span.style.color = `var(${name})`
    document.body.append(span)
    const painted = getComputedStyle(span).color
    span.remove()
    return painted
  }, token)
}

/** `figure` underlined wavy, in the error's colour. */
async function expectWavy(page: Page, figure: Locator) {
  const error = await paintOf(page, '--color-error')
  await expect
    .poll(() => underlineOf(figure))
    .toEqual({ line: 'underline', style: 'wavy', colour: error })
}

/** `figure` with no line under it. */
async function expectNoLine(figure: Locator) {
  await expect.poll(async () => (await underlineOf(figure)).line).toBe('none')
}

/** `figure` underlined dotted, in the muted colour: a rate converted it. */
async function expectDotted(page: Page, figure: Locator) {
  const muted = await paintOf(page, '--color-muted')
  await expect
    .poll(() => underlineOf(figure))
    .toEqual({ line: 'underline', style: 'dotted', colour: muted })
}

/** The nth row's amount cell in the list beside Reports' tree. */
const amountLine = (page: Page, n = 0) =>
  page.locator(BEHIND).getByRole('option').nth(n).locator('[data-cell=amount]')

/** The list's amount heading: the button that flips how its amounts read. */
const amountHeading = (page: Page) =>
  page
    .getByRole('button', { name: copy.reports.spends.asPaid })
    .or(page.getByRole('button', { name: copy.reports.spends.inHome('CAD') }))

/** A click on that heading: the list reads as paid, or in the home currency. */
const flip = (page: Page) => amountHeading(page).click()

/** The headings over the list beside the tree: the block that holds the Amount button. */
const listHeadings = (page: Page) =>
  page
    .locator('[data-headings]')
    .filter({ has: page.getByRole('button', { name: copy.reports.spends.asPaid }) })

/** ¥1,500 today with 0.0091 typed for its day: 13.65 CAD, a rate of mine. */
async function aTypedWeek(home = aHome()) {
  const running = await launch(home)
  const { page } = running
  await yenFromCash(page)
  await page.setViewportSize({ width: 1440, height: 900 })
  await goTo(page, 'Reports')
  const popover = await openFigure(page, 'shown')
  await writeAndClose(popover, '0.0091')
  return { ...running, home }
}

/** A yen spend today, in Reports wide enough for the week before; `env` reaches the app. */
async function aYenWeek(env: Record<string, string> = {}): Promise<Page> {
  const { page } = await launch(aHome(), env)
  await yenFromCash(page)
  await page.setViewportSize({ width: 1440, height: 900 })
  await goTo(page, 'Reports')
  return page
}

/** Yen seven days back and today, the wallet added once; `env` reaches the app. */
async function aYenWeekAndTheOneBefore(env: Record<string, string> = {}): Promise<Page> {
  const { page } = await launch(aHome(), env)
  await yenFromCash(page, daysAgo(7))
  // The line keeps the day it was last given, so today's is typed in full.
  await yenFromCash(page, today(), false)
  await page.setViewportSize({ width: 1440, height: 900 })
  await goTo(page, 'Reports')
  return page
}

/** Yen seven days back and 10 EUR from purse today, neither with a rate, in Reports at 1440. */
async function aWeekOfTwoGuesses(env: Record<string, string> = {}): Promise<Running> {
  const running = await launch(aHome(), env)
  await yenFromCash(running.page, daysAgo(7))
  await fromWallet(running.page, 'purse', 'EUR', '10', today())
  await running.page.setViewportSize({ width: 1440, height: 900 })
  await goTo(running.page, 'Reports')
  return running
}

/**
 * Yen seven days back and today, `rate` typed for the one seven back: today's borrows it.
 * `euros` are the days a 10 EUR spend from purse is written on, before Reports opens; `env`
 * reaches the app.
 */
async function aBorrowedWeek(
  rate = '0.0091',
  euros: string[] = [],
  env: Record<string, string> = {},
): Promise<Page> {
  const { page } = await launch(aHome(), env)
  await yenFromCash(page, daysAgo(7))
  await yenFromCash(page, today(), false)
  for (const [at, day] of euros.entries()) {
    await fromWallet(page, 'purse', 'EUR', '10', day, at === 0)
  }
  await page.setViewportSize({ width: 1440, height: 900 })
  await goTo(page, 'Reports')
  const lastWeek = await openFigure(page, 'before')
  await writeAndClose(lastWeek, rate, 'JPY')
  return page
}

/** Yen seven and six days back and today, 0.0091 typed for seven back: the other two borrow it. */
async function aTwiceBorrowedWeek(): Promise<Page> {
  const { page } = await launch(aHome())
  await yenFromCash(page, daysAgo(7))
  await yenFromCash(page, daysAgo(6), false)
  await yenFromCash(page, today(), false)
  await page.setViewportSize({ width: 1440, height: 900 })
  await goTo(page, 'Reports')
  const lastWeek = await openFigure(page, 'before')
  await writeAndClose(lastWeek, '0.0091', 'JPY', daysAgo(7))
  return page
}

describe('a yen spend my CAD card paid', () => {
  test('4000 jpy from visa: the line asks what it was charged, in CAD, and Tab goes there', async () => {
    const page = await withVisa()

    await fromVisa(page, '4000 jpy')

    await expect.poll(() => page.locator(CHARGED).isVisible()).toBe(true)
    await expect
      .poll(() => page.locator(CHARGED).evaluate((input) => input.nextSibling?.textContent))
      .toBe('CAD')
    await page.keyboard.press('Tab')
    await expect.poll(() => focusedName(page)).toBe('charged')
  })

  test('4000 with no code from visa: no charge is asked, and Tab goes to the description', async () => {
    const page = await withVisa()

    await fromVisa(page, '4000')
    await page.keyboard.press('Tab')

    await expect.poll(() => focusedName(page)).toBe('description')
    expect(await page.locator(CHARGED).count()).toBe(0)
  })

  test('saved with its charge, the row reads 4,000 JPY', async () => {
    const page = await withVisa()

    await writeDinner(page)

    await expect.poll(() => rows(page)).toEqual([`${shownDay(today())} | Dinner | 4,000 JPY`])
  })

  test('its card says the dollars it was charged, and the rate', async () => {
    const page = await aDinner()

    await openSelected(page)

    await expect
      .poll(() => convertedLine(page))
      .toBe('with 36.20 CAD converted at 1 CAD = 110.5 JPY')
  })

  test('visa owes the 36.20 it was charged', async () => {
    const page = await aDinner()

    await goTo(page, 'Accounts')

    await expect.poll(() => accountLines(page)).toEqual(['visa | owed 36.20 CAD'])
  })

  test('a charge typed, then the code taken off the amount: the part goes, and it is not sent', async () => {
    const page = await withVisa()
    await fromVisa(page, '4000 jpy')
    await page.keyboard.press('Tab')
    await page.keyboard.type('36.20')
    await page.keyboard.press('Tab')
    await page.keyboard.type('Dinner')

    await page.fill(AMOUNT, '4000')
    await expect.poll(() => page.locator(CHARGED).count()).toBe(0)
    await page.press(AMOUNT, 'Enter')
    await page.keyboard.press('Escape')

    await expect.poll(() => rows(page)).toEqual([`${shownDay(today())} | Dinner | 4,000.00`])
    await openSelected(page)
    await expect.poll(() => page.locator(chip('amount')).innerText()).toBe('4,000.00 CAD')
    expect(await page.locator(CONVERTED).count()).toBe(0)
  })

  test('to an account of mine, no charge is asked, and the yen are refused as locked', async () => {
    const page = await withVisa()
    await addAccount(page, 'cash', 'cash')
    await fromVisa(page, '4000 jpy')
    await expect.poll(() => page.locator(CHARGED).isVisible()).toBe(true)

    await pickPath(page, `${WRITE} input[name=to]`, 'cash')
    await expect.poll(() => page.locator(CHARGED).count()).toBe(0)
    await page.press(AMOUNT, 'Enter')

    await expect
      .poll(() => page.locator(`${WRITE} [role=alert]`).innerText())
      .toBe('currency locked')
    expect(await rows(page)).toEqual([])
  })

  test('with From left empty, the line asks as for visa, the account it assumes', async () => {
    const page = await aDinner()
    await openComposer(page)
    await page.fill(`${WRITE} input[name=from]`, '')
    await page.locator(AMOUNT).focus()
    await expect.poll(() => page.inputValue(`${WRITE} input[name=from]`)).toBe('')

    await page.keyboard.type('4000 jpy')

    await expect.poll(() => page.locator(CHARGED).isVisible()).toBe(true)
    await expect
      .poll(() => page.locator(CHARGED).evaluate((input) => input.nextSibling?.textContent))
      .toBe('CAD')
  })

  test('the next line asks for its own charge: the last one saved is not carried', async () => {
    const page = await aDinner()

    await fromVisa(page, '4000 jpy')

    await expect.poll(() => page.locator(CHARGED).isVisible()).toBe(true)
    expect(await page.inputValue(CHARGED)).toBe('')
  })
})

describe('a yen spend my CAD card paid, before the bank says', () => {
  test('8400 jpy from visa: the charged part says the charge awaits the statement', async () => {
    const page = await withVisa()

    await fromVisa(page, '8400 jpy')

    await expect.poll(() => page.getAttribute(CHARGED, 'placeholder')).toBe('awaiting statement')
  })

  test('its charge left empty, Enter: the row reads 8,400 JPY', async () => {
    const page = await aWaitingLunch()

    expect(await rows(page)).toEqual([`${shownDay(today())} | Lunch | 8,400 JPY`])
  })

  test('on Accounts, visa ends with 8,400 JPY awaiting the statement, its balance as it was', async () => {
    const page = await aWaitingLunch()

    await goTo(page, 'Accounts')

    await expect
      .poll(async () => (await accountLines(page))[0] ?? '')
      .toMatch(/^visa \| (Card \| )?0\.00 CAD · −8,400 JPY awaiting statement$/)
  })

  test('its card says the charge awaits the statement, with no rate', async () => {
    const page = await aWaitingLunch()

    await openSelected(page)

    await expect.poll(() => convertedLine(page)).toBe('with awaiting statement')
    expect(await page.locator(`${PANE} [aria-label="Rate"]`).count()).toBe(0)
  })

  test('the charged chip, 76.30 and Enter: visa owes 76.30, and nothing waits', async () => {
    const page = await aWaitingLunch()

    await change(page, 'charged', '76.30')
    await expect.poll(() => page.locator(CHARGED_FIELD).count()).toBe(0)

    await goTo(page, 'Accounts')

    await expect.poll(() => accountLines(page)).toEqual(['visa | owed 76.30 CAD'])
  })

  test('after 76.30, the card reads the card’s 76.30 CAD and its rate', async () => {
    const page = await aWaitingLunch()

    await change(page, 'charged', '76.30')

    await expect
      .poll(() => convertedLine(page), PAST_FLASH)
      .toBe('with 76.30 CAD converted at 1 CAD = 110.1 JPY')
  })

  test('after 76.30, Ctrl+Z on the list: the chip says the charge awaits again', async () => {
    const page = await aWaitingLunch()
    await change(page, 'charged', '76.30')
    await expect.poll(() => page.locator(CHARGED_FIELD).count()).toBe(0)

    await page.locator('ol[aria-label=Ledger]').focus()
    await page.keyboard.press('Control+z')

    await expect.poll(() => convertedLine(page), PAST_FLASH).toBe('with awaiting statement')
  })

  test('the charged chip, abc and Enter: the waiting chip says why', async () => {
    const page = await aWaitingLunch()

    await change(page, 'charged', 'abc')

    await expect
      .poll(() => page.locator(`${PANE} [role=alert]`).innerText())
      .toBe(copy.errors.codes.CHARGED_INVALID)
  })

  test('the charged part abc and Enter: nothing is saved, and the part says not an amount', async () => {
    const page = await withVisa()

    await fromVisa(page, '8400 jpy')
    await page.keyboard.press('Tab')
    await page.keyboard.type('abc')
    await page.keyboard.press('Enter')

    await expect.poll(() => page.getAttribute(CHARGED, 'aria-invalid')).toBe('true')
    await expect
      .poll(() => page.locator(`${WRITE} [role=alert]`).innerText())
      .toBe(copy.spends.composer.refused.amount)
    expect(await rows(page)).toEqual([])
  })
})

describe('fixing the amounts of a converted spend', () => {
  test('the amount chip, 4500 jpy and Enter: the row reads 4,500 JPY', async () => {
    const page = await aDinner()

    await change(page, 'amount', '4500 jpy')

    await expect.poll(() => rows(page)).toEqual([`${shownDay(today())} | Dinner | 4,500 JPY`])
  })

  test('after 4500 jpy, the card still says the 36.20 charged, at its new rate', async () => {
    const page = await aDinner()

    await change(page, 'amount', '4500 jpy')

    await expect
      .poll(() => convertedLine(page))
      .toBe('with 36.20 CAD converted at 1 CAD = 124.3 JPY')
  })

  test('after 4500 jpy, visa still owes the 36.20', async () => {
    const page = await aDinner()
    await change(page, 'amount', '4500 jpy')
    await expect.poll(() => rows(page)).toEqual([`${shownDay(today())} | Dinner | 4,500 JPY`])

    await goTo(page, 'Accounts')

    await expect.poll(() => accountLines(page)).toEqual(['visa | owed 36.20 CAD'])
  })

  test('the charged chip opens holding 36.20', async () => {
    const page = await aDinner()
    await openSelected(page)

    await openChip(page, 'charged')

    await expect.poll(() => page.inputValue(CHARGED_FIELD)).toBe('36.20')
  })

  test('the charged chip opens with CAD after its field', async () => {
    const page = await aDinner()
    await openSelected(page)

    await openChip(page, 'charged')

    await expect
      .poll(() => page.locator(CHARGED_FIELD).evaluate((input) => input.nextSibling?.textContent))
      .toBe('CAD')
  })

  test('the charged chip, 38.10 and Enter: visa owes 38.10', async () => {
    const page = await aDinner()
    await change(page, 'charged', '38.10')
    await expect.poll(() => page.locator(CHARGED_FIELD).count()).toBe(0)

    await goTo(page, 'Accounts')

    await expect.poll(() => accountLines(page)).toEqual(['visa | owed 38.10 CAD'])
  })

  test('after 38.10, the row still reads 4,000 JPY', async () => {
    const page = await aDinner()

    await change(page, 'charged', '38.10')

    await expect.poll(() => convertedLine(page)).toContain('38.10 CAD')
    expect(await rows(page)).toEqual([`${shownDay(today())} | Dinner | 4,000 JPY`])
  })

  test('the amount chip, 40 and Enter: the card has no converted line', async () => {
    const page = await aDinner()
    await openSelected(page)
    expect(await page.locator(CONVERTED).count()).toBe(1)

    await openChip(page, 'amount')
    await page.fill(`${PANE} input[name=amount]`, '40')
    await page.press(`${PANE} input[name=amount]`, 'Enter')

    await expect.poll(() => page.locator(CONVERTED).count()).toBe(0)
  })

  test('after 40, visa owes 40.00', async () => {
    const page = await aDinner()
    await change(page, 'amount', '40')
    await expect.poll(() => page.locator(CONVERTED).count()).toBe(0)

    await goTo(page, 'Accounts')

    await expect.poll(() => accountLines(page)).toEqual(['visa | owed 40.00 CAD'])
  })

  test('the amount chip, 30 eur and Enter: converted from the same 36.20, at a euro rate', async () => {
    const page = await aDinner()

    await change(page, 'amount', '30 eur')

    await expect
      .poll(() => convertedLine(page))
      .toBe('with 36.20 CAD converted at 1 CAD = 0.8287 EUR')
  })

  test('after 40, Ctrl+Z on the list: the card converts the 36.20 again', async () => {
    const page = await aDinner()
    await change(page, 'amount', '40')
    await expect.poll(() => page.locator(CONVERTED).count()).toBe(0)

    await page.locator('ol[aria-label=Ledger]').focus()
    await page.keyboard.press('Control+z')

    await expect
      .poll(() => convertedLine(page))
      .toBe('with 36.20 CAD converted at 1 CAD = 110.5 JPY')
  })

  test('the charged chip, abc and Enter: the chip says why', async () => {
    const page = await aDinner()

    await change(page, 'charged', 'abc')

    await expect
      .poll(() => page.locator(`${PANE} [role=alert]`).innerText())
      .toBe(copy.errors.codes.CHARGED_INVALID)
  })

  test('the charged chip cleared, and Enter: the chip says why', async () => {
    const page = await aDinner()

    await change(page, 'charged', '')

    await expect
      .poll(() => page.locator(`${PANE} [role=alert]`).innerText())
      .toBe(copy.errors.codes.CHARGED_INVALID)
  })

  test('its card’s Rate chip is locked', async () => {
    const page = await aDinner()

    await openSelected(page)

    await expect.poll(() => page.locator(`${PANE} [aria-label="Rate"]`).isDisabled()).toBe(true)
  })
})

describe('a converted spend in Reports', () => {
  /** The dinner in Reports, wide enough for Last week, with ¥1,500 from cash on `yenOn` if set. */
  async function aDinnerInReports(yenOn?: string): Promise<Page> {
    const page = await aDinner()
    if (yenOn !== undefined) await yenFromCash(page, yenOn)
    await page.setViewportSize({ width: 1440, height: 900 })
    await goTo(page, 'Reports')
    return page
  }

  /** `cell`'s line of what it couldn't count: on its own line, smaller than the cell, muted. */
  async function expectQuietLine(page: Page, cell: Locator) {
    const line = cell.locator('[data-uncounted]')
    await expect.poll(() => line.count()).toBe(1)

    const painted = await line.evaluate((element) => {
      const style = getComputedStyle(element)
      return {
        display: style.display,
        size: Number.parseFloat(style.fontSize),
        colour: style.color,
      }
    })
    const cellSize = await cell.evaluate((element) =>
      Number.parseFloat(getComputedStyle(element).fontSize),
    )
    expect(painted.display).toBe('block')
    expect(painted.size).toBeLessThan(cellSize)
    expect(painted.colour).toBe(await paintOf(page, '--color-muted'))
  }

  test('the dinner: Unsorted counts the 36.20 it cost', async () => {
    const page = await aDinnerInReports()

    await expect.poll(() => reportTree(page)).toEqual(['Unsorted | 36.20 | – | 36.20 more'])
  })

  test('beside 1500 yen in cash, no rate: the Unsorted 36.20 is underlined, and so is the total’s', async () => {
    const page = await aDinner()
    await yenFromCash(page)

    await goTo(page, 'Reports')

    const unsorted = treeRow(page, 'Unsorted')
    await expect
      .poll(() => textsOf(unsorted.locator('[data-cell=shown]')))
      .toEqual(['36.20 + 1,500 JPY'])
    await expect.poll(() => unsorted.locator('[data-cell=shown] [data-guessed]').count()).toBe(1)
    const foot = page.locator("p:has-text('All spending')")
    await expect
      .poll(() => textsOf(foot.locator('[data-guessed]')))
      .toEqual(['36.20 + 1,500 JPY', '36.20 more + 1,500 JPY'])
  })

  test('a guessed figure’s line is wavy, in the error’s colour', async () => {
    const page = await aYenWeek()

    await expectWavy(page, treeRow(page, 'Unsorted').locator('[data-cell=shown] [data-look]'))
  })

  test('the total’s guessed figure is wavy too', async () => {
    const page = await aYenWeek()

    const foot = page.locator("p:has-text('All spending')")
    await expectWavy(page, foot.locator('[data-look]').first())
  })

  test('a guess last week: the change is wavy', async () => {
    const page = await aDinnerInReports(daysAgo(7))

    await expectWavy(page, treeRow(page, 'Unsorted').locator('[data-cell=change] [data-look]'))
  })

  test('a guess last week: This week has no line', async () => {
    const page = await aDinnerInReports(daysAgo(7))

    await expectNoLine(treeRow(page, 'Unsorted').locator('[data-cell=shown] [data-look]'))
  })

  test('the dinner alone: its figure has no line', async () => {
    const page = await aDinnerInReports()

    await expectNoLine(treeRow(page, 'Unsorted').locator('[data-cell=shown] [data-look]'))
  })

  test('a guess last week: its Last week cell and the change are underlined, its This week is not', async () => {
    const page = await aDinnerInReports(daysAgo(7))

    const unsorted = treeRow(page, 'Unsorted')
    await expect.poll(() => unsorted.locator('[data-cell=before] [data-guessed]').count()).toBe(1)
    await expect.poll(() => unsorted.locator('[data-cell=shown] [data-guessed]').count()).toBe(0)
    await expect.poll(() => unsorted.locator('[data-cell=change] [data-guessed]').count()).toBe(1)
    const foot = page.locator("p:has-text('All spending')")
    await expect
      .poll(() => textsOf(foot.locator('[data-guessed]')))
      .toEqual(['1,500 JPY', '36.20 more − 1,500 JPY'])
  })

  test('a guess this week with nothing last week: the change reads + 1,500 JPY, and is underlined too', async () => {
    const { page } = await launch(aHome())
    await yenFromCash(page)
    // Wide enough for the week before's column.
    await page.setViewportSize({ width: 1440, height: 900 })

    await goTo(page, 'Reports')

    const foot = page.locator("p:has-text('All spending')")
    await expect
      .poll(() => textsOf(foot.locator('[data-guessed]')))
      .toEqual(['1,500 JPY', '+ 1,500 JPY'])
  })

  test('the dinner alone: no cell of the tree is underlined', async () => {
    const page = await aDinnerInReports()

    await expect.poll(() => reportTree(page)).toEqual(['Unsorted | 36.20 | – | 36.20 more'])
    await expect.poll(() => page.locator('[data-guessed]').count()).toBe(0)
  })

  test('the dinner and the yen from cash: no line reads “Not in these totals”', async () => {
    const page = await aDinnerInReports(today())

    await expect
      .poll(() => reportTree(page))
      .toEqual(['Unsorted | 36.20 + 1,500 JPY | – | 36.20 more + 1,500 JPY'])
    await expect.poll(() => page.getByText('Not in these totals').count()).toBe(0)
  })

  test('only the yen: its figure reads 1,500 JPY, with no 0.00', async () => {
    const page = await aYenWeek()

    const unsorted = treeRow(page, 'Unsorted')
    await expect.poll(() => textsOf(unsorted.locator('[data-cell=shown]'))).toEqual(['1,500 JPY'])
    await expect.poll(() => unsorted.locator('[data-cell=shown] [data-uncounted]').count()).toBe(1)
  })

  test('a thousand yen last week and 1,500 this week: the change nets to + 500 JPY', async () => {
    const { page } = await launch(aHome())
    await fromWallet(page, 'suica', 'JPY', '1000', daysAgo(7))
    await yenFromCash(page, today(), false)
    await page.setViewportSize({ width: 1440, height: 900 })

    await goTo(page, 'Reports')

    await expect
      .poll(() => reportTree(page))
      .toEqual(['Unsorted | 1,500 JPY | 1,000 JPY | + 500 JPY'])
  })

  test('a rate typed for the yen: the figure reads 49.85, with nothing under it', async () => {
    const page = await aDinnerInReports(today())
    const popover = await openFigure(page, 'change')

    await writeRate(popover, '0.0091')

    await expect
      .poll(() => treeRow(page, 'Unsorted').locator('[data-cell=shown] [data-guessed]').count())
      .toBe(0)
    await expect.poll(() => reportTree(page)).toEqual(['Unsorted | 49.85 | – | 49.85 more'])
    await expect.poll(() => page.locator('[data-uncounted]').count()).toBe(0)
  })

  test('the header’s line says the yen it couldn’t count', async () => {
    const page = await aDinnerInReports(today())

    await expect
      .poll(() => reportSums(page))
      .toBe('Spent 36.20 + 1,500 JPY, against 0.00 last week')
  })

  test('the header’s line says the yen last week couldn’t count', async () => {
    const page = await aDinnerInReports(daysAgo(7))

    await expect.poll(() => reportSums(page)).toBe('Spent 36.20, against 1,500 JPY last week')
  })

  test('a guess last week: the row’s Last week reads 1,500 JPY', async () => {
    const page = await aDinnerInReports(daysAgo(7))

    await expect
      .poll(() => textsOf(treeRow(page, 'Unsorted').locator('[data-cell=before]')))
      .toEqual(['1,500 JPY'])
  })

  test('what a figure couldn’t count sits on its own line, small and muted', async () => {
    const page = await aDinnerInReports(today())

    const cell = treeRow(page, 'Unsorted').locator('[data-cell=shown]')
    await expectQuietLine(page, cell)
  })

  test('the change’s uncounted line sits under it, small and muted, as the weeks’ do', async () => {
    const page = await aDinnerInReports(today())

    await expectQuietLine(page, treeRow(page, 'Unsorted').locator('[data-cell=change]'))
  })

  test('the Unsorted row picked: the list beside reads Dinner at 4,000 JPY', async () => {
    const page = await aDinner()
    await goTo(page, 'Reports')

    await treeRow(page, 'Unsorted').click()

    await expect
      .poll(() =>
        spendCells(page.locator(`${BEHIND} li`)).then((all) =>
          all.map(([, description, amount]) => [description, amount]),
        ),
      )
      .toEqual([['Dinner', '4,000 JPY']])
  })
})

describe('a figure’s tooltip in Reports', () => {
  test('a wavy figure says the rates are missing when the pointer rests on it', async () => {
    const page = await aYenWeek()

    await treeRow(page, 'Unsorted').locator('[data-cell=shown] [data-guessed]').hover()

    await expectSaid(page, copy.reports.tree.look.guessed)
  })

  test('a figure that only borrows says the rates are missing too', async () => {
    const page = await aBorrowedWeek()

    await treeRow(page, 'Unsorted').locator('[data-cell=shown] [data-guessed]').hover()

    await expectSaid(page, copy.reports.tree.look.guessed)
  })

  test('a dotted figure says to see its rates', async () => {
    const { page } = await aTypedWeek()

    await treeRow(page, 'Unsorted').locator('[data-cell=shown] [data-converted]').hover()

    await expectSaid(page, copy.reports.tree.look.converted)
    await expectUnsaid(page, copy.reports.tree.look.guessed)
  })

  test('a plain figure says nothing', async () => {
    const page = await aDinner()
    await goTo(page, 'Reports')

    const figure = treeRow(page, 'Unsorted').locator('[data-cell=shown] [data-look=plain]')
    await expect.poll(() => figure.count()).toBe(1)
    await figure.hover()
    await page.waitForTimeout(1_000)

    await expectUnsaid(page, copy.reports.tree.look.guessed)
    await expectUnsaid(page, copy.reports.tree.look.converted)
  })

  test('the total’s figure says what the rows’ say', async () => {
    const page = await aYenWeek()

    const figure = page
      .locator("p:has-text('All spending')")
      .getByRole('button', { name: '1,500 JPY', exact: true })
    await expect.poll(() => figure.count()).toBe(1)

    await figure.hover()

    await expectSaid(page, copy.reports.tree.look.guessed)
  })

  test('a click takes the tooltip and opens the rates', async () => {
    const page = await aYenWeek()

    const figure = treeRow(page, 'Unsorted').locator('[data-cell=shown] [data-guessed]')
    await figure.hover()
    await expectSaid(page, copy.reports.tree.look.guessed)

    // The press takes the tooltip, before the popover opens on the click.
    await page.mouse.down()
    await expectUnsaid(page, copy.reports.tree.look.guessed)
    await page.mouse.up()

    await expect.poll(() => guesses(page).isVisible()).toBe(true)
  })

  test('a tooltip showing never joins a row', async () => {
    const page = await aYenWeek()

    const figure = treeRow(page, 'Unsorted').locator('[data-cell=shown] [data-guessed]')
    await expect.poll(() => textsOf(figure)).toEqual(['1,500 JPY'])
    const before = await reportTree(page)

    await figure.hover()
    await expectSaid(page, copy.reports.tree.look.guessed)

    expect(await reportTree(page)).toEqual(before)
  })
})

describe('a spend’s line as paid or in the home currency', () => {
  test('a typed week opens with its heading reading As paid', async () => {
    const { page } = await aTypedWeek()

    await expect.poll(() => amountHeading(page).innerText()).toBe(copy.reports.spends.asPaid)
  })

  test('a screen reader hears the Amount button and no other heading', async () => {
    const { page } = await aTypedWeek()

    await expect.poll(() => listHeadings(page).ariaSnapshot()).toBe('- button "As paid"')
  })

  test('its line reads what it was paid in', async () => {
    const { page } = await aTypedWeek()

    await expect.poll(() => textsOf(amountLine(page))).toEqual(['1,500 JPY'])
  })

  test('a click on the heading reads the line in the home currency', async () => {
    const { page } = await aTypedWeek()

    await flip(page)

    await expect.poll(() => textsOf(amountLine(page))).toEqual(['13.65'])
  })

  test('and the heading names the home currency', async () => {
    const { page } = await aTypedWeek()

    await flip(page)

    await expect.poll(() => amountHeading(page).innerText()).toBe(copy.reports.spends.inHome('CAD'))
  })

  test('a second click reads it as paid again', async () => {
    const { page } = await aTypedWeek()

    await flip(page)
    await flip(page)

    await expect.poll(() => textsOf(amountLine(page))).toEqual(['1,500 JPY'])
  })

  test('C on the list flips it', async () => {
    const { page } = await aTypedWeek()
    await page.locator(BEHIND).getByRole('option').first().click()
    await page.locator(BEHIND).focus()

    await page.keyboard.press('c')

    await expect.poll(() => textsOf(amountLine(page))).toEqual(['13.65'])
  })

  test('C on the tree flips the list beside it', async () => {
    const { page } = await aTypedWeek()
    // The tree takes the cursor back once the rate is written.
    await page.keyboard.press('ArrowDown')
    await expect.poll(() => treeRow(page, 'Unsorted').getAttribute('aria-selected')).toBe('true')

    await page.keyboard.press('c')

    await expect.poll(() => textsOf(amountLine(page))).toEqual(['13.65'])
  })

  test('the palette flips it too', async () => {
    const { page, press } = await aTypedWeek()
    press('ctrl+k')
    await expect.poll(() => focusedIn(page)).toBe(`${copy.palette.label} palette`)
    await page.keyboard.type('inmyhome')

    await page.keyboard.press('Enter')

    await expect.poll(() => textsOf(amountLine(page))).toEqual(['13.65'])
  })

  test('a rate I typed is dotted', async () => {
    const { page } = await aTypedWeek()

    await flip(page)

    await expect.poll(() => textsOf(amountLine(page))).toEqual(['13.65'])
    await expectDotted(page, amountLine(page).locator('[data-look]'))
    expect(await amountLine(page).locator('button').count()).toBe(0)
  })

  test('a borrowed rate is a guess, wavy in the error’s colour', async () => {
    const page = await aBorrowedWeek()

    await flip(page)

    await expectWavy(page, amountLine(page).locator('[data-look]'))
  })

  test('a spend with no rate keeps its figure', async () => {
    const page = await aYenWeek()

    await flip(page)

    await expect.poll(() => textsOf(amountLine(page))).toEqual(['1,500 JPY'])
  })

  test('and it is a guess, wavy in the error’s colour', async () => {
    const page = await aYenWeek()

    await flip(page)

    await expectWavy(page, amountLine(page).locator('[data-look]'))
  })

  test('a spend in the home currency reads the same both ways', async () => {
    const { page } = await aTypedWeek()
    await goTo(page, 'Ledger')
    await fromWallet(page, 'wallet', 'CAD', '4.50')
    await goTo(page, 'Reports')

    await flip(page)

    // The list is newest first: the CAD spend written after the yen is the first row.
    await expect.poll(() => textsOf(amountLine(page, 0))).toEqual(['4.50'])
    await expectNoLine(amountLine(page, 0).locator('[data-look]'))
    await expect.poll(() => textsOf(amountLine(page, 1))).toEqual(['13.65'])
  })

  test('the dinner on a card reads its yen', async () => {
    const page = await aDinner()
    await goTo(page, 'Reports')

    await expect.poll(() => textsOf(amountLine(page))).toEqual(['4,000 JPY'])
  })

  test('flipped, it reads the card’s charge', async () => {
    const page = await aDinner()
    await goTo(page, 'Reports')

    await flip(page)

    await expect.poll(() => textsOf(amountLine(page))).toEqual(['36.20'])
    await expectNoLine(amountLine(page).locator('[data-look]'))
  })

  test('the week I move to reads in the home currency too, and the flip holds', async () => {
    const page = await aYenWeekAndTheOneBefore()

    await flip(page)
    await page.getByRole('button', { name: copy.reports.week.before }).click()

    await expect.poll(() => reportSums(page)).toContain('the week before')
    await expect.poll(() => textsOf(amountLine(page))).toEqual(['1,500 JPY'])
    await expectWavy(page, amountLine(page).locator('[data-look]'))

    await page.getByRole('button', { name: copy.reports.week.after }).click()

    await expect.poll(() => reportSums(page)).toContain('last week')
    await expectWavy(page, amountLine(page).locator('[data-look]'))
  })

  test('the app opened again reads it as paid', async () => {
    const first = await aTypedWeek()

    await flip(first.page)
    await expect.poll(() => textsOf(amountLine(first.page))).toEqual(['13.65'])
    await first.quit()

    const second = await launch(first.home)
    await second.page.setViewportSize({ width: 1440, height: 900 })
    await goTo(second.page, 'Reports')

    await expect.poll(() => textsOf(amountLine(second.page))).toEqual(['1,500 JPY'])
  })

  test('the Ledger’s list stays as paid, under Amount', async () => {
    const { page } = await aTypedWeek()

    await flip(page)
    await goTo(page, 'Ledger')

    await expect
      .poll(() =>
        headingsOver(page, 'ol[aria-label=Ledger]').then((all) => all.map((one) => one.name)),
      )
      .toEqual(['From', 'Amount', 'To', 'Description'])
    await expect.poll(() => rows(page).then((all) => all.join(' '))).toContain('1,500 JPY')
  })
})

describe('fixing a guessed rate in Reports', () => {
  /** `read`'s figure, opened once `write`'s took 0.0091 and `cleared` stopped guessing. */
  async function figureOnceWritten(
    page: Page,
    write: string,
    cleared: string,
    read: string,
    currency?: string,
    on?: string,
  ): Promise<Locator> {
    const popover = await openFigure(page, write)
    await writeAndClose(popover, '0.0091', currency, on)
    await expect
      .poll(() =>
        treeRow(page, 'Unsorted').locator(`[data-cell=${cleared}] [data-guessed]`).count(),
      )
      .toBe(0)
    return openFigure(page, read)
  }

  test('a guessed week figure opens its days, in a dialog named for them', async () => {
    const page = await aYenWeek()

    const popover = await openFigure(page, 'shown')

    await expect
      .poll(() => cardsIn(popover))
      .toEqual([{ key: `${today()}-JPY`, mark: 'missing', rate: null }])
  })

  test('the cursor is on the dialog', async () => {
    const page = await aYenWeek()
    await openFigure(page, 'shown')

    await expect.poll(() => focusedIn(page)).toBe(`${copy.reports.guesses.label} DIV`)
  })

  test('the change asks for each week’s yen day', async () => {
    const page = await aYenWeekAndTheOneBefore()

    const popover = await openFigure(page, 'change')

    await expect
      .poll(() => cardsIn(popover))
      .toEqual([
        { key: `${daysAgo(7)}-JPY`, mark: 'missing', rate: null },
        { key: `${today()}-JPY`, mark: 'missing', rate: null },
      ])
  })

  test('the same yen both weeks: the change reads same, and is underlined', async () => {
    const page = await aYenWeekAndTheOneBefore()

    await expect
      .poll(() => textsOf(treeRow(page, 'Unsorted').locator('[data-cell=change] [data-guessed]')))
      .toEqual([copy.reports.tree.change.same])
  })

  test('the change writes its yen rate for last week’s day', async () => {
    const page = await aYenWeekAndTheOneBefore()

    const popover = await figureOnceWritten(page, 'change', 'before', 'shown', 'JPY', daysAgo(7))
    await openCard(popover)

    await expect
      .poll(() => fieldsOf(popover))
      .toEqual([borrowedLine(today(), '0.0091', daysAgo(7))])
  })

  test('this week’s figure writes today, and last week borrows it', async () => {
    const page = await aYenWeekAndTheOneBefore()

    const popover = await figureOnceWritten(page, 'shown', 'shown', 'before')
    await openCard(popover)

    await expect
      .poll(() => fieldsOf(popover))
      .toEqual([borrowedLine(daysAgo(7), '0.0091', today())])
  })

  test('Enter writes the rate, and the figure stops being a guess', async () => {
    const page = await aYenWeek()
    const popover = await openFigure(page, 'shown')

    await writeRate(popover, '0.0091')

    await expect
      .poll(() => treeRow(page, 'Unsorted').locator('[data-cell=shown] [data-guessed]').count())
      .toBe(0)
  })

  test('a rate I typed: the figure is dotted', async () => {
    const page = await aYenWeek()
    const popover = await openFigure(page, 'shown')

    await writeRate(popover, '0.0091')

    await expect
      .poll(() => treeRow(page, 'Unsorted').locator('[data-cell=shown] [data-guessed]').count())
      .toBe(0)
    await expectDotted(page, treeRow(page, 'Unsorted').locator('[data-cell=shown] [data-look]'))
  })

  test('a rate written for last week is borrowed by this week', async () => {
    const page = await aYenWeekAndTheOneBefore()

    const popover = await figureOnceWritten(page, 'before', 'before', 'shown')
    await openCard(popover)

    await expect
      .poll(() => fieldsOf(popover))
      .toEqual([borrowedLine(today(), '0.0091', daysAgo(7))])
  })

  test('Ctrl+Z takes the rate out, and the figure is a guess again', async () => {
    const page = await aYenWeek()
    const popover = await openFigure(page, 'shown')
    await writeAndClose(popover, '0.0091')
    await expect
      .poll(() => treeRow(page, 'Unsorted').locator('[data-cell=shown] [data-guessed]').count())
      .toBe(0)

    await page.keyboard.press('Control+z')

    await expect
      .poll(() => treeRow(page, 'Unsorted').locator('[data-cell=shown] [data-guessed]').count())
      .toBe(1)
  })

  test('a rate that isn’t one is refused under its field', async () => {
    const page = await aYenWeek()
    const popover = await openFigure(page, 'shown')

    await writeRate(popover, '1.7x')

    await expect
      .poll(() => popover.getByRole('alert').innerText())
      .toBe(copy.errors.codes.RATE_INVALID)
  })

  test('a refused rate keeps the popover and what was typed', async () => {
    const page = await aYenWeek()
    const popover = await openFigure(page, 'shown')

    await writeRate(popover, '1.7x')

    await expect.poll(() => popover.count()).toBe(1)
    await expect.poll(() => rateField(popover).inputValue()).toBe('1.7x')
  })

  test('Escape after a refusal leaves the figure a guess', async () => {
    const page = await aYenWeek()
    const popover = await openFigure(page, 'shown')
    await writeRate(popover, '1.7x')

    await page.keyboard.press('Escape')

    await expect.poll(() => popover.count()).toBe(0)
    await expect
      .poll(() => treeRow(page, 'Unsorted').locator('[data-cell=shown] [data-guessed]').count())
      .toBe(1)
  })

  test('Escape closes it with nothing written', async () => {
    const page = await aYenWeek()
    const popover = await openFigure(page, 'shown')
    await openCard(popover)
    await rateField(popover).fill('0.0091')

    await page.keyboard.press('Escape')

    await expect.poll(() => popover.count()).toBe(0)
    await expect
      .poll(() => treeRow(page, 'Unsorted').locator('[data-cell=shown] [data-guessed]').count())
      .toBe(1)
  })

  test('a click away closes it', async () => {
    const page = await aYenWeek()
    const popover = await openFigure(page, 'shown')

    await page.getByText(copy.reports.tree.total, { exact: true }).click()

    await expect.poll(() => popover.count()).toBe(0)
  })

  test('a click on nothing gives the tree the cursor', async () => {
    const page = await aYenWeek()
    await openFigure(page, 'shown')

    await page.getByText(copy.reports.tree.total, { exact: true }).click()

    await expect.poll(() => focusedLabel(page)).toBe(copy.reports.tree.label)
  })

  test('a click on another control keeps the cursor there', async () => {
    const page = await aYenWeek()
    const popover = await openFigure(page, 'shown')

    await page.getByRole('button', { name: copy.reports.week.before }).click()

    await expect.poll(() => popover.count()).toBe(0)
    await expect.poll(() => focusedLabel(page)).toBe(copy.reports.week.before)
  })

  test('the total’s figure lists every guessed day', async () => {
    const page = await aYenWeek()

    const foot = page.locator("p:has-text('All spending')")
    await foot.locator('[data-guessed]').first().click()

    const popover = guesses(page)
    await expect
      .poll(() => cardsIn(popover))
      .toEqual([{ key: `${today()}-JPY`, mark: 'missing', rate: null }])
  })

  test('a click on a guessed figure leaves the row unpicked', async () => {
    const page = await aYenWeek()
    const row = treeRow(page, 'Unsorted')
    await expect.poll(() => row.getAttribute('aria-selected')).toBe('false')

    await row.locator('[data-cell=shown] [data-guessed]').click()

    await expect.poll(() => row.getAttribute('aria-selected')).toBe('false')
  })

  test('a rate typed and Enter: the popover stays open', async () => {
    const page = await aYenWeek()
    const popover = await openFigure(page, 'shown')

    await writeRate(popover, '0.0091')

    await expect
      .poll(() => treeRow(page, 'Unsorted').locator('[data-cell=shown] [data-guessed]').count())
      .toBe(0)
    await expect.poll(() => popover.count()).toBe(1)
  })

  test('a rate typed and Enter: Saved ✓ under it, and the field holds it', async () => {
    const page = await aYenWeek()
    const popover = await openFigure(page, 'shown')

    await writeRate(popover, '0.0091')

    await expect.poll(() => savedUnder(popover).count()).toBe(1)
    await expect.poll(() => rateField(popover).inputValue()).toBe('0.0091')
  })

  test('a rate left twice is written once, so one undo takes it', async () => {
    const page = await aYenWeek()
    const popover = await openFigure(page, 'shown')
    await writeRate(popover, '0.0091')
    await expect.poll(() => savedUnder(popover).count()).toBe(1)

    await page.getByText(copy.reports.tree.total, { exact: true }).click()
    await expect.poll(() => popover.count()).toBe(0)
    await expect
      .poll(() => treeRow(page, 'Unsorted').locator('[data-cell=shown] [data-guessed]').count())
      .toBe(0)

    await page.keyboard.press('Control+z')

    await expect
      .poll(() => treeRow(page, 'Unsorted').locator('[data-cell=shown] [data-guessed]').count())
      .toBe(1)
  })

  test('a rate left by a click away is written once', async () => {
    const page = await aYenWeek()
    const popover = await openFigure(page, 'shown')
    await openCard(popover)
    await rateField(popover).fill('0.0091')

    await page.getByText(copy.reports.tree.total, { exact: true }).click()
    await expect.poll(() => popover.count()).toBe(0)
    await expect
      .poll(() => treeRow(page, 'Unsorted').locator('[data-cell=shown] [data-guessed]').count())
      .toBe(0)

    await page.keyboard.press('Control+z')

    await expect
      .poll(() => treeRow(page, 'Unsorted').locator('[data-cell=shown] [data-guessed]').count())
      .toBe(1)
  })

  test('Tab saves the rate and Saved ✓ shows under it', async () => {
    const { page } = await aWeekOfTwoGuesses()
    const popover = await openFigure(page, 'change')
    await openCard(popover, 'JPY')
    const jpy = rateField(popover, 'JPY')

    await jpy.fill('0.0091')
    await jpy.press('Tab')

    await expect.poll(() => savedUnder(popover, 'JPY').count()).toBe(1)
    await expect.poll(() => focusedId(page)).toBe(`guess-${daysAgo(7)}-JPY`)
    await allRates(popover)
    await openCard(popover, 'EUR')
    await expect.poll(() => savedUnder(popover, 'EUR').count()).toBe(0)
  })

  test('Tab from an empty field saves nothing and says nothing', async () => {
    const { page } = await aWeekOfTwoGuesses()
    const popover = await openFigure(page, 'change')
    await openCard(popover, 'JPY')

    await rateField(popover, 'JPY').press('Tab')
    await twoFrames(page)

    await expect.poll(() => savedUnder(popover).count()).toBe(0)
    await expect.poll(() => popover.getByRole('alert').count()).toBe(0)
  })

  test('a click away saves the rate and closes', async () => {
    const page = await aYenWeek()
    const popover = await openFigure(page, 'shown')
    await openCard(popover)
    await rateField(popover).fill('0.0091')

    await page.getByText(copy.reports.tree.total, { exact: true }).click()

    await expect.poll(() => popover.count()).toBe(0)
    await expect
      .poll(() => treeRow(page, 'Unsorted').locator('[data-cell=shown] [data-guessed]').count())
      .toBe(0)
  })

  test('typing in a saved line drops Saved ✓ until it saves again', async () => {
    const page = await aYenWeek()
    const popover = await openFigure(page, 'shown')
    await writeRate(popover, '0.0091')
    await expect.poll(() => savedUnder(popover).count()).toBe(1)

    const field = rateField(popover)
    await field.press('End')
    await field.pressSequentially('2')
    await expect.poll(() => savedUnder(popover).count()).toBe(0)

    await field.press('Enter')

    await expect.poll(() => savedUnder(popover).count()).toBe(1)
  })

  test('Escape drops what is typed and keeps a rate saved before it', async () => {
    const { page } = await aWeekOfTwoGuesses()
    const popover = await openFigure(page, 'change')
    await writeRate(popover, '0.0091', 'JPY')
    await expect.poll(() => savedUnder(popover, 'JPY').count()).toBe(1)

    await allRates(popover)
    await openCard(popover, 'EUR')
    await rateField(popover, 'EUR').fill('1.5')
    await page.keyboard.press('Escape')
    await expect.poll(() => popover.count()).toBe(0)

    const again = await openFigure(page, 'change')

    await expect
      .poll(() => cardsIn(again))
      .toEqual([
        { key: `${today()}-EUR`, mark: 'missing', rate: null },
        { key: `${daysAgo(7)}-JPY`, mark: 'mine', rate: '0.0091' },
      ])
  })

  test('every line saved: the foot is one Done', async () => {
    const page = await aYenWeek()
    const popover = await openFigure(page, 'shown')

    await writeRate(popover, '0.0091')
    await expect.poll(() => savedUnder(popover).count()).toBe(1)

    await allRates(popover)

    await expect.poll(() => footButtons(popover).count()).toBe(1)
    await expect
      .poll(() => footButtons(popover).first().innerText())
      .toBe(copy.reports.guesses.done)
  })

  test('Enter on Done closes the popover and the tree takes the cursor', async () => {
    const page = await aYenWeek()
    const popover = await openFigure(page, 'shown')
    await writeRate(popover, '0.0091')
    await expect.poll(() => savedUnder(popover).count()).toBe(1)

    await allRates(popover)
    await expect.poll(() => focusedId(page)).toBe(`card-${today()}-JPY`)
    await page.keyboard.press('Tab')
    await expect.poll(() => focusedId(page)).toBe('')

    await page.keyboard.press('Enter')

    await expect.poll(() => popover.count()).toBe(0)
    await expect.poll(() => focusedLabel(page)).toBe(copy.reports.tree.label)
  })

  test('Ctrl+Z with the popover open takes the rate back, and its line opens as it was', async () => {
    const page = await aYenWeek()
    const popover = await openFigure(page, 'shown')
    const field = rateField(popover)
    await writeRate(popover, '0.0091')
    await expect.poll(() => savedUnder(popover).count()).toBe(1)

    await page.keyboard.press('Control+z')

    await expect.poll(() => savedUnder(popover).count()).toBe(0)
    await expect.poll(() => field.inputValue()).toBe('')
    await expect
      .poll(() => treeRow(page, 'Unsorted').locator('[data-cell=shown] [data-guessed]').count())
      .toBe(1)

    await allRates(popover)

    await expect.poll(() => fetchThatAsks(popover).count()).toBe(1)
    await expect
      .poll(() => popover.getByRole('button', { name: copy.reports.guesses.done }).count())
      .toBe(0)
  })

  test('Ctrl+Z after Done took the cursor gives it to the card asking again', async () => {
    const page = await aYenWeek()
    const popover = await openFigure(page, 'shown')
    await writeRate(popover, '0.0091')
    await expect.poll(() => savedUnder(popover).count()).toBe(1)

    await allRates(popover)
    await expect.poll(() => focusedId(page)).toBe(`card-${today()}-JPY`)
    await page.keyboard.press('Tab')
    await expect.poll(() => focusedIn(page)).toBe(`${copy.reports.guesses.label} BUTTON`)
    await expect.poll(() => focusedId(page)).toBe('')

    await page.keyboard.press('Control+z')

    await expect
      .poll(() => popover.getByRole('button', { name: copy.reports.guesses.done }).count())
      .toBe(0)
    await expect.poll(() => focusedId(page)).toBe(`card-${today()}-JPY`)
  })

  test('Ctrl+Z with the cursor on another card leaves it there', async () => {
    const { page } = await aWeekOfTwoGuesses()
    const popover = await openFigure(page, 'change')
    await writeRate(popover, '0.0091', 'JPY')
    await expect.poll(() => savedUnder(popover, 'JPY').count()).toBe(1)

    await allRates(popover)
    await page.keyboard.press('Tab')
    await expect.poll(() => focusedId(page)).toBe(`card-${today()}-EUR`)

    await page.keyboard.press('Control+z')

    await expect
      .poll(() => cardsIn(popover))
      .toContainEqual({ key: `${daysAgo(7)}-JPY`, mark: 'missing', rate: null })
    await expect.poll(() => focusedId(page)).toBe(`card-${today()}-EUR`)
  })

  test('a line an undo took back writes nothing when I click away', async () => {
    const page = await aYenWeek()
    const popover = await openFigure(page, 'shown')
    await writeRate(popover, '0.0091')
    await expect.poll(() => savedUnder(popover).count()).toBe(1)
    await page.keyboard.press('Control+z')
    await expect.poll(() => savedUnder(popover).count()).toBe(0)

    await page.getByText(copy.reports.tree.total, { exact: true }).click()

    await expect.poll(() => popover.count()).toBe(0)
    await twoFrames(page)
    await expect
      .poll(() => treeRow(page, 'Unsorted').locator('[data-cell=shown] [data-guessed]').count())
      .toBe(1)
  })

  test('Control+Shift+Z gives the line its rate and Saved ✓ again', async () => {
    const page = await aYenWeek()
    const popover = await openFigure(page, 'shown')
    const field = rateField(popover)
    await writeRate(popover, '0.0091')
    await page.keyboard.press('Control+z')
    await expect.poll(() => savedUnder(popover).count()).toBe(0)

    await page.keyboard.press('Control+Shift+z')

    await expect.poll(() => savedUnder(popover).count()).toBe(1)
    await expect.poll(() => field.inputValue()).toBe('0.0091')
  })

  test('the popover stays where it opened once its figure stops being a guess', async () => {
    const page = await aYenWeek()
    const popover = await openFigure(page, 'shown')
    await page.waitForFunction(() => document.getAnimations().length === 0)
    const at = await popover.boundingBox()

    await writeRate(popover, '0.0091')
    await expect
      .poll(() => treeRow(page, 'Unsorted').locator('[data-cell=shown] [data-guessed]').count())
      .toBe(0)
    // Placed again with its figure gone: it stays where it was.
    await page.setViewportSize({ width: 1500, height: 900 })
    await twoFrames(page)

    const after = await popover.boundingBox()
    expect(after?.x).toBe(at?.x)
    expect(after?.y).toBe(at?.y)
  })

  test('a refused rate on the last line, Tab keeps the popover', async () => {
    const { page } = await aWeekOfTwoGuesses()
    const popover = await openFigure(page, 'change')
    await openCard(popover, 'EUR')
    await rateField(popover, 'EUR').fill('abc')

    await page.keyboard.press('Tab')

    await expect.poll(() => popover.count()).toBe(1)
    await expect
      .poll(() => popover.getByRole('alert').innerText())
      .toBe(copy.errors.codes.RATE_INVALID)
    await expect.poll(() => savedUnder(popover).count()).toBe(0)
    await expect
      .poll(() => treeRow(page, 'Unsorted').locator('[data-cell=change] [data-guessed]').count())
      .toBe(1)
  })
})

describe('fixing a guessed rate from the keys', () => {
  /** Unsorted, the tree's only row, selected with ↓, then G: the popover it opens. */
  async function gOnUnsorted(page: Page): Promise<Locator> {
    await selectUnsorted(page)
    await page.keyboard.press('g')
    return guesses(page)
  }

  /** Ctrl+K, `fix`, Enter: the selected row's popover. */
  async function fixFromPalette(page: Page, press: (keys: string) => void): Promise<Locator> {
    press('ctrl+k')
    await expect.poll(() => focusedIn(page)).toBe(`${copy.palette.label} palette`)
    await page.keyboard.type('fix')
    await page.keyboard.press('Enter')
    return guesses(page)
  }

  /** 12 CAD to food from a CAD wallet, beside today's yen, in Reports: food guesses nothing. */
  async function aFoodRowBesideTheYen(): Promise<Page> {
    const { page } = await launch(aHome())
    await yenFromCash(page)
    await fromWallet(page, 'wallet', 'CAD', '12', '', true, 'food')
    await page.setViewportSize({ width: 1440, height: 900 })
    await goTo(page, 'Reports')
    return page
  }

  test('G on a row the weeks guessed lists both weeks’ guessed currencies', async () => {
    const { page } = await aWeekOfTwoGuesses()

    const popover = await gOnUnsorted(page)

    await expect
      .poll(() => cardsIn(popover))
      .toEqual([
        { key: `${daysAgo(7)}-JPY`, mark: 'missing', rate: null },
        { key: `${today()}-EUR`, mark: 'missing', rate: null },
      ])
  })

  test('G hangs the popover from the row’s change', async () => {
    const page = await aYenWeek()

    const popover = await gOnUnsorted(page)
    const change = treeRow(page, 'Unsorted').locator('[data-cell=change] [data-guessed]')

    await expect
      .poll(async () => Math.round((await popover.boundingBox())?.x ?? -1))
      .toBe(Math.round((await change.boundingBox())?.x ?? -1))
  })

  test('G puts the cursor on the dialog', async () => {
    const page = await aYenWeek()
    await gOnUnsorted(page)

    await expect.poll(() => focusedIn(page)).toBe(`${copy.reports.guesses.label} DIV`)
  })

  test('Escape after G gives the tree the cursor back', async () => {
    const page = await aYenWeek()
    const popover = await gOnUnsorted(page)
    await expect.poll(() => popover.count()).toBe(1)

    await page.keyboard.press('Escape')

    await expect.poll(() => popover.count()).toBe(0)
    await expect.poll(() => focusedLabel(page)).toBe(copy.reports.tree.label)
  })

  test('G with no row selected opens nothing, and the tree keeps the cursor', async () => {
    const page = await aYenWeek()
    await expect.poll(() => focusedLabel(page)).toBe(copy.reports.tree.label)
    await expect.poll(() => treeRow(page, 'Unsorted').getAttribute('aria-selected')).toBe('false')

    await page.keyboard.press('g')
    await twoFrames(page)

    expect(await guesses(page).count()).toBe(0)
    await expect.poll(() => focusedLabel(page)).toBe(copy.reports.tree.label)
  })

  test('G on a row that guessed nothing opens nothing, though another row guessed', async () => {
    const page = await aFoodRowBesideTheYen()
    await treeRow(page, 'expenses food').click()
    await page.getByRole('tree', { name: copy.reports.tree.label }).focus()
    await expect
      .poll(() => treeRow(page, 'expenses food').getAttribute('aria-selected'))
      .toBe('true')
    await expect
      .poll(() => treeRow(page, 'Unsorted').locator('[data-cell=change] [data-guessed]').count())
      .toBe(1)

    await page.keyboard.press('g')
    await twoFrames(page)

    expect(await guesses(page).count()).toBe(0)
    await expect.poll(() => focusedLabel(page)).toBe(copy.reports.tree.label)
  })

  test('Fix guessed rates from Ctrl+K opens the selected row’s popover', async () => {
    const { page, press } = await aWeekOfTwoGuesses()
    await selectUnsorted(page)

    const popover = await fixFromPalette(page, press)

    await expect.poll(() => popover.count()).toBe(1)
  })

  test('Fix guessed rates from Ctrl+K, with the cursor in the spends list, opens the selected row’s popover', async () => {
    const { page, press } = await aWeekOfTwoGuesses()
    await selectUnsorted(page)
    await page
      .locator(`ol[aria-label="${copy.reports.spends.label}"] [role=option]`)
      .first()
      .click()

    const popover = await fixFromPalette(page, press)

    await expect.poll(() => popover.count()).toBe(1)
  })
})

describe('opening the rates a converted figure used', () => {
  test('a converted figure opens the same cards, in its home', async () => {
    const { page } = await aTypedWeek()

    const popover = await openUsed(page, 'shown')

    await expect
      .poll(() => popover.getByRole('heading').innerText())
      .toBe(copy.reports.cards.title('CAD'))
    await expect
      .poll(() => cardsIn(popover))
      .toEqual([{ key: `${today()}-JPY`, mark: 'mine', rate: '0.0091' }])
  })

  test('the change’s cards are the rate of each week, oldest first', async () => {
    const page = await aYenWeekAndTheOneBefore()

    await writeAndClose(await openFigure(page, 'before'), '0.0092')
    await writeAndClose(await openFigure(page, 'shown'), '0.0091')

    const popover = await openUsed(page, 'change')

    await expect
      .poll(() => cardsIn(popover))
      .toEqual([
        { key: `${daysAgo(7)}-JPY`, mark: 'mine', rate: '0.0092' },
        { key: `${today()}-JPY`, mark: 'mine', rate: '0.0091' },
      ])
  })

  test('a sure figure’s foot is Close, and no Fetch or nearest', async () => {
    const { page } = await aTypedWeek()

    const popover = await openUsed(page, 'shown')

    await expect.poll(() => textsOf(footButtons(popover))).toEqual([copy.reports.cards.close])
    expect(await fetchThatAsks(popover).count()).toBe(0)
    expect(await nearestButton(popover).count()).toBe(0)
  })

  test('Close on a sure figure shuts it and the tree takes the cursor', async () => {
    const { page } = await aTypedWeek()
    const popover = await openUsed(page, 'shown')
    await expect.poll(() => footButtons(popover).count()).toBe(1)

    await popover.getByRole('button', { name: copy.reports.cards.close }).click()

    await expect.poll(() => popover.count()).toBe(0)
    await expect.poll(() => focusedLabel(page)).toBe(copy.reports.tree.label)
  })

  test('a typed rate’s page says the rate and that I typed it', async () => {
    const { page } = await aTypedWeek()
    const popover = await openUsed(page, 'shown')

    await openSure(popover)

    await expect
      .poll(() => popover.locator('[data-label]').innerText())
      .toBe(`${copy.reports.guesses.rate('JPY', 'CAD', shownDay(today()))} 0.0091`)
    await expect.poll(() => popover.locator('[data-from]').innerText()).toBe(copy.reports.used.mine)
  })

  test('a sure figure’s page has no foot', async () => {
    const { page } = await aTypedWeek()
    const popover = await openUsed(page, 'shown')

    await openSure(popover)

    await expect.poll(() => footButtons(popover).count()).toBe(0)
  })

  test('a sure page shows its card as the cards did', async () => {
    const { page } = await aTypedWeek()
    const popover = await openUsed(page, 'shown')
    await openSure(popover)

    const card = `JPY ${shownDay(today())} ${copy.reports.cards.icon.mine}`
    await expect
      .poll(async () => (await textsOf(popover.locator('[data-page]')))[0]?.startsWith(card))
      .toBe(true)
  })

  test('a sure page takes the cursor on ← All rates', async () => {
    const { page } = await aTypedWeek()
    const popover = await openUsed(page, 'shown')
    await openSure(popover)

    await expect.poll(() => focusedId(page)).toBe('rates-back')
  })

  test('← All rates sits above a sure page’s card', async () => {
    const { page } = await aTypedWeek()
    const popover = await openUsed(page, 'shown')
    await openSure(popover)

    const back = await boxOf(page, '[data-back]')
    const card = await boxOf(page, '[data-page]')

    expect(back.y).toBeLessThan(card.y)
  })

  test('← All rates on a sure page leaves the cursor on its card', async () => {
    const { page } = await aTypedWeek()
    const popover = await openUsed(page, 'shown')
    await openSure(popover)

    await allRates(popover)

    await expect
      .poll(() => cardsIn(popover))
      .toEqual([{ key: `${today()}-JPY`, mark: 'mine', rate: '0.0091' }])
    await expect.poll(() => focusedId(page)).toBe(`card-${today()}-JPY`)
  })

  test('Escape on a sure page closes the popover', async () => {
    const { page } = await aTypedWeek()
    const popover = await openUsed(page, 'shown')
    await openSure(popover)

    await page.keyboard.press('Escape')

    await expect.poll(() => popover.count()).toBe(0)
    await expect.poll(() => focusedLabel(page)).toBe(copy.reports.tree.label)
  })

  /** A home whose ledger has a yen and a euro spend on each of seven days, each rate typed. */
  function aWeekOfRates(): string {
    const home = aHome()
    const food = anAccount({ path: 'expenses:food', kind: 'category' })
    const yen = anAccount({ path: 'assets:cash:yen', kind: 'cash', currency: 'JPY' })
    const euro = anAccount({ path: 'assets:cash:eur', kind: 'cash', currency: 'EUR' })
    const spend = (date: string, from: string, amount: string, currency: string) => ({
      type: 'transaction' as const,
      id: randomUUID(),
      date,
      description: '',
      postings: [
        { accountId: from, amount: `-${amount}`, currency },
        { accountId: food.id, amount, currency },
      ],
      deletedAt: null,
      origin: MANUAL,
    })
    const docs: object[] = [food, yen, euro]
    for (let n = 1; n <= 7; n++) {
      const on = daysAgo(n)
      docs.push(
        aRate({ date: on, from: 'JPY', to: 'CAD', rate: '0.0091' }),
        aRate({ date: on, from: 'EUR', to: 'CAD', rate: '1.45' }),
        spend(on, yen.id, '1500.00', 'JPY'),
        spend(on, euro.id, '10.00', 'EUR'),
      )
    }
    writeInto(home, docs)
    return home
  }

  test('the rates scroll inside a popover shorter than them', async () => {
    const { page } = await launch(aWeekOfRates())
    await page.setViewportSize({ width: 1440, height: 360 })
    await goTo(page, 'Reports')

    await treeRow(page, 'expenses food').locator('[data-cell=change] [data-converted]').click()
    const popover = used(page)
    const body = popover.locator('[data-body]')

    await expect.poll(() => body.evaluate((box) => box.scrollHeight > box.clientHeight)).toBe(true)
    await expect
      .poll(() =>
        body.evaluate((box) => {
          box.scrollTop = box.scrollHeight
          const cards = box.querySelectorAll('[data-card]')
          const last = cards[cards.length - 1]
          if (last === undefined) return false
          const card = last.getBoundingClientRect()
          const within = box.getBoundingClientRect()
          return card.top >= within.top - 1 && card.bottom <= within.bottom + 1
        }),
      )
      .toBe(true)
  })

  test('Escape closes it and the tree takes the cursor', async () => {
    const { page } = await aTypedWeek()
    const popover = await openUsed(page, 'shown')
    await expect.poll(() => popover.count()).toBe(1)

    await page.keyboard.press('Escape')

    await expect.poll(() => popover.count()).toBe(0)
    await expect.poll(() => focusedLabel(page)).toBe(copy.reports.tree.label)
  })

  test('G opens nothing on a converted figure', async () => {
    const { page } = await aTypedWeek()
    await selectUnsorted(page)
    await expect
      .poll(() => treeRow(page, 'Unsorted').locator('[data-cell=change] [data-converted]').count())
      .toBe(1)

    await page.keyboard.press('g')
    await twoFrames(page)

    expect(await used(page).count()).toBe(0)
    expect(await guesses(page).count()).toBe(0)
    await expect.poll(() => focusedLabel(page)).toBe(copy.reports.tree.label)
  })
})

describe('the cards in a guessed figure’s popover', () => {
  test('the popover is titled with the home it converts to', async () => {
    const page = await aYenWeek()
    const popover = await openFigure(page, 'shown')

    await expect
      .poll(() => popover.getByRole('heading').innerText())
      .toBe(copy.reports.cards.title('CAD'))
  })

  test('a missing line is one card, saying No rate', async () => {
    const page = await aYenWeek()
    const popover = await openFigure(page, 'shown')

    await expect
      .poll(() => cardsIn(popover))
      .toEqual([{ key: `${today()}-JPY`, mark: 'missing', rate: null }])
    expect(await popover.getByRole('img', { name: copy.reports.cards.missing }).count()).toBe(1)
  })

  test('a missing currency is a card for each of its days', async () => {
    const page = await aYenWeekAndTheOneBefore()
    const popover = await openFigure(page, 'change')

    await expect
      .poll(() => cardsIn(popover))
      .toEqual([
        { key: `${daysAgo(7)}-JPY`, mark: 'missing', rate: null },
        { key: `${today()}-JPY`, mark: 'missing', rate: null },
      ])
  })

  test('the cards come above the fields', async () => {
    const page = await aYenWeek()
    const popover = await openFigure(page, 'shown')

    await expect.poll(() => cardsIn(popover)).toHaveLength(1)
    const above = await popover.evaluate((dialog) => {
      const cards = dialog.querySelectorAll('[data-card]')
      const field = dialog.querySelector('input')
      if (field === null || cards.length === 0) throw new Error('a card and a field are needed')
      const last = cards[cards.length - 1]
      return (last.compareDocumentPosition(field) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0
    })
    expect(above).toBe(true)
  })

  test('a borrowed card comes before a sure one', async () => {
    const page = await aBorrowedWeek()
    const popover = await openFigure(page, 'change')

    await expect
      .poll(() => cardsIn(popover))
      .toEqual([
        { key: `${today()}-JPY`, mark: 'borrowed', rate: '0.0091' },
        { key: `${daysAgo(7)}-JPY`, mark: 'mine', rate: '0.0091' },
      ])
  })

  test('each card shows its currency, its day, its icon and its rate', async () => {
    const page = await aBorrowedWeek()
    const popover = await openFigure(page, 'change')

    await expect
      .poll(() => textsOf(popover.locator('[data-card]')))
      .toEqual([
        `JPY ${shownDay(today())} ${copy.reports.cards.icon.borrowed} 0.0091`,
        `JPY ${shownDay(daysAgo(7))} ${copy.reports.cards.icon.mine} 0.0091`,
      ])
  })

  test('a typed rate marks its card, and the other day stays as it opened', async () => {
    const page = await aYenWeekAndTheOneBefore()
    const popover = await openFigure(page, 'change')
    await expect.poll(async () => (await cardsIn(popover)).length).toBe(2)

    await writeRate(popover, '0.0095', 'JPY', daysAgo(7))
    await expect.poll(() => savedUnder(popover, 'JPY').count()).toBe(1)

    await allRates(popover)
    await expect
      .poll(() => cardsIn(popover))
      .toEqual([
        { key: `${daysAgo(7)}-JPY`, mark: 'mine', rate: '0.0095' },
        { key: `${today()}-JPY`, mark: 'missing', rate: null },
      ])
  })

  test('Use nearest marks the cards it fills, and leaves a missing one', async () => {
    const page = await aBorrowedWeek('0.0091', [today()])
    const popover = await openFigure(page, 'shown')
    await expect.poll(async () => (await cardsIn(popover)).length).toBe(2)
    const opened = await cardsIn(popover)

    await nearestButton(popover).click()

    await expect
      .poll(() => cardsIn(popover))
      .toEqual(
        opened.map((card) =>
          card.key === `${today()}-JPY` ? { ...card, mark: 'mine', rate: '0.0091' } : card,
        ),
      )
  })

  test('an undo takes a typed card back to missing, and a redo marks it', async () => {
    const page = await aYenWeek()
    const popover = await openFigure(page, 'shown')
    await writeRate(popover, '0.0091')
    await expect.poll(() => savedUnder(popover).count()).toBe(1)

    await page.keyboard.press('Control+z')
    await expect.poll(() => savedUnder(popover).count()).toBe(0)

    await allRates(popover)
    await expect
      .poll(() => cardsIn(popover))
      .toEqual([{ key: `${today()}-JPY`, mark: 'missing', rate: null }])

    await page.keyboard.press('Control+Shift+z')
    await expect
      .poll(() => cardsIn(popover))
      .toEqual([{ key: `${today()}-JPY`, mark: 'mine', rate: '0.0091' }])
  })

  test('a card typed over stays fixed until an undo', async () => {
    const page = await aYenWeek()
    const popover = await openFigure(page, 'shown')
    await writeRate(popover, '0.0091')
    await expect.poll(() => savedUnder(popover).count()).toBe(1)

    const field = rateField(popover)
    await field.press('End')
    await field.pressSequentially('5')
    await expect.poll(() => savedUnder(popover).count()).toBe(0)
    await expect.poll(() => popover.locator('[data-page] [data-rate]').innerText()).toBe('0.0091')

    await field.fill('')
    await page.keyboard.press('Tab')
    await expect.poll(() => focusedId(page)).not.toBe(`guess-${today()}-JPY`)

    await allRates(popover)
    await expect
      .poll(() => cardsIn(popover))
      .toEqual([{ key: `${today()}-JPY`, mark: 'mine', rate: '0.0091' }])

    await page.keyboard.press('Control+z')
    await expect
      .poll(() => cardsIn(popover))
      .toEqual([{ key: `${today()}-JPY`, mark: 'missing', rate: null }])

    await page.keyboard.press('Control+Shift+z')
    await expect
      .poll(() => cardsIn(popover))
      .toEqual([{ key: `${today()}-JPY`, mark: 'mine', rate: '0.0091' }])
  })
})

describe('a card’s page in a guessed figure’s popover', () => {
  test('the cards show no field, and the foot keeps its buttons', async () => {
    const page = await aBorrowedWeek()
    const popover = await openFigure(page, 'change')

    await expect.poll(async () => (await cardsIn(popover)).length).toBe(2)
    await expect.poll(() => popover.getByRole('textbox').count()).toBe(0)
    await expect.poll(() => nearestButton(popover).count()).toBe(1)
  })

  test('a missing card’s page says why it asks, and holds its field', async () => {
    const page = await aYenWeek()
    const popover = await openFigure(page, 'shown')
    await openCard(popover)

    await expect
      .poll(() => popover.locator('[data-why]').innerText())
      .toBe(copy.reports.guesses.missing('JPY', 'CAD'))
    await expect.poll(() => rateField(popover, 'JPY').count()).toBe(1)
    await expect
      .poll(() => popover.getByRole('button', { name: copy.reports.cards.back }).count())
      .toBe(1)
  })

  test('a page shows its card as the cards did', async () => {
    const page = await aYenWeek()
    const popover = await openFigure(page, 'shown')
    await openCard(popover)

    const card = `JPY ${shownDay(today())} ${copy.reports.cards.icon.missing}`
    await expect
      .poll(async () => (await textsOf(popover.locator('[data-page]')))[0]?.startsWith(card))
      .toBe(true)
  })

  test('a borrowed card’s page says the rate it borrowed and its day', async () => {
    const page = await aBorrowedWeek()
    const popover = await openFigure(page, 'change')
    await openCard(popover, 'JPY', today())

    await expect
      .poll(() => popover.locator('[data-why]').innerText())
      .toBe(copy.reports.guesses.borrowed('0.0091', shownDay(daysAgo(7))))
    await expect.poll(() => dayField(popover, 'JPY', today()).count()).toBe(1)
  })

  test('Enter on a page saves and stays', async () => {
    const page = await aYenWeekAndTheOneBefore()
    const popover = await openFigure(page, 'change')
    await writeRate(popover, '0.0095', 'JPY', daysAgo(7))

    await expect.poll(() => savedUnder(popover).count()).toBe(1)
    await expect.poll(() => focusedId(page)).toBe(`guess-${daysAgo(7)}-JPY`)
  })

  test('← All rates brings the cards back, the one left where it was', async () => {
    const page = await aYenWeekAndTheOneBefore()
    const popover = await openFigure(page, 'change')
    await writeRate(popover, '0.0095', 'JPY', daysAgo(7))
    await expect.poll(() => savedUnder(popover).count()).toBe(1)

    await allRates(popover)

    await expect
      .poll(() => cardsIn(popover))
      .toEqual([
        { key: `${daysAgo(7)}-JPY`, mark: 'mine', rate: '0.0095' },
        { key: `${today()}-JPY`, mark: 'missing', rate: null },
      ])
    await expect.poll(() => focusedId(page)).toBe(`card-${daysAgo(7)}-JPY`)
  })

  test('← All rates saves the rate typed on the page', async () => {
    const page = await aYenWeek()
    const popover = await openFigure(page, 'shown')
    await openCard(popover)
    await rateField(popover).fill('0.0091')

    await allRates(popover)

    await expect
      .poll(() => cardsIn(popover))
      .toEqual([{ key: `${today()}-JPY`, mark: 'mine', rate: '0.0091' }])
  })

  test('a page reopened holds its field’s text and its save', async () => {
    const page = await aYenWeekAndTheOneBefore()
    const popover = await openFigure(page, 'change')
    await writeRate(popover, '0.0095', 'JPY', daysAgo(7))
    await expect.poll(() => savedUnder(popover).count()).toBe(1)

    await allRates(popover)
    await openCard(popover, 'JPY', daysAgo(7))

    await expect.poll(() => rateField(popover).inputValue()).toBe('0.0095')
    await expect.poll(() => savedUnder(popover).count()).toBe(1)
  })

  test('a refusal stays under its field while its page is closed', async () => {
    const page = await aYenWeek()
    const popover = await openFigure(page, 'shown')
    await writeRate(popover, 'abc')
    await expect
      .poll(() => popover.getByRole('alert').innerText())
      .toBe(copy.errors.codes.RATE_INVALID)

    await allRates(popover)
    await openCard(popover)

    await expect.poll(() => rateField(popover).inputValue()).toBe('abc')
    await expect
      .poll(() => popover.getByRole('alert').innerText())
      .toBe(copy.errors.codes.RATE_INVALID)
  })

  test('a sure card in the guessed popover opens its page, with no field or foot', async () => {
    const page = await aBorrowedWeek()
    const popover = await openFigure(page, 'change')
    await expect.poll(async () => (await cardsIn(popover)).length).toBe(2)

    await openSure(popover, 'JPY', daysAgo(7))

    await expect.poll(() => popover.locator('[data-from]').innerText()).toBe(copy.reports.used.mine)
    expect(await popover.getByRole('textbox').count()).toBe(0)
    expect(await fetchThatAsks(popover).isVisible()).toBe(false)
  })

  test('a sure page offers no nearest rates, though a line borrows', async () => {
    const page = await aBorrowedWeek()
    const popover = await openFigure(page, 'change')
    await expect.poll(async () => (await cardsIn(popover)).length).toBe(2)

    await openSure(popover, 'JPY', daysAgo(7))

    expect(await nearestButton(popover).count()).toBe(0)
  })

  test('← All rates from a sure page in the guessed popover shows its foot again', async () => {
    const page = await aBorrowedWeek()
    const popover = await openFigure(page, 'change')
    await expect.poll(async () => (await cardsIn(popover)).length).toBe(2)
    await openSure(popover, 'JPY', daysAgo(7))

    await allRates(popover)

    await expect.poll(() => nearestButton(popover).count()).toBe(1)
    await expect.poll(() => focusedId(page)).toBe(`card-${daysAgo(7)}-JPY`)
  })

  test('a missing card’s page offers Fetch, and no nearest rates', async () => {
    const page = await aYenWeek()
    const popover = await openFigure(page, 'shown')
    await openCard(popover)

    await expect.poll(() => fetchThatAsks(popover).isVisible()).toBe(true)
    expect(await nearestButton(popover).count()).toBe(0)
  })

  test('a borrowed card’s page offers the nearest rates beside Fetch', async () => {
    const page = await aBorrowedWeek()
    const popover = await openFigure(page, 'shown')
    await openCard(popover, 'JPY', today())

    await expect.poll(() => fetchThatAsks(popover).isVisible()).toBe(true)
    await expect.poll(() => nearestButton(popover).count()).toBe(1)
  })

  test('a page the button fixed offers nothing more', async () => {
    const page = await aBorrowedWeek()
    const popover = await openFigure(page, 'shown')
    await openCard(popover, 'JPY', today())

    await nearestButton(popover).click()

    await expect
      .poll(() => descriptionOf(dayField(popover, 'JPY', today())))
      .toBe(copy.reports.guesses.savedFrom(shownDay(daysAgo(7))))
    expect(await nearestButton(popover).count()).toBe(0)
    expect(await fetchThatAsks(popover).isVisible()).toBe(false)
  })

  test('← All rates sits at the page’s top left, above its card', async () => {
    const page = await aYenWeek()
    const popover = await openFigure(page, 'shown')
    await openCard(popover)

    const back = await boxOf(page, '[data-back]')
    const card = await boxOf(page, '[data-page]')
    const why = await boxOf(page, '[data-why]')

    expect(back.y).toBeLessThan(card.y)
    expect(Math.abs(back.x - why.x)).toBeLessThanOrEqual(1)
  })

  test('leaving Reports by its shortcut closes the popover', async () => {
    const { page, press } = await launch(aHome())
    await yenFromCash(page)
    await page.setViewportSize({ width: 1440, height: 900 })
    await goTo(page, 'Reports')
    const popover = await openFigure(page, 'shown')
    await openCard(popover)
    await expect.poll(() => focusedId(page)).toBe(`guess-${today()}-JPY`)

    press('ctrl+1')
    await expect.poll(() => page.isVisible(REPORT_TREE)).toBe(false)
    press('ctrl+3')
    await expect.poll(() => page.isVisible(REPORT_TREE)).toBe(true)

    await expect.poll(() => guesses(page).count()).toBe(0)
  })
})

describe('using the nearest rates in Reports', () => {
  /** What the Unsorted row's shown cell reads. */
  const shownText = (page: Page) =>
    treeRow(page, 'Unsorted').locator('[data-cell=shown]').innerText()

  test('a borrowed week shows the button under its fields', async () => {
    const page = await aBorrowedWeek()

    const popover = await openFigure(page, 'shown')

    await expect.poll(() => nearestButton(popover).count()).toBe(1)
  })

  test('a week with no rate anywhere has no button', async () => {
    const page = await aYenWeek()

    const popover = await openFigure(page, 'shown')

    await expect
      .poll(() => cardsIn(popover))
      .toEqual([{ key: `${today()}-JPY`, mark: 'missing', rate: null }])
    expect(await nearestButton(popover).count()).toBe(0)
  })

  test('the button writes today’s rate, and the figure stops being a guess', async () => {
    const page = await aBorrowedWeek()
    const popover = await openFigure(page, 'shown')

    await nearestButton(popover).click()

    await expect
      .poll(() => treeRow(page, 'Unsorted').locator('[data-cell=shown] [data-guessed]').count())
      .toBe(0)
  })

  test('the button fills the field with the rate it wrote', async () => {
    const page = await aBorrowedWeek()
    const popover = await openFigure(page, 'shown')

    await nearestButton(popover).click()
    await openCard(popover, 'JPY', today())

    await expect.poll(() => dayField(popover, 'JPY', today()).inputValue()).toBe('0.0091')
  })

  test('a line the button filled says the day its rate is from', async () => {
    const page = await aBorrowedWeek()
    const popover = await openFigure(page, 'shown')

    await nearestButton(popover).click()
    await openCard(popover, 'JPY', today())

    await expect
      .poll(() => descriptionOf(dayField(popover, 'JPY', today())))
      .toBe(copy.reports.guesses.savedFrom(shownDay(daysAgo(7))))
  })

  test('the button fills the last line, and the popover stays open', async () => {
    const page = await aBorrowedWeek()
    const popover = await openFigure(page, 'shown')

    await nearestButton(popover).click()
    await openCard(popover, 'JPY', today())

    await expect.poll(() => dayField(popover, 'JPY', today()).inputValue()).toBe('0.0091')
    await expect.poll(() => popover.count()).toBe(1)
  })

  test('Done takes the cursor once the button fills the last line', async () => {
    const page = await aBorrowedWeek()
    const popover = await openFigure(page, 'shown')

    await nearestButton(popover).click()

    await expect.poll(() => focusedIn(page)).toBe(`${copy.reports.guesses.label} BUTTON`)
  })

  test('the button writes the figures the label showed, not the borrowed day’s whole rate', async () => {
    const page = await aBorrowedWeek('0.0091234')
    const popover = await openFigure(page, 'shown')
    await openCard(popover)
    await expect
      .poll(async () => (await fieldsOf(popover)).filter(({ hint }) => /^0\.009123 \(/.test(hint)))
      .toHaveLength(1)

    await allRates(popover)
    await nearestButton(popover).click()

    await expect.poll(() => shownText(page)).toContain('13.68')
  })

  test('a line with no rate is left as it was', async () => {
    const page = await aBorrowedWeek('0.0091', [today()])
    const popover = await openFigure(page, 'shown')

    await expect
      .poll(() => cardsIn(popover))
      .toEqual([
        { key: `${today()}-EUR`, mark: 'missing', rate: null },
        { key: `${today()}-JPY`, mark: 'borrowed', rate: '0.0091' },
      ])

    await nearestButton(popover).click()
    await openCard(popover, 'JPY', today())
    await expect.poll(() => dayField(popover, 'JPY', today()).inputValue()).toBe('0.0091')
    await page.keyboard.press('Escape')
    await expect.poll(() => popover.count()).toBe(0)

    // The EUR line keeps the cell underlined, so no count says the write landed: read the
    // popover opened after the reload, and close it again inside the poll.
    await expect
      .poll(async () => {
        const again = await openFigure(page, 'shown')
        await openCard(again, 'EUR')
        const labels = await labelsOf(again)
        await page.keyboard.press('Escape')
        return labels
      })
      .toEqual([expect.stringMatching(asking('EUR'))])
  })

  test('a line with nothing to borrow is left empty, with nothing under it', async () => {
    const page = await aBorrowedWeek('0.0091', [today()])
    const popover = await openFigure(page, 'shown')

    await nearestButton(popover).click()
    await openCard(popover, 'JPY', today())
    await expect.poll(() => dayField(popover, 'JPY', today()).inputValue()).toBe('0.0091')

    await allRates(popover)
    await openCard(popover, 'EUR', today())
    expect(await dayField(popover, 'EUR', today()).inputValue()).toBe('')
    expect(await descriptionOf(dayField(popover, 'EUR', today()))).toBe('')
  })

  test('one undo takes every rate the button wrote', async () => {
    const page = await aBorrowedWeek('0.0091', [daysAgo(7), today()])
    const lastWeek = await openFigure(page, 'before')
    await writeAndClose(lastWeek, '1.5', 'EUR')

    const popover = await openFigure(page, 'shown')
    await nearestButton(popover).click()
    await expect
      .poll(() => treeRow(page, 'Unsorted').locator('[data-cell=shown] [data-guessed]').count())
      .toBe(0)
    await page.keyboard.press('Escape')
    await expect.poll(() => popover.count()).toBe(0)

    await page.keyboard.press('Control+z')

    const again = await openFigure(page, 'shown')
    await expect
      .poll(async () => (await cardsIn(again)).map((card) => card.mark))
      .toEqual(['borrowed', 'borrowed'])
  })

  test('one undo takes back the rates the button filled, and the button is offered again', async () => {
    const page = await aBorrowedWeek('0.0091', [daysAgo(7), today()])
    const lastWeek = await openFigure(page, 'before')
    await writeAndClose(lastWeek, '1.5', 'EUR')

    const popover = await openFigure(page, 'shown')
    await nearestButton(popover).click()
    await expect
      .poll(() => treeRow(page, 'Unsorted').locator('[data-cell=shown] [data-guessed]').count())
      .toBe(0)

    await page.keyboard.press('Control+z')

    await openCard(popover, 'JPY', today())
    await expect.poll(() => descriptionOf(dayField(popover, 'JPY', today()))).toBe('')
    await expect.poll(() => dayField(popover, 'JPY', today()).inputValue()).toBe('')

    await allRates(popover)
    await openCard(popover, 'EUR', today())
    await expect.poll(() => descriptionOf(dayField(popover, 'EUR', today()))).toBe('')
    await expect.poll(() => dayField(popover, 'EUR', today()).inputValue()).toBe('')

    await allRates(popover)
    await expect.poll(() => nearestButton(popover).count()).toBe(1)
  })

  test('a page’s button writes its own line, and no other day’s', async () => {
    const page = await aTwiceBorrowedWeek()
    const popover = await openFigure(page, 'change')
    await openCard(popover, 'JPY', today())

    await nearestButton(popover).click()
    await expect.poll(() => dayField(popover, 'JPY', today()).inputValue()).toBe('0.0091')
    await allRates(popover)

    await expect
      .poll(() => cardsIn(popover))
      .toContainEqual({ key: `${today()}-JPY`, mark: 'mine', rate: '0.0091' })
    await expect
      .poll(() => cardsIn(popover))
      .toContainEqual({ key: `${daysAgo(6)}-JPY`, mark: 'borrowed', rate: '0.0091' })
  })

  test('a rate typed on a page is saved before its button writes', async () => {
    const page = await aBorrowedWeek()
    const popover = await openFigure(page, 'shown')
    await openCard(popover, 'JPY', today())
    await dayField(popover, 'JPY', today()).fill('1.80')

    await nearestButton(popover).click()

    await expect.poll(() => popover.getByRole('alert').count()).toBe(0)
    await allRates(popover)

    await expect
      .poll(() => cardsIn(popover))
      .toEqual([{ key: `${today()}-JPY`, mark: 'mine', rate: '1.80' }])
    await expect.poll(() => shownText(page)).toContain('2,700.00')
  })
})

// A packaged build always asks frankfurter.dev, whatever HAVE_FISH_RATES_URL says.
describe.skipIf(process.env.E2E_APP)('fetching the rates a figure guessed', () => {
  /** The Unsorted row's guessed figures in `cell`, each a button of its own. */
  const guessedIn = (page: Page, cell: string) =>
    treeRow(page, 'Unsorted').locator(`[data-cell=${cell}] [data-guessed]`)

  /** A week of yen and euros today: the yen borrows last week's rate, the euros have none. */
  const aYenAndEuroWeek = (env: Record<string, string>) => aBorrowedWeek('0.0091', [today()], env)

  /**
   * The service started with `by`, the shown figure opened and Allow this once (or `allow`)
   * clicked: the page, the popover it left for the tests to poll, and the service, so a test can
   * read `bases` and call `answer`.
   */
  async function missedAfterAllow(
    by: Answers,
    week: (env: Record<string, string>) => Promise<Page> = aYenWeek,
    allow: (popover: Locator) => Promise<void> = allowOnce,
  ) {
    const service = await aRateService('0.0091', 200, by)
    const page = await week(service.env)
    const popover = await openFigure(page, 'shown')
    await allow(popover)
    return { page, popover, service }
  }

  /** The switch set as `on` says, in Settings, then back to Reports: how a test sets it. */
  async function switchRates(page: Page, on: boolean) {
    const rates = await ratesSwitchIn(page)
    await rates.click()
    await expect.poll(() => rates.isChecked()).toBe(on)
    await goTo(page, 'Reports')
  }

  /**
   * The service started with `by`, the switch set through `ons` in turn, and the shown figure
   * opened: the page, the popover it opens for tests to poll, and the service, to read `asked`.
   */
  async function aSwitchedWeek(ons: boolean[], by: Answers = {}) {
    const service = await aRateService('0.0091', 200, by)
    const page = await aYenWeek(service.env)
    for (const on of ons) await switchRates(page, on)
    const popover = await openFigure(page, 'shown')
    return { page, popover, service }
  }

  /**
   * The service, the change figure of yen seven days back and euros today opened, 1.5 typed and
   * saved for the euros, then Allow this once: the page and the popover it left.
   */
  async function fetchedBesideTyped() {
    const service = await aRateService('0.0091')
    const { page } = await aWeekOfTwoGuesses(service.env)
    const popover = await openFigure(page, 'change')
    await writeRate(popover, '1.5', 'EUR')
    await expect.poll(() => savedUnder(popover, 'EUR').count()).toBe(1)
    await allRates(popover)
    await allowOnce(popover)
    return { page, popover }
  }

  /** The change figure of yen seven days back and today, opened, then Allow this once. */
  async function fetchedOverTwoDays(by: Answers = {}) {
    const service = await aRateService('0.0091', 200, by)
    const page = await aYenWeekAndTheOneBefore(service.env)
    const popover = await openFigure(page, 'change')
    await allowOnce(popover)
    return { page, popover }
  }

  test('a fetched card’s page says Fetched, and no more', async () => {
    const service = await aRateService()
    const page = await aYenWeek(service.env)
    const popover = await openFigure(page, 'shown')
    await allowOnce(popover)
    await expect
      .poll(() => cardsIn(popover))
      .toEqual([{ key: `${today()}-JPY`, mark: 'estimate', rate: '0.0091' }])
    await page.keyboard.press('Escape')
    await expect.poll(() => popover.count()).toBe(0)

    const sure = await openUsed(page, 'shown')
    await openSure(sure)

    await expect
      .poll(() => sure.locator('[data-from]').innerText())
      .toBe(copy.reports.used.estimate)
    expect(await sure.locator('[data-where]').count()).toBe(0)
  })

  test('a guessed figure offers Fetch rates', async () => {
    const page = await aYenWeek()

    const popover = await openFigure(page, 'shown')

    await expect.poll(() => fetchThatAsks(popover).count()).toBe(1)
  })

  test('a figure that borrows a rate offers them too', async () => {
    const page = await aBorrowedWeek()

    const popover = await openFigure(page, 'shown')

    await expect.poll(() => fetchThatAsks(popover).count()).toBe(1)
  })

  test('what fetching sends is asked only once Fetch is clicked', async () => {
    const page = await aYenWeek()

    const popover = await openFigure(page, 'shown')

    await expect.poll(() => allowButton(popover).count()).toBe(0)
  })

  test('Fetch says what is sent, and to whom', async () => {
    const page = await aYenWeek()

    const popover = await openFigure(page, 'shown')
    await fetchThatAsks(popover).click()

    await expect.poll(() => popover.getByText(copy.reports.fetch.from).count()).toBe(1)
  })

  test('opened, it offers Allow this once, Always allow, then Nevermind', async () => {
    const page = await aYenWeek()

    const popover = await openFigure(page, 'shown')
    await fetchThatAsks(popover).click()

    await expect
      .poll(() => textsOf(askIn(popover).getByRole('button')))
      .toEqual([copy.reports.fetch.once, copy.reports.fetch.always, copy.reports.fetch.nevermind])
  })

  test('nothing is sent until I allow it, and then one request is', async () => {
    const service = await aRateService()
    const page = await aYenWeek(service.env)
    const popover = await openFigure(page, 'shown')
    await fetchThatAsks(popover).click()
    await expect.poll(() => popover.getByText(copy.reports.fetch.from).count()).toBe(1)
    expect(service.asked()).toBe(0)

    await allowButton(popover).click()

    await expect.poll(() => guessedIn(page, 'shown').count()).toBe(0)
    expect(service.asked()).toBe(1)
  })

  describe('the ask filling the popover', () => {
    test('the ask fills the popover in place of the cards and the foot', async () => {
      const page = await aYenWeek()
      const popover = await openFigure(page, 'shown')

      await fetchThatAsks(popover).click()

      await expect.poll(() => askIn(popover).isVisible()).toBe(true)
      expect(await popover.locator('[data-card]').count()).toBe(0)
      expect(await popover.locator('[data-foot]').count()).toBe(0)
    })

    test('the ask says where the rates come from before what a fetch sends', async () => {
      const page = await aYenWeek()
      const popover = await openFigure(page, 'shown')
      await fetchThatAsks(popover).click()

      await expect
        .poll(async () => {
          const said = await askIn(popover).innerText()
          const from = said.indexOf(copy.reports.fetch.from)
          return from >= 0 && from < said.indexOf(copy.reports.fetch.sent)
        })
        .toBe(true)
    })

    test('the ask takes the cursor, so Escape reaches it', async () => {
      const page = await aYenWeek()
      const popover = await openFigure(page, 'shown')

      await fetchThatAsks(popover).click()

      await expect.poll(() => focusedLabel(page)).toBe(copy.reports.fetch.question)
    })

    test('the ask’s words are its description, read as it takes the cursor', async () => {
      const page = await aYenWeek()
      const popover = await openFigure(page, 'shown')

      await fetchThatAsks(popover).click()

      await expect.poll(() => focusedDescription(page)).toContain(copy.reports.fetch.from)
      await expect.poll(() => focusedDescription(page)).toContain(copy.reports.fetch.sent)
    })

    test('a Tab from the ask reaches Allow this once', async () => {
      const page = await aYenWeek()
      const popover = await openFigure(page, 'shown')
      await fetchThatAsks(popover).click()
      await expect.poll(() => askIn(popover).isVisible()).toBe(true)

      await page.keyboard.press('Tab')

      await expect.poll(() => focusedText(page)).toBe(copy.reports.fetch.once)
    })

    test('with lookup off, the Fetch that asks first reads as a question', async () => {
      const page = await aYenWeek()
      const popover = await openFigure(page, 'shown')
      const asks = popover.getByRole('button', { name: copy.reports.fetch.question, exact: true })
      const fetches = popover.getByRole('button', { name: copy.reports.fetch.open, exact: true })

      await expect.poll(() => asks.count()).toBe(1)
      expect(await fetches.count()).toBe(0)
    })

    test('with lookup on, the Fetch that fetches at once reads as a statement', async () => {
      const { popover } = await aSwitchedWeek([true])
      const asks = popover.getByRole('button', { name: copy.reports.fetch.question, exact: true })
      const fetches = popover.getByRole('button', { name: copy.reports.fetch.open, exact: true })

      await expect.poll(() => fetches.count()).toBe(1)
      expect(await asks.count()).toBe(0)
    })

    test('Nevermind goes back to the cards, and fetches nothing', async () => {
      const service = await aRateService()
      const page = await aYenWeek(service.env)
      const popover = await openFigure(page, 'shown')
      const cards = await cardsIn(popover)
      await fetchThatAsks(popover).click()

      await nevermindButton(popover).click()

      await expect.poll(() => askIn(popover).count()).toBe(0)
      await expect.poll(() => cardsIn(popover)).toEqual(cards)
      expect(service.asked()).toBe(0)
    })

    test('and leaves the cursor on the Fetch it came from', async () => {
      const page = await aYenWeek()
      const popover = await openFigure(page, 'shown')
      await fetchThatAsks(popover).click()

      await nevermindButton(popover).click()

      await expect.poll(() => focusedAsks(page)).toBe(true)
    })

    test('Escape on the ask goes one level back, and the popover stays', async () => {
      const page = await aYenWeek()
      const popover = await openFigure(page, 'shown')
      const cards = await cardsIn(popover)
      await fetchThatAsks(popover).click()

      await page.keyboard.press('Escape')

      await expect.poll(() => popover.count()).toBe(1)
      await expect.poll(() => askIn(popover).count()).toBe(0)
      await expect.poll(() => cardsIn(popover)).toEqual(cards)
      await expect.poll(() => focusedAsks(page)).toBe(true)
    })

    test('a click outside the ask closes the popover, fetching nothing', async () => {
      const service = await aRateService()
      const page = await aYenWeek(service.env)
      const popover = await openFigure(page, 'shown')
      await fetchThatAsks(popover).click()
      await expect.poll(() => askIn(popover).isVisible()).toBe(true)

      await page.getByRole('button', { name: copy.reports.week.before }).click()

      await expect.poll(() => popover.count()).toBe(0)
      expect(service.asked()).toBe(0)
    })

    test('Escape while an allowed fetch waits closes it, and the tree takes the cursor', async () => {
      const service = await aRateService('0.0091', 500)
      const page = await aYenWeek(service.env)
      const popover = await openFigure(page, 'shown')

      await allowOnce(popover)
      // The failed answer comes after 150 ms: this Escape lands while it is still on its way.
      await page.keyboard.press('Escape')

      await expect.poll(() => popover.count()).toBe(0)
      await expect.poll(() => focusedLabel(page)).toBe(copy.reports.tree.label)
    })

    test('a page’s ask fills the popover in place of the page', async () => {
      const page = await aYenWeekAndTheOneBefore()
      const popover = await openFigure(page, 'change')
      await openCard(popover, 'JPY', today())

      await fetchThatAsks(popover).click()

      await expect.poll(() => askIn(popover).isVisible()).toBe(true)
      expect(await popover.locator('[data-page]').count()).toBe(0)
      expect(await popover.getByRole('button', { name: copy.reports.cards.back }).count()).toBe(0)
      expect(await dayField(popover, 'JPY', today()).count()).toBe(0)
    })

    test('Nevermind on a page’s ask goes back to its field, the cursor on its Fetch', async () => {
      const page = await aYenWeekAndTheOneBefore()
      const popover = await openFigure(page, 'change')
      await openCard(popover, 'JPY', today())
      await writeRate(popover, 'abc', 'JPY', today())
      await expect
        .poll(() => popover.getByRole('alert').innerText())
        .toBe(copy.errors.codes.RATE_INVALID)

      await fetchThatAsks(popover).click()
      await nevermindButton(popover).click()

      await expect
        .poll(() => popover.getByRole('button', { name: copy.reports.cards.back }).isVisible())
        .toBe(true)
      await expect.poll(() => dayField(popover, 'JPY', today()).isVisible()).toBe(true)
      expect(await dayField(popover, 'JPY', today()).inputValue()).toBe('abc')
      await expect.poll(() => focusedAsks(page)).toBe(true)
    })

    test('Escape on a page’s ask goes back to the page', async () => {
      const page = await aYenWeekAndTheOneBefore()
      const popover = await openFigure(page, 'change')
      await openCard(popover, 'JPY', today())
      await fetchThatAsks(popover).click()

      await page.keyboard.press('Escape')

      await expect.poll(() => popover.count()).toBe(1)
      await expect
        .poll(() => popover.getByRole('button', { name: copy.reports.cards.back }).isVisible())
        .toBe(true)
      await expect.poll(() => dayField(popover, 'JPY', today()).isVisible()).toBe(true)
    })
  })

  test('Allow writes the day, and the figure stops guessing', async () => {
    const service = await aRateService()
    const page = await aYenWeek(service.env)

    await allowOnce(await openFigure(page, 'shown'))

    await expect.poll(() => guessedIn(page, 'shown').count()).toBe(0)
  })

  test('the rate it fetched marks the figure an estimate', async () => {
    const service = await aRateService()
    const page = await aYenWeek(service.env)

    await allowOnce(await openFigure(page, 'shown'))
    await expect.poll(() => guessedIn(page, 'shown').count()).toBe(0)

    await expectDotted(page, treeRow(page, 'Unsorted').locator('[data-cell=shown] [data-look]'))
  })

  test('and the total that holds it', async () => {
    const service = await aRateService()
    const page = await aYenWeek(service.env)

    await allowOnce(await openFigure(page, 'shown'))
    await expect.poll(() => guessedIn(page, 'shown').count()).toBe(0)

    const foot = page.locator("p:has-text('All spending')")
    await expectDotted(page, foot.locator('[data-look]').first())
  })

  test('and the list beside reads it dotted in the muted colour', async () => {
    const service = await aRateService()
    const page = await aYenWeek(service.env)

    await allowOnce(await openFigure(page, 'shown'))
    await expect.poll(() => guessedIn(page, 'shown').count()).toBe(0)
    await flip(page)

    await expectDotted(page, amountLine(page).locator('[data-look]'))
  })

  test('a borrowed figure is written too', async () => {
    const service = await aRateService()
    const page = await aBorrowedWeek('0.0091', [], service.env)

    await allowOnce(await openFigure(page, 'shown'))

    await expect.poll(() => guessedIn(page, 'shown').count()).toBe(0)
  })

  test('Allow fills the field, and the popover stays open', async () => {
    const service = await aRateService()
    const page = await aYenWeek(service.env)
    const popover = await openFigure(page, 'shown')

    await allowOnce(popover)
    await openCard(popover, 'JPY', today())
    await expect.poll(() => dayField(popover, 'JPY', today()).inputValue()).toBe('0.0091')

    await expect.poll(() => popover.count()).toBe(1)
  })

  test('a fetch that fills the last line leaves only Done', async () => {
    const service = await aRateService()
    const page = await aYenWeek(service.env)
    const popover = await openFigure(page, 'shown')

    await allowOnce(popover)

    await expect.poll(() => textsOf(footButtons(popover))).toEqual([copy.reports.guesses.done])
  })

  test('Done takes the cursor once a fetch fills the last line', async () => {
    const service = await aRateService()
    const page = await aYenWeek(service.env)
    const popover = await openFigure(page, 'shown')

    await allowOnce(popover)

    await expect.poll(() => focusedIn(page)).toBe(`${copy.reports.guesses.label} BUTTON`)
  })

  test('a fetch fills a line with the rate it fetched', async () => {
    const { popover } = await fetchedBesideTyped()
    await openCard(popover, 'JPY', daysAgo(7))

    await expect.poll(() => dayField(popover, 'JPY', daysAgo(7)).inputValue()).toBe('0.0091')
  })

  test('a line a fetch filled says Fetched ✓ under it', async () => {
    const { popover } = await fetchedBesideTyped()
    await openCard(popover, 'JPY', daysAgo(7))

    await expect
      .poll(() => descriptionOf(dayField(popover, 'JPY', daysAgo(7))))
      .toBe(copy.reports.guesses.fetched)
  })

  test('a rate typed before a fetch keeps its value and Saved ✓', async () => {
    const { popover } = await fetchedBesideTyped()
    await openCard(popover, 'JPY', daysAgo(7))
    await expect.poll(() => dayField(popover, 'JPY', daysAgo(7)).inputValue()).toBe('0.0091')

    await allRates(popover)
    await openCard(popover, 'EUR', today())
    expect(await dayField(popover, 'EUR', today()).inputValue()).toBe('1.5')
    expect(await savedUnder(popover, 'EUR').count()).toBe(1)
  })

  test('a line typed and a line fetched leave only Done', async () => {
    const { popover } = await fetchedBesideTyped()

    await expect.poll(() => textsOf(footButtons(popover))).toEqual([copy.reports.guesses.done])
  })

  test('a rate published the day before says the day it is of', async () => {
    const service = await aRateService('0.0091', 200, { JPY: { end: daysAgo(1) } })
    const page = await aYenWeek(service.env)
    const popover = await openFigure(page, 'shown')
    await allowOnce(popover)
    await openCard(popover, 'JPY', today())

    await expect
      .poll(() => descriptionOf(dayField(popover, 'JPY', today())))
      .toBe(copy.reports.guesses.fetchedOf(shownDay(daysAgo(1))))
  })

  test('a missing currency fetched on two days is a line a day', async () => {
    const { popover } = await fetchedOverTwoDays()

    await expect
      .poll(() => cardsIn(popover))
      .toEqual([
        { key: `${daysAgo(7)}-JPY`, mark: 'estimate', rate: '0.0091' },
        { key: `${today()}-JPY`, mark: 'estimate', rate: '0.0091' },
      ])
  })

  test('each missing day says Fetched ✓ under its own field', async () => {
    const { popover } = await fetchedOverTwoDays()

    await openCard(popover, 'JPY', daysAgo(7))
    await expect
      .poll(() => descriptionOf(dayField(popover, 'JPY', daysAgo(7))))
      .toBe(copy.reports.guesses.fetched)

    await allRates(popover)
    await openCard(popover, 'JPY', today())
    await expect
      .poll(() => descriptionOf(dayField(popover, 'JPY', today())))
      .toBe(copy.reports.guesses.fetched)
  })

  test('a day the fetch missed is a line of its own, empty, saying why', async () => {
    const { popover } = await fetchedOverTwoDays({ JPY: { start: daysAgo(3) } })
    await openCard(popover, 'JPY', daysAgo(7))

    await expect
      .poll(() => popover.getByRole('alert').innerText())
      .toBe(copy.reports.fetch.none('JPY', [shownDay(daysAgo(7))]))
    expect(await dayField(popover, 'JPY', daysAgo(7)).inputValue()).toBe('')
  })

  test('the day that came beside a missed one fills', async () => {
    const { popover } = await fetchedOverTwoDays({ JPY: { start: daysAgo(3) } })
    await openCard(popover, 'JPY', today())

    await expect
      .poll(() => descriptionOf(dayField(popover, 'JPY', today())))
      .toBe(copy.reports.guesses.fetched)
  })

  test('a fetch marks both days of a currency its estimate', async () => {
    const { popover } = await fetchedOverTwoDays()

    await expect
      .poll(() => cardsIn(popover))
      .toEqual([
        { key: `${daysAgo(7)}-JPY`, mark: 'estimate', rate: '0.0091' },
        { key: `${today()}-JPY`, mark: 'estimate', rate: '0.0091' },
      ])
  })

  test('a fetch’s missed day stays, and the day that came is an estimate', async () => {
    const { popover } = await fetchedOverTwoDays({ JPY: { start: daysAgo(3) } })

    await expect
      .poll(() => cardsIn(popover))
      .toEqual([
        { key: `${daysAgo(7)}-JPY`, mark: 'missing', rate: null },
        { key: `${today()}-JPY`, mark: 'estimate', rate: '0.0091' },
      ])
  })

  test('a line the nearest button filled keeps its note through a fetch', async () => {
    const service = await aRateService()
    const page = await aYenAndEuroWeek(service.env)
    const popover = await openFigure(page, 'shown')

    await popover.getByRole('button', { name: copy.reports.guesses.nearest }).click()
    await openCard(popover, 'JPY', today())
    await expect.poll(() => dayField(popover, 'JPY', today()).inputValue()).toBe('0.0091')

    await allRates(popover)
    await allowOnce(popover)
    await openCard(popover, 'EUR', today())
    await expect
      .poll(() => descriptionOf(dayField(popover, 'EUR', today())))
      .toBe(copy.reports.guesses.fetched)

    await allRates(popover)
    await openCard(popover, 'JPY', today())
    expect(await descriptionOf(dayField(popover, 'JPY', today()))).toBe(
      copy.reports.guesses.savedFrom(shownDay(daysAgo(7))),
    )
  })

  test('a fetch fills over a rate refused, as it would an empty field', async () => {
    const service = await aRateService()
    const page = await aYenWeek(service.env)
    const popover = await openFigure(page, 'shown')
    await writeRate(popover, '1.7x')
    await expect
      .poll(() => popover.getByRole('alert').innerText())
      .toBe(copy.errors.codes.RATE_INVALID)

    await allRates(popover)
    await allowOnce(popover)
    await openCard(popover, 'JPY', today())

    await expect.poll(() => dayField(popover, 'JPY', today()).inputValue()).toBe('0.0091')
  })

  test('a field a fetch filled, left again, writes nothing', async () => {
    const service = await aRateService()
    const page = await aYenWeek(service.env)
    const popover = await openFigure(page, 'shown')
    await allowOnce(popover)
    await openCard(popover, 'JPY', today())
    const field = dayField(popover, 'JPY', today())
    await expect.poll(() => field.inputValue()).toBe('0.0091')

    await field.focus()
    await page.keyboard.press('Tab')
    await page.keyboard.press('Escape')
    await expect.poll(() => popover.count()).toBe(0)
    await page.keyboard.press('Control+z')

    await expect.poll(() => guessedIn(page, 'shown').count()).toBe(1)
  })

  test('typing over a filled field takes Fetched ✓ away', async () => {
    const service = await aRateService()
    const page = await aYenWeek(service.env)
    const popover = await openFigure(page, 'shown')
    await allowOnce(popover)
    await openCard(popover, 'JPY', today())
    const field = dayField(popover, 'JPY', today())
    await expect.poll(() => descriptionOf(field)).toBe(copy.reports.guesses.fetched)

    await field.press('End')
    await field.pressSequentially('2')

    await expect.poll(() => descriptionOf(field)).toBe('')
  })

  test('typing over a filled field keeps what is typed', async () => {
    const service = await aRateService()
    const page = await aYenWeek(service.env)
    const popover = await openFigure(page, 'shown')
    await allowOnce(popover)
    await openCard(popover, 'JPY', today())
    const field = dayField(popover, 'JPY', today())
    await expect.poll(() => descriptionOf(field)).toBe(copy.reports.guesses.fetched)

    await field.press('End')
    await field.pressSequentially('2')

    await expect.poll(() => field.inputValue()).toBe('0.00912')
  })

  test('an undo on a fetch over two days empties both days', async () => {
    const { page, popover } = await fetchedOverTwoDays()
    await openCard(popover, 'JPY', daysAgo(7))
    await expect
      .poll(() => descriptionOf(dayField(popover, 'JPY', daysAgo(7))))
      .toBe(copy.reports.guesses.fetched)

    await allRates(popover)
    await openCard(popover, 'JPY', today())
    await expect
      .poll(() => descriptionOf(dayField(popover, 'JPY', today())))
      .toBe(copy.reports.guesses.fetched)

    await page.keyboard.press('Control+z')

    await expect.poll(() => dayField(popover, 'JPY', today()).inputValue()).toBe('')
    await expect.poll(() => descriptionOf(dayField(popover, 'JPY', today()))).toBe('')
    await allRates(popover)
    await openCard(popover, 'JPY', daysAgo(7))
    await expect.poll(() => dayField(popover, 'JPY', daysAgo(7)).inputValue()).toBe('')
    await expect.poll(() => descriptionOf(dayField(popover, 'JPY', daysAgo(7)))).toBe('')

    await allRates(popover)
    await expect
      .poll(() => cardsIn(popover))
      .toEqual([
        { key: `${daysAgo(7)}-JPY`, mark: 'missing', rate: null },
        { key: `${today()}-JPY`, mark: 'missing', rate: null },
      ])
    // Only today's rate clears the shown figure: last week's stays guessed either way.
    await expect
      .poll(() => treeRow(page, 'Unsorted').locator('[data-cell=shown] [data-guessed]').count())
      .toBe(1)
    await twoFrames(page)
    expect(
      await treeRow(page, 'Unsorted').locator('[data-cell=shown] [data-guessed]').count(),
    ).toBe(1)
  })

  test('Control+Shift+Z after that gives back both days, each with its Fetched ✓', async () => {
    const { page, popover } = await fetchedOverTwoDays()
    await openCard(popover, 'JPY', today())
    await page.keyboard.press('Control+z')
    await expect.poll(() => dayField(popover, 'JPY', today()).inputValue()).toBe('')
    await allRates(popover)
    await openCard(popover, 'JPY', daysAgo(7))
    await expect.poll(() => dayField(popover, 'JPY', daysAgo(7)).inputValue()).toBe('')

    await allRates(popover)
    await page.keyboard.press('Control+Shift+z')

    await openCard(popover, 'JPY', daysAgo(7))
    await expect
      .poll(() => descriptionOf(dayField(popover, 'JPY', daysAgo(7))))
      .toBe(copy.reports.guesses.fetched)
    await expect.poll(() => dayField(popover, 'JPY', daysAgo(7)).inputValue()).toBe('0.0091')

    await allRates(popover)
    await openCard(popover, 'JPY', today())
    await expect
      .poll(() => descriptionOf(dayField(popover, 'JPY', today())))
      .toBe(copy.reports.guesses.fetched)
    await expect.poll(() => dayField(popover, 'JPY', today()).inputValue()).toBe('0.0091')
  })

  test('a new popover asks again: once is once', async () => {
    const service = await aRateService()
    const page = await aYenWeekAndTheOneBefore(service.env)
    await allowOnce(await openFigure(page, 'shown'))
    await expect.poll(() => guessedIn(page, 'shown').count()).toBe(0)

    const lastWeek = await openFigure(page, 'before')
    await expect.poll(() => allowButton(lastWeek).count()).toBe(0)
    await fetchThatAsks(lastWeek).click()

    await expect.poll(() => lastWeek.getByText(copy.reports.fetch.from).count()).toBe(1)
  })

  test('a rate typed before a fetch is saved first, and the fetch skips it', async () => {
    const service = await aRateService('0.0091')
    const { page } = await aWeekOfTwoGuesses(service.env)
    const popover = await openFigure(page, 'change')
    await openCard(popover, 'JPY')
    await rateField(popover, 'JPY').fill('0.0100')

    await allRates(popover)
    await allowOnce(popover)

    await expect.poll(() => service.bases()).toEqual(['EUR'])
  })

  test('a fetch skips the lines saved in the popover', async () => {
    const service = await aRateService('0.0091')
    const { page } = await aWeekOfTwoGuesses(service.env)
    const popover = await openFigure(page, 'change')
    await writeRate(popover, '0.0091', 'JPY')
    await expect.poll(() => savedUnder(popover, 'JPY').count()).toBe(1)

    await allRates(popover)
    await allowOnce(popover)

    await expect.poll(() => service.bases()).toEqual(['EUR'])
  })

  test('a save the cursor left behind does not pull it back', async () => {
    const { page } = await aWeekOfTwoGuesses()
    const popover = await openFigure(page, 'change')
    await page.waitForFunction(() => document.getAnimations().length === 0)
    await openCard(popover, 'JPY')
    const jpy = rateField(popover, 'JPY')
    await jpy.fill('0.0091')

    await allRates(popover)
    // On the Fetch, not clicking it: the ask hides what a stray cursor could land on.
    await fetchThatAsks(popover).focus()

    await expect
      .poll(() => cardsIn(popover))
      .toContainEqual({ key: `${daysAgo(7)}-JPY`, mark: 'mine', rate: '0.0091' })
    await expect.poll(() => focusedAsks(page)).toBe(true)
    await openCard(popover, 'JPY')
    await expect.poll(() => savedUnder(popover, 'JPY').count()).toBe(1)
  })

  test('a saved line shows Saved ✓ alone, with no offer to use', async () => {
    const { popover } = await missedAfterAllow({ JPY: { end: '2022-02-28' } })
    const older = copy.reports.fetch.older('JPY', 'Mon 28 Feb 2022', '0.0091')
    await openCard(popover)
    await expect.poll(() => popover.getByText(older).count()).toBe(1)
    await expect
      .poll(() => popover.getByRole('button', { name: copy.reports.fetch.use }).count())
      .toBe(1)

    await rateField(popover).fill('0.0091')
    await rateField(popover).press('Enter')

    await expect.poll(() => savedUnder(popover).count()).toBe(1)
    await expect
      .poll(() => popover.getByRole('button', { name: copy.reports.fetch.use }).count())
      .toBe(0)
    await expect.poll(() => popover.getByRole('alert').count()).toBe(0)
    await expect.poll(() => popover.getByText(older).count()).toBe(0)
  })

  test('Ctrl+Z takes the fetched rates back', async () => {
    const service = await aRateService()
    const page = await aYenWeek(service.env)
    await allowOnce(await openFigure(page, 'shown'))
    await expect.poll(() => guessedIn(page, 'shown').count()).toBe(0)

    await page.keyboard.press('Control+z')

    await expect.poll(() => guessedIn(page, 'shown').count()).toBe(1)
  })

  test('a service that fails leaves the popover open', async () => {
    const service = await aRateService('0.0091', 500)
    const page = await aYenWeek(service.env)
    const popover = await openFigure(page, 'shown')
    await allowOnce(popover)
    await openCard(popover)
    await expect
      .poll(() => popover.getByRole('alert').innerText())
      .toBe(copy.errors.codes.RATES_NOT_FETCHED)

    await expect.poll(() => popover.count()).toBe(1)
  })

  test('a fetch that missed one currency fills the other beside its line', async () => {
    const { popover } = await missedAfterAllow({ EUR: { status: 500 } }, aYenAndEuroWeek)
    await openCard(popover, 'JPY', today())

    await expect.poll(() => dayField(popover, 'JPY', today()).inputValue()).toBe('0.0091')
    await allRates(popover)
    await openCard(popover, 'EUR', today())
    expect(await dayField(popover, 'EUR', today()).inputValue()).toBe('')
  })

  test('and its reason is the service it couldn’t reach', async () => {
    const { popover } = await missedAfterAllow({ EUR: { status: 500 } }, aYenAndEuroWeek)
    await expect
      .poll(() => cardsIn(popover))
      .toContainEqual({ key: `${today()}-JPY`, mark: 'estimate', rate: '0.0091' })

    expect(await popover.getByRole('alert').count()).toBe(0)
    await openCard(popover, 'EUR', today())

    await expect
      .poll(() => popover.getByRole('alert').innerText())
      .toBe(copy.errors.codes.RATES_NOT_FETCHED)
  })

  test('the cursor is on the card left asking', async () => {
    const { page, popover } = await missedAfterAllow({ EUR: { status: 500 } }, aYenAndEuroWeek)
    await expect
      .poll(() => cardsIn(popover))
      .toContainEqual({ key: `${today()}-JPY`, mark: 'estimate', rate: '0.0091' })

    await expect.poll(() => focusedId(page)).toBe(`card-${today()}-EUR`)
  })

  test('the currency that came is written, and its line goes for good', async () => {
    const { page, popover } = await missedAfterAllow({ EUR: { status: 500 } }, aYenAndEuroWeek)
    await openCard(popover, 'JPY', today())
    await expect.poll(() => dayField(popover, 'JPY', today()).inputValue()).toBe('0.0091')
    await page.keyboard.press('Escape')

    await expect
      .poll(async () => {
        const again = await openFigure(page, 'shown')
        const cards = await cardsIn(again)
        await page.keyboard.press('Escape')
        return cards
      })
      .toEqual([
        { key: `${today()}-EUR`, mark: 'missing', rate: null },
        { key: `${today()}-JPY`, mark: 'estimate', rate: '0.0091' },
      ])
  })

  test('a fetch that reached nothing leaves every line with its reason', async () => {
    const { page, popover } = await missedAfterAllow(
      { JPY: { status: 500 }, EUR: { status: 500 } },
      aYenAndEuroWeek,
    )
    await expect.poll(() => focusedId(page)).toMatch(/^card-/)

    expect(await popover.getByRole('alert').count()).toBe(0)
    await openCard(popover, 'JPY', today())
    await expect
      .poll(() => popover.getByRole('alert').innerText())
      .toBe(copy.errors.codes.RATES_NOT_FETCHED)

    await allRates(popover)
    await openCard(popover, 'EUR', today())
    await expect
      .poll(() => popover.getByRole('alert').innerText())
      .toBe(copy.errors.codes.RATES_NOT_FETCHED)
  })

  test('a try again asks only for what missed', async () => {
    const { popover, service } = await missedAfterAllow({ EUR: { status: 500 } }, aYenAndEuroWeek)
    await openCard(popover, 'JPY', today())
    await expect.poll(() => dayField(popover, 'JPY', today()).inputValue()).toBe('0.0091')
    const already = service.bases().length

    await allRates(popover)
    service.answer({})
    await allowOnce(popover)

    await expect.poll(() => service.bases().slice(already)).toEqual(['EUR'])
  })

  test('an undo forgets what the fetch missed, so a try again asks the undone day too', async () => {
    const { page, popover, service } = await missedAfterAllow(
      { EUR: { status: 500 } },
      aYenAndEuroWeek,
    )
    await openCard(popover, 'JPY', today())
    const jpy = dayField(popover, 'JPY', today())
    await expect.poll(() => jpy.inputValue()).toBe('0.0091')
    const already = service.bases().length

    await jpy.click()
    await page.keyboard.press('Control+z')
    await expect.poll(() => jpy.inputValue()).toBe('')

    await allRates(popover)
    service.answer({})
    await allowOnce(popover)

    await expect.poll(() => service.bases().slice(already).sort()).toEqual(['EUR', 'JPY'])
  })

  test('a try again that fills the last line leaves only Done', async () => {
    const { popover, service } = await missedAfterAllow({ EUR: { status: 500 } }, aYenAndEuroWeek)
    await openCard(popover, 'JPY', today())
    await expect.poll(() => dayField(popover, 'JPY', today()).inputValue()).toBe('0.0091')

    await allRates(popover)
    service.answer({})
    await allowOnce(popover)

    await expect.poll(() => textsOf(footButtons(popover))).toEqual([copy.reports.guesses.done])
  })

  test('a day with nothing published in its week offers the last rate before it', async () => {
    const service = await aRateService('0.0091', 200, { JPY: { end: '2022-02-28' } })
    const page = await aYenWeek(service.env)
    const popover = await openFigure(page, 'shown')
    await allowOnce(popover)
    await openCard(popover)

    // An offer, not a refusal: said in the field's note, with no alert.
    await expect
      .poll(() =>
        popover.getByText(copy.reports.fetch.older('JPY', 'Mon 28 Feb 2022', '0.0091')).count(),
      )
      .toBe(1)
    await expect.poll(() => popover.getByRole('alert').count()).toBe(0)
  })

  test('and a Use it button under it', async () => {
    const { popover } = await missedAfterAllow({ JPY: { end: '2022-02-28' } })
    await openCard(popover)

    await expect
      .poll(() => popover.getByRole('button', { name: copy.reports.fetch.use }).count())
      .toBe(1)
  })

  test('Use it fills the field with the older rate', async () => {
    const { popover } = await missedAfterAllow({ JPY: { end: '2022-02-28' } })
    await openCard(popover)
    await expect
      .poll(() => popover.getByRole('button', { name: copy.reports.fetch.use }).count())
      .toBe(1)

    await popover.getByRole('button', { name: copy.reports.fetch.use }).click()

    await expect.poll(() => dayField(popover, 'JPY', today()).inputValue()).toBe('0.0091')
  })

  test('a line Use it filled says the day its rate is from', async () => {
    const { popover } = await missedAfterAllow({ JPY: { end: '2022-02-28' } })
    await openCard(popover)
    await expect
      .poll(() => popover.getByRole('button', { name: copy.reports.fetch.use }).count())
      .toBe(1)

    await popover.getByRole('button', { name: copy.reports.fetch.use }).click()

    await expect
      .poll(() => descriptionOf(dayField(popover, 'JPY', today())))
      .toBe(copy.reports.guesses.savedFrom('Mon 28 Feb 2022'))
  })

  test('a line Use it filled offers it no more', async () => {
    const { popover } = await missedAfterAllow({ JPY: { end: '2022-02-28' } })
    await openCard(popover)
    await expect
      .poll(() => popover.getByRole('button', { name: copy.reports.fetch.use }).count())
      .toBe(1)

    await popover.getByRole('button', { name: copy.reports.fetch.use }).click()
    await expect.poll(() => dayField(popover, 'JPY', today()).inputValue()).toBe('0.0091')

    expect(await popover.getByRole('button', { name: copy.reports.fetch.use }).count()).toBe(0)
  })

  test('the figure Use it wrote is dotted', async () => {
    const { page, popover } = await missedAfterAllow({ JPY: { end: '2022-02-28' } })
    await openCard(popover)
    await expect
      .poll(() => popover.getByRole('button', { name: copy.reports.fetch.use }).count())
      .toBe(1)

    await popover.getByRole('button', { name: copy.reports.fetch.use }).click()

    await expect.poll(() => guessedIn(page, 'shown').count()).toBe(0)
    await expectDotted(page, treeRow(page, 'Unsorted').locator('[data-cell=shown] [data-look]'))
  })

  test('Use it on one day fills that day only', async () => {
    const { popover } = await fetchedOverTwoDays({ JPY: { end: '2022-02-28' } })
    await openCard(popover, 'JPY', daysAgo(7))
    await expect
      .poll(() => popover.getByRole('button', { name: copy.reports.fetch.use }).count())
      .toBe(1)

    await popover.getByRole('button', { name: copy.reports.fetch.use }).click()
    await expect.poll(() => dayField(popover, 'JPY', daysAgo(7)).inputValue()).toBe('0.0091')

    await allRates(popover)
    await openCard(popover, 'JPY', today())
    expect(await dayField(popover, 'JPY', today()).inputValue()).toBe('')
    await expect
      .poll(() => popover.getByRole('button', { name: copy.reports.fetch.use }).count())
      .toBe(1)
  })

  test('Use it on a page fills its day, and the cursor stays in its field', async () => {
    const { page, popover } = await missedAfterAllow(
      { JPY: { end: '2022-02-28' }, EUR: { status: 500 } },
      aYenAndEuroWeek,
    )
    await openCard(popover, 'JPY', today())
    await popover.getByRole('button', { name: copy.reports.fetch.use }).click()

    await expect.poll(() => dayField(popover, 'JPY', today()).inputValue()).toBe('0.0091')
    await expect.poll(() => focusedId(page)).toBe(`guess-${today()}-JPY`)

    await allRates(popover)
    await expect
      .poll(() => cardsIn(popover))
      .toEqual([
        { key: `${today()}-EUR`, mark: 'missing', rate: null },
        { key: `${today()}-JPY`, mark: 'estimate', rate: '0.0091' },
      ])
  })

  test('a currency with no rate on or before the day has none to offer', async () => {
    const { popover } = await missedAfterAllow({ JPY: { end: null } })
    await openCard(popover)

    await expect
      .poll(() => popover.getByRole('alert').innerText())
      .toBe(copy.reports.fetch.none('JPY', [shownDay(today())]))
  })

  test('and no Use it button', async () => {
    const { popover } = await missedAfterAllow({ JPY: { end: null } })
    await openCard(popover)
    await expect
      .poll(() => popover.getByRole('alert').innerText())
      .toBe(copy.reports.fetch.none('JPY', [shownDay(today())]))

    await expect
      .poll(() => popover.getByRole('button', { name: copy.reports.fetch.use }).count())
      .toBe(0)
  })

  test('a fetch that missed everything leaves the cursor on its first card, and Escape closes', async () => {
    const { page, popover } = await missedAfterAllow(
      { JPY: { status: 500 }, EUR: { status: 500 } },
      aYenAndEuroWeek,
    )
    await expect.poll(() => focusedId(page)).toBe(`card-${today()}-EUR`)

    await page.keyboard.press('Escape')

    await expect.poll(() => popover.count()).toBe(0)
  })

  test('a currency that came leaves no nearest rates to use', async () => {
    const { popover } = await missedAfterAllow({ EUR: { status: 500 } }, aYenAndEuroWeek)
    await openCard(popover, 'JPY', today())
    await expect.poll(() => dayField(popover, 'JPY', today()).inputValue()).toBe('0.0091')

    await allRates(popover)
    await expect
      .poll(() => popover.getByRole('button', { name: copy.reports.guesses.nearest }).count())
      .toBe(0)
  })

  test('a refused rate’s words give way to a fetch that missed', async () => {
    const service = await aRateService('0.0091', 500)
    const page = await aYenWeek(service.env)
    const popover = await openFigure(page, 'shown')
    await openCard(popover)
    const field = rateField(popover)
    await field.fill('1.7x')
    await field.press('Enter')
    await expect
      .poll(() => popover.getByRole('alert').innerText())
      .toBe(copy.errors.codes.RATE_INVALID)

    await allRates(popover)
    await allowOnce(popover)
    await openCard(popover)

    await expect
      .poll(() => popover.getByRole('alert').innerText())
      .toBe(copy.errors.codes.RATES_NOT_FETCHED)
  })

  test('a click on another control while a fetch waits closes it', async () => {
    const service = await aRateService('0.0091', 500)
    const page = await aYenWeek(service.env)
    const popover = await openFigure(page, 'shown')
    await fetchThatAsks(popover).click()
    await allowButton(popover).click()

    // The failed ask answers after 150 ms: this click lands while it is still on its way.
    await page.getByRole('button', { name: copy.reports.week.before }).click()

    await expect.poll(() => popover.count()).toBe(0)
  })

  test('a click on nothing while a fetch waits gives the tree the cursor', async () => {
    const service = await aRateService('0.0091', 500)
    const page = await aYenWeek(service.env)
    const popover = await openFigure(page, 'shown')
    await fetchThatAsks(popover).click()
    await allowButton(popover).click()

    // The total is no control: the click gives the tree the cursor, as main's click away does.
    await page.getByText(copy.reports.tree.total, { exact: true }).click()

    await expect.poll(() => popover.count()).toBe(0)
    await expect.poll(() => focusedLabel(page)).toBe(copy.reports.tree.label)
    await expect.poll(() => focusedLabel(page)).toBe(copy.reports.tree.label)
  })

  test('with the switch on, the figure offers the Fetch rates button', async () => {
    const { popover } = await aSwitchedWeek([true])

    await expect.poll(() => fetchButton(popover).count()).toBe(1)
  })

  test('and no ask first', async () => {
    const { popover } = await aSwitchedWeek([true])

    await expect.poll(() => fetchThatAsks(popover).count()).toBe(0)
  })

  test('with the switch on, the button fills the field', async () => {
    const { popover } = await aSwitchedWeek([true])

    await fetchButton(popover).click()
    await openCard(popover)

    await expect
      .poll(() => descriptionOf(dayField(popover, 'JPY', today())))
      .toBe(copy.reports.guesses.fetched)
  })

  test('the button fetches, and the figure stops guessing', async () => {
    const { page, popover } = await aSwitchedWeek([true])

    await fetchButton(popover).click()

    await expect.poll(() => guessedIn(page, 'shown').count()).toBe(0)
  })

  test('the button asks the service once', async () => {
    const { page, popover, service } = await aSwitchedWeek([true])

    await fetchButton(popover).click()

    await expect.poll(() => guessedIn(page, 'shown').count()).toBe(0)
    expect(service.asked()).toBe(1)
  })

  test('a fetch that missed says why on the line', async () => {
    const { popover } = await aSwitchedWeek([true], { JPY: { status: 500 } })

    await fetchButton(popover).click()
    await openCard(popover)

    await expect
      .poll(() => popover.getByRole('alert').innerText())
      .toBe(copy.errors.codes.RATES_NOT_FETCHED)
  })

  test('the switch off again, the figure asks first', async () => {
    const { popover } = await aSwitchedWeek([true, false])

    await expect.poll(() => fetchThatAsks(popover).count()).toBe(1)
  })

  test('and opening the ask sends nothing', async () => {
    const { popover, service } = await aSwitchedWeek([true, false])

    await fetchThatAsks(popover).click()

    await expect.poll(() => popover.getByText(copy.reports.fetch.from).count()).toBe(1)
    expect(service.asked()).toBe(0)
  })

  test('Always allow writes the rates, and the figure stops guessing', async () => {
    const { page } = await missedAfterAllow({}, aYenWeek, allowAlways)

    await expect.poll(() => guessedIn(page, 'shown').count()).toBe(0)
  })

  test('and asks the service once', async () => {
    const { page, service } = await missedAfterAllow({}, aYenWeek, allowAlways)

    await expect.poll(() => guessedIn(page, 'shown').count()).toBe(0)
    expect(service.asked()).toBe(1)
  })

  test('and turns Look up rates online on', async () => {
    const { page } = await missedAfterAllow({}, aYenWeek, allowAlways)

    await expect.poll(() => guessedIn(page, 'shown').count()).toBe(0)
    const rates = await ratesSwitchIn(page)

    await expect.poll(() => rates.isChecked()).toBe(true)
  })

  test('Always allow fills the field too', async () => {
    const { popover } = await missedAfterAllow({}, aYenWeek, allowAlways)
    await openCard(popover)

    await expect
      .poll(() => descriptionOf(dayField(popover, 'JPY', today())))
      .toBe(copy.reports.guesses.fetched)
  })

  test('a fetch that failed leaves Look up rates online on', async () => {
    const { page, popover } = await missedAfterAllow(
      { JPY: { status: 500 } },
      aYenWeek,
      allowAlways,
    )
    await openCard(popover)
    await expect
      .poll(() => popover.getByRole('alert').innerText())
      .toBe(copy.errors.codes.RATES_NOT_FETCHED)

    const rates = await ratesSwitchIn(page)

    await expect.poll(() => rates.isChecked()).toBe(true)
  })

  test('and the button stands in place of the ask in that popover', async () => {
    const { popover } = await missedAfterAllow({ JPY: { status: 500 } }, aYenWeek, allowAlways)
    await openCard(popover)
    await expect
      .poll(() => popover.getByRole('alert').innerText())
      .toBe(copy.errors.codes.RATES_NOT_FETCHED)

    await allRates(popover)
    await expect.poll(() => fetchButton(popover).count()).toBe(1)
    await expect.poll(() => fetchThatAsks(popover).count()).toBe(0)
  })

  test('and the next figure fetches without asking', async () => {
    const { page, popover, service } = await missedAfterAllow(
      { JPY: { status: 500 } },
      aYenWeek,
      allowAlways,
    )
    await openCard(popover)
    await expect
      .poll(() => popover.getByRole('alert').innerText())
      .toBe(copy.errors.codes.RATES_NOT_FETCHED)
    await page.keyboard.press('Escape')
    await expect.poll(() => popover.count()).toBe(0)

    const again = await openFigure(page, 'shown')

    await expect.poll(() => fetchButton(again).count()).toBe(1)
    await expect.poll(() => fetchThatAsks(again).count()).toBe(0)
    await fetchButton(again).click()
    await expect.poll(() => service.asked()).toBe(2)
  })

  test('a missing card’s page offers no nearest rates though another line borrows', async () => {
    const page = await aYenAndEuroWeek({})
    const popover = await openFigure(page, 'shown')
    await openCard(popover, 'EUR', today())

    await expect.poll(() => fetchThatAsks(popover).isVisible()).toBe(true)
    expect(await nearestButton(popover).count()).toBe(0)
  })

  test('a page’s Fetch asks its own day, and leaves the other day missing', async () => {
    const service = await aRateService()
    const page = await aYenWeekAndTheOneBefore(service.env)
    const popover = await openFigure(page, 'change')
    await openCard(popover, 'JPY', today())

    await allowOnce(popover)
    await allRates(popover)

    await expect
      .poll(() => cardsIn(popover))
      .toEqual([
        { key: `${daysAgo(7)}-JPY`, mark: 'missing', rate: null },
        { key: `${today()}-JPY`, mark: 'estimate', rate: '0.0091' },
      ])
  })

  test('a page’s Fetch asks one currency, and leaves the borrowed line as it was', async () => {
    const service = await aRateService()
    const page = await aYenAndEuroWeek(service.env)
    const popover = await openFigure(page, 'shown')
    await openCard(popover, 'EUR', today())

    await allowOnce(popover)
    await allRates(popover)

    await expect
      .poll(() => cardsIn(popover))
      .toContainEqual({ key: `${today()}-EUR`, mark: 'estimate', rate: '0.0091' })
    await expect
      .poll(() => cardsIn(popover))
      .toContainEqual({ key: `${today()}-JPY`, mark: 'borrowed', rate: '0.0091' })
    expect(service.bases()).toEqual(['EUR'])
  })

  test('a page’s Fetch that missed says why, with Use it', async () => {
    const service = await aRateService('0.0091', 200, { JPY: { end: '2022-02-28' } })
    const page = await aYenWeek(service.env)
    const popover = await openFigure(page, 'shown')
    await openCard(popover)

    await allowOnce(popover)

    await expect
      .poll(() =>
        popover.getByText(copy.reports.fetch.older('JPY', 'Mon 28 Feb 2022', '0.0091')).count(),
      )
      .toBe(1)
    await expect
      .poll(() => popover.getByRole('button', { name: copy.reports.fetch.use }).count())
      .toBe(1)
  })

  test('after a page’s miss, the overview’s Fetch asks both days not saved', async () => {
    const service = await aRateService('0.0091', 200, { JPY: { end: '2022-02-28' } })
    const page = await aYenAndEuroWeek(service.env)
    const popover = await openFigure(page, 'shown')
    await openCard(popover, 'JPY', today())
    const older = copy.reports.fetch.older('JPY', 'Mon 28 Feb 2022', '0.0091')

    await allowOnce(popover)
    await expect.poll(() => popover.getByText(older).count()).toBe(1)

    const after = service.bases().length
    await allRates(popover)
    await allowOnce(popover)

    await expect.poll(() => service.bases().slice(after).sort()).toEqual(['EUR', 'JPY'])
    await expect
      .poll(() => cardsIn(popover))
      .toContainEqual({ key: `${today()}-EUR`, mark: 'estimate', rate: '0.0091' })
  })

  test('a page’s fetch keeps the other lines missed', async () => {
    const { popover, service } = await missedAfterAllow(
      { JPY: { status: 500 }, EUR: { status: 500 } },
      aYenAndEuroWeek,
    )
    await openCard(popover, 'JPY', today())

    service.answer({ EUR: { status: 500 } })
    await allowOnce(popover)

    await expect.poll(() => dayField(popover, 'JPY', today()).inputValue()).toBe('0.0091')

    await allRates(popover)
    await openCard(popover, 'EUR', today())
    await expect
      .poll(() => popover.getByRole('alert').innerText())
      .toBe(copy.errors.codes.RATES_NOT_FETCHED)
  })

  test('after a page’s call the cursor is in its field', async () => {
    const service = await aRateService()
    const page = await aYenWeekAndTheOneBefore(service.env)
    const popover = await openFigure(page, 'change')
    await openCard(popover, 'JPY', today())

    await allowOnce(popover)

    await expect.poll(() => focusedId(page)).toBe(`guess-${today()}-JPY`)
  })

  test('a page’s Fetch with no day left sends nothing', async () => {
    const { page, popover, service } = await aSwitchedWeek([true])
    await openCard(popover)
    await dayField(popover, 'JPY', today()).fill('0.0091')

    await fetchButton(popover).click()

    await expect
      .poll(() => descriptionOf(dayField(popover, 'JPY', today())))
      .toBe(copy.reports.guesses.saved)
    await expect.poll(() => popover.getByRole('alert').count()).toBe(0)
    await expect.poll(() => focusedId(page)).toBe(`guess-${today()}-JPY`)

    await allRates(popover)
    await expect
      .poll(() => cardsIn(popover))
      .toEqual([{ key: `${today()}-JPY`, mark: 'mine', rate: '0.0091' }])
    expect(service.asked()).toBe(0)
  })
})

describe('a rate into the home currency I chose', () => {
  test('a yen spend with no rate counts at the rate I type for it, in EUR', async () => {
    const { page } = await launch(aHome())
    await chooseHome(page, 'EUR')
    await yenFromCash(page)
    await page.setViewportSize({ width: 1440, height: 900 })
    await goTo(page, 'Reports')

    const popover = await openFigure(page, 'shown')
    await writeRate(popover, '0.0062', 'JPY')

    await expect
      .poll(() => treeRow(page, 'Unsorted').locator('[data-cell=shown]').innerText())
      .toBe('9.30')
  })
})

describe('free yen, whose rate must be the day it came', () => {
  /** A week whose yen came free thirty days back, and 1,500 of it spent today. */
  async function aFreeYenWeek(): Promise<Page> {
    const { page } = await launch(aHome())
    await addAccount(page, 'suica', 'cash', 'JPY')
    await openComposer(page)
    await page.fill(AMOUNT, '10000 jpy')
    await page.fill(`${WRITE} input[name=description]`, 'Gift')
    await pickPath(page, `${WRITE} input[name=to]`, 'suica')
    await pickPath(page, `${WRITE} input[name=from]`, 'gifts')
    await page.fill(`${WRITE} input[name=date]`, daysAgo(30))
    await page.press(AMOUNT, 'Enter')
    await page.keyboard.press('Escape')
    await page.waitForSelector(WRITE, { state: 'detached' })
    await expect.poll(() => rows(page)).toHaveLength(1)

    await yenFromCash(page, today(), false)
    await page.setViewportSize({ width: 1440, height: 900 })
    await goTo(page, 'Reports')
    return page
  }

  test('the first ask names the day the money came', async () => {
    const page = await aFreeYenWeek()
    const popover = await openFigure(page, 'shown')
    await openCard(popover)

    await expect
      .poll(() => labelsOf(popover))
      .toEqual([copy.reports.guesses.came('JPY', 'CAD', shownDay(daysAgo(30)))])
  })

  test('one rate typed there makes the figure what my yen cost me', async () => {
    const page = await aFreeYenWeek()
    const popover = await openFigure(page, 'shown')

    await writeAndClose(popover, '0.0091')

    const shown = treeRow(page, 'Unsorted').locator('[data-cell=shown]')
    await expect.poll(() => shown.locator('[data-guessed]').count()).toBe(0)
    await expect.poll(() => shown.locator('[data-converted]').count()).toBe(1)

    const sure = await openUsed(page, 'shown')
    await expect.poll(async () => (await cardsIn(sure)).map((card) => card.mark)).toEqual(['cost'])
  })

  test('a cost card’s page says what my yen cost me, and where to see it', async () => {
    const page = await aFreeYenWeek()
    const popover = await openFigure(page, 'shown')
    await writeAndClose(popover, '0.0091')

    const sure = await openUsed(page, 'shown')
    await openSure(sure)

    await expect
      .poll(() => sure.locator('[data-from]').innerText())
      .toBe(copy.reports.used.cost('JPY'))
    await expect
      .poll(() => sure.locator('[data-where]').innerText())
      .toBe(copy.reports.used.costsIn('JPY'))
  })
})

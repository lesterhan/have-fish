// A yen spend a card kept to CAD paid, in the built app: the line asks what the card was charged,
// the row reads the yen, the card says the dollars and the rate, and the card owes the dollars,
// and Reports counts them.

import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { addDays, calendarDateAt } from '@have-fish/core/calendar-date'
import type { Locator, Page } from 'playwright-core'
import { describe, expect, onTestFinished, test } from 'vitest'
import { copy } from '../copy'
import {
  AMOUNT,
  accountLines,
  addAccount,
  aHome,
  BEHIND,
  CONVERTED,
  chip,
  chooseHome,
  convertedLine,
  daysAgo,
  focusedId,
  focusedIn,
  focusedLabel,
  focusedName,
  fromWallet,
  goTo,
  headingsOver,
  launch,
  openChip,
  openComposer,
  openSelected,
  PANE,
  pickPath,
  type Running,
  reportSums,
  reportTree,
  rows,
  shownDay,
  spendCells,
  treeRow,
  twoFrames,
  WRITE,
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

/** The Unsorted row's `cell` figure clicked, and the popover it opens. */
async function openFigure(page: Page, cell: string): Promise<Locator> {
  await treeRow(page, 'Unsorted').locator(`[data-cell=${cell}] [data-guessed]`).click()
  return guesses(page)
}

/** The rate typed in the popover's field, or the field of `currency`, and Enter. */
async function writeRate(popover: Locator, rate: string, currency?: string) {
  const field =
    currency === undefined
      ? popover.getByRole('textbox')
      : popover.getByRole('textbox', { name: asking(currency) })
  await field.fill(rate)
  await field.press('Enter')
}

/** The popover's fields' labels, in the order they show. */
const labelsOf = (popover: Locator) => popover.locator('label').allInnerTexts()

/** The note under a line's field that says it was saved: one, or none. */
const savedUnder = (popover: Locator, currency?: string): Locator => {
  const lines = popover.getByRole('listitem')
  if (currency === undefined) return lines.getByText(copy.reports.guesses.saved)
  // The field is found from the page: a filter's `has` is re-rooted inside each line.
  const field = popover.page().getByRole('textbox', { name: asking(currency) })
  return lines.filter({ has: field }).getByText(copy.reports.guesses.saved)
}

/** A rate written as writeRate does, then, once saved, the popover closed with Escape. */
async function writeAndClose(popover: Locator, rate: string, currency?: string): Promise<void> {
  await writeRate(popover, rate, currency)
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
  popover.getByRole('textbox').evaluateAll((all) =>
    all.map((one) => ({
      label: (one as HTMLInputElement).labels?.[0]?.innerText ?? '',
      hint: (one as HTMLInputElement).placeholder,
    })),
  )

/** Each of `found`'s texts, its white space read as one space. */
const textsOf = (found: Locator) =>
  found.evaluateAll((all) => all.map((one) => (one.textContent ?? '').replace(/\s+/g, ' ').trim()))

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

/** `figure` underlined dashed, in the muted colour: an estimate. */
async function expectDashed(page: Page, figure: Locator) {
  const muted = await paintOf(page, '--color-muted')
  await expect
    .poll(() => underlineOf(figure))
    .toEqual({ line: 'underline', style: 'dashed', colour: muted })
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

/** What the stand-in answers for a currency: a failed status, or the last day it published. */
type Answers = Record<string, { status?: number; end?: string | null }>

/**
 * frankfurter.dev's stand-in: `rate` CAD for one of any currency each day asked, or `status`.
 * `by` names, per asked base, a failed `status` or the `end` of what it published; its coverage
 * answers that end, or 422 for none.
 */
async function aRateService(rate = '0.0091', status = 200, by: Answers = {}) {
  let asked = 0
  let answers = by
  const askedBases: string[] = []
  const server = createServer((request, response) => {
    asked += 1
    const at = new URL(request.url ?? '', 'http://127.0.0.1')
    const base = at.searchParams.get('base') ?? ''
    const quotes = at.searchParams.get('quotes') ?? ''
    const one = answers[base]
    const failed = one?.status ?? status
    if (failed !== 200) {
      // A failed request answers after a moment, as a network's failure does: the app's wait shows.
      setTimeout(() => {
        if (response.destroyed) return
        response.writeHead(failed)
        response.end()
      }, 150)
      return
    }
    const end = one?.end
    if (at.pathname.endsWith('/coverage')) {
      if (end === undefined || end === null) {
        response.writeHead(422)
        response.end()
        return
      }
      response.writeHead(200, { 'content-type': 'application/json' })
      response.end(`{"end_date":"${end}"}`)
      return
    }
    askedBases.push(base)
    const from = at.searchParams.get('from') ?? ''
    const to = at.searchParams.get('to') ?? ''
    // A currency in `by` with an end publishes only days up to it; the rest cover every day asked.
    const last = end === undefined ? to : end
    const rates = []
    for (let day = from; last !== null && day <= last; day = addDays(day, 1)) {
      rates.push(`{"date":"${day}","base":"${base}","quote":"${quotes}","rate":${rate}}`)
    }
    response.writeHead(200, { 'content-type': 'application/json' })
    response.end(`[${rates.join(',')}]`)
  })
  server.listen(0, '127.0.0.1')
  await new Promise((resolve) => server.once('listening', resolve))
  onTestFinished(
    () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections()
        server.close(() => resolve())
      }),
  )
  const { port } = server.address() as AddressInfo
  return {
    env: { HAVE_FISH_RATES_URL: `http://127.0.0.1:${port}/v2/rates` },
    asked: () => asked,
    /** Each rates ask's base, in the order asked; a coverage ask names none. */
    bases: () => askedBases,
    /** What it answers from now on, for every request after it. */
    answer: (next: Answers) => {
      answers = next
    },
  }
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

  test('a rate I typed is marked with no line', async () => {
    const { page } = await aTypedWeek()

    await flip(page)

    await expect.poll(() => textsOf(amountLine(page))).toEqual(['13.65'])
    await expectNoLine(amountLine(page).locator('[data-look]'))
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
  ): Promise<Locator> {
    const popover = await openFigure(page, write)
    await writeAndClose(popover, '0.0091')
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

    await expect.poll(() => popover.getByRole('textbox').count()).toBe(1)
    await expect
      .poll(() =>
        popover
          .getByRole('textbox', {
            name: asking('JPY'),
          })
          .count(),
      )
      .toBe(1)
  })

  test('the cursor is in its first field', async () => {
    const page = await aYenWeek()
    await openFigure(page, 'shown')

    await expect.poll(() => focusedIn(page)).toBe(`${copy.reports.guesses.label} INPUT`)
  })

  test('the change asks once for both weeks’ yen', async () => {
    const page = await aYenWeekAndTheOneBefore()

    const popover = await openFigure(page, 'change')

    await expect.poll(() => labelsOf(popover)).toEqual([expect.stringMatching(asking('JPY'))])
  })

  test('the same yen both weeks: the change reads same, and is underlined', async () => {
    const page = await aYenWeekAndTheOneBefore()

    await expect
      .poll(() => textsOf(treeRow(page, 'Unsorted').locator('[data-cell=change] [data-guessed]')))
      .toEqual([copy.reports.tree.change.same])
  })

  test('the change writes its yen rate for last week’s day', async () => {
    const page = await aYenWeekAndTheOneBefore()

    const popover = await figureOnceWritten(page, 'change', 'before', 'shown')

    await expect
      .poll(() => fieldsOf(popover))
      .toEqual([borrowedLine(today(), '0.0091', daysAgo(7))])
  })

  test('this week’s figure writes today, and last week borrows it', async () => {
    const page = await aYenWeekAndTheOneBefore()

    const popover = await figureOnceWritten(page, 'shown', 'shown', 'before')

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

  test('a rate I typed: the figure has no line', async () => {
    const page = await aYenWeek()
    const popover = await openFigure(page, 'shown')

    await writeRate(popover, '0.0091')

    await expect
      .poll(() => treeRow(page, 'Unsorted').locator('[data-cell=shown] [data-guessed]').count())
      .toBe(0)
    await expectNoLine(treeRow(page, 'Unsorted').locator('[data-cell=shown] [data-look]'))
  })

  test('a rate written for last week is borrowed by this week', async () => {
    const page = await aYenWeekAndTheOneBefore()

    const popover = await figureOnceWritten(page, 'before', 'before', 'shown')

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
    await expect.poll(() => popover.getByRole('textbox').inputValue()).toBe('1.7x')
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
    await popover.getByRole('textbox').fill('0.0091')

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
    await expect.poll(() => popover.getByRole('textbox').count()).toBe(1)
    await expect
      .poll(() =>
        popover
          .getByRole('textbox', {
            name: asking('JPY'),
          })
          .count(),
      )
      .toBe(1)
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
    await expect.poll(() => popover.getByRole('textbox').inputValue()).toBe('0.0091')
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

  test('Enter moves the cursor to the next line still asking', async () => {
    const { page } = await aWeekOfTwoGuesses()
    const popover = await openFigure(page, 'change')

    await writeRate(popover, '0.0091', 'JPY')

    await expect.poll(() => focusedId(page)).toBe(`guess-${today()}-EUR`)
  })

  test('Tab saves the rate and Saved ✓ shows under it', async () => {
    const { page } = await aWeekOfTwoGuesses()
    const popover = await openFigure(page, 'change')
    const jpy = popover.getByRole('textbox', { name: asking('JPY') })

    await jpy.fill('0.0091')
    await jpy.press('Tab')

    await expect.poll(() => savedUnder(popover, 'JPY').count()).toBe(1)
    await expect.poll(() => savedUnder(popover, 'EUR').count()).toBe(0)
  })

  test('Tab from an empty field saves nothing and says nothing', async () => {
    const { page } = await aWeekOfTwoGuesses()
    const popover = await openFigure(page, 'change')

    await popover.getByRole('textbox', { name: asking('JPY') }).press('Tab')
    await twoFrames(page)

    await expect.poll(() => savedUnder(popover).count()).toBe(0)
    await expect.poll(() => popover.getByRole('alert').count()).toBe(0)
  })

  test('a click away saves the rate and closes', async () => {
    const page = await aYenWeek()
    const popover = await openFigure(page, 'shown')
    await popover.getByRole('textbox').fill('0.0091')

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

    const field = popover.getByRole('textbox')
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

    await popover.getByRole('textbox', { name: asking('EUR') }).fill('1.5')
    await page.keyboard.press('Escape')
    await expect.poll(() => popover.count()).toBe(0)

    const again = await openFigure(page, 'change')

    await expect.poll(() => labelsOf(again)).toEqual([expect.stringMatching(asking('EUR'))])
  })

  test('every line saved: the foot is one Done', async () => {
    const page = await aYenWeek()
    const popover = await openFigure(page, 'shown')

    await writeRate(popover, '0.0091')

    await expect.poll(() => popover.getByRole('button').count()).toBe(1)
    await expect
      .poll(() => popover.getByRole('button').first().innerText())
      .toBe(copy.reports.guesses.done)
  })

  test('Done takes the cursor once the last rate saves', async () => {
    const page = await aYenWeek()
    const popover = await openFigure(page, 'shown')

    await writeRate(popover, '0.0091')

    await expect.poll(() => focusedIn(page)).toBe(`${copy.reports.guesses.label} BUTTON`)
  })

  test('Enter on Done closes the popover and the tree takes the cursor', async () => {
    const page = await aYenWeek()
    const popover = await openFigure(page, 'shown')
    await writeRate(popover, '0.0091')
    await expect.poll(() => focusedIn(page)).toBe(`${copy.reports.guesses.label} BUTTON`)

    await page.keyboard.press('Enter')

    await expect.poll(() => popover.count()).toBe(0)
    await expect.poll(() => focusedLabel(page)).toBe(copy.reports.tree.label)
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
    await popover.getByRole('textbox', { name: asking('EUR') }).fill('abc')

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
  /** Unsorted, the tree's only row, selected with ↓. */
  async function selectUnsorted(page: Page) {
    await page.keyboard.press('ArrowDown')
    await expect.poll(() => treeRow(page, 'Unsorted').getAttribute('aria-selected')).toBe('true')
  }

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
      .poll(() => labelsOf(popover))
      .toEqual([expect.stringMatching(asking('JPY')), expect.stringMatching(asking('EUR'))])
  })

  test('G hangs the popover from the row’s change', async () => {
    const page = await aYenWeek()

    const popover = await gOnUnsorted(page)
    const change = treeRow(page, 'Unsorted').locator('[data-cell=change] [data-guessed]')

    await expect
      .poll(async () => Math.round((await popover.boundingBox())?.x ?? -1))
      .toBe(Math.round((await change.boundingBox())?.x ?? -1))
  })

  test('G puts the cursor in the popover’s first field', async () => {
    const page = await aYenWeek()
    await gOnUnsorted(page)

    await expect.poll(() => focusedIn(page)).toBe(`${copy.reports.guesses.label} INPUT`)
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

describe('using the nearest rates in Reports', () => {
  /** The button that writes every borrowed line at the figures the popover showed. */
  const nearestButton = (popover: Locator) =>
    popover.getByRole('button', { name: copy.reports.guesses.nearest })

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

    await expect.poll(() => popover.getByRole('textbox').count()).toBe(1)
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

  test('the button closes the popover', async () => {
    const page = await aBorrowedWeek()
    const popover = await openFigure(page, 'shown')

    await nearestButton(popover).click()

    await expect.poll(() => popover.count()).toBe(0)
  })

  test('the tree takes the cursor once the button closes it', async () => {
    const page = await aBorrowedWeek()
    const popover = await openFigure(page, 'shown')

    await nearestButton(popover).click()

    await expect.poll(() => focusedLabel(page)).toBe(copy.reports.tree.label)
  })

  test('the button writes the figures the label showed, not the borrowed day’s whole rate', async () => {
    const page = await aBorrowedWeek('0.0091234')
    const popover = await openFigure(page, 'shown')
    await expect.poll(() => popover.getByPlaceholder(/^0\.009123 \(/).count()).toBe(1)

    await nearestButton(popover).click()

    await expect.poll(() => shownText(page)).toContain('13.68')
  })

  test('a rate typed and not entered is saved before the button writes', async () => {
    const page = await aBorrowedWeek()
    const popover = await openFigure(page, 'shown')
    await popover.getByRole('textbox').fill('1.80')

    await nearestButton(popover).click()

    await expect
      .poll(() => treeRow(page, 'Unsorted').locator('[data-cell=shown] [data-guessed]').count())
      .toBe(0)
    await expect.poll(() => shownText(page)).toContain('2,700.00')
  })

  test('a line with no rate is left as it was', async () => {
    const page = await aBorrowedWeek('0.0091', [today()])
    const popover = await openFigure(page, 'shown')

    await expect
      .poll(() => labelsOf(popover))
      .toEqual([
        expect.stringMatching(asking('EUR')),
        copy.reports.guesses.rate('JPY', 'CAD', shownDay(today())),
      ])

    await nearestButton(popover).click()
    await expect.poll(() => popover.count()).toBe(0)

    // The EUR line keeps the cell underlined, so no count says the write landed: read the
    // popover opened after the reload, and close it again inside the poll.
    await expect
      .poll(async () => {
        const again = await openFigure(page, 'shown')
        const labels = await labelsOf(again)
        await page.keyboard.press('Escape')
        return labels
      })
      .toEqual([expect.stringMatching(asking('EUR'))])
  })

  test('one undo takes every rate the button wrote', async () => {
    const page = await aBorrowedWeek('0.0091', [daysAgo(7), today()])
    const lastWeek = await openFigure(page, 'before')
    await writeAndClose(lastWeek, '1.5', 'EUR')

    const popover = await openFigure(page, 'shown')
    await nearestButton(popover).click()
    await expect.poll(() => popover.count()).toBe(0)
    await expect
      .poll(() => treeRow(page, 'Unsorted').locator('[data-cell=shown] [data-guessed]').count())
      .toBe(0)

    await page.keyboard.press('Control+z')

    const again = await openFigure(page, 'shown')
    await expect
      .poll(async () => (await fieldsOf(again)).map((field) => field.hint))
      .toEqual([
        expect.stringContaining('(borrowed from '),
        expect.stringContaining('(borrowed from '),
      ])
  })
})

// A packaged build always asks frankfurter.dev, whatever HAVE_FISH_RATES_URL says.
describe.skipIf(process.env.E2E_APP)('fetching the rates a figure guessed', () => {
  /** The Fetch rates summary, which opens what fetching sends. */
  const fetchSummary = (popover: Locator) =>
    popover.locator('summary', { hasText: copy.reports.fetch.open })

  /** Allow this once. */
  const allowButton = (popover: Locator) =>
    popover.getByRole('button', { name: copy.reports.fetch.once })

  /** Always allow. */
  const alwaysButton = (popover: Locator) =>
    popover.getByRole('button', { name: copy.reports.fetch.always })

  /** Fetch rates, then Allow this once. */
  async function allowOnce(popover: Locator) {
    await fetchSummary(popover).click()
    await allowButton(popover).click()
  }

  /** Fetch rates, then Always allow. */
  async function allowAlways(popover: Locator) {
    await fetchSummary(popover).click()
    await alwaysButton(popover).click()
  }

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

  /** The button that fetches without asking, with this computer looking rates up. */
  const fetchButton = (popover: Locator) =>
    popover.getByRole('button', { name: copy.reports.fetch.open })

  /** Settings' Look up rates online switch, for a test to poll. */
  async function ratesSwitchIn(page: Page) {
    await goTo(page, 'Settings')
    return page.getByRole('switch', { name: copy.settings.rates })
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

  test('a guessed figure offers Fetch rates', async () => {
    const page = await aYenWeek()

    const popover = await openFigure(page, 'shown')

    await expect.poll(() => fetchSummary(popover).count()).toBe(1)
  })

  test('a figure that borrows a rate offers them too', async () => {
    const page = await aBorrowedWeek()

    const popover = await openFigure(page, 'shown')

    await expect.poll(() => fetchSummary(popover).count()).toBe(1)
  })

  test('what fetching sends is folded until Fetch is clicked', async () => {
    const page = await aYenWeek()

    const popover = await openFigure(page, 'shown')

    await expect.poll(() => allowButton(popover).count()).toBe(0)
  })

  test('Fetch says what is sent, and to whom', async () => {
    const page = await aYenWeek()

    const popover = await openFigure(page, 'shown')
    await fetchSummary(popover).click()

    await expect.poll(() => popover.getByText(copy.reports.fetch.from).count()).toBe(1)
  })

  test('opened, it offers Allow this once, then Always allow', async () => {
    const page = await aYenWeek()

    const popover = await openFigure(page, 'shown')
    await fetchSummary(popover).click()

    await expect
      .poll(() => textsOf(popover.locator('details').getByRole('button')))
      .toEqual([copy.reports.fetch.once, copy.reports.fetch.always])
  })

  test('nothing is sent until I allow it, and then one request is', async () => {
    const service = await aRateService()
    const page = await aYenWeek(service.env)
    const popover = await openFigure(page, 'shown')
    await fetchSummary(popover).click()
    await expect.poll(() => popover.getByText(copy.reports.fetch.from).count()).toBe(1)
    expect(service.asked()).toBe(0)

    await allowButton(popover).click()

    await expect.poll(() => guessedIn(page, 'shown').count()).toBe(0)
    expect(service.asked()).toBe(1)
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

    await expectDashed(page, treeRow(page, 'Unsorted').locator('[data-cell=shown] [data-look]'))
  })

  test('and the total that holds it', async () => {
    const service = await aRateService()
    const page = await aYenWeek(service.env)

    await allowOnce(await openFigure(page, 'shown'))
    await expect.poll(() => guessedIn(page, 'shown').count()).toBe(0)

    const foot = page.locator("p:has-text('All spending')")
    await expectDashed(page, foot.locator('[data-look]').first())
  })

  test('and the list beside reads it dashed in the muted colour', async () => {
    const service = await aRateService()
    const page = await aYenWeek(service.env)

    await allowOnce(await openFigure(page, 'shown'))
    await expect.poll(() => guessedIn(page, 'shown').count()).toBe(0)
    await flip(page)

    await expectDashed(page, amountLine(page).locator('[data-look]'))
  })

  test('a borrowed figure is written too', async () => {
    const service = await aRateService()
    const page = await aBorrowedWeek('0.0091', [], service.env)

    await allowOnce(await openFigure(page, 'shown'))

    await expect.poll(() => guessedIn(page, 'shown').count()).toBe(0)
  })

  test('Allow closes the popover', async () => {
    const service = await aRateService()
    const page = await aYenWeek(service.env)
    const popover = await openFigure(page, 'shown')

    await allowOnce(popover)

    await expect.poll(() => popover.count()).toBe(0)
  })

  test('and the tree takes the cursor', async () => {
    const service = await aRateService()
    const page = await aYenWeek(service.env)

    await allowOnce(await openFigure(page, 'shown'))

    await expect.poll(() => focusedLabel(page)).toBe(copy.reports.tree.label)
  })

  test('a new popover asks again: once is once', async () => {
    const service = await aRateService()
    const page = await aYenWeekAndTheOneBefore(service.env)
    await allowOnce(await openFigure(page, 'shown'))
    await expect.poll(() => guessedIn(page, 'shown').count()).toBe(0)

    const lastWeek = await openFigure(page, 'before')
    await expect.poll(() => allowButton(lastWeek).count()).toBe(0)
    await fetchSummary(lastWeek).click()

    await expect.poll(() => lastWeek.getByText(copy.reports.fetch.from).count()).toBe(1)
  })

  test('a rate typed before a fetch is saved first, and the fetch skips it', async () => {
    const service = await aRateService('0.0091')
    const { page } = await aWeekOfTwoGuesses(service.env)
    const popover = await openFigure(page, 'change')
    await popover.getByRole('textbox', { name: asking('JPY') }).fill('0.0100')

    await allowOnce(popover)

    await expect.poll(() => service.bases()).toEqual(['EUR'])
  })

  test('a fetch skips the lines saved in the popover', async () => {
    const service = await aRateService('0.0091')
    const { page } = await aWeekOfTwoGuesses(service.env)
    const popover = await openFigure(page, 'change')
    await writeRate(popover, '0.0091', 'JPY')
    await expect.poll(() => savedUnder(popover, 'JPY').count()).toBe(1)

    await allowOnce(popover)

    await expect.poll(() => service.bases()).toEqual(['EUR'])
  })

  test('a saved line shows Saved ✓ alone, with no offer to use', async () => {
    const { popover } = await missedAfterAllow({ JPY: { end: '2022-02-28' } })
    const older = copy.reports.fetch.older('JPY', 'Mon 28 Feb 2022', '0.0091')
    await expect.poll(() => popover.getByText(older).count()).toBe(1)
    await expect
      .poll(() => popover.getByRole('button', { name: copy.reports.fetch.use }).count())
      .toBe(1)

    await popover.getByRole('textbox').fill('0.0091')
    await popover.getByRole('textbox').press('Enter')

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
    await expect
      .poll(() => popover.getByRole('alert').innerText())
      .toBe(copy.errors.codes.RATES_NOT_FETCHED)

    await expect.poll(() => popover.count()).toBe(1)
  })

  test('a fetch that missed one currency leaves only its line asking', async () => {
    const { popover } = await missedAfterAllow({ EUR: { status: 500 } }, aYenAndEuroWeek)

    await expect.poll(() => popover.getByRole('textbox').count()).toBe(1)
    await expect
      .poll(() =>
        popover
          .getByRole('textbox', {
            name: asking('EUR'),
          })
          .count(),
      )
      .toBe(1)
  })

  test('and its reason is the service it couldn’t reach', async () => {
    const { popover } = await missedAfterAllow({ EUR: { status: 500 } }, aYenAndEuroWeek)

    await expect
      .poll(() => popover.getByRole('alert').innerText())
      .toBe(copy.errors.codes.RATES_NOT_FETCHED)
  })

  test('the cursor is in the line left asking', async () => {
    const { page, popover } = await missedAfterAllow({ EUR: { status: 500 } }, aYenAndEuroWeek)
    await expect.poll(() => popover.getByRole('textbox').count()).toBe(1)

    await expect.poll(() => focusedIn(page)).toBe(`${copy.reports.guesses.label} INPUT`)
  })

  test('the currency that came is written, and its line goes for good', async () => {
    const { page, popover } = await missedAfterAllow({ EUR: { status: 500 } }, aYenAndEuroWeek)
    await expect.poll(() => popover.getByRole('textbox').count()).toBe(1)
    await page.keyboard.press('Escape')

    await expect
      .poll(async () => {
        const again = await openFigure(page, 'shown')
        const fields = await again.getByRole('textbox').count()
        const euros = await again
          .getByRole('textbox', {
            name: asking('EUR'),
          })
          .count()
        await page.keyboard.press('Escape')
        return [fields, euros]
      })
      .toEqual([1, 1])
  })

  test('a fetch that reached nothing leaves every line with its reason', async () => {
    const { popover } = await missedAfterAllow(
      { JPY: { status: 500 }, EUR: { status: 500 } },
      aYenAndEuroWeek,
    )

    await expect.poll(() => popover.getByRole('alert').count()).toBe(2)
    await expect
      .poll(async () => (await popover.getByRole('alert').allInnerTexts()).sort())
      .toEqual([copy.errors.codes.RATES_NOT_FETCHED, copy.errors.codes.RATES_NOT_FETCHED])
  })

  test('a try again asks only for what missed', async () => {
    const { popover, service } = await missedAfterAllow({ EUR: { status: 500 } }, aYenAndEuroWeek)
    await expect.poll(() => popover.getByRole('textbox').count()).toBe(1)
    const already = service.bases().length

    service.answer({})
    await allowButton(popover).click()

    await expect.poll(() => service.bases().slice(already)).toEqual(['EUR'])
  })

  test('and it closes once nothing is left asking', async () => {
    const { popover, service } = await missedAfterAllow({ EUR: { status: 500 } }, aYenAndEuroWeek)
    await expect.poll(() => popover.getByRole('textbox').count()).toBe(1)

    service.answer({})
    await allowButton(popover).click()

    await expect.poll(() => popover.count()).toBe(0)
  })

  test('a day with nothing published in its week offers the last rate before it', async () => {
    const service = await aRateService('0.0091', 200, { JPY: { end: '2022-02-28' } })
    const page = await aYenWeek(service.env)
    const popover = await openFigure(page, 'shown')
    await allowOnce(popover)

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

    await expect
      .poll(() => popover.getByRole('button', { name: copy.reports.fetch.use }).count())
      .toBe(1)
  })

  test('Use it writes the older rate and closes', async () => {
    const { popover } = await missedAfterAllow({ JPY: { end: '2022-02-28' } })
    await expect
      .poll(() => popover.getByRole('button', { name: copy.reports.fetch.use }).count())
      .toBe(1)

    await popover.getByRole('button', { name: copy.reports.fetch.use }).click()

    await expect.poll(() => popover.count()).toBe(0)
  })

  test('and the figure it wrote is dashed', async () => {
    const { page, popover } = await missedAfterAllow({ JPY: { end: '2022-02-28' } })
    await expect
      .poll(() => popover.getByRole('button', { name: copy.reports.fetch.use }).count())
      .toBe(1)

    await popover.getByRole('button', { name: copy.reports.fetch.use }).click()

    await expect.poll(() => popover.count()).toBe(0)
    await expectDashed(page, treeRow(page, 'Unsorted').locator('[data-cell=shown] [data-look]'))
  })

  test('Use it leaves the lines it didn’t write, with the cursor in the first', async () => {
    const { page, popover } = await missedAfterAllow(
      { JPY: { end: '2022-02-28' }, EUR: { status: 500 } },
      aYenAndEuroWeek,
    )
    // EUR's refusal is an alert; JPY's older rate is an offer, in its note.
    await expect.poll(() => popover.getByRole('alert').count()).toBe(1)
    await expect
      .poll(() => popover.getByRole('button', { name: copy.reports.fetch.use }).count())
      .toBe(1)

    await popover.getByRole('button', { name: copy.reports.fetch.use }).click()

    await expect.poll(() => popover.getByRole('textbox').count()).toBe(1)
    await expect
      .poll(() =>
        popover
          .getByRole('textbox', {
            name: asking('EUR'),
          })
          .count(),
      )
      .toBe(1)
    await expect.poll(() => focusedIn(page)).toBe(`${copy.reports.guesses.label} INPUT`)
  })

  test('a currency with no rate on or before the day has none to offer', async () => {
    const { popover } = await missedAfterAllow({ JPY: { end: null } })

    await expect
      .poll(() => popover.getByRole('alert').innerText())
      .toBe(copy.reports.fetch.none('JPY', [shownDay(today())]))
  })

  test('and no Use it button', async () => {
    const { popover } = await missedAfterAllow({ JPY: { end: null } })
    await expect
      .poll(() => popover.getByRole('alert').innerText())
      .toBe(copy.reports.fetch.none('JPY', [shownDay(today())]))

    await expect
      .poll(() => popover.getByRole('button', { name: copy.reports.fetch.use }).count())
      .toBe(0)
  })

  test('a fetch that missed everything leaves the cursor in its first field, and Escape closes', async () => {
    const { page, popover } = await missedAfterAllow(
      { JPY: { status: 500 }, EUR: { status: 500 } },
      aYenAndEuroWeek,
    )
    await expect.poll(() => popover.getByRole('alert').count()).toBe(2)
    await expect.poll(() => focusedId(page)).toBe(`guess-${today()}-EUR`)

    await page.keyboard.press('Escape')

    await expect.poll(() => popover.count()).toBe(0)
  })

  test('a currency that came leaves no nearest rates to use', async () => {
    const { popover } = await missedAfterAllow({ EUR: { status: 500 } }, aYenAndEuroWeek)
    await expect.poll(() => popover.getByRole('textbox').count()).toBe(1)

    await expect
      .poll(() => popover.getByRole('button', { name: copy.reports.guesses.nearest }).count())
      .toBe(0)
  })

  test('a refused rate’s words give way to a fetch that missed', async () => {
    const service = await aRateService('0.0091', 500)
    const page = await aYenWeek(service.env)
    const popover = await openFigure(page, 'shown')
    const field = popover.getByRole('textbox')
    await field.fill('1.7x')
    await field.press('Enter')
    await expect
      .poll(() => popover.getByRole('alert').innerText())
      .toBe(copy.errors.codes.RATE_INVALID)

    await allowOnce(popover)

    await expect
      .poll(() => popover.getByRole('alert').innerText())
      .toBe(copy.errors.codes.RATES_NOT_FETCHED)
  })

  test('a click on another control while a fetch waits closes it', async () => {
    const service = await aRateService('0.0091', 500)
    const page = await aYenWeek(service.env)
    const popover = await openFigure(page, 'shown')
    await fetchSummary(popover).click()
    await allowButton(popover).click()

    // The failed ask answers after 150 ms: this click lands while it is still on its way.
    await page.getByRole('button', { name: copy.reports.week.before }).click()

    await expect.poll(() => popover.count()).toBe(0)
  })

  test('a click on nothing while a fetch waits gives the tree the cursor', async () => {
    const service = await aRateService('0.0091', 500)
    const page = await aYenWeek(service.env)
    const popover = await openFigure(page, 'shown')
    await fetchSummary(popover).click()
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

  test('and no section to open', async () => {
    const { popover } = await aSwitchedWeek([true])

    await expect.poll(() => fetchSummary(popover).count()).toBe(0)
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

    await expect
      .poll(() => popover.getByRole('alert').innerText())
      .toBe(copy.errors.codes.RATES_NOT_FETCHED)
  })

  test('the switch off again, the figure offers the section', async () => {
    const { popover } = await aSwitchedWeek([true, false])

    await expect.poll(() => fetchSummary(popover).count()).toBe(1)
  })

  test('and opening the section sends nothing', async () => {
    const { popover, service } = await aSwitchedWeek([true, false])

    await fetchSummary(popover).click()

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

  test('a fetch that failed leaves Look up rates online on', async () => {
    const { page, popover } = await missedAfterAllow(
      { JPY: { status: 500 } },
      aYenWeek,
      allowAlways,
    )
    await expect
      .poll(() => popover.getByRole('alert').innerText())
      .toBe(copy.errors.codes.RATES_NOT_FETCHED)

    const rates = await ratesSwitchIn(page)

    await expect.poll(() => rates.isChecked()).toBe(true)
  })

  test('and the button replaces the section in that popover', async () => {
    const { popover } = await missedAfterAllow({ JPY: { status: 500 } }, aYenWeek, allowAlways)
    await expect
      .poll(() => popover.getByRole('alert').innerText())
      .toBe(copy.errors.codes.RATES_NOT_FETCHED)

    await expect.poll(() => fetchButton(popover).count()).toBe(1)
    await expect.poll(() => fetchSummary(popover).count()).toBe(0)
  })

  test('and the next figure fetches without the section', async () => {
    const { page, popover, service } = await missedAfterAllow(
      { JPY: { status: 500 } },
      aYenWeek,
      allowAlways,
    )
    await expect
      .poll(() => popover.getByRole('alert').innerText())
      .toBe(copy.errors.codes.RATES_NOT_FETCHED)
    await page.keyboard.press('Escape')
    await expect.poll(() => popover.count()).toBe(0)

    const again = await openFigure(page, 'shown')

    await expect.poll(() => fetchButton(again).count()).toBe(1)
    await expect.poll(() => fetchSummary(again).count()).toBe(0)
    await fetchButton(again).click()
    await expect.poll(() => service.asked()).toBe(2)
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

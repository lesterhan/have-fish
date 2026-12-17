// A converted spend in Reports, as the conversion and rates e2e files drive it: the weeks they
// start from, a figure's underline, the list's amounts, and the rates popover's fields and cards.

import { calendarDateAt } from '@have-fish/core/calendar-date'
import type { Locator, Page } from 'playwright-core'
import { expect } from 'vitest'
import { copy } from '../copy'
import { dayParts, symbolOf, todayIn } from '../renderer/format'
import {
  aHome,
  BEHIND,
  daysAgo,
  fromWallet,
  goTo,
  launch,
  type Running,
  shownDay,
  treeRow,
} from './app'

const ZONE = Intl.DateTimeFormat().resolvedOptions().timeZone

export const today = () => calendarDateAt(Date.now(), ZONE)

/**
 * ¥1,500 from a cash wallet kept to JPY, no rate anywhere: unsorted, and worth nothing in CAD.
 * `on` is its day, today when left out; a second spend from the wallet passes `addWallet` false.
 */
export async function yenFromCash(page: Page, on = '', addWallet = true) {
  await fromWallet(page, 'suica', 'JPY', '1500', on, addWallet)
}

/** The popover of the guessed rates behind a figure. */
export const guesses = (page: Page) =>
  page.getByRole('dialog', { name: copy.reports.guesses.label })

/** The popover of the sure rates a converted figure used. */
export const used = (page: Page) => page.getByRole('dialog', { name: copy.reports.used.label })

/** The Unsorted row's `cell` converted figure clicked, and the popover it opens. */
export async function openUsed(page: Page, cell: string): Promise<Locator> {
  await treeRow(page, 'Unsorted').locator(`[data-cell=${cell}] [data-converted]`).click()
  return used(page)
}

/** The tree's Unsorted row, its only one here, selected with ↓. */
export async function selectUnsorted(page: Page) {
  await page.keyboard.press('ArrowDown')
  await expect.poll(() => treeRow(page, 'Unsorted').getAttribute('aria-selected')).toBe('true')
}

/** The Unsorted row's `cell` figure clicked, and the popover it opens. */
export async function openFigure(page: Page, cell: string): Promise<Locator> {
  await treeRow(page, 'Unsorted').locator(`[data-cell=${cell}] [data-guessed]`).click()
  return guesses(page)
}

/** The popover's rate fields of `currency`, or every one when left out. */
export const rateField = (popover: Locator, currency?: string): Locator =>
  currency === undefined
    ? popover.getByRole('textbox')
    : popover.getByRole('textbox', { name: asking(currency) })

/** The button that writes the borrowed lines at the figures shown: all of them, or a page's own. */
export const nearestButton = (popover: Locator) =>
  popover.getByRole('button', {
    name: new RegExp(`^(${copy.reports.guesses.nearest}|${copy.reports.guesses.keep})$`),
  })

/** The page's button to the next card that still needs work. */
export const nextButton = (popover: Locator) =>
  popover.getByRole('button', { name: copy.reports.cards.next, exact: true })

/** The key of the page a card's popover shows, or null on its cards. */
export const pageKey = (popover: Locator) =>
  popover.locator('[data-page]').getAttribute('data-page')

/** A rate typed and Enter, in the field shown or `currency`'s on `on`, its page opened if none. */
export async function writeRate(popover: Locator, rate: string, currency?: string, on?: string) {
  if ((await popover.getByRole('textbox').count()) === 0) await openCard(popover, currency, on)
  const field =
    currency !== undefined && on !== undefined
      ? dayField(popover, currency, on)
      : rateField(popover, currency)
  await field.fill(rate)
  await field.press('Enter')
}

/** The popover's fields' names, in order: each line whose chip has opened to its input. */
export const labelsOf = (popover: Locator) =>
  popover
    .getByRole('textbox')
    .evaluateAll((all) => all.map((one) => one.getAttribute('aria-label') ?? ''))

/** The note under a line's field that says it was saved: one, or none. */
export const savedUnder = (popover: Locator, currency?: string): Locator => {
  const lines = popover.getByRole('listitem')
  if (currency === undefined) return lines.getByText(copy.reports.guesses.saved)
  // The field is found from the page: a filter's `has` is re-rooted inside each line.
  const field = popover.page().getByRole('textbox', { name: asking(currency) })
  return lines.filter({ has: field }).getByText(copy.reports.guesses.saved)
}

/** A line's field by its currency and day: a missing currency has one a day. */
export const dayField = (popover: Locator, currency: string, on: string) =>
  popover.getByRole('textbox', {
    name: copy.reports.guesses.rate(currency, 'CAD', shownDay(on)),
    exact: true,
  })

/** A rate written as writeRate does, then, once saved, Escape to the cards and again to close. */
export async function writeAndClose(
  popover: Locator,
  rate: string,
  currency?: string,
  on?: string,
): Promise<void> {
  await writeRate(popover, rate, currency, on)
  await expect.poll(() => savedUnder(popover, currency).count()).toBe(1)
  await popover.page().keyboard.press('Escape')
  await popover.page().keyboard.press('Escape')
  await expect.poll(() => popover.count()).toBe(0)
}

/** A line's label for `currency`, in whichever home and on whichever day. */
export const asking = (currency: string) => {
  const quoted = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const parts = copy.reports.guesses.rate(currency, '\0', '\0').split('\0')
  return new RegExp(`^${parts.map(quoted).join('.+')}$`)
}

/** Each of `found`'s texts, its white space read as one space. */
export const textsOf = (found: Locator) =>
  found.evaluateAll((all) => all.map((one) => (one.textContent ?? '').replace(/\s+/g, ' ').trim()))

/**
 * A card's words as `textsOf` reads them: the year when it isn't this one, its currency and
 * symbol, its month and day, and its rate when it shows one. Its icon is a picture, not words.
 */
export function cardText(currency: string, date: string, rate?: string): string {
  const { year, month, day } = dayParts(date)
  const symbol = symbolOf(currency)
  return [
    date.slice(0, 4) === todayIn().slice(0, 4) ? null : year,
    symbol === null ? currency : `${currency} ${symbol}`,
    `${month} · ${day}`,
    rate ?? null,
  ]
    .filter((part) => part !== null)
    .join(' ')
}

/** The popover's cards, each as its key, its mark and its rate, null when it shows none. */
export const cardsIn = (popover: Locator) =>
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
export async function openCard(popover: Locator, currency?: string, on?: string): Promise<void> {
  await popover.locator(cardButton(currency, on)).click()
  // A borrowed card's page asks for its rate behind a caution chip: pressing it shows the field.
  const chip = popover.locator('li:not([hidden]) [data-fix] button')
  if ((await chip.count()) > 0) await chip.click()
  await expect.poll(() => popover.getByRole('textbox').count()).toBe(1)
}

/** A sure card's button clicked, by its currency and day, and its page's source shown. */
export async function openSure(popover: Locator, currency?: string, on?: string): Promise<void> {
  // Under uncertain cards, the certain ones are folded away until their heading opens them.
  const folded = popover.locator('[data-section=certain] details:not([open]) > summary')
  if ((await folded.count()) > 0) await folded.click()
  await popover.locator(cardButton(currency, on)).click()
  await expect.poll(() => popover.locator('[data-kind]').count()).toBe(1)
}

/** Back from a card's page to the cards. */
export const allRates = (popover: Locator) =>
  popover.getByRole('button', { name: copy.reports.cards.back }).click()

/** The foot's buttons: Fetch's and Use nearest, never a card. */
export const footButtons = (popover: Locator) => popover.locator('[data-foot]').getByRole('button')

/** How `figure` is underlined: its line, its style and its colour, as painted. */
export const underlineOf = (figure: Locator) =>
  figure.evaluate((element) => {
    const painted = getComputedStyle(element)
    return {
      line: painted.textDecorationLine,
      style: painted.textDecorationStyle,
      colour: painted.textDecorationColor,
    }
  })

/** The colour `token` paints, as getComputedStyle writes it. */
export async function paintOf(page: Page, token: string): Promise<string> {
  return page.evaluate((name) => {
    const span = document.createElement('span')
    span.style.color = `var(${name})`
    document.body.append(span)
    const painted = getComputedStyle(span).color
    span.remove()
    return painted
  }, token)
}

/** `figure` underlined dotted, in the muted colour: a rate converted it. */
export async function expectDotted(page: Page, figure: Locator) {
  const muted = await paintOf(page, '--color-muted')
  await expect
    .poll(() => underlineOf(figure))
    .toEqual({ line: 'underline', style: 'dotted', colour: muted })
}

/** The nth row's amount cell in the list beside Reports' tree. */
export const amountLine = (page: Page, n = 0) =>
  page.locator(BEHIND).getByRole('option').nth(n).locator('[data-cell=amount]')

/** The list's amount heading: the button that flips how its amounts read. */
export const amountHeading = (page: Page) =>
  page
    .getByRole('button', { name: copy.reports.spends.asPaid })
    .or(page.getByRole('button', { name: copy.reports.spends.inHome('CAD') }))

/** A click on that heading: the list reads as paid, or in the home currency. */
export const flip = (page: Page) => amountHeading(page).click()

/** ¥1,500 today with 0.0091 typed for its day: 13.65 CAD, a rate of mine. */
export async function aTypedWeek(home = aHome()) {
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
export async function aYenWeek(env: Record<string, string> = {}): Promise<Page> {
  const { page } = await launch(aHome(), env)
  await yenFromCash(page)
  await page.setViewportSize({ width: 1440, height: 900 })
  await goTo(page, 'Reports')
  return page
}

/** Yen seven days back and today, the wallet added once; `env` reaches the app. */
export async function aYenWeekAndTheOneBefore(env: Record<string, string> = {}): Promise<Page> {
  const { page } = await launch(aHome(), env)
  await yenFromCash(page, daysAgo(7))
  // The line keeps the day it was last given, so today's is typed in full.
  await yenFromCash(page, today(), false)
  await page.setViewportSize({ width: 1440, height: 900 })
  await goTo(page, 'Reports')
  return page
}

/** Yen seven days back and 10 EUR from purse today, neither with a rate, in Reports at 1440. */
export async function aWeekOfTwoGuesses(env: Record<string, string> = {}): Promise<Running> {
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
export async function aBorrowedWeek(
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

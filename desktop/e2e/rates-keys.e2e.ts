// Walking a figure's rates popover from the keyboard, in the built app: the opening cursor, the
// arrows through its cards and folded heading, Enter, and Escape back from a page or out.

import type { Locator, Page } from 'playwright-core'
import { describe, expect, test } from 'vitest'
import { copy } from '../copy'
import {
  allowOnce,
  aRateService,
  daysAgo,
  focusedId,
  focusedLabel,
  focusedText,
  treeRow,
} from './app'
import {
  aBorrowedWeek,
  aTypedWeek,
  aWeekOfTwoGuesses,
  aYenWeek,
  cardsIn,
  dayField,
  guesses,
  nearestButton,
  nextButton,
  openCard,
  openFigure,
  openSure,
  openUsed,
  pageKey,
  rateField,
  savedUnder,
  selectUnsorted,
  today,
  writeRate,
} from './rates'

/** Yen seven days back and today's euros, change figure opened: two cards, the first to fix. */
async function openTwo(): Promise<{ page: Page; popover: Locator }> {
  const { page } = await aWeekOfTwoGuesses()
  const popover = await openFigure(page, 'change')
  return { page, popover }
}

describe('walking the rates popover from the keyboard', () => {
  test('the change figure opens with the cursor on its first card to fix', async () => {
    const { page } = await openTwo()

    await expect.poll(() => focusedId(page)).toBe(`card-${daysAgo(7)}-JPY`)
  })

  test('G opens with the cursor on its first card to fix', async () => {
    const page = await aYenWeek()
    await selectUnsorted(page)
    await page.keyboard.press('g')

    await expect.poll(() => guesses(page).count()).toBe(1)
    await expect.poll(() => focusedId(page)).toBe(`card-${today()}-JPY`)
  })

  test('a sure figure opens with the cursor on its first card', async () => {
    const { page } = await aTypedWeek()
    const popover = await openUsed(page, 'shown')

    await expect.poll(() => popover.count()).toBe(1)
    await expect.poll(() => focusedId(page)).toBe(`card-${today()}-JPY`)
  })

  test('ArrowDown moves to the next card and leaves the tree unselected', async () => {
    const { page } = await openTwo()
    await expect.poll(() => focusedId(page)).toBe(`card-${daysAgo(7)}-JPY`)

    await page.keyboard.press('ArrowDown')

    await expect.poll(() => focusedId(page)).toBe(`card-${today()}-EUR`)
    await expect.poll(() => treeRow(page, 'Unsorted').getAttribute('aria-selected')).toBe('false')
  })

  test('ArrowDown on the last card stays there', async () => {
    const { page } = await openTwo()
    await expect.poll(() => focusedId(page)).toBe(`card-${daysAgo(7)}-JPY`)
    await page.keyboard.press('ArrowDown')
    await expect.poll(() => focusedId(page)).toBe(`card-${today()}-EUR`)

    await page.keyboard.press('ArrowDown')

    await expect.poll(() => focusedId(page)).toBe(`card-${today()}-EUR`)
  })

  test('ArrowUp moves to the previous card', async () => {
    const { page } = await openTwo()
    await expect.poll(() => focusedId(page)).toBe(`card-${daysAgo(7)}-JPY`)
    await page.keyboard.press('ArrowDown')
    await expect.poll(() => focusedId(page)).toBe(`card-${today()}-EUR`)

    await page.keyboard.press('ArrowUp')

    await expect.poll(() => focusedId(page)).toBe(`card-${daysAgo(7)}-JPY`)
  })

  test('ArrowUp on the first card stays there', async () => {
    const { page } = await openTwo()
    await expect.poll(() => focusedId(page)).toBe(`card-${daysAgo(7)}-JPY`)

    await page.keyboard.press('ArrowUp')

    await expect.poll(() => focusedId(page)).toBe(`card-${daysAgo(7)}-JPY`)
  })

  test('ArrowDown stops on the folded Certain rates heading', async () => {
    const page = await aBorrowedWeek()
    await openFigure(page, 'change')
    await expect.poll(() => focusedId(page)).toBe(`card-${today()}-JPY`)

    await page.keyboard.press('ArrowDown')

    await expect.poll(() => focusedLabel(page)).toBe('SUMMARY')
    await page.keyboard.press('ArrowDown')
    await expect.poll(() => focusedLabel(page)).toBe('SUMMARY')
  })

  test('Enter opens the folded heading and ArrowDown moves to its first card', async () => {
    const page = await aBorrowedWeek()
    const popover = await openFigure(page, 'change')
    await expect.poll(() => focusedId(page)).toBe(`card-${today()}-JPY`)
    await page.keyboard.press('ArrowDown')
    await expect.poll(() => focusedLabel(page)).toBe('SUMMARY')

    await page.keyboard.press('Enter')
    await expect.poll(() => popover.locator('[data-section=certain] details[open]').count()).toBe(1)
    await page.keyboard.press('ArrowDown')

    await expect.poll(() => focusedId(page)).toBe(`card-${daysAgo(7)}-JPY`)
  })

  test('Enter on a card opens its page on its caution chip', async () => {
    const { page } = await openTwo()
    await expect.poll(() => focusedId(page)).toBe(`card-${daysAgo(7)}-JPY`)
    await page.keyboard.press('ArrowDown')
    await expect.poll(() => focusedId(page)).toBe(`card-${today()}-EUR`)

    await page.keyboard.press('Enter')

    await expect.poll(() => focusedLabel(page)).toBe(copy.reports.guesses.page.enter.name)
  })

  test('Escape on a page goes back to its card, the popover open', async () => {
    const { page, popover } = await openTwo()
    await openCard(popover, 'EUR')
    await expect.poll(() => focusedId(page)).toBe(`guess-${today()}-EUR`)

    await page.keyboard.press('Escape')

    await expect
      .poll(() => popover.getByRole('button', { name: copy.reports.cards.back }).count())
      .toBe(0)
    await expect.poll(() => popover.count()).toBe(1)
    await expect.poll(() => focusedId(page)).toBe(`card-${today()}-EUR`)
  })

  test('Escape on the cards closes the popover and the tree takes the cursor', async () => {
    const { page, popover } = await openTwo()
    await openCard(popover, 'EUR')
    await expect.poll(() => focusedId(page)).toBe(`guess-${today()}-EUR`)
    await page.keyboard.press('Escape')
    await expect.poll(() => focusedId(page)).toBe(`card-${today()}-EUR`)

    await page.keyboard.press('Escape')

    await expect.poll(() => popover.count()).toBe(0)
    await expect.poll(() => focusedLabel(page)).toBe(copy.reports.tree.label)
  })

  test('Escape drops a typed rate, never writes it, and a second Escape closes', async () => {
    const page = await aYenWeek()
    const popover = await openFigure(page, 'shown')
    await openCard(popover, 'JPY', today())
    await rateField(popover, 'JPY').fill('0.0091')

    await page.keyboard.press('Escape')

    await expect.poll(() => popover.count()).toBe(1)
    await expect
      .poll(() => cardsIn(popover))
      .toEqual([{ key: `${today()}-JPY`, mark: 'missing', rate: null }])
    await page.keyboard.press('Escape')
    await expect.poll(() => popover.count()).toBe(0)
    await expect
      .poll(() => treeRow(page, 'Unsorted').locator('[data-cell=shown] [data-guessed]').count())
      .toBe(1)
  })

  test('Escape empties a dropped field, so reopening its card holds nothing', async () => {
    const page = await aYenWeek()
    const popover = await openFigure(page, 'shown')
    await openCard(popover, 'JPY', today())
    await rateField(popover, 'JPY').fill('0.0091')

    await page.keyboard.press('Escape')
    await expect.poll(() => focusedId(page)).toBe(`card-${today()}-JPY`)
    await expect
      .poll(() => cardsIn(popover))
      .toEqual([{ key: `${today()}-JPY`, mark: 'missing', rate: null }])
    await openCard(popover, 'JPY', today())

    await expect.poll(() => rateField(popover, 'JPY').inputValue()).toBe('')
  })

  test('Escape keeps a saved rate in its field and its Saved note', async () => {
    const page = await aYenWeek()
    const popover = await openFigure(page, 'shown')
    await writeRate(popover, '0.0091')
    await expect.poll(() => savedUnder(popover, 'JPY').count()).toBe(1)

    await page.keyboard.press('Escape')
    await expect.poll(() => focusedId(page)).toBe(`card-${today()}-JPY`)
    await openCard(popover, 'JPY', today())

    await expect.poll(() => rateField(popover, 'JPY').inputValue()).toBe('0.0091')
    await expect.poll(() => savedUnder(popover, 'JPY').count()).toBe(1)
  })

  test('Escape keeps a refused rate in its field and its refusal', async () => {
    const page = await aYenWeek()
    const popover = await openFigure(page, 'shown')
    await writeRate(popover, '1.7x')
    await expect
      .poll(() => popover.getByRole('alert').innerText())
      .toBe(copy.errors.codes.RATE_INVALID)

    await page.keyboard.press('Escape')
    await expect.poll(() => focusedId(page)).toBe(`card-${today()}-JPY`)
    await openCard(popover, 'JPY', today())

    await expect.poll(() => rateField(popover, 'JPY').inputValue()).toBe('1.7x')
    await expect
      .poll(() => popover.getByRole('alert').innerText())
      .toBe(copy.errors.codes.RATE_INVALID)
  })
})

describe('going to the next rate after a fix', () => {
  /** The two cards of openTwo, the JPY fixed by typing a rate, the cursor now on Next →. */
  async function jpyFixed(): Promise<{ page: Page; popover: Locator }> {
    const { page, popover } = await openTwo()
    await writeRate(popover, '0.0091', 'JPY')
    await expect.poll(() => focusedText(page)).toBe(copy.reports.cards.next)
    return { page, popover }
  }

  test('Enter saves the rate on the page and puts the cursor on Next →', async () => {
    const { page, popover } = await openTwo()
    await expect.poll(() => focusedId(page)).toBe(`card-${daysAgo(7)}-JPY`)

    await page.keyboard.press('Enter')
    await expect.poll(() => focusedLabel(page)).toBe(copy.reports.guesses.page.enter.name)
    await page.keyboard.press('Enter')
    await page.keyboard.type('0.0091')
    await page.keyboard.press('Enter')

    await expect.poll(() => savedUnder(popover, 'JPY').count()).toBe(1)
    await expect.poll(() => focusedText(page)).toBe(copy.reports.cards.next)
  })

  test('Enter on Next → opens the next card’s page on its chip', async () => {
    const { page, popover } = await jpyFixed()

    await page.keyboard.press('Enter')

    await expect.poll(() => pageKey(popover)).toBe(`${today()}-EUR`)
    await expect.poll(() => focusedLabel(page)).toBe(copy.reports.guesses.page.enter.name)
  })

  test('Next → wraps to the top card needing work', async () => {
    const { page, popover } = await openTwo()
    await openCard(popover, 'EUR')
    await rateField(popover, 'EUR').fill('1.5')
    await page.keyboard.press('Enter')
    await expect.poll(() => focusedText(page)).toBe(copy.reports.cards.next)

    await page.keyboard.press('Enter')

    await expect.poll(() => pageKey(popover)).toBe(`${daysAgo(7)}-JPY`)
    await expect.poll(() => focusedLabel(page)).toBe(copy.reports.guesses.page.enter.name)
  })

  test('the last fix leaves no Next → and the cursor on ← All rates', async () => {
    const { page, popover } = await jpyFixed()
    await page.keyboard.press('Enter')
    await expect.poll(() => pageKey(popover)).toBe(`${today()}-EUR`)
    await page.keyboard.press('Enter')

    await writeRate(popover, '1.5', 'EUR')

    await expect.poll(() => nextButton(popover).count()).toBe(0)
    await expect.poll(() => focusedId(page)).toBe('rates-back')
  })

  test('a page not fixed yet shows no Next →', async () => {
    const { popover } = await openTwo()

    await openCard(popover, 'JPY')

    await expect.poll(() => popover.locator('[data-page]').count()).toBe(1)
    expect(await nextButton(popover).count()).toBe(0)
  })

  test('a sure rate’s page shows no Next →, though another card needs work', async () => {
    const page = await aBorrowedWeek()
    const popover = await openFigure(page, 'change')
    await expect
      .poll(() => cardsIn(popover))
      .toEqual([
        { key: `${today()}-JPY`, mark: 'borrowed', rate: '0.0091' },
        { key: `${daysAgo(7)}-JPY`, mark: 'mine', rate: '0.0091' },
      ])

    await openSure(popover, 'JPY', daysAgo(7))

    await expect
      .poll(() => popover.locator('[data-kind]').innerText())
      .toBe(copy.reports.guesses.page.title.mine)
    expect(await nextButton(popover).count()).toBe(0)
  })

  test('a refused rate shows its refusal, no Next →, and keeps the cursor in the field', async () => {
    const { page, popover } = await openTwo()
    await openCard(popover, 'JPY')

    await rateField(popover, 'JPY').fill('1.7x')
    await page.keyboard.press('Enter')

    await expect
      .poll(() => popover.getByRole('alert').innerText())
      .toBe(copy.errors.codes.RATE_INVALID)
    expect(await nextButton(popover).count()).toBe(0)
    await expect.poll(() => focusedId(page)).toBe(`guess-${daysAgo(7)}-JPY`)
  })

  test('Tab saves the rate and shows Next →, the cursor still in the field', async () => {
    const { page, popover } = await openTwo()
    await openCard(popover, 'JPY')
    const field = rateField(popover, 'JPY')
    await field.fill('0.0091')

    await field.press('Tab')

    await expect.poll(() => savedUnder(popover, 'JPY').count()).toBe(1)
    await expect.poll(() => nextButton(popover).count()).toBe(1)
    await expect.poll(() => focusedId(page)).toBe(`guess-${daysAgo(7)}-JPY`)
  })

  test('Shift+Tab saves the rate and leaves the cursor on ← All rates', async () => {
    const { page, popover } = await openTwo()
    await openCard(popover, 'JPY')
    const field = rateField(popover, 'JPY')
    await field.fill('0.0091')

    await field.press('Shift+Tab')

    await expect.poll(() => savedUnder(popover, 'JPY').count()).toBe(1)
    await expect.poll(() => focusedId(page)).toBe('rates-back')

    await page.keyboard.press('Escape')

    await expect.poll(() => popover.locator('[data-page]').count()).toBe(0)
    await expect.poll(() => focusedId(page)).toBe(`card-${daysAgo(7)}-JPY`)
  })

  test('clicking ← All rates as the field saves goes back to the cards', async () => {
    const { page, popover } = await openTwo()
    await openCard(popover, 'JPY')
    await rateField(popover, 'JPY').fill('0.0091')

    await popover.getByRole('button', { name: copy.reports.cards.back }).click({ delay: 150 })

    await expect.poll(() => popover.locator('[data-page]').count()).toBe(0)
    await expect.poll(() => focusedId(page)).toBe(`card-${daysAgo(7)}-JPY`)
  })

  test('undoing the fix takes Next → away and puts the cursor in the field', async () => {
    const { page, popover } = await jpyFixed()

    await page.keyboard.press('Control+z')

    await expect.poll(() => savedUnder(popover, 'JPY').count()).toBe(0)
    await expect.poll(() => rateField(popover, 'JPY').inputValue()).toBe('')
    await expect.poll(() => nextButton(popover).count()).toBe(0)
    await expect.poll(() => focusedId(page)).toBe(`guess-${daysAgo(7)}-JPY`)
  })

  test('undoing the last fix puts the cursor in the field from ← All rates', async () => {
    const { page, popover } = await openTwo()
    await writeRate(popover, '0.0091', 'JPY')
    await page.keyboard.press('Enter')
    await expect.poll(() => pageKey(popover)).toBe(`${today()}-EUR`)
    await page.keyboard.press('Enter')
    await writeRate(popover, '1.5', 'EUR')
    await expect.poll(() => focusedId(page)).toBe('rates-back')

    await page.keyboard.press('Control+z')

    await expect.poll(() => savedUnder(popover, 'EUR').count()).toBe(0)
    await expect.poll(() => rateField(popover, 'EUR').inputValue()).toBe('')
    await expect.poll(() => nextButton(popover).count()).toBe(0)
    await expect.poll(() => focusedId(page)).toBe(`guess-${today()}-EUR`)
  })

  test('Escape on Next → goes back to the cards, the cursor on the card left', async () => {
    const { page, popover } = await jpyFixed()

    await page.keyboard.press('Escape')

    await expect.poll(() => popover.count()).toBe(1)
    await expect
      .poll(() => popover.getByRole('button', { name: copy.reports.cards.back }).count())
      .toBe(0)
    await expect.poll(() => focusedId(page)).toBe(`card-${daysAgo(7)}-JPY`)
  })

  test('Keep this rate on a page puts the cursor on Next →, and Enter opens the other card', async () => {
    const page = await aBorrowedWeek('0.0091', [today()])
    const popover = await openFigure(page, 'shown')
    await openCard(popover, 'JPY', today())

    await nearestButton(popover).click()

    await expect.poll(() => focusedText(page)).toBe(copy.reports.cards.next)
    await page.keyboard.press('Enter')
    await expect.poll(() => pageKey(popover)).toBe(`${today()}-EUR`)
  })
})

// A packaged build always asks frankfurter.dev, whatever HAVE_FISH_RATES_URL says.
describe.skipIf(process.env.E2E_APP)('walking the rates popover with a rate service', () => {
  test('Escape keeps a fetched rate in its field', async () => {
    const service = await aRateService()
    const page = await aYenWeek(service.env)
    const popover = await openFigure(page, 'shown')
    await allowOnce(popover)
    await openCard(popover, 'JPY', today())
    await expect.poll(() => dayField(popover, 'JPY', today()).inputValue()).toBe('0.0091')

    await page.keyboard.press('Escape')
    await expect.poll(() => focusedId(page)).toBe(`card-${today()}-JPY`)
    await openCard(popover, 'JPY', today())

    await expect.poll(() => dayField(popover, 'JPY', today()).inputValue()).toBe('0.0091')
  })

  test('Escape while a fetch waits closes the popover, even from a page', async () => {
    const service = await aRateService('0.0091', 500)
    const page = await aYenWeek(service.env)
    const popover = await openFigure(page, 'shown')
    await openCard(popover, 'JPY', today())
    await allowOnce(popover)

    await page.keyboard.press('Escape')

    await expect.poll(() => popover.count()).toBe(0)
    await expect.poll(() => focusedLabel(page)).toBe(copy.reports.tree.label)
  })
})

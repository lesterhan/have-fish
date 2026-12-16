// Fixing a guessed rate in Reports, in the built app: a figure's popover by mouse and by keys
// (G, and Ctrl+K's Fix guessed rates), and the nearest rates written for the lines that borrow.

import type { Locator, Page } from 'playwright-core'
import { describe, expect, test } from 'vitest'
import { copy } from '../copy'
import {
  aHome,
  daysAgo,
  descriptionOf,
  fetchThatAsks,
  focusedId,
  focusedIn,
  focusedLabel,
  fromWallet,
  goTo,
  launch,
  shownDay,
  toastIn,
  treeRow,
  twoFrames,
} from './app'
import {
  aBorrowedWeek,
  allRates,
  asking,
  aWeekOfTwoGuesses,
  aYenWeek,
  aYenWeekAndTheOneBefore,
  cardsIn,
  dayField,
  expectDotted,
  footButtons,
  guesses,
  labelsOf,
  nearestButton,
  openCard,
  openFigure,
  rateField,
  savedUnder,
  selectUnsorted,
  textsOf,
  today,
  writeAndClose,
  writeRate,
  yenFromCash,
} from './rates'

/**
 * A borrowed line, as its name and the hint its field holds: its day, and the rate it borrows.
 */
const borrowedLine = (on: string, rate: string) => ({
  label: copy.reports.guesses.rate('JPY', 'CAD', shownDay(on)),
  // On its page a borrowed line's field holds the rate it borrows; the page says from when.
  hint: rate,
})

/** The popover's fields, each as its label and the hint it holds until a rate is typed. */
const fieldsOf = (popover: Locator) =>
  rateField(popover).evaluateAll((all) =>
    all.map((one) => ({
      // A borrowed line's field is named by aria-label, standing in the page's sentence.
      label:
        (one as HTMLInputElement).labels?.[0]?.innerText ?? one.getAttribute('aria-label') ?? '',
      hint: (one as HTMLInputElement).placeholder,
    })),
  )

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

    await expect.poll(() => fieldsOf(popover)).toEqual([borrowedLine(today(), '0.0091')])
  })

  test('this week’s figure writes today, and last week borrows it', async () => {
    const page = await aYenWeekAndTheOneBefore()

    const popover = await figureOnceWritten(page, 'shown', 'shown', 'before')
    await openCard(popover)

    await expect.poll(() => fieldsOf(popover)).toEqual([borrowedLine(daysAgo(7), '0.0091')])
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

    await expect.poll(() => fieldsOf(popover)).toEqual([borrowedLine(today(), '0.0091')])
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

  test('G on a guessed row opens its rates without a message', async () => {
    const page = await aYenWeek()

    const popover = await gOnUnsorted(page)

    await expect.poll(() => popover.count()).toBe(1)
    expect(await toastIn(page).innerText()).toBe('')
  })

  test('G with no row selected opens nothing, says there is nothing to fix, and the tree keeps the cursor', async () => {
    const page = await aYenWeek()
    await expect.poll(() => focusedLabel(page)).toBe(copy.reports.tree.label)
    await expect.poll(() => treeRow(page, 'Unsorted').getAttribute('aria-selected')).toBe('false')

    await page.keyboard.press('g')
    await twoFrames(page)

    expect(await guesses(page).count()).toBe(0)
    await expect.poll(() => toastIn(page).innerText()).toContain(copy.app.toast.nothingToFix)
    await expect.poll(() => focusedLabel(page)).toBe(copy.reports.tree.label)
  })

  test('G on a row that guessed nothing says there is nothing to fix, though another row guessed', async () => {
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
    await expect.poll(() => toastIn(page).innerText()).toContain(copy.app.toast.nothingToFix)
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

  test('Fix guessed rates from Ctrl+K in the Ledger says there is nothing to fix', async () => {
    const { page, press } = await aWeekOfTwoGuesses()
    await goTo(page, 'Ledger')

    const popover = await fixFromPalette(page, press)

    await expect.poll(() => popover.count()).toBe(0)
    await expect.poll(() => toastIn(page).innerText()).toContain(copy.app.toast.nothingToFix)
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
      .poll(async () => (await fieldsOf(popover)).filter(({ hint }) => hint === '0.009123'))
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

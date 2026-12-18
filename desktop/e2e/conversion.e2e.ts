// A yen spend a card kept to CAD paid, in the built app: the line asks what the card was charged,
// the row reads the yen, the card says the dollars and the rate, and the card owes the dollars,
// and Reports counts them.

import type { Locator, Page } from 'playwright-core'
import { describe, expect, test } from 'vitest'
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
  focusedIn,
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
  reportSums,
  reportTree,
  rows,
  shownDay,
  spendCells,
  treeRow,
  WRITE,
} from './app'
import {
  aBorrowedWeek,
  amountHeading,
  amountLine,
  aTypedWeek,
  aYenWeek,
  aYenWeekAndTheOneBefore,
  cardsIn,
  expectDotted,
  flip,
  guesses,
  labelsOf,
  openCard,
  openFigure,
  openSure,
  openUsed,
  paintOf,
  textsOf,
  today,
  underlineOf,
  writeAndClose,
  writeRate,
  yenFromCash,
} from './rates'

const CHARGED = `${WRITE} input[name=charged]`

/** The charged chip's field, open in the card. */
const CHARGED_FIELD = `${PANE} input[name=charged]`

/** Long enough for a saved chip's flash to end: its tick sits in the line until then. */
const PAST_FLASH = { timeout: 5_000 }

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

/** The headings over the list beside the tree: the block that holds the Amount button. */
const listHeadings = (page: Page) =>
  page
    .locator('[data-headings]')
    .filter({ has: page.getByRole('button', { name: copy.reports.spends.asPaid }) })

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

  test('the amount chip, 40 cad and Enter: the card has no converted line', async () => {
    const page = await aDinner()
    await openSelected(page)
    expect(await page.locator(CONVERTED).count()).toBe(1)

    await openChip(page, 'amount')
    await page.fill(`${PANE} input[name=amount]`, '40 cad')
    await page.press(`${PANE} input[name=amount]`, 'Enter')

    await expect.poll(() => page.locator(CONVERTED).count()).toBe(0)
  })

  test('after 40 cad, visa owes 40.00', async () => {
    const page = await aDinner()
    await change(page, 'amount', '40 cad')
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

  test('after 40 cad, Ctrl+Z on the list: the card converts the 36.20 again', async () => {
    const page = await aDinner()
    await change(page, 'amount', '40 cad')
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

  test('one rate typed there makes the figure sure, its card saying an average rate', async () => {
    const page = await aFreeYenWeek()
    const popover = await openFigure(page, 'shown')

    await writeAndClose(popover, '0.0091')

    const shown = treeRow(page, 'Unsorted').locator('[data-cell=shown]')
    await expect.poll(() => shown.locator('[data-guessed]').count()).toBe(0)
    await expect.poll(() => shown.locator('[data-converted]').count()).toBe(1)

    const sure = await openUsed(page, 'shown')
    await expect.poll(async () => (await cardsIn(sure)).map((card) => card.mark)).toEqual(['cost'])
    await expect
      .poll(() => sure.getByRole('img', { name: "Your JPY's average rate" }).count())
      .toBe(1)
  })

  test('a cost card’s page says an average rate, and what it blends', async () => {
    const page = await aFreeYenWeek()
    const popover = await openFigure(page, 'shown')
    await writeAndClose(popover, '0.0091')

    const sure = await openUsed(page, 'shown')
    await openSure(sure)

    await expect.poll(() => sure.locator('[data-kind]').innerText()).toBe('Average rate')
    await expect
      .poll(() => sure.locator('[data-where]').innerText())
      .toBe(
        'Blends what your JPY cost with their rate on arrival. Details in Accounts → Currencies.',
      )
  })
})

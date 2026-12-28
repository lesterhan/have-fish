// Setting up a new kind of file in short steps: the heading, the pickers and the foot.

import type { Locator, Page } from 'playwright-core'
import { describe, expect, test } from 'vitest'
import { copy } from '../copy'
import {
  accountLines,
  addAccount,
  aHome,
  focusedId,
  focusedIn,
  focusedLabel,
  focusedName,
  focusedText,
  goTo,
  launch,
  rows,
  twoFrames,
} from './app'
import { EACH, eachReady, eachWritten, threeAccounts } from './each'
import { centreOf, insideWindow, onTop } from './placed'
import {
  cellsAt,
  changeSetup,
  confirm,
  confirmJuly,
  dropFile,
  dropTarget,
  forward,
  JULY,
  mapTo,
  onImport,
  owedSwitch,
  pickBasics,
  pickColumn,
  region,
  rowsBox,
  seeRows,
  selectedOption,
  stepHeading,
  table,
  toRows,
} from './statement'

const CHEQUING = [
  'Date,Amount,Description,Balance',
  '2026-07-14,-12.50,Coffee,100.00',
  '2026-07-15,40.00,Salary,140.00',
].join('\n')
const CARD =
  'Date,Amount,Description\n2026-07-14,12.50,Coffee\n2026-07-15,3.00,Tea\n2026-07-16,-40.00,Payment'
const FEE = 'Date,Amount,Description,Charge\n2026-07-14,-12.50,Coffee,0.50\n2026-07-15,-3.00,Tea,'
const SWAP =
  'Date,Amount,Description,Type\n2026-07-14,12.50,Coffee,OUT\n2026-07-15,40.00,Gift,IN\n2026-07-16,5.00,Swap,NEUTRAL'
const LONG_ACCOUNT = 'wise'.repeat(15)
const STATUSES = Array.from(
  { length: 12 },
  (_, i) => `AWAITING-SETTLEMENT-STATUS-NUMBER-${String(i + 1).padStart(2, '0')}`,
)
const MANY_STATUS = [
  'Date,Amount,Description,Status',
  ...STATUSES.map(
    (word, i) => `2026-07-${String(i + 1).padStart(2, '0')},-${i + 1}.00,Row ${i + 1},${word}`,
  ),
].join('\n')

const back = (page: Page) =>
  page.getByRole('button', { name: copy.imports.setup.back, exact: true })
const pressButton = (page: Page, words: string) =>
  page.getByRole('button', { name: words, exact: true })
const current = (page: Page) =>
  page.locator('nav[aria-label=Places] [aria-current=page]').innerText()
const picker = (page: Page, label: string) =>
  page.getByRole('combobox', { name: label, exact: true })
const heading = (at: number, of: number, name: string) =>
  copy.imports.setup.steps.title(at, of, name)

const listOpen = (pick: Locator) => pick.evaluate((element) => element.matches(':open'))

/** Opens a picker's native list through the real keys; retries only a key the page never saw. */
async function openList(page: Page, press: (keys: string) => void, pick: Locator): Promise<void> {
  await page.evaluate(() => {
    const seen = (event: KeyboardEvent) => {
      if (event.key !== 'ArrowDown') return
      document.documentElement.dataset.listKey = 'seen'
      window.removeEventListener('keydown', seen, true)
    }
    window.addEventListener('keydown', seen, true)
  })
  const arrived = () => page.evaluate(() => document.documentElement.dataset.listKey === 'seen')
  for (let tries = 1; tries <= 3; tries++) {
    press('alt+Down')
    const reached = await expect
      .poll(async () => (await listOpen(pick)) || (await arrived()), { timeout: 1_500 })
      .toBe(true)
      .then(() => true)
      .catch(() => false)
    if (!reached) continue
    await expect
      .poll(() => listOpen(pick), { message: 'Alt+Down reached the page, but no list opened' })
      .toBe(true)
    return
  }
  throw new Error('Alt+Down never reached the page in three presses')
}

describe('Import, the setup’s steps', () => {
  test('shows the first step with the four basics and opens the rows when mapped', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await dropFile(page, 'july.csv', JULY)

    await expect
      .poll(() => stepHeading(page).innerText())
      .toBe(heading(1, 4, copy.imports.setup.steps.basics))
    for (const label of [
      copy.imports.account.label,
      copy.imports.columns.date,
      copy.imports.columns.amount,
      copy.imports.columns.description,
    ]) {
      await expect.poll(() => picker(page, label).isVisible()).toBe(true)
    }
    await expect.poll(() => region(page).getByRole('combobox').count()).toBe(4)
    await expect.poll(() => owedSwitch(page).count()).toBe(0)
    await expect.poll(() => dropTarget(page).isVisible()).toBe(true)
    await expect.poll(() => forward(page).innerText()).toBe(copy.imports.setup.next)
    await expect.poll(() => back(page).count()).toBe(0)

    await mapTo(page, 'wise:czk')
    await expect.poll(() => confirm(page).count()).toBe(1)
  })

  test('tabs from Into through the basics to Next', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await dropFile(page, 'july.csv', JULY)

    await picker(page, copy.imports.account.label).focus()
    for (const id of ['import-date', 'import-amount', 'import-description']) {
      await page.keyboard.press('Tab')
      await expect.poll(() => focusedId(page)).toBe(id)
    }
    await page.keyboard.press('Tab')
    await expect.poll(() => focusedText(page)).toBe(copy.imports.setup.next)
  })

  test('names what is missing and stays on the step when Next is pressed', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await dropFile(page, 'july.csv', JULY)
    await pickColumn(page, copy.imports.columns.date, 'Date')

    await expect
      .poll(() =>
        page
          .getByText(
            copy.imports.setup.missing([
              copy.imports.columns.amount,
              copy.imports.columns.description,
            ]),
          )
          .count(),
      )
      .toBe(1)
    await forward(page).click()

    await expect
      .poll(() => stepHeading(page).innerText())
      .toBe(heading(1, 4, copy.imports.setup.steps.basics))
    await expect.poll(() => focusedId(page)).toBe('import-amount')
    await expect.poll(() => table(page).count()).toBe(0)
  })

  test('goes to the second step with the switch and In or out', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await dropFile(page, 'july.csv', JULY)
    await pickBasics(page, 'wise:czk')
    await forward(page).click()

    await expect
      .poll(() => stepHeading(page).innerText())
      .toBe(heading(2, 4, copy.imports.setup.steps.direction))
    await expect.poll(() => owedSwitch(page).isVisible()).toBe(true)
    await expect.poll(() => picker(page, copy.imports.columns.direction).isVisible()).toBe(true)
    await expect.poll(() => dropTarget(page).isVisible()).toBe(true)
    await expect.poll(() => back(page).isVisible()).toBe(true)
    await expect.poll(() => focusedId(page)).toBe('import-liability')
  })

  test('keeps the switch checked on a card account and imports into it', async () => {
    const { page } = await launch(aHome())
    await addAccount(page, 'visa', 'card', 'CZK')
    await goTo(page, 'Import')
    await dropFile(page, 'card.csv', CARD)
    await pickBasics(page, 'visa')
    await forward(page).click()

    await expect
      .poll(() => stepHeading(page).innerText())
      .toBe(heading(2, 4, copy.imports.setup.steps.direction))
    await expect.poll(() => owedSwitch(page).isChecked()).toBe(true)
    await toRows(page)
    await expect.poll(() => confirm(page, ['visa']).count()).toBe(1)
  })

  test('presses Enter on the switch once and goes on a step', async () => {
    const { page } = await launch(aHome())
    await addAccount(page, 'visa', 'card', 'CZK')
    await goTo(page, 'Import')
    await dropFile(page, 'card.csv', CARD)
    await pickBasics(page, 'visa')
    await forward(page).click()
    await expect
      .poll(() => stepHeading(page).innerText())
      .toBe(heading(2, 4, copy.imports.setup.steps.direction))

    await owedSwitch(page).focus()
    await page.keyboard.press('Enter')
    await expect
      .poll(() => stepHeading(page).innerText())
      .toBe(heading(3, 4, copy.imports.setup.steps.currencies))
    await back(page).click()
    await expect
      .poll(() => stepHeading(page).innerText())
      .toBe(heading(2, 4, copy.imports.setup.steps.direction))
    await expect.poll(() => owedSwitch(page).isChecked()).toBe(true)

    await owedSwitch(page).focus()
    await page.keyboard.down('Enter')
    await page.keyboard.down('Enter')
    await page.keyboard.down('Enter')
    await page.keyboard.up('Enter')
    await expect
      .poll(() => stepHeading(page).innerText())
      .toBe(heading(3, 4, copy.imports.setup.steps.currencies))
    await back(page).click()
    await expect
      .poll(() => stepHeading(page).innerText())
      .toBe(heading(2, 4, copy.imports.setup.steps.direction))
    await expect.poll(() => owedSwitch(page).isChecked()).toBe(true)
  })

  test('walks from the second step through currencies to status', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await dropFile(page, 'july.csv', JULY)
    await pickBasics(page, 'wise:czk')
    await forward(page).click()
    await expect
      .poll(() => stepHeading(page).innerText())
      .toBe(heading(2, 4, copy.imports.setup.steps.direction))

    await forward(page).click()
    await expect
      .poll(() => stepHeading(page).innerText())
      .toBe(heading(3, 4, copy.imports.setup.steps.currencies))
    for (const label of [
      copy.imports.columns.currency,
      copy.imports.columns.paid,
      copy.imports.columns.fee,
    ]) {
      await expect.poll(() => picker(page, label).isVisible()).toBe(true)
    }
    for (const label of [copy.imports.columns.paidIn, copy.imports.columns.feeIn]) {
      await expect.poll(() => picker(page, label).count()).toBe(0)
    }

    await pressButton(page, copy.imports.setup.allHeld('CZK')).click()
    await forward(page).click()
    await expect
      .poll(() => stepHeading(page).innerText())
      .toBe(heading(4, 4, copy.imports.setup.steps.status))
    await expect.poll(() => picker(page, copy.imports.columns.status).isVisible()).toBe(true)
    await pressButton(page, copy.imports.setup.everyRow).click()
    await expect.poll(() => forward(page).innerText()).toBe(copy.imports.setup.see)
  })

  test('adds the accounts step when a currency other than Into’s is read', async () => {
    const { page } = await launch(aHome())
    await threeAccounts(page)
    await dropFile(page, 'each.csv', EACH)
    await pickBasics(page, 'wise:czk')
    await forward(page).click()
    await forward(page).click()
    await expect
      .poll(() => stepHeading(page).innerText())
      .toBe(heading(3, 4, copy.imports.setup.steps.currencies))

    const currency = picker(page, copy.imports.columns.currency)
    await currency.focus()
    await expect.poll(() => focusedId(page)).toBe('import-currency')
    await currency.selectOption({ label: 'Currency' })
    await expect
      .poll(() => stepHeading(page).innerText())
      .toBe(heading(3, 5, copy.imports.setup.steps.currencies))
    await expect.poll(() => focusedId(page)).toBe('import-currency')

    await pressButton(page, copy.imports.setup.rest).click()
    await forward(page).click()
    await expect
      .poll(() => stepHeading(page).innerText())
      .toBe(heading(4, 5, copy.imports.setup.steps.status))
    await expect.poll(() => forward(page).innerText()).toBe(copy.imports.setup.next)
    await pressButton(page, copy.imports.setup.everyRow).click()
    await forward(page).click()
    await expect
      .poll(() => stepHeading(page).innerText())
      .toBe(heading(5, 5, copy.imports.setup.steps.accounts))
    await expect.poll(() => picker(page, copy.imports.to.row('CAD')).isVisible()).toBe(true)
    await expect.poll(() => picker(page, copy.imports.to.row('EUR')).isVisible()).toBe(true)
    await expect.poll(() => forward(page).innerText()).toBe(copy.imports.setup.see)
  })

  test('removes the accounts step when Currency goes back to None and keeps picks', async () => {
    const { page } = await launch(aHome())
    await threeAccounts(page)
    await dropFile(page, 'each.csv', EACH)
    await pickBasics(page, 'wise:czk')
    await forward(page).click()
    await forward(page).click()
    const currency = picker(page, copy.imports.columns.currency)
    await currency.selectOption({ label: 'Currency' })
    await pressButton(page, copy.imports.setup.rest).click()
    await forward(page).click()
    await pressButton(page, copy.imports.setup.everyRow).click()
    await forward(page).click()
    await expect
      .poll(() => stepHeading(page).innerText())
      .toBe(heading(5, 5, copy.imports.setup.steps.accounts))

    await picker(page, copy.imports.to.row('CAD')).selectOption({ label: 'wise:cad' })
    await back(page).click()
    await back(page).click()
    await expect
      .poll(() => stepHeading(page).innerText())
      .toBe(heading(3, 5, copy.imports.setup.steps.currencies))
    await picker(page, copy.imports.columns.currency).selectOption({
      label: copy.imports.columns.noCurrency,
    })
    await expect
      .poll(() => stepHeading(page).innerText())
      .toBe(heading(3, 4, copy.imports.setup.steps.currencies))
    await expect
      .poll(() =>
        page
          .getByText(copy.imports.setup.notOffered('Currency', ['CAD', 'CZK', 'EUR'], 'CZK'))
          .count(),
      )
      .toBe(1)
    await expect.poll(() => pressButton(page, copy.imports.setup.allHeld('CZK')).count()).toBe(0)
    await forward(page).click()
    await expect
      .poll(() => stepHeading(page).innerText())
      .toBe(heading(4, 4, copy.imports.setup.steps.status))
    await expect.poll(() => forward(page).innerText()).toBe(copy.imports.setup.see)
    await back(page).click()
    await picker(page, copy.imports.columns.currency).selectOption({ label: 'Currency' })
    await forward(page).click()
    await forward(page).click()
    await expect
      .poll(() => stepHeading(page).innerText())
      .toBe(heading(5, 5, copy.imports.setup.steps.accounts))
    await expect
      .poll(() => selectedOption(page, copy.imports.to.row('CAD'), 'wise:cad').count())
      .toBe(1)
  })

  test('goes to step 4 with Into still to pick when the only account is undone', async () => {
    const { page, press } = await launch(aHome())
    await threeAccounts(page)
    await dropFile(page, 'each.csv', EACH)
    await mapTo(page, 'wise:czk', { currency: 'Currency' })
    await expect.poll(() => rowsBox(page).isVisible()).toBe(true)
    press('ctrl+z')
    await expect.poll(() => current(page)).toMatch(/^Accounts/)
    await expect
      .poll(async () => (await accountLines(page)).some((line) => line.includes(':czk')))
      .toBe(false)
    await goTo(page, 'Import')

    await expect
      .poll(() => stepHeading(page).innerText())
      .toBe(heading(4, 4, copy.imports.setup.steps.status))
    await expect
      .poll(() => page.getByText(copy.imports.setup.missing([copy.imports.account.label])).count())
      .toBe(1)
    await expect.poll(() => focusedId(page)).toBe('import-status')
    await forward(page).click()
    await expect
      .poll(() => stepHeading(page).innerText())
      .toBe(heading(1, 4, copy.imports.setup.steps.basics))
    await expect.poll(() => focusedId(page)).toBe('import-account')
  })

  test('keeps the picks when going back a step', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await dropFile(page, 'each.csv', EACH)
    await pickBasics(page, 'wise:czk')
    await forward(page).click()
    await picker(page, copy.imports.columns.direction).selectOption({ label: 'Direction' })
    await expect.poll(() => picker(page, copy.imports.direction.out).isVisible()).toBe(true)
    await picker(page, copy.imports.direction.out).selectOption({ label: 'OUT' })
    await back(page).click()

    await expect
      .poll(() => stepHeading(page).innerText())
      .toBe(heading(1, 4, copy.imports.setup.steps.basics))
    for (const [label, option] of [
      [copy.imports.columns.date, 'Date'],
      [copy.imports.columns.amount, 'Amount'],
      [copy.imports.columns.description, 'Description'],
    ] as const) {
      await expect.poll(() => selectedOption(page, label, option).count()).toBe(1)
    }
    await forward(page).click()
    await expect
      .poll(() => stepHeading(page).innerText())
      .toBe(heading(2, 4, copy.imports.setup.steps.direction))
    await expect
      .poll(() => selectedOption(page, copy.imports.columns.direction, 'Direction').count())
      .toBe(1)
    await expect.poll(() => selectedOption(page, copy.imports.direction.out, 'OUT').count()).toBe(1)
  })

  test('keeps the picks made on other steps when Change setup opens step 1', async () => {
    const { page } = await launch(aHome())
    await threeAccounts(page)
    await eachReady(page)
    await changeSetup(page).click()
    await forward(page).click()
    await forward(page).click()

    await expect
      .poll(() => stepHeading(page).innerText())
      .toBe(heading(3, 5, copy.imports.setup.steps.currencies))
    for (const [label, option] of [
      [copy.imports.columns.currency, 'Currency'],
      [copy.imports.columns.paid, 'Got'],
      [copy.imports.columns.paidIn, 'Got in'],
      [copy.imports.columns.fee, 'Charge'],
    ] as const) {
      await expect.poll(() => selectedOption(page, label, option).count()).toBe(1)
    }
    await toRows(page)
    await pickColumn(page, copy.imports.to.row('CAD'), 'wise:cad')
    await expect
      .poll(async () => (await cellsAt(page, 'Museum'))[1] ?? '')
      .toContain(copy.imports.preview.paid)
    await expect
      .poll(async () => (await cellsAt(page, 'Museum'))[1] ?? '')
      .toContain(copy.imports.preview.fee)
    await eachWritten(page)
  })

  test('goes back a step on Escape', async () => {
    const { page } = await launch(aHome())
    await threeAccounts(page)
    await dropFile(page, 'each.csv', EACH)
    await pickBasics(page, 'wise:czk')
    await forward(page).click()
    await forward(page).click()
    await picker(page, copy.imports.columns.currency).focus()
    await expect.poll(() => focusedId(page)).toBe('import-currency')

    await page.keyboard.press('Escape')
    await expect
      .poll(() => stepHeading(page).innerText())
      .toBe(heading(2, 4, copy.imports.setup.steps.direction))
    await page.keyboard.press('Escape')
    await expect
      .poll(() => stepHeading(page).innerText())
      .toBe(heading(1, 4, copy.imports.setup.steps.basics))
    await expect.poll(() => focusedId(page)).toBe('import-account')
  })

  test('keeps the file open on Escape past step 1 and puts it away on step 1', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await confirmJuly(page)
    await dropFile(page, 'july.csv', JULY)
    await mapTo(page, 'wise:czk')
    await changeSetup(page).click()
    await forward(page).click()
    await expect
      .poll(() => stepHeading(page).innerText())
      .toBe(heading(2, 4, copy.imports.setup.steps.direction))

    await page.keyboard.press('Escape')
    await expect
      .poll(() => stepHeading(page).innerText())
      .toBe(heading(1, 4, copy.imports.setup.steps.basics))
    await page.keyboard.press('Escape')
    await expect.poll(() => dropTarget(page).innerText()).toContain(copy.imports.drop.prompt)
  })

  test('goes back on Escape with the cursor on the body, and keeps the file open', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await confirmJuly(page)
    await dropFile(page, 'july.csv', JULY)
    await mapTo(page, 'wise:czk')
    await changeSetup(page).click()
    await forward(page).click()
    await expect
      .poll(() => stepHeading(page).innerText())
      .toBe(heading(2, 4, copy.imports.setup.steps.direction))
    await stepHeading(page).click()
    await expect.poll(() => focusedId(page)).toBe('')
    await page.keyboard.press('Escape')
    await expect
      .poll(() => stepHeading(page).innerText())
      .toBe(heading(1, 4, copy.imports.setup.steps.basics))
    await expect.poll(() => region(page).locator('h1').innerText()).toBe('july.csv')

    await dropFile(page, 'chequing.csv', CHEQUING)
    await expect.poll(() => region(page).locator('h1').innerText()).toBe('chequing.csv')
    await expect.poll(() => picker(page, copy.imports.columns.date).inputValue()).toBe('')
    await pickBasics(page, 'wise:czk')
    await forward(page).click()
    await expect
      .poll(() => stepHeading(page).innerText())
      .toBe(heading(2, 4, copy.imports.setup.steps.direction))
    await stepHeading(page).click()
    await expect.poll(() => focusedId(page)).toBe('')
    await page.keyboard.press('Escape')
    await expect
      .poll(() => stepHeading(page).innerText())
      .toBe(heading(1, 4, copy.imports.setup.steps.basics))
    await expect.poll(() => region(page).locator('h1').innerText()).toBe('chequing.csv')
  })

  test('leaves Escape to the rows’ screen, which puts a file with nothing new away', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await confirmJuly(page)
    await dropFile(page, 'july.csv', JULY)
    await mapTo(page, 'wise:czk')
    await expect
      .poll(() => page.getByText(copy.imports.preview.nothingNew('july.csv', 2)).count())
      .toBe(1)
    await region(page).locator('h1').click()
    await expect.poll(() => focusedName(page)).toBe('BODY')
    await page.keyboard.press('Escape')

    await expect.poll(() => region(page).locator('h1').innerText()).toBe(copy.imports.title)
  })

  test('keeps the step when Escape is pressed on nothing in another place', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await dropFile(page, 'july.csv', JULY)
    await pickBasics(page, 'wise:czk')
    await forward(page).click()
    await expect
      .poll(() => stepHeading(page).innerText())
      .toBe(heading(2, 4, copy.imports.setup.steps.direction))

    await goTo(page, 'Ledger')
    await expect.poll(() => current(page)).toMatch(/^Ledger/)
    await page.locator(':focus').blur()
    await expect.poll(() => focusedName(page)).toBe('BODY')
    await page.keyboard.press('Escape')
    await goTo(page, 'Import')

    await expect
      .poll(() => stepHeading(page).innerText())
      .toBe(heading(2, 4, copy.imports.setup.steps.direction))
  })

  test('closes the palette on Escape and keeps the step', async () => {
    const { page, press } = await launch(aHome())
    await onImport(page)
    await dropFile(page, 'july.csv', JULY)
    await pickBasics(page, 'wise:czk')
    await forward(page).click()
    await expect
      .poll(() => stepHeading(page).innerText())
      .toBe(heading(2, 4, copy.imports.setup.steps.direction))

    press('ctrl+k')
    await expect.poll(() => focusedIn(page)).toBe(`${copy.palette.label} palette`)
    await page.keyboard.press('Escape')
    await expect.poll(() => page.getByRole('dialog', { name: copy.palette.label }).count()).toBe(0)

    await expect
      .poll(() => stepHeading(page).innerText())
      .toBe(heading(2, 4, copy.imports.setup.steps.direction))
    await expect.poll(() => region(page).locator('h1').innerText()).toBe('july.csv')
  })

  test('goes back once for a held Escape and never puts the file away', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await confirmJuly(page)
    await dropFile(page, 'july.csv', JULY)
    await mapTo(page, 'wise:czk')
    await changeSetup(page).click()
    await forward(page).click()
    await forward(page).click()
    const currency = picker(page, copy.imports.columns.currency)
    await currency.focus()
    await expect.poll(() => focusedId(page)).toBe('import-currency')

    for (let i = 0; i < 5; i++) await page.keyboard.down('Escape')
    await page.keyboard.up('Escape')
    await expect
      .poll(() => stepHeading(page).innerText())
      .toBe(heading(2, 4, copy.imports.setup.steps.direction))
    await expect.poll(() => region(page).locator('h1').innerText()).toBe('july.csv')

    for (let i = 0; i < 3; i++) await page.keyboard.down('Escape')
    await page.keyboard.up('Escape')
    await expect
      .poll(() => stepHeading(page).innerText())
      .toBe(heading(1, 4, copy.imports.setup.steps.basics))
    await expect.poll(() => region(page).locator('h1').innerText()).toBe('july.csv')
  })

  test('presses Enter on a picker to go on, and to see the rows on the last step', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await dropFile(page, 'july.csv', JULY)
    await pickBasics(page, 'wise:czk')
    await picker(page, copy.imports.columns.description).focus()
    await expect.poll(() => focusedId(page)).toBe('import-description')
    await page.keyboard.press('Enter')
    await expect
      .poll(() => stepHeading(page).innerText())
      .toBe(heading(2, 4, copy.imports.setup.steps.direction))
    await forward(page).click()
    await expect
      .poll(() => stepHeading(page).innerText())
      .toBe(heading(3, 4, copy.imports.setup.steps.currencies))
    await pressButton(page, copy.imports.setup.allHeld('CZK')).click()
    await forward(page).click()
    await expect
      .poll(() => stepHeading(page).innerText())
      .toBe(heading(4, 4, copy.imports.setup.steps.status))
    await pressButton(page, copy.imports.setup.everyRow).click()
    await picker(page, copy.imports.columns.status).focus()
    await expect.poll(() => focusedId(page)).toBe('import-status')
    await page.keyboard.press('Enter')

    await expect.poll(() => focusedLabel(page)).toBe(copy.imports.preview.label)
    await expect.poll(() => confirm(page).count()).toBe(1)
    await expect
      .poll(() => page.getByRole('listbox', { name: copy.imports.list.label }).count())
      .toBe(0)
    await goTo(page, 'Ledger')
    await expect.poll(() => rows(page)).toEqual([])
  })

  test('keeps an open picker list’s Enter as its own pick, and a held Enter does not go on', async () => {
    const { page, press } = await launch(aHome())
    await onImport(page)
    await dropFile(page, 'july.csv', JULY)
    await picker(page, copy.imports.columns.date).selectOption({ label: 'Date' })
    await picker(page, copy.imports.columns.amount).selectOption({ label: 'Amount' })
    const description = picker(page, copy.imports.columns.description)
    await description.focus()
    await expect.poll(() => focusedId(page)).toBe('import-description')

    await openList(page, press, description)
    press('Down')
    press('Down')
    press('Down')
    await page.keyboard.down('Enter')
    await page.keyboard.down('Enter')
    await page.keyboard.down('Enter')
    await page.keyboard.up('Enter')

    await expect
      .poll(() => selectedOption(page, copy.imports.columns.description, 'Description').count())
      .toBe(1)
    await expect.poll(() => listOpen(description)).toBe(false)
    await expect
      .poll(() => stepHeading(page).innerText())
      .toBe(heading(1, 4, copy.imports.setup.steps.basics))
    await expect.poll(() => focusedId(page)).toBe('import-description')
  })

  test('keeps an open picker list’s Escape as closing the list, not going back', async () => {
    const { page, press } = await launch(aHome())
    await onImport(page)
    await dropFile(page, 'july.csv', JULY)
    await pickBasics(page, 'wise:czk')
    await forward(page).click()
    const direction = picker(page, copy.imports.columns.direction)
    await direction.focus()
    await expect.poll(() => focusedId(page)).toBe('import-direction')

    await openList(page, press, direction)
    press('Escape')
    await expect.poll(() => listOpen(direction)).toBe(false)
    await expect
      .poll(() => stepHeading(page).innerText())
      .toBe(heading(2, 4, copy.imports.setup.steps.direction))
    await expect.poll(() => focusedId(page)).toBe('import-direction')

    const at = await centreOf(direction)
    await page.mouse.click(at.x, at.y)
    await expect.poll(() => listOpen(direction)).toBe(true)
    press('Escape')
    await expect.poll(() => listOpen(direction)).toBe(false)
    await expect
      .poll(() => stepHeading(page).innerText())
      .toBe(heading(2, 4, copy.imports.setup.steps.direction))
    await expect.poll(() => focusedId(page)).toBe('import-direction')
  })

  test('goes on once for a held Enter on Next', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await dropFile(page, 'july.csv', JULY)
    await mapTo(page, 'wise:czk')
    await changeSetup(page).click()
    await expect
      .poll(() => stepHeading(page).innerText())
      .toBe(heading(1, 4, copy.imports.setup.steps.basics))
    await forward(page).focus()

    await page.keyboard.down('Enter')
    await page.keyboard.down('Enter')
    await page.keyboard.down('Enter')
    await page.keyboard.up('Enter')
    await expect
      .poll(() => stepHeading(page).innerText())
      .toBe(heading(2, 4, copy.imports.setup.steps.direction))
    await twoFrames(page)
    await expect
      .poll(() => stepHeading(page).innerText())
      .toBe(heading(2, 4, copy.imports.setup.steps.direction))
  })

  test('works each of three Enter presses on Next and a picker', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await dropFile(page, 'july.csv', JULY)
    await mapTo(page, 'wise:czk')
    await changeSetup(page).click()
    await forward(page).click()
    await forward(page).click()
    await forward(page).focus()
    await expect
      .poll(() => stepHeading(page).innerText())
      .toBe(heading(3, 4, copy.imports.setup.steps.currencies))

    await page.keyboard.press('Enter')
    await expect
      .poll(() => stepHeading(page).innerText())
      .toBe(heading(4, 4, copy.imports.setup.steps.status))
    await page.keyboard.press('Enter')
    await expect.poll(() => focusedLabel(page)).toBe(copy.imports.preview.label)
    await page.keyboard.press('Enter')

    await expect.poll(() => focusedLabel(page)).toBe(copy.imports.preview.label)
    await expect.poll(() => confirm(page).count()).toBe(1)
    await expect
      .poll(() => page.getByRole('listbox', { name: copy.imports.list.label }).count())
      .toBe(0)
  })

  test('takes each click on Next without moving the pointer, and drops a press after See the rows', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await dropFile(page, 'july.csv', JULY)
    await mapTo(page, 'wise:czk')
    await changeSetup(page).click()
    const at = await centreOf(forward(page))

    for (const [index, name] of [
      [2, copy.imports.setup.steps.direction],
      [3, copy.imports.setup.steps.currencies],
      [4, copy.imports.setup.steps.status],
    ] as const) {
      await page.mouse.click(at.x, at.y)
      await expect.poll(() => stepHeading(page).innerText()).toBe(heading(index, 4, name))
    }
    await page.mouse.click(at.x, at.y)
    await expect.poll(() => focusedLabel(page)).toBe(copy.imports.preview.label)
    await page.mouse.click(at.x, at.y)
    await expect.poll(() => focusedLabel(page)).toBe(copy.imports.preview.label)
    await expect.poll(() => confirm(page).count()).toBe(1)
    await expect
      .poll(() => page.getByRole('listbox', { name: copy.imports.list.label }).count())
      .toBe(0)
  })

  test('draws the forward button in the same place on every step', async () => {
    const { page } = await launch(aHome())
    await page.setViewportSize({ width: 1280, height: 800 })
    await threeAccounts(page)
    await dropFile(page, 'each.csv', EACH)
    await mapTo(page, 'wise:czk', { currency: 'Currency' })
    await changeSetup(page).click()

    const names = [
      copy.imports.setup.steps.basics,
      copy.imports.setup.steps.direction,
      copy.imports.setup.steps.currencies,
      copy.imports.setup.steps.status,
      copy.imports.setup.steps.accounts,
    ]
    const boxes: { x: number; y: number }[] = []
    for (const [index, name] of names.entries()) {
      await expect
        .poll(() => stepHeading(page).innerText())
        .toBe(heading(index + 1, names.length, name))
      const box = await forward(page).boundingBox()
      if (box === null) throw new Error('expected the forward button a box')
      boxes.push({ x: box.x, y: box.y })
      if (index < names.length - 1) await forward(page).click()
    }
    const [first] = boxes
    if (first === undefined) throw new Error('expected a first box')
    for (const box of boxes) {
      expect(Math.abs(box.x - first.x)).toBeLessThanOrEqual(1)
      expect(Math.abs(box.y - first.y)).toBeLessThanOrEqual(1)
    }
  })

  test('keeps the forward button in place with twelve status words still to pick', async () => {
    const { page } = await launch(aHome())
    await page.setViewportSize({ width: 1280, height: 800 })
    await addAccount(page, LONG_ACCOUNT, 'bank', 'CZK')
    await goTo(page, 'Import')
    await dropFile(page, 'statuses.csv', MANY_STATUS)
    await pickBasics(page, LONG_ACCOUNT)
    const first = await forward(page).boundingBox()
    if (first === null) throw new Error('expected the forward button a box')
    await forward(page).click()
    await expect
      .poll(() => stepHeading(page).innerText())
      .toBe(heading(2, 4, copy.imports.setup.steps.direction))
    await forward(page).click()
    await expect
      .poll(() => stepHeading(page).innerText())
      .toBe(heading(3, 4, copy.imports.setup.steps.currencies))
    await pressButton(page, copy.imports.setup.allHeld('CZK')).click()
    await forward(page).click()
    await expect
      .poll(() => stepHeading(page).innerText())
      .toBe(heading(4, 4, copy.imports.setup.steps.status))
    await pickColumn(page, copy.imports.columns.status, 'Status')

    const words = copy.imports.setup.missing(STATUSES.map(copy.imports.setup.word))
    await expect.poll(() => page.getByText(words).count()).toBe(1)
    const wordsBox = await page.getByText(words).boundingBox()
    const last = await forward(page).boundingBox()
    if (wordsBox === null || last === null) throw new Error('expected boxes')
    expect(wordsBox.height).toBeGreaterThanOrEqual(last.height * 2)
    expect(Math.abs(last.x - first.x)).toBeLessThanOrEqual(1)
    expect(Math.abs(last.y - first.y)).toBeLessThanOrEqual(1)
  })

  test('stops a double click on Next at the next step’s missing pick', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await dropFile(page, 'each.csv', EACH)
    await pickBasics(page, 'wise:czk')
    await forward(page).click()
    await picker(page, copy.imports.columns.direction).selectOption({ label: 'Direction' })
    await back(page).click()
    await expect
      .poll(() => stepHeading(page).innerText())
      .toBe(heading(1, 4, copy.imports.setup.steps.basics))

    const at = await centreOf(forward(page))
    await page.mouse.dblclick(at.x, at.y)
    await expect
      .poll(() => stepHeading(page).innerText())
      .toBe(heading(2, 4, copy.imports.setup.steps.direction))
    await expect
      .poll(() => page.getByText(copy.imports.setup.missing([copy.imports.direction.out])).count())
      .toBe(1)
    await expect.poll(() => focusedId(page)).toBe('import-out')
  })

  test('lands on Money out is from the word with no meaning', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await dropFile(page, 'typed.csv', SWAP)
    await mapTo(page, 'wise:czk')
    await pickColumn(page, copy.imports.columns.direction, 'Type')
    await pickColumn(page, copy.imports.direction.out, 'OUT')
    await pickColumn(page, copy.imports.direction.in, 'IN')
    await expect
      .poll(() => page.getByText(copy.imports.waits.word('NEUTRAL', 1, 0)).count())
      .toBe(1)
    const goToWord = page.getByRole('button', {
      name: copy.imports.rows.goTo(copy.imports.direction.out),
      exact: true,
    })
    await expect.poll(() => goToWord.count()).toBe(1)
    await page.mouse.move(500, 300)
    await goToWord.click()
    await expect
      .poll(() => stepHeading(page).innerText())
      .toBe(heading(2, 4, copy.imports.setup.steps.direction))
    await expect.poll(() => focusedId(page)).toBe('import-out')
  })

  test('lands on Fee in from the Fee in question', async () => {
    const { page } = await launch(aHome())
    await threeAccounts(page)
    await eachReady(page)
    await pickColumn(
      page,
      copy.imports.columns.feeIn,
      copy.imports.columns.usedBy('Currency', copy.imports.columns.currency),
    )
    const feeStop = copy.imports.mixed.feeIn('Currency', ['CAD', 'CZK', 'EUR'])
    await expect.poll(() => page.getByText(feeStop).count()).toBe(1)
    const goToFeeIn = page.getByRole('button', {
      name: copy.imports.rows.goTo(copy.imports.columns.feeIn),
      exact: true,
    })
    await expect.poll(() => goToFeeIn.count()).toBe(1)
    await page.mouse.move(500, 300)
    await goToFeeIn.click()
    await expect
      .poll(() => stepHeading(page).innerText())
      .toBe(heading(3, 4, copy.imports.setup.steps.currencies))
    await expect.poll(() => focusedId(page)).toBe('import-fee-in')
  })

  test('moves on from unpicked accounts to their wait on the rows', async () => {
    const { page } = await launch(aHome())
    await addAccount(page, 'jar:cad', 'bank', 'CAD')
    await addAccount(page, 'jar:eur', 'bank', 'EUR')
    await onImport(page)
    await dropFile(page, 'each.csv', EACH)
    await pickBasics(page, 'wise:czk')
    await forward(page).click()
    await forward(page).click()
    await picker(page, copy.imports.columns.currency).selectOption({ label: 'Currency' })
    await expect
      .poll(() => stepHeading(page).innerText())
      .toBe(heading(3, 5, copy.imports.setup.steps.currencies))
    await pressButton(page, copy.imports.setup.rest).click()
    await forward(page).click()
    await expect
      .poll(() => stepHeading(page).innerText())
      .toBe(heading(4, 5, copy.imports.setup.steps.status))
    await pressButton(page, copy.imports.setup.everyRow).click()
    await forward(page).click()
    await expect
      .poll(() => stepHeading(page).innerText())
      .toBe(heading(5, 5, copy.imports.setup.steps.accounts))
    await expect.poll(() => page.getByText(copy.imports.to.label, { exact: true }).count()).toBe(0)
    await expect
      .poll(() =>
        selectedOption(page, copy.imports.to.row('CAD'), copy.imports.account.choose).count(),
      )
      .toBe(1)
    await expect
      .poll(() =>
        selectedOption(page, copy.imports.to.row('EUR'), copy.imports.account.choose).count(),
      )
      .toBe(1)
    await expect.poll(() => page.getByText(/^Still to pick:/).count()).toBe(0)
    await seeRows(page).click()
    await expect.poll(() => rowsBox(page).isVisible()).toBe(true)
    await expect
      .poll(() => page.getByText(copy.imports.waits.accounts(['CAD', 'EUR'])).count())
      .toBe(1)
    await expect
      .poll(() =>
        page
          .getByRole('button', {
            name: copy.imports.rows.goTo(copy.imports.to.row('CAD')),
            exact: true,
          })
          .count(),
      )
      .toBe(1)
    await expect.poll(() => confirm(page).count()).toBe(0)
  })

  test('opens the first step from Change setup with Into focused', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await dropFile(page, 'july.csv', JULY)
    await mapTo(page, 'wise:czk')
    await changeSetup(page).click()

    await expect
      .poll(() => stepHeading(page).innerText())
      .toBe(heading(1, 4, copy.imports.setup.steps.basics))
    await expect.poll(() => focusedId(page)).toBe('import-account')
  })

  test('keeps the step when I leave Import and come back', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await dropFile(page, 'july.csv', JULY)
    await pickBasics(page, 'wise:czk')
    await forward(page).click()
    await forward(page).click()
    await expect
      .poll(() => stepHeading(page).innerText())
      .toBe(heading(3, 4, copy.imports.setup.steps.currencies))

    await goTo(page, 'Ledger')
    await goTo(page, 'Import')
    await expect
      .poll(() => stepHeading(page).innerText())
      .toBe(heading(3, 4, copy.imports.setup.steps.currencies))
    await expect.poll(() => focusedId(page)).toBe('import-currency')
  })

  test('clears the picks for a new file dropped on step 1 and keeps the cursor on Date', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await dropFile(page, 'july.csv', JULY)
    await mapTo(page, 'wise:czk')
    await changeSetup(page).click()
    await picker(page, copy.imports.columns.date).focus()
    await expect.poll(() => focusedId(page)).toBe('import-date')

    await dropFile(page, 'chequing.csv', CHEQUING)
    await expect
      .poll(() => stepHeading(page).innerText())
      .toBe(heading(1, 4, copy.imports.setup.steps.basics))
    for (const label of [
      copy.imports.columns.date,
      copy.imports.columns.amount,
      copy.imports.columns.description,
    ]) {
      await expect
        .poll(() => selectedOption(page, label, copy.imports.columns.choose).count())
        .toBe(1)
    }
    await expect.poll(() => focusedId(page)).toBe('import-date')
  })

  test('names the picker that already holds a column on the column’s options', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await dropFile(page, 'fee.csv', FEE)
    await pickBasics(page, 'wise:czk')
    await forward(page).click()
    await forward(page).click()
    await pickColumn(page, copy.imports.columns.fee, 'Charge')
    await back(page).click()
    await back(page).click()
    await expect
      .poll(() => stepHeading(page).innerText())
      .toBe(heading(1, 4, copy.imports.setup.steps.basics))

    const used = copy.imports.columns.usedBy('Charge', copy.imports.columns.fee)
    const amount = picker(page, copy.imports.columns.amount)
    await expect.poll(() => amount.getByRole('option', { name: used, exact: true }).count()).toBe(1)
    await amount.selectOption({ label: used })
    await expect
      .poll(() => selectedOption(page, copy.imports.columns.amount, 'Charge').count())
      .toBe(1)
    await forward(page).click()
    await forward(page).click()
    await expect
      .poll(() => stepHeading(page).innerText())
      .toBe(heading(3, 4, copy.imports.setup.steps.currencies))
    await expect
      .poll(() =>
        selectedOption(page, copy.imports.columns.fee, copy.imports.columns.choose).count(),
      )
      .toBe(1)
  })

  test('keeps the foot inside a narrow window and scrolls the step’s pickers in their box', async () => {
    const { page } = await launch(aHome())
    await page.setViewportSize({ width: 360, height: 400 })
    await threeAccounts(page)
    await dropFile(page, 'wise statement of every currency for July 2026.csv', EACH)
    await pickBasics(page, 'wise:czk')
    await forward(page).click()
    await forward(page).click()
    await pickColumn(page, copy.imports.columns.fee, 'Charge')
    await expect
      .poll(() => stepHeading(page).innerText())
      .toBe(heading(3, 4, copy.imports.setup.steps.currencies))

    await insideWindow(forward(page))
    await insideWindow(back(page))
    await insideWindow(page.getByText(copy.imports.setup.missing([copy.imports.fee.label])))
    const feeIn = picker(page, copy.imports.columns.feeIn)
    await onTop(feeIn)
    const scrolled = await feeIn.evaluate((element) => {
      let node = element.parentElement
      while (node !== null) {
        const style = getComputedStyle(node)
        if (
          (style.overflowY === 'auto' || style.overflowY === 'scroll') &&
          node.scrollHeight > node.clientHeight
        ) {
          return node.scrollTop
        }
        node = node.parentElement
      }
      return 0
    })
    expect(scrolled).toBeGreaterThan(0)
    expect(await page.evaluate(() => document.scrollingElement?.scrollTop ?? 0)).toBe(0)
  })
})

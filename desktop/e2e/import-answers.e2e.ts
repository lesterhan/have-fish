// Answering steps 3 and 4 of a new file's setup: each picker asked, None as an answer, one press.

import type { Locator, Page } from 'playwright-core'
import { describe, expect, test } from 'vitest'
import { copy } from '../copy'
import { aHome, focusedId, focusedText, launch, twoFrames } from './app'
import { EACH, threeAccounts } from './each'
import {
  AUG,
  cellsAt,
  centreOf,
  changeSetup,
  confirm,
  dropFile,
  forward,
  JULY,
  keepNone,
  mapTo,
  onImport,
  owedSwitch,
  pickBasics,
  pickColumn,
  rowsBox,
  seeRows,
  selectedOption,
  stepHeading,
  table,
} from './statement'

const STATUSES = [
  'Date,Amount,Description,Status',
  '2026-07-14,-12.50,Coffee,DONE',
  '2026-07-15,1500,Salary,HELD',
].join('\n')
const ONE_FOREIGN = [
  'Date,Amount,Description,Currency',
  '2026-07-14,-12.50,Coffee,EUR',
  '2026-07-15,1500,Salary,EUR',
].join('\n')
const OWN = [
  'Date,Amount,Description,Currency',
  '2026-07-14,-12.50,Coffee,CZK',
  '2026-07-15,1500,Salary,CZK',
].join('\n')
const FEE = [
  'Date,Amount,Description,Charge',
  '2026-07-14,-12.50,Coffee,0.50',
  '2026-07-15,-3.00,Tea,',
].join('\n')
const MOVE = [
  'Date,Amount,Description,Direction,Got,Got in',
  '2026-07-14,250.00,Bakery,OUT,,',
  '2026-07-15,400.00,To my dollars,NEUTRAL,24.00,CAD',
  '2026-07-16,1000.00,Salary,IN,,',
].join('\n')

const heading = (at: number, of: number, name: string) =>
  copy.imports.setup.steps.title(at, of, name)
const picker = (page: Page, label: string) =>
  page.getByRole('combobox', { name: label, exact: true })
const pressButton = (page: Page, words: string) =>
  page.getByRole('button', { name: words, exact: true })
const boxOf = async (target: Locator) => {
  const box = await target.boundingBox()
  if (box === null) throw new Error('expected a box')
  return box
}

/** Walks july.csv to step 3, or step 4 through step 3's press. */
async function onStep(page: Page, at: 'currencies' | 'status'): Promise<void> {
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
  if (at === 'status') {
    await pressButton(page, copy.imports.setup.allHeld('CZK')).click()
    await forward(page).click()
    await expect
      .poll(() => stepHeading(page).innerText())
      .toBe(heading(4, 4, copy.imports.setup.steps.status))
  }
}

/** Drops a new file over one already open, once its columns are reset. */
async function dropNew(page: Page, name: string, text: string): Promise<void> {
  await dropFile(page, name, text)
  await expect
    .poll(async () => {
      const date = picker(page, copy.imports.columns.date)
      return (await date.count()) === 0 ? '' : await date.inputValue()
    })
    .toBe('')
}

/** Walks step 1 to step 3 with forward() clicks, polling each heading. */
async function toCurrencies(page: Page): Promise<void> {
  await forward(page).click()
  await expect
    .poll(() => stepHeading(page).innerText())
    .toBe(heading(2, 4, copy.imports.setup.steps.direction))
  await forward(page).click()
  await expect
    .poll(() => stepHeading(page).innerText())
    .toBe(heading(3, 4, copy.imports.setup.steps.currencies))
}

/** Drops the one-foreign file into wise:czk and answers its step 3 pickers None, to the stop. */
async function oneForeignStop(page: Page): Promise<void> {
  await threeAccounts(page)
  await dropFile(page, 'one-foreign.csv', ONE_FOREIGN)
  await pickBasics(page, 'wise:czk')
  await toCurrencies(page)
  await picker(page, copy.imports.columns.currency).selectOption({
    label: copy.imports.columns.noCurrency,
  })
  await picker(page, copy.imports.columns.paid).selectOption({ label: copy.imports.columns.noPaid })
  await picker(page, copy.imports.columns.fee).selectOption({ label: copy.imports.columns.noFee })
  await forward(page).click()
  await pressButton(page, copy.imports.setup.everyRow).click()
  await seeRows(page).click()
  await expect
    .poll(() => page.getByText(copy.imports.mixed.stop('Currency', ['EUR'], 'CZK')).count())
    .toBe(1)
}

describe('Import, the answers on steps 3 and 4', () => {
  test('asks each picker on step 3 and names the ones still to pick', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await onStep(page, 'currencies')

    for (const label of [
      copy.imports.columns.currency,
      copy.imports.columns.paid,
      copy.imports.columns.fee,
    ]) {
      await expect
        .poll(() => selectedOption(page, label, copy.imports.columns.choose).count())
        .toBe(1)
    }
    for (const label of [copy.imports.columns.paidIn, copy.imports.columns.feeIn]) {
      await expect.poll(() => picker(page, label).count()).toBe(0)
    }
    await forward(page).click()
    await expect
      .poll(() => stepHeading(page).innerText())
      .toBe(heading(3, 4, copy.imports.setup.steps.currencies))
    await expect
      .poll(() =>
        page
          .getByText(
            copy.imports.setup.missing([
              copy.imports.columns.currency,
              copy.imports.columns.paid,
              copy.imports.columns.fee,
            ]),
          )
          .count(),
      )
      .toBe(1)
    await expect.poll(() => focusedId(page)).toBe('import-currency')
  })

  test('tabs from Currency through Target amount and Fee to the press and Next', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await onStep(page, 'currencies')

    await expect.poll(() => focusedId(page)).toBe('import-currency')
    await page.keyboard.press('Tab')
    await expect.poll(() => focusedId(page)).toBe('import-paid')
    await page.keyboard.press('Tab')
    await expect.poll(() => focusedId(page)).toBe('import-fee')
    await page.keyboard.press('Tab')
    await expect.poll(() => focusedText(page)).toBe(copy.imports.setup.allHeld('CZK'))
    await page.keyboard.press('Tab')
    await expect.poll(() => focusedText(page)).toBe(copy.imports.setup.next)
  })

  test('moves on when each picker on step 3 is answered None', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await onStep(page, 'currencies')

    await picker(page, copy.imports.columns.currency).selectOption({
      label: copy.imports.columns.noCurrency,
    })
    await picker(page, copy.imports.columns.paid).selectOption({
      label: copy.imports.columns.noPaid,
    })
    await picker(page, copy.imports.columns.fee).selectOption({
      label: copy.imports.columns.noFee,
    })
    await forward(page).click()
    await expect
      .poll(() => stepHeading(page).innerText())
      .toBe(heading(4, 4, copy.imports.setup.steps.status))
  })

  test('stops a double click on Next at step 3’s unanswered pickers', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await dropFile(page, 'july.csv', JULY)
    await pickBasics(page, 'wise:czk')
    await forward(page).click()
    await expect
      .poll(() => stepHeading(page).innerText())
      .toBe(heading(2, 4, copy.imports.setup.steps.direction))

    const at = await centreOf(forward(page))
    await page.mouse.dblclick(at.x, at.y)
    await expect
      .poll(() => stepHeading(page).innerText())
      .toBe(heading(3, 4, copy.imports.setup.steps.currencies))
    await expect
      .poll(() =>
        page
          .getByText(
            copy.imports.setup.missing([
              copy.imports.columns.currency,
              copy.imports.columns.paid,
              copy.imports.columns.fee,
            ]),
          )
          .count(),
      )
      .toBe(1)
    await expect.poll(() => focusedId(page)).toBe('import-currency')
  })

  test('answers Currency, Target amount and Fee None with one press', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await onStep(page, 'currencies')

    await pressButton(page, copy.imports.setup.allHeld('CZK')).click()
    await expect
      .poll(() =>
        selectedOption(
          page,
          copy.imports.columns.currency,
          copy.imports.columns.noCurrency,
        ).count(),
      )
      .toBe(1)
    await expect
      .poll(() =>
        selectedOption(page, copy.imports.columns.paid, copy.imports.columns.noPaid).count(),
      )
      .toBe(1)
    await expect
      .poll(() =>
        selectedOption(page, copy.imports.columns.fee, copy.imports.columns.noFee).count(),
      )
      .toBe(1)
    await expect.poll(() => page.getByText(/^Still to pick:/).count()).toBe(0)
    await expect.poll(() => focusedText(page)).toBe(copy.imports.setup.allHeld('CZK'))
    await expect
      .poll(() => stepHeading(page).innerText())
      .toBe(heading(3, 4, copy.imports.setup.steps.currencies))
    await forward(page).click()
    await expect
      .poll(() => stepHeading(page).innerText())
      .toBe(heading(4, 4, copy.imports.setup.steps.status))
  })

  test('says why on a file whose columns mix currencies and offers no press', async () => {
    const { page } = await launch(aHome())
    await threeAccounts(page)
    await dropFile(page, 'each.csv', EACH)
    await pickBasics(page, 'wise:czk')
    await toCurrencies(page)

    await expect
      .poll(() =>
        page
          .getByText(copy.imports.setup.notOffered('Currency', ['CAD', 'CZK', 'EUR'], 'CZK'))
          .count(),
      )
      .toBe(1)
    await expect.poll(() => pressButton(page, copy.imports.setup.allHeld('CZK')).count()).toBe(0)
    await expect.poll(() => pressButton(page, copy.imports.setup.rest).count()).toBe(0)
    await forward(page).click()
    await expect
      .poll(() => stepHeading(page).innerText())
      .toBe(heading(3, 4, copy.imports.setup.steps.currencies))
    await expect
      .poll(() =>
        page
          .getByText(
            copy.imports.setup.missing([
              copy.imports.columns.currency,
              copy.imports.columns.paid,
              copy.imports.columns.fee,
            ]),
          )
          .count(),
      )
      .toBe(1)
  })

  test('says why when every row is in one currency that isn’t Into’s', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await dropNew(page, 'one-foreign.csv', ONE_FOREIGN)
    await pickBasics(page, 'wise:czk')
    await toCurrencies(page)

    await expect
      .poll(() => page.getByText(copy.imports.setup.notOffered('Currency', ['EUR'], 'CZK')).count())
      .toBe(1)
    await expect.poll(() => pressButton(page, copy.imports.setup.allHeld('CZK')).count()).toBe(0)
    await expect.poll(() => pressButton(page, copy.imports.setup.rest).count()).toBe(0)
    await expect
      .poll(() =>
        page
          .getByText(
            copy.imports.setup.missing([
              copy.imports.columns.currency,
              copy.imports.columns.paid,
              copy.imports.columns.fee,
            ]),
          )
          .count(),
      )
      .toBe(1)
  })

  test('stops on the rows when Currency is answered None on a file in one other currency', async () => {
    const { page } = await launch(aHome())
    await oneForeignStop(page)

    const stop = copy.imports.mixed.stop('Currency', ['EUR'], 'CZK')
    await expect.poll(() => page.getByText(stop).count()).toBe(1)
    await expect
      .poll(() =>
        page
          .getByRole('button', {
            name: copy.imports.rows.goTo(copy.imports.columns.currency),
            exact: true,
          })
          .count(),
      )
      .toBe(1)
    await expect.poll(() => keepNone(page).count()).toBe(1)
    await expect.poll(() => confirm(page).count()).toBe(0)
  })

  test('goes to Currency from the one-code stop with Currency still at None', async () => {
    const { page } = await launch(aHome())
    await oneForeignStop(page)

    await page
      .getByRole('button', {
        name: copy.imports.rows.goTo(copy.imports.columns.currency),
        exact: true,
      })
      .click()
    await expect
      .poll(() => stepHeading(page).innerText())
      .toBe(heading(3, 4, copy.imports.setup.steps.currencies))
    await expect.poll(() => focusedId(page)).toBe('import-currency')
    await expect
      .poll(() =>
        selectedOption(
          page,
          copy.imports.columns.currency,
          copy.imports.columns.noCurrency,
        ).count(),
      )
      .toBe(1)
  })

  test('asks again on step 3 and the rows when Into changes after the press', async () => {
    const { page } = await launch(aHome())
    await threeAccounts(page)
    await dropFile(page, 'one-foreign.csv', ONE_FOREIGN)
    await pickBasics(page, 'wise:eur')
    await toCurrencies(page)
    await pressButton(page, copy.imports.setup.allHeld('EUR')).click()
    await expect
      .poll(() =>
        selectedOption(
          page,
          copy.imports.columns.currency,
          copy.imports.columns.noCurrency,
        ).count(),
      )
      .toBe(1)

    await page.getByRole('button', { name: copy.imports.setup.back, exact: true }).click()
    await expect
      .poll(() => stepHeading(page).innerText())
      .toBe(heading(2, 4, copy.imports.setup.steps.direction))
    await page.getByRole('button', { name: copy.imports.setup.back, exact: true }).click()
    await expect
      .poll(() => stepHeading(page).innerText())
      .toBe(heading(1, 4, copy.imports.setup.steps.basics))
    await picker(page, copy.imports.account.label).selectOption({ label: 'wise:czk' })
    await toCurrencies(page)

    await expect
      .poll(() => page.getByText(copy.imports.setup.notOffered('Currency', ['EUR'], 'CZK')).count())
      .toBe(1)
    await expect.poll(() => pressButton(page, copy.imports.setup.allHeld('CZK')).count()).toBe(0)
    await expect
      .poll(() =>
        selectedOption(
          page,
          copy.imports.columns.currency,
          copy.imports.columns.noCurrency,
        ).count(),
      )
      .toBe(1)
    await expect
      .poll(() =>
        selectedOption(page, copy.imports.columns.paid, copy.imports.columns.noPaid).count(),
      )
      .toBe(1)
    await expect
      .poll(() =>
        selectedOption(page, copy.imports.columns.fee, copy.imports.columns.noFee).count(),
      )
      .toBe(1)
    await forward(page).click()
    await pressButton(page, copy.imports.setup.everyRow).click()
    await seeRows(page).click()
    await expect
      .poll(() => page.getByText(copy.imports.mixed.stop('Currency', ['EUR'], 'CZK')).count())
      .toBe(1)
    await expect.poll(() => keepNone(page).count()).toBe(1)
    await expect.poll(() => confirm(page).count()).toBe(0)
  })

  test('holds Keep None only for Into’s currency', async () => {
    const { page } = await launch(aHome())
    await oneForeignStop(page)

    await keepNone(page).click()
    await expect
      .poll(() => page.getByText(copy.imports.mixed.stop('Currency', ['EUR'], 'CZK')).count())
      .toBe(0)
    await expect.poll(() => confirm(page, ['wise:czk']).count()).toBe(1)
    await expect.poll(() => focusedText(page)).toBe(copy.imports.confirm('wise:czk'))

    await changeSetup(page).click()
    await expect
      .poll(() => stepHeading(page).innerText())
      .toBe(heading(1, 4, copy.imports.setup.steps.basics))
    await picker(page, copy.imports.account.label).selectOption({ label: 'wise:cad' })
    await toCurrencies(page)
    await expect
      .poll(() => page.getByText(copy.imports.setup.notOffered('Currency', ['EUR'], 'CAD')).count())
      .toBe(1)
    await expect.poll(() => pressButton(page, copy.imports.setup.allHeld('CAD')).count()).toBe(0)
    await expect
      .poll(() =>
        selectedOption(
          page,
          copy.imports.columns.currency,
          copy.imports.columns.noCurrency,
        ).count(),
      )
      .toBe(1)
    await expect
      .poll(() =>
        selectedOption(page, copy.imports.columns.paid, copy.imports.columns.noPaid).count(),
      )
      .toBe(1)
    await expect
      .poll(() =>
        selectedOption(page, copy.imports.columns.fee, copy.imports.columns.noFee).count(),
      )
      .toBe(1)
    await forward(page).click()
    await expect
      .poll(() => stepHeading(page).innerText())
      .toBe(heading(4, 4, copy.imports.setup.steps.status))
    await seeRows(page).click()
    await expect
      .poll(() => page.getByText(copy.imports.mixed.stop('Currency', ['EUR'], 'CAD')).count())
      .toBe(1)
    await expect.poll(() => keepNone(page).count()).toBe(1)
    await expect.poll(() => confirm(page).count()).toBe(0)

    await changeSetup(page).click()
    await picker(page, copy.imports.account.label).selectOption({ label: 'wise:czk' })
    await toCurrencies(page)
    await forward(page).click()
    await expect
      .poll(() => stepHeading(page).innerText())
      .toBe(heading(4, 4, copy.imports.setup.steps.status))
    await seeRows(page).click()
    await expect
      .poll(() => page.getByText(copy.imports.mixed.stop('Currency', ['EUR'], 'CZK')).count())
      .toBe(0)
    await expect.poll(() => confirm(page, ['wise:czk']).count()).toBe(1)
  })

  test('offers the press on a file all in Into’s own code and stops on nothing', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await dropFile(page, 'own.csv', OWN)
    await pickBasics(page, 'wise:czk')
    await toCurrencies(page)
    await expect.poll(() => pressButton(page, copy.imports.setup.allHeld('CZK')).count()).toBe(1)
    await expect.poll(() => page.getByText(/so not every row is in/).count()).toBe(0)
    await expect.poll(() => pressButton(page, copy.imports.setup.rest).count()).toBe(0)
    await pressButton(page, copy.imports.setup.allHeld('CZK')).click()
    await forward(page).click()
    await pressButton(page, copy.imports.setup.everyRow).click()
    await seeRows(page).click()
    await expect.poll(() => page.getByText(/so not every row is in/).count()).toBe(0)
    await expect.poll(() => confirm(page, ['wise:czk']).count()).toBe(1)
  })

  test('offers the rest press once Currency is a column', async () => {
    const { page } = await launch(aHome())
    await threeAccounts(page)
    await dropFile(page, 'each.csv', EACH)
    await pickBasics(page, 'wise:czk')
    await toCurrencies(page)
    await expect
      .poll(() =>
        page
          .getByText(copy.imports.setup.notOffered('Currency', ['CAD', 'CZK', 'EUR'], 'CZK'))
          .count(),
      )
      .toBe(1)

    await picker(page, copy.imports.columns.currency).selectOption({ label: 'Currency' })
    await expect
      .poll(() => stepHeading(page).innerText())
      .toBe(heading(3, 5, copy.imports.setup.steps.currencies))
    await expect.poll(() => page.getByText(/so not every row is in/).count()).toBe(0)
    await expect.poll(() => pressButton(page, copy.imports.setup.rest).count()).toBe(1)
    await expect.poll(() => pressButton(page, copy.imports.setup.allHeld('CZK')).count()).toBe(0)
    await pressButton(page, copy.imports.setup.rest).click()
    await expect
      .poll(() =>
        selectedOption(page, copy.imports.columns.paid, copy.imports.columns.noPaid).count(),
      )
      .toBe(1)
    await expect
      .poll(() =>
        selectedOption(page, copy.imports.columns.fee, copy.imports.columns.noFee).count(),
      )
      .toBe(1)
    await expect
      .poll(() => selectedOption(page, copy.imports.columns.currency, 'Currency').count())
      .toBe(1)
    await forward(page).click()
    await expect
      .poll(() => stepHeading(page).innerText())
      .toBe(heading(4, 5, copy.imports.setup.steps.status))
  })

  test('names Target currency and Fee once their columns are picked, with no press', async () => {
    const { page } = await launch(aHome())
    await threeAccounts(page)
    await dropFile(page, 'each.csv', EACH)
    await pickBasics(page, 'wise:czk')
    await toCurrencies(page)
    await picker(page, copy.imports.columns.currency).selectOption({ label: 'Currency' })
    await picker(page, copy.imports.columns.paid).selectOption({ label: 'Got' })
    await expect
      .poll(() =>
        selectedOption(page, copy.imports.columns.paidIn, copy.imports.columns.choose).count(),
      )
      .toBe(1)
    await expect.poll(() => pressButton(page, copy.imports.setup.rest).count()).toBe(0)
    await expect.poll(() => page.getByText(/so not every row is in/).count()).toBe(0)
    await expect
      .poll(() =>
        page
          .getByText(
            copy.imports.setup.missing([copy.imports.columns.paidIn, copy.imports.columns.fee]),
          )
          .count(),
      )
      .toBe(1)

    await picker(page, copy.imports.columns.fee).selectOption({ label: 'Charge' })
    await expect.poll(() => picker(page, copy.imports.columns.feeIn).count()).toBe(1)
    await expect.poll(() => picker(page, copy.imports.fee.label).count()).toBe(1)
    await expect
      .poll(() =>
        page
          .getByText(
            copy.imports.setup.missing([
              copy.imports.columns.paidIn,
              copy.imports.columns.feeIn,
              copy.imports.fee.label,
            ]),
          )
          .count(),
      )
      .toBe(1)
  })

  test('keeps Target currency’s pick while it is hidden', async () => {
    const { page } = await launch(aHome())
    await threeAccounts(page)
    await dropFile(page, 'each.csv', EACH)
    await pickBasics(page, 'wise:czk')
    await toCurrencies(page)
    await picker(page, copy.imports.columns.currency).selectOption({ label: 'Currency' })
    await picker(page, copy.imports.columns.paid).selectOption({ label: 'Got' })
    await picker(page, copy.imports.columns.paidIn).selectOption({ label: 'Got in' })

    await picker(page, copy.imports.columns.paid).selectOption({
      label: copy.imports.columns.noPaid,
    })
    await expect.poll(() => picker(page, copy.imports.columns.paidIn).count()).toBe(0)
    await expect.poll(() => page.getByText(/Still to pick: .*Target currency/).count()).toBe(0)
    await expect
      .poll(() => page.getByText(copy.imports.setup.missing([copy.imports.columns.fee])).count())
      .toBe(1)
    await picker(page, copy.imports.columns.paid).selectOption({ label: 'Got' })
    await expect
      .poll(() => selectedOption(page, copy.imports.columns.paidIn, 'Got in').count())
      .toBe(1)
  })

  test('asks Status on step 4 and answers it None with Every row counts', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await onStep(page, 'status')

    await expect
      .poll(() =>
        selectedOption(page, copy.imports.columns.status, copy.imports.columns.choose).count(),
      )
      .toBe(1)
    await expect.poll(() => forward(page).innerText()).toBe(copy.imports.setup.see)
    await expect
      .poll(() => page.getByText(copy.imports.setup.missing([copy.imports.columns.status])).count())
      .toBe(1)
    await pressButton(page, copy.imports.setup.everyRow).click()
    await expect
      .poll(() =>
        selectedOption(page, copy.imports.columns.status, copy.imports.columns.noStatus).count(),
      )
      .toBe(1)
    await expect.poll(() => focusedText(page)).toBe(copy.imports.setup.everyRow)
    await expect
      .poll(() => stepHeading(page).innerText())
      .toBe(heading(4, 4, copy.imports.setup.steps.status))
    await seeRows(page).click()
    await expect.poll(() => rowsBox(page).isVisible()).toBe(true)
    await expect.poll(() => table(page).locator('tbody tr').count()).toBe(2)
    await expect.poll(() => confirm(page).count()).toBe(1)
  })

  test('answers Status None from its None option, keeping the press drawn', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await onStep(page, 'status')

    await picker(page, copy.imports.columns.status).selectOption({
      label: copy.imports.columns.noStatus,
    })
    await expect
      .poll(() =>
        selectedOption(page, copy.imports.columns.status, copy.imports.columns.noStatus).count(),
      )
      .toBe(1)
    await expect.poll(() => page.getByText(/^Still to pick:/).count()).toBe(0)
    await expect.poll(() => pressButton(page, copy.imports.setup.everyRow).count()).toBe(1)
    await seeRows(page).click()
    await expect.poll(() => rowsBox(page).isVisible()).toBe(true)
  })

  test('hides Every row counts while Status is a column and brings it back at None', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await dropFile(page, 'status.csv', STATUSES)
    await pickBasics(page, 'wise:czk')
    await toCurrencies(page)
    await pressButton(page, copy.imports.setup.allHeld('CZK')).click()
    await forward(page).click()
    await expect
      .poll(() => stepHeading(page).innerText())
      .toBe(heading(4, 4, copy.imports.setup.steps.status))

    await picker(page, copy.imports.columns.status).selectOption({ label: 'Status' })
    await expect.poll(() => pressButton(page, copy.imports.setup.everyRow).count()).toBe(0)
    await expect.poll(() => picker(page, 'DONE').count()).toBe(1)
    await expect.poll(() => picker(page, 'HELD').count()).toBe(1)
    await picker(page, copy.imports.columns.status).selectOption({
      label: copy.imports.columns.noStatus,
    })
    await expect.poll(() => picker(page, 'DONE').count()).toBe(0)
    await expect.poll(() => picker(page, 'HELD').count()).toBe(0)
    await expect.poll(() => pressButton(page, copy.imports.setup.everyRow).count()).toBe(1)
  })

  test('keeps the press where it was through a double click and does not go on', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await onStep(page, 'currencies')

    const press = pressButton(page, copy.imports.setup.allHeld('CZK'))
    const before = await boxOf(press)
    const at = await centreOf(press)
    await page.mouse.dblclick(at.x, at.y)
    await page.mouse.click(at.x, at.y)
    await expect
      .poll(() => stepHeading(page).innerText())
      .toBe(heading(3, 4, copy.imports.setup.steps.currencies))
    await expect
      .poll(() =>
        selectedOption(
          page,
          copy.imports.columns.currency,
          copy.imports.columns.noCurrency,
        ).count(),
      )
      .toBe(1)
    await expect
      .poll(() =>
        selectedOption(page, copy.imports.columns.paid, copy.imports.columns.noPaid).count(),
      )
      .toBe(1)
    await expect
      .poll(() =>
        selectedOption(page, copy.imports.columns.fee, copy.imports.columns.noFee).count(),
      )
      .toBe(1)
    const after = await boxOf(press)
    expect(Math.abs(after.x - before.x)).toBeLessThanOrEqual(1)
    expect(Math.abs(after.y - before.y)).toBeLessThanOrEqual(1)
    await expect.poll(() => focusedText(page)).toBe(copy.imports.setup.allHeld('CZK'))

    await forward(page).click()
    await expect
      .poll(() => stepHeading(page).innerText())
      .toBe(heading(4, 4, copy.imports.setup.steps.status))
    await expect
      .poll(() => page.getByText(copy.imports.setup.missing([copy.imports.columns.status])).count())
      .toBe(1)
    const everyRow = pressButton(page, copy.imports.setup.everyRow)
    const beforeRow = await boxOf(everyRow)
    const atRow = await centreOf(everyRow)
    await page.mouse.dblclick(atRow.x, atRow.y)
    await page.mouse.click(atRow.x, atRow.y)
    await expect
      .poll(() => stepHeading(page).innerText())
      .toBe(heading(4, 4, copy.imports.setup.steps.status))
    await expect
      .poll(() =>
        selectedOption(page, copy.imports.columns.status, copy.imports.columns.noStatus).count(),
      )
      .toBe(1)
    const afterRow = await boxOf(everyRow)
    expect(Math.abs(afterRow.x - beforeRow.x)).toBeLessThanOrEqual(1)
    expect(Math.abs(afterRow.y - beforeRow.y)).toBeLessThanOrEqual(1)
    await expect.poll(() => focusedText(page)).toBe(copy.imports.setup.everyRow)
    await expect.poll(() => rowsBox(page).isVisible()).toBe(false)
    await expect.poll(() => confirm(page).count()).toBe(0)
  })

  test('holds Enter on a press, and presses it twice, without going on', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await onStep(page, 'currencies')

    const press = pressButton(page, copy.imports.setup.allHeld('CZK'))
    await press.focus()
    await expect.poll(() => focusedText(page)).toBe(copy.imports.setup.allHeld('CZK'))
    await page.keyboard.down('Enter')
    await page.keyboard.down('Enter')
    await page.keyboard.down('Enter')
    await page.keyboard.up('Enter')
    await twoFrames(page)
    await expect
      .poll(() => stepHeading(page).innerText())
      .toBe(heading(3, 4, copy.imports.setup.steps.currencies))
    await expect
      .poll(() =>
        selectedOption(
          page,
          copy.imports.columns.currency,
          copy.imports.columns.noCurrency,
        ).count(),
      )
      .toBe(1)
    await expect.poll(() => focusedText(page)).toBe(copy.imports.setup.allHeld('CZK'))
    await page.keyboard.press('Enter')
    await page.keyboard.press('Enter')
    await twoFrames(page)
    await expect
      .poll(() => stepHeading(page).innerText())
      .toBe(heading(3, 4, copy.imports.setup.steps.currencies))
  })

  test('keeps every None answer through Change setup', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await onStep(page, 'status')
    await pressButton(page, copy.imports.setup.everyRow).click()
    await seeRows(page).click()
    await expect.poll(() => rowsBox(page).isVisible()).toBe(true)
    await changeSetup(page).click()
    await expect
      .poll(() => stepHeading(page).innerText())
      .toBe(heading(1, 4, copy.imports.setup.steps.basics))

    await toCurrencies(page)
    await expect
      .poll(() =>
        selectedOption(
          page,
          copy.imports.columns.currency,
          copy.imports.columns.noCurrency,
        ).count(),
      )
      .toBe(1)
    await expect
      .poll(() =>
        selectedOption(page, copy.imports.columns.paid, copy.imports.columns.noPaid).count(),
      )
      .toBe(1)
    await expect
      .poll(() =>
        selectedOption(page, copy.imports.columns.fee, copy.imports.columns.noFee).count(),
      )
      .toBe(1)
    await expect.poll(() => page.getByText(/^Still to pick:/).count()).toBe(0)
    await expect.poll(() => pressButton(page, copy.imports.setup.allHeld('CZK')).count()).toBe(1)
    await forward(page).click()
    await expect
      .poll(() => stepHeading(page).innerText())
      .toBe(heading(4, 4, copy.imports.setup.steps.status))
  })

  test('clears the None answers for a new file', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await onStep(page, 'status')
    await pressButton(page, copy.imports.setup.everyRow).click()
    await seeRows(page).click()
    await expect.poll(() => rowsBox(page).isVisible()).toBe(true)

    await dropNew(page, 'aug.csv', AUG)
    await pickBasics(page, 'wise:czk')
    await toCurrencies(page)
    for (const label of [
      copy.imports.columns.currency,
      copy.imports.columns.paid,
      copy.imports.columns.fee,
    ]) {
      await expect
        .poll(() => selectedOption(page, label, copy.imports.columns.choose).count())
        .toBe(1)
    }
    await expect
      .poll(() =>
        page
          .getByText(
            copy.imports.setup.missing([
              copy.imports.columns.currency,
              copy.imports.columns.paid,
              copy.imports.columns.fee,
            ]),
          )
          .count(),
      )
      .toBe(1)
  })

  test('answers a picker again when another takes its column on step 1', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await dropFile(page, 'fee.csv', FEE)
    await pickBasics(page, 'wise:czk')
    await toCurrencies(page)
    await picker(page, copy.imports.columns.fee).selectOption({ label: 'Charge' })
    await page.getByRole('button', { name: copy.imports.setup.back, exact: true }).click()
    await expect
      .poll(() => stepHeading(page).innerText())
      .toBe(heading(2, 4, copy.imports.setup.steps.direction))
    await page.getByRole('button', { name: copy.imports.setup.back, exact: true }).click()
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
    await toCurrencies(page)
    await expect
      .poll(() =>
        selectedOption(page, copy.imports.columns.fee, copy.imports.columns.choose).count(),
      )
      .toBe(1)
  })

  test('names a picker a later take left unanswered and opens its step', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await dropFile(page, 'fee.csv', FEE)
    await mapTo(page, 'wise:czk')
    await pickColumn(page, copy.imports.columns.fee, 'Charge')
    await pickColumn(page, copy.imports.fee.label, copy.imports.fee.top)
    await pickColumn(
      page,
      copy.imports.columns.status,
      copy.imports.columns.usedBy('Charge', copy.imports.columns.fee),
    )

    await expect
      .poll(() =>
        page
          .getByText(
            copy.imports.setup.missing([copy.imports.columns.fee, copy.imports.setup.word('0.50')]),
          )
          .count(),
      )
      .toBe(1)
    await expect.poll(() => forward(page).innerText()).toBe(copy.imports.setup.see)
    await forward(page).click()
    await expect
      .poll(() => stepHeading(page).innerText())
      .toBe(heading(3, 4, copy.imports.setup.steps.currencies))
    await expect.poll(() => focusedId(page)).toBe('import-fee')
  })

  test('says a move’s target amount isn’t read on the rows', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await dropFile(page, 'move.csv', MOVE)
    await mapTo(page, 'wise:czk')
    await pickColumn(page, copy.imports.columns.direction, 'Direction')
    await pickColumn(page, copy.imports.direction.out, 'OUT')
    await pickColumn(page, copy.imports.direction.in, 'IN')
    await pickColumn(page, copy.imports.direction.move, 'NEUTRAL')

    await expect
      .poll(async () => (await cellsAt(page, 'To my dollars'))[1] ?? '')
      .toContain(copy.imports.preview.moveUnread)
  })

  test('puts the switch at the left under its label on step 2', async () => {
    const { page } = await launch(aHome())
    await page.setViewportSize({ width: 1280, height: 800 })
    await onImport(page)
    await dropFile(page, 'july.csv', JULY)
    await pickBasics(page, 'wise:czk')
    await forward(page).click()
    await expect
      .poll(() => stepHeading(page).innerText())
      .toBe(heading(2, 4, copy.imports.setup.steps.direction))

    const label = page.locator('label[for="import-liability"]')
    await expect
      .poll(async () => {
        const sw = await boxOf(owedSwitch(page))
        const lb = await boxOf(label)
        return Math.abs(sw.x - lb.x)
      })
      .toBeLessThanOrEqual(1)
    await expect
      .poll(async () => {
        const sw = await boxOf(owedSwitch(page))
        return sw.width / sw.height
      })
      .toBeLessThan(3)
  })

  test('keeps the forward button in place while steps 3 and 4 still wait', async () => {
    const { page } = await launch(aHome())
    await page.setViewportSize({ width: 1280, height: 800 })
    await onImport(page)
    await dropFile(page, 'july.csv', JULY)
    await pickBasics(page, 'wise:czk')
    const first = await boxOf(forward(page))
    const same = async () => {
      await expect
        .poll(async () => {
          const box = await boxOf(forward(page))
          return Math.abs(box.x - first.x) <= 1 && Math.abs(box.y - first.y) <= 1
        })
        .toBe(true)
    }

    await toCurrencies(page)
    await expect.poll(() => page.getByText(/^Still to pick:/).count()).toBe(1)
    await expect.poll(() => pressButton(page, copy.imports.setup.allHeld('CZK')).count()).toBe(1)
    await same()
    await pressButton(page, copy.imports.setup.allHeld('CZK')).click()
    await same()
    await forward(page).click()
    await expect
      .poll(() => stepHeading(page).innerText())
      .toBe(heading(4, 4, copy.imports.setup.steps.status))
    await expect
      .poll(() => page.getByText(copy.imports.setup.missing([copy.imports.columns.status])).count())
      .toBe(1)
    await expect.poll(() => pressButton(page, copy.imports.setup.everyRow).count()).toBe(1)
    await same()
    await pressButton(page, copy.imports.setup.everyRow).click()
    await same()

    await dropNew(page, 'wise statement of every currency for July 2026.csv', ONE_FOREIGN)
    await pickBasics(page, 'wise:czk')
    await toCurrencies(page)
    await expect
      .poll(() => page.getByText(copy.imports.setup.notOffered('Currency', ['EUR'], 'CZK')).count())
      .toBe(1)
    await same()
  })
})

// The rows beside each step of a new file's setup: the file as it is, then as read so far.

import type { Locator, Page } from 'playwright-core'
import { describe, expect, test } from 'vitest'
import { copy } from '../copy'
import { addAccount, aHome, cellsOf, focusedId, focusedLabel, launch } from './app'
import { threeAccounts } from './each'
import { whollyInside } from './placed'
import {
  changeSetup,
  confirmJuly,
  dropFile,
  dropHere,
  forward,
  IN,
  JULY,
  keepNone,
  mapTo,
  onImport,
  owedSwitch,
  pickBasics,
  region,
  stepHeading,
  table,
  toRows,
  yes,
} from './statement'

const SIXTY = [
  'Date,Amount,Description',
  ...Array.from(
    { length: 60 },
    (_, i) => `2026-07-${String((i % 28) + 1).padStart(2, '0')},${i + 1}.00,Row ${i + 1}`,
  ),
].join('\n')

const MIXED = [
  'Date,Amount,Description,Currency',
  '2026-07-14,-10.00,Coffee,CZK',
  '2026-07-15,-20.00,Tea,EUR',
].join('\n')

const CURRENCY_COLUMN = 'Currency of the original transaction as the bank wrote it'
const CODES = ['CZK', 'CAD', 'EUR', 'USD', 'GBP', 'CHF', 'JPY', 'AUD', 'HUF', 'PLN']
const MANY = [
  ['Date', 'Amount', CURRENCY_COLUMN, 'Description', 'Direction', 'Got', 'Got in', 'Charge'].join(
    ',',
  ),
  ...Array.from({ length: 40 }, (_, i) => {
    const n = i + 1
    const day = String((i % 28) + 1).padStart(2, '0')
    const code = CODES[i % CODES.length]
    const charge = n % 5 === 0 ? '0.50' : ''
    return `2026-07-${day},-${n},${code},A rather long shop name number ${n},OUT,,,${charge}`
  }),
].join('\n')

const LONG_NAME = `${'wise statement of every currency for July 2026 '.padEnd(116, 'x')}.${'csv'}`

const fileBox = (page: Page) =>
  page.getByRole('region', { name: copy.imports.beside.file, exact: true })
const readBox = (page: Page) =>
  page.getByRole('region', { name: copy.imports.beside.read, exact: true })
const heading = (at: number, of: number, name: string) =>
  copy.imports.setup.steps.title(at, of, name)

/** Waits for the setup to show that step. */
async function atStep(page: Page, at: number, of: number, name: string): Promise<void> {
  await expect.poll(() => stepHeading(page).innerText()).toBe(heading(at, of, name))
}

/** Picks an option on the picker of that exact name, and waits for it to show selected. */
async function choose(page: Page, label: string, option: string): Promise<void> {
  const picker = page.getByRole('combobox', { name: label, exact: true })
  await picker.selectOption({ label: option })
  await expect
    .poll(() => picker.getByRole('option', { name: option, exact: true, selected: true }).count())
    .toBe(1)
}

/** The cells of the row whose words hold `description`, in a box's table. */
async function cellsIn(box: Locator, description: string): Promise<string[]> {
  const [cells] = await cellsOf(box.locator('tbody tr').filter({ hasText: description }))
  return cells ?? []
}

/** Waits for the step's words still to pick to hold `words`. */
async function waits(page: Page, words: string): Promise<void> {
  await expect
    .poll(async () => (await page.getByText(/^Still to pick:/).allInnerTexts()).join(' '))
    .toContain(words)
}

/** Runs the picks up to step 3's Fee = Charge and The fee is = On top of the amount. */
async function feeReady(page: Page): Promise<void> {
  const FEE = 'Date,Amount,Description,Charge\n2026-07-14,-12.50,Coffee,0.50'
  await dropFile(page, 'fee.csv', FEE)
  await pickBasics(page, 'wise:czk')
  await forward(page).click()
  await atStep(page, 2, 4, copy.imports.setup.steps.direction)
  await forward(page).click()
  await atStep(page, 3, 4, copy.imports.setup.steps.currencies)
  await choose(page, copy.imports.columns.fee, 'Charge')
  await choose(page, copy.imports.fee.label, copy.imports.fee.top)
}

/** Runs the picks up to step 4's Status = Status and DONE = Went through. */
async function statusReady(page: Page): Promise<void> {
  const STATUS = [
    'Date,Amount,Description,Status',
    '2026-07-14,-12.50,Coffee,DONE',
    '2026-07-15,-40.00,Lamp,HELD',
  ].join('\n')
  await dropFile(page, 'status.csv', STATUS)
  await pickBasics(page, 'wise:czk')
  await forward(page).click()
  await atStep(page, 2, 4, copy.imports.setup.steps.direction)
  await forward(page).click()
  await atStep(page, 3, 4, copy.imports.setup.steps.currencies)
  await page.getByRole('button', { name: copy.imports.setup.allHeld('CZK'), exact: true }).click()
  await forward(page).click()
  await atStep(page, 4, 4, copy.imports.setup.steps.status)
  await choose(page, copy.imports.columns.status, 'Status')
  await choose(page, 'DONE', copy.imports.status.through)
}

/** Runs the mixed-currency file to step 3 with Currency picked. */
async function mixedWithCurrency(page: Page): Promise<void> {
  await threeAccounts(page)
  await dropFile(page, 'mixed.csv', MIXED)
  await pickBasics(page, 'wise:czk')
  await forward(page).click()
  await atStep(page, 2, 4, copy.imports.setup.steps.direction)
  await forward(page).click()
  await atStep(page, 3, 4, copy.imports.setup.steps.currencies)
  await choose(page, copy.imports.columns.currency, 'Currency')
  await atStep(page, 3, 5, copy.imports.setup.steps.currencies)
}

describe('Import, the rows beside each step', () => {
  test('shows july.csv as it is, cell by cell, before any pick', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await dropFile(page, 'july.csv', JULY)

    await expect.poll(() => fileBox(page).isVisible()).toBe(true)
    await expect
      .poll(async () => (await cellsOf(fileBox(page).locator('thead tr')))[0])
      .toEqual([
        copy.imports.columns.date,
        copy.imports.columns.amount,
        copy.imports.columns.description,
      ])
    await expect
      .poll(async () => (await cellsOf(fileBox(page).locator('tbody tr')))[0])
      .toEqual(['2026-07-14', '-12.50', 'Coffee'])
    expect(await readBox(page).count()).toBe(0)
  })

  test('keeps the file as it is while Into is left at Choose', async () => {
    const { page } = await launch(aHome())
    await threeAccounts(page)
    await dropFile(page, 'july.csv', JULY)
    await choose(page, copy.imports.columns.date, 'Date')
    await choose(page, copy.imports.columns.amount, 'Amount')
    await choose(page, copy.imports.columns.description, 'Description')

    await expect.poll(() => fileBox(page).isVisible()).toBe(true)
    expect(await readBox(page).count()).toBe(0)
    await choose(page, copy.imports.account.label, 'wise:czk')
    await expect.poll(() => readBox(page).isVisible()).toBe(true)
    expect(await fileBox(page).count()).toBe(0)
  })

  test('turns to the read rows as soon as Description is picked', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await dropFile(page, 'july.csv', JULY)
    await choose(page, copy.imports.account.label, 'wise:czk')
    await choose(page, copy.imports.columns.date, 'Date')
    await choose(page, copy.imports.columns.amount, 'Amount')

    await expect.poll(() => fileBox(page).isVisible()).toBe(true)
    await choose(page, copy.imports.columns.description, 'Description')
    await expect.poll(() => readBox(page).isVisible()).toBe(true)
    await expect.poll(async () => (await cellsIn(readBox(page), 'Coffee'))[2]).toContain('12.50')
    expect(await fileBox(page).count()).toBe(0)
  })

  test('draws the first 50 rows of the files as it is and says how many more', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await dropFile(page, 'sixty.csv', SIXTY)

    await expect.poll(() => fileBox(page).isVisible()).toBe(true)
    await expect.poll(() => fileBox(page).locator('tbody tr').count()).toBe(50)
    await expect
      .poll(async () => {
        const rows = await cellsOf(fileBox(page).locator('tbody tr'))
        return rows.at(-1)?.[2] ?? ''
      })
      .toBe('Row 50')
    await expect
      .poll(() => fileBox(page).getByText(copy.imports.beside.more(10), { exact: true }).count())
      .toBe(1)
  })

  test('draws the first 50 read rows beside the step, and all 60 on the rows screen', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await dropFile(page, 'sixty.csv', SIXTY)
    await pickBasics(page, 'wise:czk')

    await expect.poll(() => readBox(page).isVisible()).toBe(true)
    await expect.poll(() => readBox(page).locator('tbody tr').count()).toBe(50)
    await expect
      .poll(() => readBox(page).getByText(copy.imports.beside.more(10), { exact: true }).count())
      .toBe(1)
    await toRows(page)
    await expect.poll(() => table(page).locator('tbody tr').count()).toBe(60)
  })

  test('scrolls a wide file inside its box, and never the window', async () => {
    const { page } = await launch(aHome())
    const wide = [
      Array.from({ length: 12 }, (_, i) => `A long column name ${i + 1}`).join(','),
      ...Array.from({ length: 2 }, (_, r) =>
        Array.from({ length: 12 }, (_, c) => `r${r + 1}c${c + 1}`).join(','),
      ),
    ].join('\n')
    await onImport(page)
    await dropFile(page, 'wide.csv', wide)

    await expect.poll(() => fileBox(page).isVisible()).toBe(true)
    await expect
      .poll(() => fileBox(page).evaluate((element) => element.scrollWidth > element.clientWidth))
      .toBe(true)
    await expect
      .poll(() =>
        page.evaluate(() => {
          const element = document.scrollingElement
          return element !== null && element.scrollWidth <= element.clientWidth
        }),
      )
      .toBe(true)
  })

  test('shows the file cells as text, never as HTML', async () => {
    const { page } = await launch(aHome())
    const html = 'Date,Amount,Description,<i>Note</i>\n2026-07-14,-1.00,<b>Tea</b>,x'
    await onImport(page)
    await dropFile(page, 'html.csv', html)

    await expect.poll(() => fileBox(page).isVisible()).toBe(true)
    await expect.poll(() => fileBox(page).getByText('<i>Note</i>', { exact: true }).count()).toBe(1)
    await expect.poll(() => fileBox(page).getByText('<b>Tea</b>', { exact: true }).count()).toBe(1)
    expect(await fileBox(page).locator('b, i').count()).toBe(0)
  })

  test('shows a read row bank text as text, never as HTML', async () => {
    const { page } = await launch(aHome())
    const html = 'Date,Amount,Description,<i>Note</i>\n2026-07-14,-1.00,<b>Tea</b>,x'
    await onImport(page)
    await dropFile(page, 'html.csv', html)
    await pickBasics(page, 'wise:czk')

    await expect.poll(() => readBox(page).isVisible()).toBe(true)
    await expect.poll(() => readBox(page).getByText('<b>Tea</b>', { exact: true }).count()).toBe(1)
    expect(await readBox(page).locator('b').count()).toBe(0)
  })

  test('moves a row from In to Out when the owed switch turns on', async () => {
    const { page } = await launch(aHome())
    const OWED = 'Date,Amount,Description\n2026-07-14,12.50,Coffee\n2026-07-15,-3.00,Tea'
    await onImport(page)
    await dropFile(page, 'owed.csv', OWED)
    await pickBasics(page, 'wise:czk')

    await expect.poll(() => readBox(page).isVisible()).toBe(true)
    await expect.poll(async () => (await cellsIn(readBox(page), 'Coffee'))[2]).toBe('')
    await expect.poll(async () => (await cellsIn(readBox(page), 'Coffee'))[3]).toContain('12.50')
    await forward(page).click()
    await atStep(page, 2, 4, copy.imports.setup.steps.direction)
    await owedSwitch(page).click()
    await expect.poll(async () => (await cellsIn(readBox(page), 'Coffee'))[2]).toContain('12.50')
    await expect.poll(async () => (await cellsIn(readBox(page), 'Coffee'))[3]).toBe('')
  })

  test('keeps the file as it is while the in or out words wait', async () => {
    const { page } = await launch(aHome())
    const SWAP = [
      'Date,Amount,Description,Type',
      '2026-07-14,12.50,Coffee,OUT',
      '2026-07-15,40.00,Gift,IN',
      '2026-07-16,5.00,Swap,NEUTRAL',
    ].join('\n')
    await onImport(page)
    await dropFile(page, 'typed.csv', SWAP)
    await pickBasics(page, 'wise:czk')
    await forward(page).click()
    await atStep(page, 2, 4, copy.imports.setup.steps.direction)

    await expect.poll(() => readBox(page).isVisible()).toBe(true)
    await choose(page, copy.imports.columns.direction, 'Type')
    await expect.poll(() => fileBox(page).isVisible()).toBe(true)
    await expect.poll(() => readBox(page).count()).toBe(0)
    await choose(page, copy.imports.direction.out, 'OUT')
    await expect.poll(() => fileBox(page).isVisible()).toBe(true)
    await waits(page, copy.imports.direction.in)
  })

  test('shows the rows read once both in and out words are picked', async () => {
    const { page } = await launch(aHome())
    const SWAP = [
      'Date,Amount,Description,Type',
      '2026-07-14,12.50,Coffee,OUT',
      '2026-07-15,40.00,Gift,IN',
      '2026-07-16,5.00,Swap,NEUTRAL',
    ].join('\n')
    await onImport(page)
    await dropFile(page, 'typed.csv', SWAP)
    await pickBasics(page, 'wise:czk')
    await forward(page).click()
    await atStep(page, 2, 4, copy.imports.setup.steps.direction)
    await choose(page, copy.imports.columns.direction, 'Type')
    await choose(page, copy.imports.direction.out, 'OUT')
    await choose(page, copy.imports.direction.in, 'IN')

    await expect.poll(() => readBox(page).isVisible()).toBe(true)
    await expect
      .poll(async () => (await cellsIn(readBox(page), 'Swap'))[1] ?? '')
      .toContain(copy.imports.preview.neither('NEUTRAL'))
  })

  test('keeps the file as it is while The fee is waits', async () => {
    const { page } = await launch(aHome())
    const FEE = 'Date,Amount,Description,Charge\n2026-07-14,-12.50,Coffee,0.50'
    await onImport(page)
    await dropFile(page, 'fee.csv', FEE)
    await pickBasics(page, 'wise:czk')
    await forward(page).click()
    await atStep(page, 2, 4, copy.imports.setup.steps.direction)
    await forward(page).click()
    await atStep(page, 3, 4, copy.imports.setup.steps.currencies)

    await expect.poll(() => readBox(page).isVisible()).toBe(true)
    await choose(page, copy.imports.columns.fee, 'Charge')
    await expect.poll(() => fileBox(page).isVisible()).toBe(true)
    await expect.poll(() => readBox(page).count()).toBe(0)
    await waits(page, copy.imports.fee.label)
  })

  test('shows the fee on a read row once The fee is is picked', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await feeReady(page)

    await expect.poll(() => readBox(page).isVisible()).toBe(true)
    await expect
      .poll(async () => {
        const cell = (await cellsIn(readBox(page), 'Coffee'))[1] ?? ''
        return cell.includes(copy.imports.preview.fee) && cell.includes('0.50')
      })
      .toBe(true)
  })

  test('keeps the file as it is while a status word waits', async () => {
    const { page } = await launch(aHome())
    const STATUS = [
      'Date,Amount,Description,Status',
      '2026-07-14,-12.50,Coffee,DONE',
      '2026-07-15,-40.00,Lamp,HELD',
    ].join('\n')
    await onImport(page)
    await dropFile(page, 'status.csv', STATUS)
    await pickBasics(page, 'wise:czk')
    await forward(page).click()
    await atStep(page, 2, 4, copy.imports.setup.steps.direction)
    await forward(page).click()
    await atStep(page, 3, 4, copy.imports.setup.steps.currencies)
    await page.getByRole('button', { name: copy.imports.setup.allHeld('CZK'), exact: true }).click()
    await forward(page).click()
    await atStep(page, 4, 4, copy.imports.setup.steps.status)

    await expect.poll(() => readBox(page).isVisible()).toBe(true)
    await choose(page, copy.imports.columns.status, 'Status')
    await expect.poll(() => fileBox(page).isVisible()).toBe(true)
    await expect.poll(() => readBox(page).count()).toBe(0)
    await choose(page, 'DONE', copy.imports.status.through)
    await expect.poll(() => fileBox(page).isVisible()).toBe(true)
    await waits(page, copy.imports.setup.word('HELD'))
  })

  test('shows a status row left out once its words are sorted', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await statusReady(page)
    await choose(page, 'HELD', copy.imports.status.out)

    await expect.poll(() => readBox(page).isVisible()).toBe(true)
    await expect
      .poll(async () => (await cellsIn(readBox(page), 'Lamp'))[1] ?? '')
      .toContain(copy.imports.preview.notThrough('HELD'))
  })

  test('keeps the stop file as it is, with no button, until Currency is picked', async () => {
    const { page } = await launch(aHome())
    await threeAccounts(page)
    await dropFile(page, 'mixed.csv', MIXED)
    await pickBasics(page, 'wise:czk')

    await expect.poll(() => fileBox(page).isVisible()).toBe(true)
    expect(await fileBox(page).locator('button').count()).toBe(0)
    expect(await keepNone(page).count()).toBe(0)
    await forward(page).click()
    await atStep(page, 2, 4, copy.imports.setup.steps.direction)
    await forward(page).click()
    await atStep(page, 3, 4, copy.imports.setup.steps.currencies)
    await expect.poll(() => fileBox(page).isVisible()).toBe(true)
    await choose(page, copy.imports.columns.currency, 'Currency')
    await atStep(page, 3, 5, copy.imports.setup.steps.currencies)
    await expect.poll(() => readBox(page).isVisible()).toBe(true)
    await expect.poll(async () => (await cellsIn(readBox(page), 'Tea'))[2]).toContain('20.00 EUR')
    await expect
      .poll(async () => (await cellsIn(readBox(page), 'Tea'))[1] ?? '')
      .toContain(copy.imports.preview.other('EUR', 'CZK'))
  })

  test('drops the other-currency words once its account is picked on step 5', async () => {
    const { page } = await launch(aHome())
    await mixedWithCurrency(page)
    await page.getByRole('button', { name: copy.imports.setup.rest, exact: true }).click()
    await forward(page).click()
    await atStep(page, 4, 5, copy.imports.setup.steps.status)
    await page.getByRole('button', { name: copy.imports.setup.everyRow, exact: true }).click()
    await forward(page).click()
    await atStep(page, 5, 5, copy.imports.setup.steps.accounts)
    await choose(page, copy.imports.to.row('EUR'), 'wise:eur')

    await atStep(page, 5, 5, copy.imports.setup.steps.accounts)
    await expect.poll(() => readBox(page).isVisible()).toBe(true)
    await expect
      .poll(async () => (await cellsIn(readBox(page), 'Tea'))[1] ?? '')
      .not.toContain(copy.imports.preview.other('EUR', 'CZK'))
  })

  test('shows the unread lines beside the step while they cannot be read', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await dropFile(page, 'july.csv', JULY)
    await choose(page, copy.imports.columns.date, 'Description')
    await choose(page, copy.imports.columns.amount, 'Amount')
    await choose(page, copy.imports.columns.description, 'Date')

    await expect.poll(() => readBox(page).isVisible()).toBe(true)
    await expect
      .poll(() =>
        readBox(page).getByText(copy.imports.lines.date(2, 'Coffee'), { exact: true }).count(),
      )
      .toBe(1)
    await expect
      .poll(() =>
        region(page).getByText(copy.imports.preview.unread('july.csv'), { exact: true }).count(),
      )
      .toBe(1)
    expect(
      await readBox(page)
        .getByText(copy.imports.preview.unread('july.csv'), { exact: true })
        .count(),
    ).toBe(0)
  })

  test('shows the plain summary and no Imported before beside the step', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await confirmJuly(page)
    await dropFile(page, 'july.csv', JULY)
    await mapTo(page, 'wise:czk')

    await expect
      .poll(() =>
        region(page)
          .getByText(copy.imports.preview.nothingNew('july.csv', 2), { exact: true })
          .count(),
      )
      .toBe(1)
    await changeSetup(page).click()
    await expect.poll(() => readBox(page).isVisible()).toBe(true)
    await expect
      .poll(() =>
        region(page)
          .getByText(copy.imports.preview.summary('july.csv', 2), { exact: true })
          .count(),
      )
      .toBe(1)
    expect(
      await readBox(page)
        .getByText(copy.imports.preview.summary('july.csv', 2), { exact: true })
        .count(),
    ).toBe(0)
    expect(await region(page).getByText(copy.imports.preview.known, { exact: true }).count()).toBe(
      0,
    )
    expect(
      await region(page)
        .getByText(copy.imports.preview.nothingNew('july.csv', 2), { exact: true })
        .count(),
    ).toBe(0)
  })

  test('holds no button beside the step, and still asks on the rows screen', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await dropFile(page, 'in.csv', IN)
    await pickBasics(page, 'wise:czk')
    await forward(page).click()
    await atStep(page, 2, 4, copy.imports.setup.steps.direction)
    await forward(page).click()
    await atStep(page, 3, 4, copy.imports.setup.steps.currencies)
    await page.getByRole('button', { name: copy.imports.setup.allHeld('CZK'), exact: true }).click()
    await forward(page).click()
    await atStep(page, 4, 4, copy.imports.setup.steps.status)

    await expect.poll(() => readBox(page).isVisible()).toBe(true)
    expect(await readBox(page).locator('button').count()).toBe(0)
    expect(await yes(page).count()).toBe(0)
    await toRows(page)
    await expect.poll(() => yes(page).count()).toBe(1)
  })

  test('reaches the rows beside a step after Next and Back', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await dropFile(page, 'july.csv', JULY)
    await pickBasics(page, 'wise:czk')

    await expect.poll(() => readBox(page).isVisible()).toBe(true)
    await forward(page).focus()
    await page.keyboard.press('Tab')
    await expect.poll(() => focusedLabel(page)).toBe(copy.imports.beside.read)
    await forward(page).click()
    await atStep(page, 2, 4, copy.imports.setup.steps.direction)
    await expect.poll(() => readBox(page).isVisible()).toBe(true)
    await page.getByRole('button', { name: copy.imports.setup.back, exact: true }).focus()
    await page.keyboard.press('Tab')
    await expect.poll(() => focusedLabel(page)).toBe(copy.imports.beside.read)
  })

  test('does nothing on Enter in the box beside step 1', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await dropFile(page, 'july.csv', JULY)
    await pickBasics(page, 'wise:czk')

    await expect.poll(() => readBox(page).isVisible()).toBe(true)
    await readBox(page).focus()
    await expect.poll(() => focusedLabel(page)).toBe(copy.imports.beside.read)
    await page.keyboard.press('Enter')
    await expect
      .poll(() => stepHeading(page).innerText())
      .toBe(heading(1, 4, copy.imports.setup.steps.basics))
    await expect.poll(() => focusedLabel(page)).toBe(copy.imports.beside.read)
  })

  test('goes back a step on Escape in the box', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await dropFile(page, 'july.csv', JULY)
    await pickBasics(page, 'wise:czk')
    await forward(page).click()
    await atStep(page, 2, 4, copy.imports.setup.steps.direction)

    await expect.poll(() => readBox(page).isVisible()).toBe(true)
    await readBox(page).focus()
    await page.keyboard.press('Escape')
    await atStep(page, 1, 4, copy.imports.setup.steps.basics)
  })

  test('scrolls the box beside a step on PageDown', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await dropFile(page, 'sixty.csv', SIXTY)
    await pickBasics(page, 'wise:czk')

    await expect.poll(() => readBox(page).isVisible()).toBe(true)
    await readBox(page).focus()
    await page.keyboard.press('PageDown')
    await expect.poll(() => readBox(page).evaluate((element) => element.scrollTop > 0)).toBe(true)
  })

  test('draws one Preview at a time, beside the step or on the rows screen', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await dropFile(page, 'sixty.csv', SIXTY)
    await pickBasics(page, 'wise:czk')

    await expect.poll(() => readBox(page).isVisible()).toBe(true)
    expect(await page.locator(`[aria-label="${copy.imports.preview.label}"]`).count()).toBe(0)
    await toRows(page)
    await expect
      .poll(() => page.locator(`[aria-label="${copy.imports.beside.read}"]`).count())
      .toBe(0)
    expect(await page.locator(`[aria-label="${copy.imports.beside.file}"]`).count()).toBe(0)
  })

  test('fills the space between the pickers and the foot on step 2', async () => {
    const { page } = await launch(aHome())
    await page.setViewportSize({ width: 1280, height: 800 })
    await onImport(page)
    await dropFile(page, 'july.csv', JULY)
    await pickBasics(page, 'wise:czk')
    await forward(page).click()
    await atStep(page, 2, 4, copy.imports.setup.steps.direction)

    await expect
      .poll(async () => {
        const box = await readBox(page).boundingBox()
        const picker = await page
          .getByRole('combobox', { name: copy.imports.columns.direction, exact: true })
          .boundingBox()
        const next = await forward(page).boundingBox()
        if (box === null || picker === null || next === null) return false
        return box.y > picker.y + picker.height && box.y + box.height < next.y && box.height >= 300
      })
      .toBe(true)
  })

  test('keeps the pickers in place as the box turns to read rows', async () => {
    const { page } = await launch(aHome())
    await page.setViewportSize({ width: 1280, height: 800 })
    await onImport(page)
    await dropFile(page, 'july.csv', JULY)
    await choose(page, copy.imports.account.label, 'wise:czk')
    await choose(page, copy.imports.columns.date, 'Date')
    await choose(page, copy.imports.columns.amount, 'Amount')

    await expect.poll(() => fileBox(page).isVisible()).toBe(true)
    const date = page.getByRole('combobox', { name: copy.imports.columns.date, exact: true })
    const before = await date.boundingBox()
    if (before === null) throw new Error('expected a box')
    await choose(page, copy.imports.columns.description, 'Description')
    await expect.poll(() => readBox(page).isVisible()).toBe(true)
    await expect
      .poll(async () => {
        const after = await date.boundingBox()
        if (after === null) return false
        return Math.abs(after.x - before.x) <= 1 && Math.abs(after.y - before.y) <= 1
      })
      .toBe(true)
  })

  test('keeps the heading in place from step 1 to step 2', async () => {
    const { page } = await launch(aHome())
    await page.setViewportSize({ width: 1280, height: 800 })
    await onImport(page)
    await dropFile(page, 'july.csv', JULY)
    await pickBasics(page, 'wise:czk')

    await expect.poll(() => readBox(page).isVisible()).toBe(true)
    const before = await stepHeading(page).boundingBox()
    if (before === null) throw new Error('expected a box')
    await forward(page).click()
    await atStep(page, 2, 4, copy.imports.setup.steps.direction)
    await expect
      .poll(async () => {
        const after = await stepHeading(page).boundingBox()
        if (after === null) return false
        return Math.abs(after.x - before.x) <= 1 && Math.abs(after.y - before.y) <= 1
      })
      .toBe(true)
  })

  test('opens a file dropped on step 3 on step 1 with nothing picked', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await dropFile(page, 'july.csv', JULY)
    await pickBasics(page, 'wise:czk')
    await forward(page).click()
    await atStep(page, 2, 4, copy.imports.setup.steps.direction)
    await forward(page).click()
    await atStep(page, 3, 4, copy.imports.setup.steps.currencies)

    await dropHere(page, 'aug.csv', 'Date,Amount,Description\n2026-08-02,-3.00,Tea')
    await atStep(page, 1, 4, copy.imports.setup.steps.basics)
    await expect
      .poll(() =>
        page
          .getByRole('combobox', { name: copy.imports.account.label, exact: true })
          .evaluate((element) => {
            const select = element as HTMLSelectElement
            return select.selectedOptions[0]?.textContent?.trim() ?? ''
          }),
      )
      .toBe('wise:czk')
    for (const label of [
      copy.imports.columns.date,
      copy.imports.columns.amount,
      copy.imports.columns.description,
    ]) {
      await expect
        .poll(() =>
          page
            .getByRole('combobox', { name: label, exact: true })
            .getByRole('option', { name: copy.imports.columns.choose, exact: true, selected: true })
            .count(),
        )
        .toBe(1)
    }
    await expect.poll(() => focusedId(page)).toBe('import-date')
    await expect.poll(() => fileBox(page).isVisible()).toBe(true)
    await expect.poll(() => fileBox(page).getByText('Tea', { exact: true }).count()).toBe(1)
  })

  test('announces the step heading', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await dropFile(page, 'july.csv', JULY)

    await expect.poll(() => stepHeading(page).getAttribute('aria-live')).toBe('polite')
  })

  test('hides the box in a short window', async () => {
    const { page } = await launch(aHome())
    await page.setViewportSize({ width: 360, height: 400 })
    await onImport(page)
    await dropFile(page, 'july.csv', JULY)
    const hidden = (name: string) =>
      page.getByRole('region', { name, exact: true, includeHidden: true })
    await expect.poll(() => hidden(copy.imports.beside.file).count()).toBe(1)
    expect(await fileBox(page).isVisible()).toBe(false)

    await pickBasics(page, 'wise:czk')
    await expect.poll(() => hidden(copy.imports.beside.read).count()).toBe(1)
    expect(await readBox(page).isVisible()).toBe(false)
    await forward(page).click()
    await atStep(page, 2, 4, copy.imports.setup.steps.direction)
    await expect.poll(() => hidden(copy.imports.beside.read).count()).toBe(1)
    expect(await readBox(page).isVisible()).toBe(false)
    await page.setViewportSize({ width: 1280, height: 600 })
    await expect.poll(() => readBox(page).isVisible()).toBe(true)
  })

  test('shows five rows beside step 3 with every picker and the longest words', async () => {
    const { page } = await launch(aHome())
    await page.setViewportSize({ width: 1280, height: 800 })
    await addAccount(page, 'wise:usd', 'bank', 'USD')
    await threeAccounts(page)
    await dropFile(page, LONG_NAME, MANY)
    await pickBasics(page, 'wise:czk')
    await expect.poll(async () => (await forward(page).boundingBox()) !== null).toBe(true)
    const first = await forward(page).boundingBox()
    if (first === null) throw new Error('expected a box')
    await forward(page).click()
    await atStep(page, 2, 4, copy.imports.setup.steps.direction)
    await forward(page).click()
    await atStep(page, 3, 4, copy.imports.setup.steps.currencies)

    await expect.poll(() => fileBox(page).isVisible()).toBe(true)
    await expect.poll(() => whollyInside(fileBox(page))).toBeGreaterThanOrEqual(5)
    await choose(page, copy.imports.columns.currency, CURRENCY_COLUMN)
    await choose(page, copy.imports.columns.paid, 'Got')
    await choose(page, copy.imports.columns.paidIn, 'Got in')
    await choose(page, copy.imports.columns.fee, 'Charge')
    await choose(page, copy.imports.fee.label, copy.imports.fee.top)
    await expect.poll(() => readBox(page).isVisible()).toBe(true)
    await expect.poll(() => whollyInside(readBox(page))).toBeGreaterThanOrEqual(5)
    await expect
      .poll(async () => {
        const second = await forward(page).boundingBox()
        if (second === null) return false
        return Math.abs(second.x - first.x) <= 1 && Math.abs(second.y - first.y) <= 1
      })
      .toBe(true)
  })
})

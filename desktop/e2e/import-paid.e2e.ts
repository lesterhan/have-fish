// Importing a file that says what each row paid in another currency: shown, then written.

import type { Locator, Page } from 'playwright-core'
import { describe, expect, test } from 'vitest'
import { copy } from '../copy'
import { aHome, cellsOf, convertedLine, focusedId, launch, openSpend, rows, shownDay } from './app'
import { paintOf } from './rates'
import { confirm, dropFile, mapTo, onImport, region, table } from './statement'

const PAID = [
  'Date,Amount,Description,Spent,Spent in',
  '2026-07-14,-250.00,Bakery,10.00,EUR',
  '2026-07-15,-230.00,Ramen,1500,JPY',
  '2026-07-16,-40.00,Tram,40.00,CZK',
].join('\n')

async function pickColumn(page: Page, label: string, column: string): Promise<void> {
  await page.getByRole('combobox', { name: label, exact: true }).selectOption({ label: column })
}

async function paidReady(page: Page, both = true): Promise<void> {
  await dropFile(page, 'paid.csv', PAID)
  await mapTo(page, 'wise:czk')
  await pickColumn(page, copy.imports.columns.paid, 'Spent')
  if (both) await pickColumn(page, copy.imports.columns.paidIn, 'Spent in')
}

function rowAt(page: Page, description: string): Locator {
  return table(page)
    .locator('tbody tr')
    .filter({ has: page.getByText(description, { exact: true }) })
    .first()
}

async function cellsAt(page: Page, description: string): Promise<string[]> {
  const [cells] = await cellsOf(rowAt(page, description))
  return cells ?? []
}

const paidOption = (page: Page, label: string, option: string) =>
  page
    .getByRole('combobox', { name: label, exact: true })
    .getByRole('option', { name: option, exact: true, selected: true })

describe('Import, a file that says what each row paid in another currency', () => {
  test('shows what each row paid, under its description, muted', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await paidReady(page)
    await expect.poll(() => table(page).locator('tbody tr').count()).toBe(3)

    await expect
      .poll(async () => (await cellsAt(page, 'Bakery'))[1])
      .toContain(`${copy.imports.preview.paid} 10.00 EUR`)
    await expect.poll(async () => (await cellsAt(page, 'Bakery'))[2]).toBe('250.00 CZK')
    await expect
      .poll(async () => (await cellsAt(page, 'Ramen'))[1])
      .toContain(`${copy.imports.preview.paid} 1,500 JPY`)
    expect((await cellsAt(page, 'Tram'))[1]).not.toContain(copy.imports.preview.paid)

    const paidWord = rowAt(page, 'Bakery').getByText(copy.imports.preview.paid)
    await expect.poll(() => paidWord.count()).toBe(1)
    const muted = await paintOf(page, '--color-muted')
    await expect
      .poll(() => paidWord.evaluate((element) => getComputedStyle(element).color))
      .toBe(muted)
  })

  test('confirms without stopping when Currency is None and the paid-in column has several codes', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await paidReady(page)

    await expect.poll(() => confirm(page).count()).toBe(1)
  })

  test('reads every row as today when only Paid there is picked, saying why Paid there in is not read', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await paidReady(page, false)
    await expect.poll(() => table(page).locator('tbody tr').count()).toBe(3)

    expect((await cellsAt(page, 'Bakery'))[1]).not.toContain(copy.imports.preview.paid)
    expect((await cellsAt(page, 'Bakery'))[2]).toBe('250.00 CZK')
    await expect
      .poll(() =>
        region(page)
          .getByText(copy.imports.mixed.stop('Spent in', ['EUR', 'JPY', 'CZK'], 'CZK'))
          .count(),
      )
      .toBe(1)
    await expect
      .poll(() =>
        paidOption(page, copy.imports.columns.paidIn, copy.imports.columns.noPaidIn).count(),
      )
      .toBe(1)
  })

  test('writes the converted spends and shows them in the Ledger', async () => {
    const { page, press } = await launch(aHome())
    await onImport(page)
    await paidReady(page)
    const words = copy.imports.written('paid.csv', 'wise:czk', {
      written: 3,
      skipped: 0,
      other: 0,
      neither: 0,
    })

    await confirm(page).click()

    await expect
      .poll(() => region(page).getByRole('button', { name: words, exact: true }).count())
      .toBe(1)
    press('ctrl+1')
    await expect
      .poll(() => rows(page))
      .toEqual([
        `${shownDay('2026-07-16')} | Tram | 40.00 CZK`,
        `${shownDay('2026-07-15')} | Ramen | 1,500 JPY`,
        `${shownDay('2026-07-14')} | Bakery | 10.00 EUR`,
      ])
  })

  test('shows the cost the account paid on a converted spend’s card', async () => {
    const { page, press } = await launch(aHome())
    await onImport(page)
    await paidReady(page)
    const words = copy.imports.written('paid.csv', 'wise:czk', {
      written: 3,
      skipped: 0,
      other: 0,
      neither: 0,
    })
    await confirm(page).click()
    await expect
      .poll(() => region(page).getByRole('button', { name: words, exact: true }).count())
      .toBe(1)
    press('ctrl+1')
    await expect.poll(() => rows(page)).toHaveLength(3)

    await page.keyboard.press('Escape')
    await openSpend(
      page.locator('ol[aria-label=Ledger] li').filter({
        has: page.getByText('Bakery', { exact: true }),
      }),
    )
    await expect.poll(() => convertedLine(page)).toMatch(/^with 250\.00 CZK converted at /)
  })

  test('starts both paid pickers at None and tabs from Amount through them to Description', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await dropFile(page, 'paid.csv', PAID)
    await mapTo(page, 'wise:czk')

    await expect
      .poll(() => paidOption(page, copy.imports.columns.paid, copy.imports.columns.noPaid).count())
      .toBe(1)
    await expect
      .poll(() =>
        paidOption(page, copy.imports.columns.paidIn, copy.imports.columns.noPaidIn).count(),
      )
      .toBe(1)
    await page.getByRole('combobox', { name: copy.imports.columns.amount, exact: true }).focus()
    await page.keyboard.press('Tab')
    await expect.poll(() => focusedId(page)).toBe('import-paid')
    await page.keyboard.press('Tab')
    await expect.poll(() => focusedId(page)).toBe('import-paid-in')
    await page.keyboard.press('Tab')
    await expect.poll(() => focusedId(page)).toBe('import-description')
  })
})

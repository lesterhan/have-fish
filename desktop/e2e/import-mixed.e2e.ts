// A file holding several currencies with Currency at None: held until its column or None is said.

import type { Page } from 'playwright-core'
import { describe, expect, test } from 'vitest'
import { copy } from '../copy'
import {
  aHome,
  cellsOf,
  focusedId,
  focusedText,
  goTo,
  launch,
  rows,
  shownDay,
  twoFrames,
} from './app'
import {
  confirm,
  dropFile,
  keepNone,
  mapTo,
  onImport,
  pickColumn,
  region,
  table,
} from './statement'

const MIXED =
  'Date,Amount,Description,Currency\n2026-07-14,-10.00,Coffee,CZK\n2026-07-15,-20.00,Tea,EUR'
const ONE = 'Date,Amount,Description,Currency\n2026-07-14,-10.00,Coffee,CZK\n2026-07-15,-20.00,Tea,'
const STOP = copy.imports.mixed.stop('Currency', ['CZK', 'EUR'], 'CZK')

async function dropMixed(page: Page): Promise<void> {
  await dropFile(page, 'mixed.csv', MIXED)
  // A second drop keeps the old columns until the new file is read; map once they are reset.
  await expect
    .poll(async () => {
      const date = page.getByRole('combobox', { name: copy.imports.columns.date })
      if ((await date.count()) === 0) return ''
      return await date.inputValue()
    })
    .toBe('')
  await mapTo(page, 'wise:czk')
}

/** Keeps Currency at None and writes both rows of MIXED, until the drop target says so. */
async function keepAndWrite(page: Page): Promise<void> {
  await keepNone(page).click()
  await expect.poll(() => confirm(page).count()).toBe(1)
  await confirm(page).click()
  const words = copy.imports.written('mixed.csv', 'wise:czk', {
    written: 2,
    skipped: 0,
    other: 0,
  })
  await expect
    .poll(() => region(page).getByRole('button', { name: words, exact: true }).count())
    .toBe(1)
}

describe('Import, a file that mixes currencies', () => {
  test('stops on a column of several currencies while Currency is None', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await dropMixed(page)
    await expect.poll(() => page.getByText(STOP).count()).toBe(1)
    await expect.poll(() => keepNone(page).count()).toBe(1)
    await expect.poll(() => confirm(page).count()).toBe(0)
    await expect.poll(() => table(page).locator('tbody tr').count()).toBe(2)
  })

  test('clears the stop once the mixed column is picked as Currency, and waits for EUR’s account', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await dropMixed(page)
    await expect.poll(() => page.getByText(STOP).count()).toBe(1)
    await page
      .getByRole('combobox', { name: copy.imports.columns.currency })
      .selectOption({ label: 'Currency' })
    await expect.poll(() => page.getByText(STOP).count()).toBe(0)
    await expect.poll(() => keepNone(page).count()).toBe(0)
    await expect.poll(() => confirm(page).count()).toBe(0)
    await expect.poll(() => page.getByText(copy.imports.waits.accounts(['EUR'])).count()).toBe(1)
    const tea = table(page).locator('tbody tr').filter({ hasText: 'Tea' })
    await expect
      .poll(async () => (await cellsOf(tea))[0]?.[1])
      .toContain(copy.imports.preview.other('EUR', 'CZK'))
  })

  test('opens a group I closed by hand when the stop needs Currency, and lets me pick it', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await dropFile(page, 'one.csv', ONE)
    const line = region(page).locator('summary', { hasText: copy.imports.groups.currencies })
    const currency = page.getByRole('combobox', { name: copy.imports.columns.currency })
    await line.focus()
    await page.keyboard.press('Enter')
    await expect.poll(() => currency.count()).toBe(1)
    await page.keyboard.press('Enter')
    await expect.poll(() => currency.count()).toBe(0)

    await dropMixed(page)
    await expect.poll(() => page.getByText(STOP).count()).toBe(1)
    await expect.poll(() => region(page).locator('details[open]').count()).toBe(1)
    await region(page).locator('#import-currency').focus()
    await expect.poll(() => focusedId(page)).toBe('import-currency')
    await currency.selectOption({ label: 'Currency' })
    await expect.poll(() => page.getByText(STOP).count()).toBe(0)
  })

  test('keeps Other currencies and fees open with the cursor on Currency once it is picked', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await dropMixed(page)
    await expect.poll(() => page.getByText(STOP).count()).toBe(1)
    const currency = page.getByRole('combobox', { name: copy.imports.columns.currency })
    await currency.focus()
    await currency.selectOption({ label: 'Currency' })
    await expect.poll(() => page.getByText(STOP).count()).toBe(0)
    await twoFrames(page)
    await expect
      .poll(() =>
        page
          .locator('summary', { hasText: copy.imports.groups.currencies })
          .evaluate((element) => (element.parentElement as HTMLDetailsElement).open),
      )
      .toBe(true)
    await expect.poll(() => currency.count()).toBe(1)
    await expect.poll(() => focusedId(page)).toBe('import-currency')
  })

  test('puts the cursor on the waiting currency’s picker when Keep None leaves one waiting', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await dropFile(
      page,
      'keep.csv',
      [
        'Date,Amount,Currency,Description,Direction,Got,Got in',
        '2026-07-14,250.00,CZK,Bakery,OUT,,',
        '2026-07-15,400.00,EUR,Euros to dollars,NEUTRAL,24.00,CAD',
      ].join('\n'),
    )
    await mapTo(page, 'wise:czk')
    await pickColumn(page, copy.imports.columns.direction, 'Direction')
    await pickColumn(page, copy.imports.direction.out, 'OUT')
    await pickColumn(page, copy.imports.columns.paid, 'Got')
    await pickColumn(page, copy.imports.columns.paidIn, 'Got in')
    await pickColumn(page, copy.imports.direction.move, 'NEUTRAL')
    await expect.poll(() => page.getByText(STOP).count()).toBe(1)
    await keepNone(page).click()
    await expect.poll(() => page.getByText(STOP).count()).toBe(0)
    await expect.poll(() => page.getByText(copy.imports.waits.accounts(['CAD'])).count()).toBe(1)
    await expect.poll(() => focusedId(page)).toBe('import-to-cad')
  })

  test('brings the Import button back with the cursor on it when I press Keep None', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await dropMixed(page)
    await expect.poll(() => page.getByText(STOP).count()).toBe(1)
    await keepNone(page).click()
    await expect.poll(() => page.getByText(STOP).count()).toBe(0)
    await expect.poll(() => confirm(page).count()).toBe(1)
    await expect.poll(() => focusedText(page)).toBe(copy.imports.confirm('wise:czk'))
  })

  test('writes every row as the account currency after Keep None', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await dropMixed(page)
    await expect.poll(() => page.getByText(STOP).count()).toBe(1)
    await keepAndWrite(page)
    await goTo(page, 'Ledger')
    await expect
      .poll(() => rows(page))
      .toEqual([
        `${shownDay('2026-07-15')} | Tea | 20.00 CZK`,
        `${shownDay('2026-07-14')} | Coffee | 10.00 CZK`,
      ])
  })

  test('asks again when a new file is dropped after Keep None', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await dropMixed(page)
    await expect.poll(() => page.getByText(STOP).count()).toBe(1)
    await keepNone(page).click()
    await expect.poll(() => confirm(page).count()).toBe(1)
    await dropMixed(page)
    await expect.poll(() => page.getByText(STOP).count()).toBe(1)
  })

  test('asks nothing when every writable row was imported before', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await dropMixed(page)
    await expect.poll(() => page.getByText(STOP).count()).toBe(1)
    await keepAndWrite(page)
    await dropMixed(page)
    await expect
      .poll(() => page.getByText(copy.imports.preview.nothingNew('mixed.csv', 2)).count())
      .toBe(1)
    await twoFrames(page)
    await expect
      .poll(() =>
        region(page)
          .locator('details[open] > summary', { hasText: copy.imports.groups.currencies })
          .count(),
      )
      .toBe(0)
    await expect.poll(() => page.getByText(STOP).count()).toBe(0)
    await expect.poll(() => confirm(page).count()).toBe(0)
  })

  test('asks nothing when the Currency column holds one code and a blank', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await dropFile(page, 'one.csv', ONE)
    await mapTo(page, 'wise:czk')
    await expect.poll(() => confirm(page).count()).toBe(1)
    await expect.poll(() => page.getByText(STOP).count()).toBe(0)
  })
})

// Importing a file with a fee beside each row: asked, shown, then written beside it.

import type { Page } from 'playwright-core'
import { describe, expect, test } from 'vitest'
import { copy } from '../copy'
import { aHome, focusedId, focusedText, launch, rows, shownDay } from './app'
import {
  cellsAt,
  confirm,
  dropFile,
  forward,
  mapTo,
  onImport,
  pickColumn,
  region,
  selectedOption,
  table,
  toSetup,
  yes,
} from './statement'

const FEE = [
  'Date,Amount,Description,Charge,Charge in',
  '2026-07-14,-250.00,Bakery,5.00,CZK',
  '2026-07-15,-230.00,Ramen,,',
  '2026-07-16,-40.00,Museum,2.00,EUR',
].join('\n')
const FEE_KNOWN = FEE.split('\n').slice(0, 3).join('\n')

type Counts = Parameters<typeof copy.imports.written>[2]

async function feeReady(page: Page, text = FEE): Promise<void> {
  await dropFile(page, 'fee.csv', text)
  await mapTo(page, 'wise:czk')
  await pickColumn(page, copy.imports.columns.fee, 'Charge')
  await pickColumn(page, copy.imports.columns.feeIn, 'Charge in')
  await pickColumn(page, copy.imports.fee.label, copy.imports.fee.top)
}

async function importFee(page: Page, counts: Counts): Promise<void> {
  const words = copy.imports.written('fee.csv', 'wise:czk', counts)
  await confirm(page).click()
  await expect
    .poll(() => region(page).getByRole('button', { name: words, exact: true }).count())
    .toBe(1)
}

describe('Import, a file with a fee beside each row', () => {
  test('asks whether the fee is on top of the amount or part of it before showing rows', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await dropFile(page, 'fee.csv', FEE)
    await mapTo(page, 'wise:czk')
    await pickColumn(page, copy.imports.columns.fee, 'Charge')

    await expect
      .poll(() => page.getByText(copy.imports.setup.missing([copy.imports.fee.label])).count())
      .toBe(1)
    await expect
      .poll(() => selectedOption(page, copy.imports.fee.label, copy.imports.fee.choose).count())
      .toBe(1)
    await forward(page).click()
    await expect.poll(() => table(page).locator('tbody tr').count()).toBe(0)
    await expect.poll(() => confirm(page).count()).toBe(0)

    await pickColumn(page, copy.imports.fee.label, copy.imports.fee.top)
    await expect.poll(() => table(page).locator('tbody tr').count()).toBe(3)
  })

  test('shows each row’s fee under its description and keeps the amount as read', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await feeReady(page)
    await expect.poll(() => table(page).locator('tbody tr').count()).toBe(3)

    await expect
      .poll(async () => (await cellsAt(page, 'Bakery'))[1])
      .toContain(`${copy.imports.preview.fee} 5.00 CZK`)
    await expect.poll(async () => (await cellsAt(page, 'Bakery'))[2]).toBe('250.00 CZK')
    await expect
      .poll(async () => (await cellsAt(page, 'Ramen'))[1])
      .not.toContain(copy.imports.preview.fee)
  })

  test('leaves out a row whose fee is in a third currency and says why', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await feeReady(page)

    await expect
      .poll(async () => (await cellsAt(page, 'Museum'))[1])
      .toContain(copy.imports.preview.feeOther('EUR', 'CZK'))
    await expect.poll(async () => (await cellsAt(page, 'Museum'))[2]).toBe('')
  })

  test('writes the fee as its own spend beside the purchase in the Ledger', async () => {
    const { page, press } = await launch(aHome())
    await onImport(page)
    await feeReady(page)
    const stop = copy.imports.mixed.feeIn('Charge in', ['CZK', 'EUR'])
    await expect.poll(() => page.getByText(stop).count()).toBe(1)
    await expect.poll(() => yes(page).count()).toBe(1)
    await expect
      .poll(() => page.getByRole('button', { name: copy.imports.mixed.keep, exact: true }).count())
      .toBe(0)
    await yes(page).click()
    await importFee(page, { written: 2, skipped: 0, other: 0, neither: 1, fees: 1 })
    press('ctrl+1')
    const expected = [
      `${shownDay('2026-07-14')} | Bakery | 250.00 CZK`,
      `${shownDay('2026-07-14')} | Fee for Bakery | 5.00 CZK`,
      `${shownDay('2026-07-15')} | Ramen | 230.00 CZK`,
    ]

    await expect.poll(async () => (await rows(page)).sort()).toEqual(expected.sort())
  })

  test('writes a fee alone when the purchase is already in the ledger', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await dropFile(page, 'fee.csv', FEE_KNOWN)
    await mapTo(page, 'wise:czk')
    const firstWords = copy.imports.written('fee.csv', 'wise:czk', {
      written: 2,
      skipped: 0,
      other: 0,
    })
    await confirm(page).click()
    await expect
      .poll(() => region(page).getByRole('button', { name: firstWords, exact: true }).count())
      .toBe(1)

    await feeReady(page, FEE_KNOWN)

    await expect
      .poll(async () => (await cellsAt(page, 'Ramen'))[1])
      .toContain(copy.imports.preview.known)
    await expect
      .poll(async () => (await cellsAt(page, 'Bakery'))[1])
      .not.toContain(copy.imports.preview.known)
    await expect.poll(() => confirm(page).count()).toBe(1)

    await importFee(page, { written: 0, skipped: 2, other: 0, neither: 0, fees: 1 })
  })

  test('starts the fee pickers at None and tabs from Paid there in through them to Next', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await dropFile(page, 'fee.csv', FEE)
    await mapTo(page, 'wise:czk')
    await toSetup(page, page.getByRole('combobox', { name: copy.imports.columns.fee, exact: true }))

    await expect
      .poll(() =>
        selectedOption(page, copy.imports.columns.fee, copy.imports.columns.noFee).count(),
      )
      .toBe(1)
    await expect
      .poll(() =>
        selectedOption(page, copy.imports.columns.feeIn, copy.imports.columns.noFeeIn).count(),
      )
      .toBe(1)
    await page.getByRole('combobox', { name: copy.imports.columns.paidIn, exact: true }).focus()
    await page.keyboard.press('Tab')
    await expect.poll(() => focusedId(page)).toBe('import-fee')
    await page.keyboard.press('Tab')
    await expect.poll(() => focusedId(page)).toBe('import-fee-in')
    await page.keyboard.press('Tab')
    await expect.poll(() => focusedText(page)).toBe(copy.imports.setup.next)
  })
})

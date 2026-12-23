// Importing one file into an account for each of its currencies, picked, shown and written.

import type { Page } from 'playwright-core'
import { describe, expect, test } from 'vitest'
import { copy } from '../copy'
import { accountLines, addAccount, aHome, boxOf, focusedId, goTo, launch, rows } from './app'
import { cellsAt, dropFile, mapTo, onImport, pickColumn, region, selectedOption } from './statement'

const EACH = [
  'Date,Amount,Currency,Description,Direction,Got,Got in,Charge',
  '2026-07-13,100.00,CAD,Gift,IN,,,',
  '2026-07-14,250.00,CZK,Bakery,OUT,,,',
  '2026-07-15,20.00,CAD,Museum,OUT,15.00,EUR,0.50',
  '2026-07-16,1000.00,CZK,Salary,IN,,,',
  '2026-07-17,12.00,EUR,Tram,OUT,,,',
  '2026-07-18,50.00,EUR,Prize,IN,,,',
  '2026-07-19,30.00,USD,Souvenirs,OUT,,,',
].join('\n')

async function threeAccounts(page: Page): Promise<void> {
  await addAccount(page, 'wise:cad', 'bank', 'CAD')
  await addAccount(page, 'wise:eur', 'bank', 'EUR')
  await onImport(page)
}

async function eachReady(page: Page, into = 'wise:czk'): Promise<void> {
  await dropFile(page, 'each.csv', EACH)
  await mapTo(page, into, { currency: 'Currency' })
  await pickColumn(page, copy.imports.columns.direction, 'Direction')
  await pickColumn(page, copy.imports.direction.out, 'OUT')
  await pickColumn(page, copy.imports.columns.paid, 'Got')
  await pickColumn(page, copy.imports.columns.paidIn, 'Got in')
  await pickColumn(page, copy.imports.columns.fee, 'Charge')
  await pickColumn(page, copy.imports.fee.label, copy.imports.fee.top)
}

function rowSelect(page: Page, code: string) {
  return page.getByRole('combobox', { name: copy.imports.to.row(code), exact: true })
}

function theList(page: Page) {
  return page.getByRole('region', { name: copy.imports.to.label })
}

async function importEach(
  page: Page,
  names: readonly string[],
  counts: Parameters<typeof copy.imports.written>[2],
): Promise<void> {
  const button = copy.imports.confirm(copy.imports.accounts(names))
  const words = copy.imports.written('each.csv', copy.imports.accounts(names), counts)
  await page.getByRole('button', { name: button, exact: true }).click()
  await expect
    .poll(() => region(page).getByRole('button', { name: words, exact: true }).count())
    .toBe(1)
}

describe('Import, each currency into its own account', () => {
  test('shows the list with each other currency at None', async () => {
    const { page } = await launch(aHome())
    await threeAccounts(page)
    await eachReady(page)

    await expect.poll(() => theList(page).count()).toBe(1)
    for (const code of ['CAD', 'EUR', 'USD']) {
      await expect
        .poll(() => selectedOption(page, copy.imports.to.row(code), copy.imports.to.none).count())
        .toBe(1)
    }
    await expect.poll(() => rowSelect(page, 'CZK').count()).toBe(0)
    await expect
      .poll(async () => rowSelect(page, 'CAD').getByRole('option').allTextContents())
      .toEqual([copy.imports.to.none, 'wise:cad'])
    await expect
      .poll(async () => rowSelect(page, 'USD').getByRole('option').allTextContents())
      .toEqual([copy.imports.to.none])
    await expect
      .poll(async () => (await cellsAt(page, 'Museum'))[1])
      .toContain(copy.imports.preview.other('CAD', 'CZK'))
  })

  test('shows a picked currency’s row as written and names its account', async () => {
    const { page } = await launch(aHome())
    await threeAccounts(page)
    await eachReady(page)

    await rowSelect(page, 'CAD').selectOption({ label: 'wise:cad' })

    await expect
      .poll(async () => (await cellsAt(page, 'Museum'))[1])
      .not.toContain(copy.imports.preview.other('CAD', 'CZK'))
    await expect
      .poll(async () => (await cellsAt(page, 'Museum'))[1])
      .toContain(`${copy.imports.preview.fee} 0.50 CAD`)
    await expect.poll(async () => (await cellsAt(page, 'Museum'))[2]).toBe('20.00')
    await expect.poll(async () => (await cellsAt(page, 'Bakery'))[2]).toBe('250.00 CZK')
    await expect.poll(async () => (await cellsAt(page, 'Tram'))[2]).toBe('12.00 EUR')
    await expect
      .poll(() =>
        page
          .getByRole('button', { name: copy.imports.confirm('wise:czk and wise:cad'), exact: true })
          .count(),
      )
      .toBe(1)
  })

  test('names the account that read a row whose fee is in a third currency', async () => {
    const { page } = await launch(aHome())
    await threeAccounts(page)

    await dropFile(
      page,
      'fee-each.csv',
      [
        'Date,Amount,Currency,Description,Charge,Charge in',
        '2026-07-14,-250.00,CZK,Bakery,,',
        '2026-07-15,-20.00,CAD,Museum,0.50,EUR',
      ].join('\n'),
    )
    await mapTo(page, 'wise:czk', { currency: 'Currency' })
    await pickColumn(page, copy.imports.columns.fee, 'Charge')
    await pickColumn(page, copy.imports.columns.feeIn, 'Charge in')
    await pickColumn(page, copy.imports.fee.label, copy.imports.fee.top)
    await rowSelect(page, 'CAD').selectOption({ label: 'wise:cad' })

    await expect
      .poll(async () => (await cellsAt(page, 'Museum'))[1])
      .toContain(copy.imports.preview.feeOther('EUR', 'CAD'))
  })

  test('writes each currency into its own account', async () => {
    const { page } = await launch(aHome())
    await threeAccounts(page)
    await eachReady(page)
    await rowSelect(page, 'CAD').selectOption({ label: 'wise:cad' })
    await rowSelect(page, 'EUR').selectOption({ label: 'wise:eur' })

    await importEach(page, ['wise:czk', 'wise:cad', 'wise:eur'], {
      written: 6,
      skipped: 0,
      other: 1,
      neither: 0,
      fees: 1,
    })
    await goTo(page, 'Accounts')

    await expect
      .poll(() => accountLines(page))
      .toEqual(
        expect.arrayContaining([':czk | 750.00 CZK', ':cad | 79.50 CAD', ':eur | 38.00 EUR']),
      )
  })

  test('takes every account’s rows back in one undo', async () => {
    const { page, press } = await launch(aHome())
    await threeAccounts(page)
    await eachReady(page)
    await rowSelect(page, 'CAD').selectOption({ label: 'wise:cad' })
    await rowSelect(page, 'EUR').selectOption({ label: 'wise:eur' })
    await importEach(page, ['wise:czk', 'wise:cad', 'wise:eur'], {
      written: 6,
      skipped: 0,
      other: 1,
      neither: 0,
      fees: 1,
    })

    press('ctrl+z')
    await goTo(page, 'Ledger')

    await expect.poll(() => rows(page)).toEqual([])
  })

  test('imports a file again without writing its known rows twice', async () => {
    const { page } = await launch(aHome())
    await threeAccounts(page)
    await eachReady(page, 'wise:cad')
    await importEach(page, ['wise:cad'], {
      written: 2,
      skipped: 0,
      other: 5,
      neither: 0,
      fees: 1,
    })

    await eachReady(page)
    await rowSelect(page, 'CAD').selectOption({ label: 'wise:cad' })
    await rowSelect(page, 'EUR').selectOption({ label: 'wise:eur' })
    await expect
      .poll(async () => (await cellsAt(page, 'Gift'))[1])
      .toContain(copy.imports.preview.known)
    await expect
      .poll(async () => (await cellsAt(page, 'Museum'))[1])
      .toContain(copy.imports.preview.known)
    await expect
      .poll(async () => (await cellsAt(page, 'Bakery'))[1])
      .not.toContain(copy.imports.preview.known)
    await importEach(page, ['wise:czk', 'wise:cad', 'wise:eur'], {
      written: 4,
      skipped: 2,
      other: 1,
      neither: 0,
    })

    await goTo(page, 'Accounts')
    await expect
      .poll(() => accountLines(page))
      .toEqual(expect.arrayContaining([':cad | 79.50 CAD']))
  })

  test('keeps the Import button for rows still to write after one account alone', async () => {
    const { page } = await launch(aHome())
    await threeAccounts(page)
    await eachReady(page)
    await importEach(page, ['wise:czk'], {
      written: 2,
      skipped: 0,
      other: 5,
      neither: 0,
    })

    await eachReady(page)
    await rowSelect(page, 'CAD').selectOption({ label: 'wise:cad' })
    await rowSelect(page, 'EUR').selectOption({ label: 'wise:eur' })

    await expect
      .poll(() => page.getByText(copy.imports.preview.someKnown('each.csv', 7, 2)).count())
      .toBe(1)
    await expect
      .poll(() =>
        page
          .getByRole('button', {
            name: copy.imports.confirm('wise:czk, wise:cad and wise:eur'),
            exact: true,
          })
          .count(),
      )
      .toBe(1)
  })

  test('moves the list when Into changes to another currency', async () => {
    const { page } = await launch(aHome())
    await threeAccounts(page)
    await eachReady(page)
    await rowSelect(page, 'CAD').selectOption({ label: 'wise:cad' })

    await pickColumn(page, copy.imports.account.label, 'wise:cad')
    await expect.poll(() => rowSelect(page, 'CAD').count()).toBe(0)
    await expect
      .poll(() => selectedOption(page, copy.imports.to.row('CZK'), copy.imports.to.none).count())
      .toBe(1)
    await expect
      .poll(async () => (await cellsAt(page, 'Bakery'))[1])
      .toContain(copy.imports.preview.other('CZK', 'CAD'))

    await pickColumn(page, copy.imports.account.label, 'wise:czk')
    await expect
      .poll(() => selectedOption(page, copy.imports.to.row('CAD'), 'wise:cad').count())
      .toBe(1)
  })

  test('forgets a picked account when its adding is undone while the file is open', async () => {
    const { page, press } = await launch(aHome())
    await addAccount(page, 'wise:cad', 'bank', 'CAD')
    await onImport(page)
    await addAccount(page, 'wise:eur', 'bank', 'EUR')
    await goTo(page, 'Import')
    await eachReady(page)
    await rowSelect(page, 'CAD').selectOption({ label: 'wise:cad' })
    await rowSelect(page, 'EUR').selectOption({ label: 'wise:eur' })

    await goTo(page, 'Accounts')
    press('ctrl+z')
    await expect
      .poll(async () => (await accountLines(page)).some((line) => line.includes(':eur')))
      .toBe(false)
    await goTo(page, 'Import')

    await expect
      .poll(() => selectedOption(page, copy.imports.to.row('EUR'), copy.imports.to.none).count())
      .toBe(1)
    await expect
      .poll(() =>
        page
          .getByRole('button', { name: copy.imports.confirm('wise:czk and wise:cad'), exact: true })
          .count(),
      )
      .toBe(1)
  })

  test('lays each currency label and select on one line', async () => {
    const { page } = await launch(aHome())
    await threeAccounts(page)
    await eachReady(page)

    const label = await boxOf(page, 'label[for=import-to-cad]')
    const select = await boxOf(page, '#import-to-cad')

    expect(label.x + label.width).toBeLessThan(select.x)
    expect(Math.abs(label.y - select.y)).toBeLessThan(label.height)
  })

  test('tabs from the last picker to the list and picks an account by letter', async () => {
    const { page } = await launch(aHome())
    await threeAccounts(page)
    await eachReady(page)

    await page.getByRole('combobox', { name: copy.imports.fee.label, exact: true }).focus()
    await page.keyboard.press('Tab')
    await expect.poll(() => focusedId(page)).toBe('import-to-cad')
    await page.keyboard.press('w')
    await expect
      .poll(() => selectedOption(page, copy.imports.to.row('CAD'), 'wise:cad').count())
      .toBe(1)
    await expect
      .poll(async () => (await cellsAt(page, 'Museum'))[1])
      .not.toContain(copy.imports.preview.other('CAD', 'CZK'))
  })

  test('shows no list for a file in one currency', async () => {
    const { page } = await launch(aHome())
    await threeAccounts(page)

    await dropFile(
      page,
      'each.csv',
      'Date,Amount,Currency,Description\n2026-07-14,-250.00,CZK,Bakery',
    )
    await mapTo(page, 'wise:czk', { currency: 'Currency' })

    await expect.poll(() => theList(page).count()).toBe(0)
    await expect
      .poll(() =>
        page.getByRole('button', { name: copy.imports.confirm('wise:czk'), exact: true }).count(),
      )
      .toBe(1)
  })
})

// Each currency's account suggested from the account imported into, and Into on a new kind of file.

import type { Page } from 'playwright-core'
import { describe, expect, test } from 'vitest'
import { copy } from '../copy'
import { addAccount, aHome, descriptionOf, focusedId, goTo, launch, rows } from './app'
import { EACH, EACH_USD, eachReady, importEach, rowSelect, threeAccounts } from './each'
import {
  confirm,
  confirmJuly,
  dropFile,
  forward,
  pickColumn,
  region,
  seeRows,
  selectedOption,
  stepHeading,
  toRows,
  toSetup,
} from './statement'

const NEXT = [
  'Date,Amount,Currency,Description,Direction,Got,Got in,Charge',
  '2026-08-13,110.00,CAD,Rent,IN,,,',
  '2026-08-14,260.00,CZK,Market,OUT,,,',
  '2026-08-17,13.00,EUR,Metro,OUT,,,',
  '2026-08-18,31.00,USD,Postcard,OUT,,,',
].join('\n')

const THIRD = [
  'Date,Amount,Currency,Description,Direction,Got,Got in,Charge',
  '2026-09-13,120.00,CAD,Rent,IN,,,',
  '2026-09-14,270.00,CZK,Market,OUT,,,',
  '2026-09-17,14.00,EUR,Metro,OUT,,,',
  '2026-09-18,32.00,USD,Postcard,OUT,,,',
].join('\n')

const OTHER = 'Posted,Value,Payee\n2026-07-14,-3.00,Tea'

const bar = (page: Page, words: string) => region(page).locator('p').filter({ hasText: words })

describe('Import, each currency’s account suggested from Into', () => {
  test('suggests each currency on step 5, named beside Into', async () => {
    const { page } = await launch(aHome())
    await threeAccounts(page)
    await eachReady(page)
    await toSetup(page, rowSelect(page, 'CAD'))
    await expect
      .poll(() => selectedOption(page, copy.imports.to.row('CAD'), 'wise:cad').count())
      .toBe(1)
    await expect
      .poll(() => selectedOption(page, copy.imports.to.row('EUR'), 'wise:eur').count())
      .toBe(1)
    await expect
      .poll(() => descriptionOf(rowSelect(page, 'CAD')))
      .toBe(copy.imports.to.suggested('CAD'))
    await expect
      .poll(() => descriptionOf(rowSelect(page, 'EUR')))
      .toBe(copy.imports.to.suggested('EUR'))
  })

  test('names each suggested account once on the rows screen', async () => {
    const { page } = await launch(aHome())
    await threeAccounts(page)
    await eachReady(page)
    await toSetup(page, rowSelect(page, 'CAD'))
    await seeRows(page).click()
    await expect
      .poll(() =>
        bar(page, 'Into wise:czk. Suggested: CAD into wise:cad and EUR into wise:eur').count(),
      )
      .toBe(1)
    await expect
      .poll(() => page.getByText(/needs an account before anything is imported/).count())
      .toBe(0)
    await expect.poll(() => confirm(page, ['wise:czk', 'wise:cad', 'wise:eur']).count()).toBe(1)
  })

  test('keeps a hand pick over the suggestion and names it in the bar', async () => {
    const { page } = await launch(aHome())
    await addAccount(page, 'jar:eur', 'bank', 'EUR')
    await threeAccounts(page)
    await eachReady(page)
    await toSetup(page, rowSelect(page, 'EUR'))
    await rowSelect(page, 'EUR').selectOption({ label: 'jar:eur' })
    await expect.poll(() => descriptionOf(rowSelect(page, 'EUR'))).toBe('')
    await toRows(page)
    await expect
      .poll(() => bar(page, 'Into wise:czk and jar:eur. Suggested: CAD into wise:cad').count())
      .toBe(1)
    await importEach(page, ['wise:czk', 'wise:cad', 'jar:eur'], {
      written: 6,
      skipped: 0,
      other: 0,
      neither: 0,
      fees: 1,
    })
  })

  test('leaves a currency waiting when two accounts beside Into hold it', async () => {
    const { page } = await launch(aHome())
    await addAccount(page, 'wise:eur2', 'bank', 'EUR')
    await threeAccounts(page)
    await eachReady(page)
    await expect.poll(() => page.getByText(copy.imports.waits.accounts(['EUR'])).count()).toBe(1)
    await expect
      .poll(() =>
        page
          .getByRole('button', {
            name: copy.imports.rows.goTo(copy.imports.to.row('EUR')),
            exact: true,
          })
          .count(),
      )
      .toBe(1)
    await expect
      .poll(() =>
        page.getByRole('button', { name: new RegExp(`^${copy.imports.confirm('')}`) }).count(),
      )
      .toBe(0)
    await toSetup(page, rowSelect(page, 'EUR'))
    await expect
      .poll(() =>
        selectedOption(page, copy.imports.to.row('EUR'), copy.imports.account.choose).count(),
      )
      .toBe(1)
    await expect.poll(() => descriptionOf(rowSelect(page, 'EUR'))).toBe('')
  })

  test('follows Into on lines I never picked and keeps my pick', async () => {
    const { page } = await launch(aHome())
    await addAccount(page, 'jar:eur', 'bank', 'EUR')
    await threeAccounts(page)
    await eachReady(page)
    await pickColumn(page, copy.imports.to.row('EUR'), 'jar:eur')
    await pickColumn(page, copy.imports.account.label, 'wise:cad')
    await toSetup(page, rowSelect(page, 'CZK'))
    await expect
      .poll(() => selectedOption(page, copy.imports.to.row('CZK'), 'wise:czk').count())
      .toBe(1)
    await expect
      .poll(() => descriptionOf(rowSelect(page, 'CZK')))
      .toBe(copy.imports.to.suggested('CZK'))
    await expect
      .poll(() => selectedOption(page, copy.imports.to.row('EUR'), 'jar:eur').count())
      .toBe(1)
    await pickColumn(page, copy.imports.account.label, 'wise:czk')
    await toSetup(page, rowSelect(page, 'CAD'))
    await expect
      .poll(() => selectedOption(page, copy.imports.to.row('CAD'), 'wise:cad').count())
      .toBe(1)
    await expect
      .poll(() => descriptionOf(rowSelect(page, 'CAD')))
      .toBe(copy.imports.to.suggested('CAD'))
    await expect
      .poll(() => selectedOption(page, copy.imports.to.row('EUR'), 'jar:eur').count())
      .toBe(1)
  })

  test('follows Into to accounts beside a new parent', async () => {
    const { page } = await launch(aHome())
    await addAccount(page, 'jar:czk', 'bank', 'CZK')
    await addAccount(page, 'jar:eur', 'bank', 'EUR')
    await threeAccounts(page)
    await eachReady(page)
    await pickColumn(page, copy.imports.account.label, 'jar:czk')
    await toSetup(page, rowSelect(page, 'CAD'))
    await expect
      .poll(() =>
        selectedOption(page, copy.imports.to.row('CAD'), copy.imports.account.choose).count(),
      )
      .toBe(1)
    await expect.poll(() => descriptionOf(rowSelect(page, 'CAD'))).toBe('')
    await expect
      .poll(() => selectedOption(page, copy.imports.to.row('EUR'), 'jar:eur').count())
      .toBe(1)
    await expect
      .poll(() => descriptionOf(rowSelect(page, 'EUR')))
      .toBe(copy.imports.to.suggested('EUR'))
    await toRows(page)
    await expect.poll(() => bar(page, 'Into jar:czk. Suggested: EUR into jar:eur').count()).toBe(1)
    await expect.poll(() => page.getByText(copy.imports.waits.accounts(['CAD'])).count()).toBe(1)
  })

  test('suggests a new account beside Into when I come back to Import', async () => {
    const { page } = await launch(aHome())
    await threeAccounts(page)
    await eachReady(page, 'wise:czk', EACH_USD)
    await expect.poll(() => page.getByText(copy.imports.waits.accounts(['USD'])).count()).toBe(1)
    await addAccount(page, 'wise:usd', 'bank', 'USD')
    await goTo(page, 'Import')
    await toSetup(page, rowSelect(page, 'USD'))
    await expect
      .poll(() => selectedOption(page, copy.imports.to.row('USD'), 'wise:usd').count())
      .toBe(1)
    await expect
      .poll(() => descriptionOf(rowSelect(page, 'USD')))
      .toBe(copy.imports.to.suggested('USD'))
    await toRows(page)
    await expect
      .poll(() => confirm(page, ['wise:czk', 'wise:cad', 'wise:eur', 'wise:usd']).count())
      .toBe(1)
  })

  test('suggests a new currency on a file set up as last time', async () => {
    const { page } = await launch(aHome())
    await threeAccounts(page)
    await eachReady(page)
    await importEach(page, ['wise:czk', 'wise:cad', 'wise:eur'], {
      written: 6,
      skipped: 0,
      other: 0,
      neither: 0,
      fees: 1,
    })
    await addAccount(page, 'wise:usd', 'bank', 'USD')
    await goTo(page, 'Import')
    await dropFile(page, 'next.csv', NEXT)
    await expect
      .poll(() =>
        bar(
          page,
          'Set up as last time, into wise:czk, wise:cad and wise:eur. Suggested: USD into wise:usd',
        ).count(),
      )
      .toBe(1)
    await expect
      .poll(() => confirm(page, ['wise:czk', 'wise:cad', 'wise:eur', 'wise:usd']).count())
      .toBe(1)
    await goTo(page, 'Ledger')
    await expect
      .poll(
        async () =>
          (await rows(page)).filter((line) => /Rent|Market|Metro|Postcard/.test(line)).length,
      )
      .toBe(0)
  })

  test('keeps the account imported for USD as my pick next month', async () => {
    const { page } = await launch(aHome())
    await threeAccounts(page)
    await eachReady(page)
    await importEach(page, ['wise:czk', 'wise:cad', 'wise:eur'], {
      written: 6,
      skipped: 0,
      other: 0,
      neither: 0,
      fees: 1,
    })
    await addAccount(page, 'wise:usd', 'bank', 'USD')
    await goTo(page, 'Import')
    await dropFile(page, 'next.csv', NEXT)
    await confirm(page, ['wise:czk', 'wise:cad', 'wise:eur', 'wise:usd']).click()
    const words = copy.imports.written(
      'next.csv',
      copy.imports.accounts(['wise:czk', 'wise:cad', 'wise:eur', 'wise:usd']),
      { written: 4, skipped: 0, other: 0, neither: 0, fees: 0 },
    )
    await expect
      .poll(() => region(page).getByRole('button', { name: words, exact: true }).count())
      .toBe(1)
    await addAccount(page, 'wise:usd2', 'bank', 'USD')
    await goTo(page, 'Import')
    await dropFile(page, 'third.csv', THIRD)
    await expect
      .poll(() =>
        bar(page, 'Set up as last time, into wise:czk, wise:cad, wise:eur and wise:usd').count(),
      )
      .toBe(1)
    await expect.poll(() => page.getByText(/Suggested:/).count()).toBe(0)
  })

  test('keeps the suggested accounts as my picks after Ctrl+Z of the import', async () => {
    const { page, press } = await launch(aHome())
    await threeAccounts(page)
    await eachReady(page)
    await importEach(page, ['wise:czk', 'wise:cad', 'wise:eur'], {
      written: 6,
      skipped: 0,
      other: 0,
      neither: 0,
      fees: 1,
    })
    press('ctrl+z')
    await goTo(page, 'Import')
    await dropFile(page, 'each.csv', EACH)
    await expect.poll(() => confirm(page, ['wise:czk', 'wise:cad', 'wise:eur']).count()).toBe(1)
    await expect
      .poll(() => bar(page, 'Set up as last time, into wise:czk, wise:cad and wise:eur').count())
      .toBe(1)
    await expect.poll(() => page.getByText(/Suggested:/).count()).toBe(0)
  })

  test('opens a new kind of file with Into waiting after an import', async () => {
    const { page } = await launch(aHome())
    await addAccount(page, 'wise:czk', 'bank', 'CZK')
    await addAccount(page, 'visa', 'card', 'CZK')
    await goTo(page, 'Import')
    await confirmJuly(page)
    await dropFile(page, 'other.csv', OTHER)
    await expect
      .poll(() => stepHeading(page).innerText())
      .toBe(copy.imports.setup.steps.title(1, 4, copy.imports.setup.steps.basics))
    await expect
      .poll(() =>
        selectedOption(page, copy.imports.account.label, copy.imports.account.choose).count(),
      )
      .toBe(1)
    await expect.poll(() => focusedId(page)).toBe('import-account')
    await expect
      .poll(() =>
        selectedOption(page, copy.imports.columns.date, copy.imports.columns.choose).count(),
      )
      .toBe(1)
    await expect.poll(() => forward(page).isVisible()).toBe(true)
  })

  test('counts a refused file between drops as a new drop', async () => {
    const { page } = await launch(aHome())
    await addAccount(page, 'wise:czk', 'bank', 'CZK')
    await addAccount(page, 'home:czk', 'bank', 'CZK')
    await goTo(page, 'Import')
    await dropFile(page, 'other.csv', OTHER)
    await page
      .getByRole('combobox', { name: copy.imports.account.label, exact: true })
      .selectOption({ label: 'home:czk' })
    await expect
      .poll(() => selectedOption(page, copy.imports.account.label, 'home:czk').count())
      .toBe(1)
    await dropFile(page, 'statement.pdf', 'not a statement')
    await dropFile(page, 'other.csv', OTHER)
    await expect
      .poll(() =>
        selectedOption(page, copy.imports.account.label, copy.imports.account.choose).count(),
      )
      .toBe(1)
    await expect.poll(() => focusedId(page)).toBe('import-account')
  })
})

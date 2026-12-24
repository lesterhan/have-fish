// Asking before a file's rows would be read the wrong way: all on one side, or by a word with no
// meaning, and the cursor each answer moves.

import type { Page } from 'playwright-core'
import { describe, expect, test } from 'vitest'
import { copy } from '../copy'
import {
  addAccount,
  aHome,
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
  eachReady,
  IN,
  keepNone,
  mapTo,
  noMoney,
  onImport,
  openGroups,
  owedSwitch,
  pickColumn,
  region,
  threeAccounts,
  toRows,
  toSetup,
  yes,
} from './statement'

const BELOW = 'Date,Amount,Description\n2026-07-14,-12.50,Coffee\n2026-07-15,-3.00,Tea'
const TYPED = 'Date,Amount,Description,Type\n2026-07-14,12.50,Coffee,OUT\n2026-07-15,40.00,Gift,IN'
const SWAP = `${TYPED}\n2026-07-16,5.00,Swap,NEUTRAL`
const WORDS = [
  'Date,Amount,Description,Type',
  '2026-07-14,12.50,Coffee,OUT',
  '2026-07-15,40.00,Gift,IN',
  '2026-07-16,5.00,Swap,NEUTRAL',
  '2026-07-17,6.00,Hold,HOLD',
].join('\n')
const DOUBLE = [
  'Date,Amount,Description,Type',
  '2026-07-14,12.50,Coffee,OUT',
  '2026-07-15,40.00,Gift,IN',
  '2026-07-16,5.00,Hold,HOLD',
  '2026-07-17,6.00,Keep,HELD',
  '2026-07-18,7.00,Swap,NEUTRAL',
].join('\n')
const WISE = [
  'Finished on,Source fee amount,Source fee currency,Source amount (after fees),Source currency,Target name,Target currency,Direction',
  '2026-07-14,1.20,CAD,40.00,CAD,Bakery,EUR,OUT',
  '2026-07-15,0.80,CAD,25.00,CAD,Ramen,CZK,OUT',
].join('\n')
const groupLine = (page: Page, name: string) => region(page).locator('summary', { hasText: name })

/** Drops in.csv, maps it into wise:czk, and waits for the money question. */
async function inMapped(page: Page): Promise<void> {
  await dropFile(page, 'in.csv', IN)
  await mapTo(page, 'wise:czk')
  await expect.poll(() => page.getByText(copy.imports.waits.side(false, 2)).count()).toBe(1)
}

/** Says the rows are all on one side, and waits for the Import button. */
async function withYes(page: Page): Promise<void> {
  await yes(page).click()
  await expect.poll(() => confirm(page).count()).toBe(1)
}

describe('Import, asking before rows are read the wrong way', () => {
  test('asks the yes under a file that would be all money in and keeps Money in and out open', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await inMapped(page)
    await expect.poll(() => yes(page).count()).toBe(1)
    await expect.poll(() => confirm(page).count()).toBe(0)
    await toSetup(page)
    await expect
      .poll(() => page.getByRole('combobox', { name: copy.imports.columns.direction }).isVisible())
      .toBe(true)
    await groupLine(page, copy.imports.groups.direction).click()
    await twoFrames(page)
    await expect
      .poll(() =>
        region(page)
          .locator('details[open] > summary', { hasText: copy.imports.groups.direction })
          .count(),
      )
      .toBe(1)
  })

  test('imports a file after I say the money-in question is right and shows it in the Ledger', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await inMapped(page)
    await yes(page).click()
    await expect.poll(() => confirm(page).count()).toBe(1)
    await expect.poll(() => focusedText(page)).toBe(copy.imports.confirm('wise:czk'))
    await confirm(page).click()
    const words = copy.imports.written('in.csv', 'wise:czk', {
      written: 2,
      skipped: 0,
      other: 0,
    })
    await expect
      .poll(() => region(page).getByRole('button', { name: words, exact: true }).count())
      .toBe(1)
    await goTo(page, 'Ledger')
    await expect
      .poll(() => rows(page))
      .toEqual([
        `${shownDay('2026-07-15')} | Gift | +40.00 CZK`,
        `${shownDay('2026-07-14')} | Coffee | +12.50 CZK`,
      ])
  })

  test('asks the money-out question when the switch changes the side, leaving the cursor on the switch', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await inMapped(page)
    await withYes(page)
    await toSetup(page)
    await owedSwitch(page).click()
    await expect.poll(() => focusedId(page)).toBe('import-liability')
    await toRows(page)
    await expect.poll(() => page.getByText(copy.imports.waits.side(true, 2)).count()).toBe(1)
    await expect.poll(() => confirm(page).count()).toBe(0)
    await toSetup(page)
    await owedSwitch(page).click()
    await toRows(page)
    await expect.poll(() => confirm(page).count()).toBe(1)
    await expect.poll(() => page.getByText(copy.imports.waits.side(true, 2)).count()).toBe(0)
    await expect.poll(() => page.getByText(copy.imports.waits.side(false, 2)).count()).toBe(0)
  })

  test('keeps the switch off for a bank and on for a card, asking again when the side changes', async () => {
    const { page } = await launch(aHome())
    await addAccount(page, 'visa', 'card', 'CZK')
    await onImport(page)
    await dropFile(
      page,
      'card.csv',
      'Date,Amount,Description\n2026-07-14,12.50,Coffee\n2026-07-15,3.00,Tea',
    )
    await mapTo(page, 'wise:czk')
    await toSetup(page)
    await expect.poll(() => owedSwitch(page).isChecked()).toBe(false)
    await toRows(page)
    await expect.poll(() => page.getByText(copy.imports.waits.side(false, 2)).count()).toBe(1)
    await withYes(page)
    await pickColumn(page, copy.imports.account.label, 'visa')
    await expect.poll(() => page.getByText(copy.imports.waits.side(true, 2)).count()).toBe(1)
    await expect.poll(() => confirm(page, ['visa']).count()).toBe(0)
    await toSetup(page)
    await expect.poll(() => owedSwitch(page).isChecked()).toBe(true)
    await toRows(page)
    await yes(page).click()
    await expect.poll(() => confirm(page, ['visa']).count()).toBe(1)
    await confirm(page, ['visa']).click()
    const words = copy.imports.written('card.csv', 'visa', {
      written: 2,
      skipped: 0,
      other: 0,
    })
    await expect
      .poll(() => region(page).getByRole('button', { name: words, exact: true }).count())
      .toBe(1)
    await goTo(page, 'Ledger')
    await expect
      .poll(() => rows(page))
      .toEqual([
        `${shownDay('2026-07-15')} | Tea | 3.00 CZK`,
        `${shownDay('2026-07-14')} | Coffee | 12.50 CZK`,
      ])
  })

  test('asks the money-in question for a card file written below zero, and stops asking with the switch off', async () => {
    const { page } = await launch(aHome())
    await addAccount(page, 'visa', 'card', 'CZK')
    await goTo(page, 'Import')
    await dropFile(page, 'owed.csv', BELOW)
    await mapTo(page, 'visa')
    await expect.poll(() => page.getByText(copy.imports.waits.side(false, 2)).count()).toBe(1)
    await expect.poll(() => confirm(page, ['visa']).count()).toBe(0)
    await toSetup(page)
    await expect.poll(() => owedSwitch(page).isChecked()).toBe(true)
    await owedSwitch(page).click()
    await toRows(page)
    await expect.poll(() => page.getByText(copy.imports.waits.side(false, 2)).count()).toBe(0)
    await expect.poll(() => confirm(page, ['visa']).count()).toBe(1)
  })

  test('asks the money question again when the same file is dropped again without importing', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await inMapped(page)
    await yes(page).click()
    await expect.poll(() => confirm(page).count()).toBe(1)
    await dropFile(page, 'in.csv', IN)
    await mapTo(page, 'wise:czk')
    await expect.poll(() => page.getByText(copy.imports.waits.side(false, 2)).count()).toBe(1)
    await expect.poll(() => yes(page).count()).toBe(1)
  })

  test('asks nothing and shows nothing new when every row of the file was imported before', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await inMapped(page)
    await yes(page).click()
    await expect.poll(() => confirm(page).count()).toBe(1)
    await confirm(page).click()
    const words = copy.imports.written('in.csv', 'wise:czk', {
      written: 2,
      skipped: 0,
      other: 0,
    })
    await expect
      .poll(() => region(page).getByRole('button', { name: words, exact: true }).count())
      .toBe(1)
    await dropFile(page, 'in.csv', IN)
    await mapTo(page, 'wise:czk')
    await expect
      .poll(() => page.getByText(copy.imports.preview.nothingNew('in.csv', 2)).count())
      .toBe(1)
    await expect.poll(() => yes(page).count()).toBe(0)
    await expect.poll(() => confirm(page).count()).toBe(0)
    await expect
      .poll(() =>
        region(page)
          .locator('details[open] > summary', { hasText: copy.imports.groups.direction })
          .count(),
      )
      .toBe(0)
  })

  test('asks about a word with no meaning, and imports the answered rows after It moved no money', async () => {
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
    await expect.poll(() => noMoney(page, 'NEUTRAL', 1).count()).toBe(1)
    await expect.poll(() => confirm(page).count()).toBe(0)
    await toSetup(page)
    await expect
      .poll(() => page.getByRole('combobox', { name: copy.imports.direction.move }).isVisible())
      .toBe(true)
    await toRows(page)
    await noMoney(page, 'NEUTRAL', 1).click()
    await expect.poll(() => confirm(page).count()).toBe(1)
    await expect.poll(() => focusedText(page)).toBe(copy.imports.confirm('wise:czk'))
    await confirm(page).click()
    const words = copy.imports.written('typed.csv', 'wise:czk', {
      written: 2,
      skipped: 0,
      other: 0,
      neither: 1,
    })
    await expect
      .poll(() => region(page).getByRole('button', { name: words, exact: true }).count())
      .toBe(1)
  })

  test('brings the next word after an answer and puts the cursor on its words', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await dropFile(page, 'words.csv', WORDS)
    await mapTo(page, 'wise:czk')
    await pickColumn(page, copy.imports.columns.direction, 'Type')
    await pickColumn(page, copy.imports.direction.out, 'OUT')
    await pickColumn(page, copy.imports.direction.in, 'IN')
    await expect
      .poll(() => page.getByText(copy.imports.waits.word('NEUTRAL', 1, 1)).count())
      .toBe(1)
    await noMoney(page, 'NEUTRAL', 1).focus()
    await page.keyboard.press('Enter')
    await expect.poll(() => page.getByText(copy.imports.waits.word('HOLD', 1, 0)).count()).toBe(1)
    await expect.poll(() => focusedText(page)).toBe(copy.imports.waits.word('HOLD', 1, 0))
    await page.keyboard.press('Enter')
    await expect.poll(() => page.getByText(copy.imports.waits.word('HOLD', 1, 0)).count()).toBe(1)
    await expect.poll(() => confirm(page).count()).toBe(0)
    await page.keyboard.press('Tab')
    await expect.poll(() => focusedText(page)).toBe(copy.imports.waits.noMoney('HOLD', 1))
  })

  test('answers nothing on the second click of a double click', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await dropFile(page, 'clicks.csv', DOUBLE)
    await mapTo(page, 'wise:czk')
    await pickColumn(page, copy.imports.columns.direction, 'Type')
    await pickColumn(page, copy.imports.direction.out, 'OUT')
    await pickColumn(page, copy.imports.direction.in, 'IN')
    await expect.poll(() => page.getByText(copy.imports.waits.word('HOLD', 1, 2)).count()).toBe(1)
    await noMoney(page, 'HOLD', 1).dblclick()
    await expect.poll(() => page.getByText(copy.imports.waits.word('HELD', 1, 1)).count()).toBe(1)
    await expect.poll(() => noMoney(page, 'HELD', 1).count()).toBe(1)
    await expect
      .poll(() => page.getByText(copy.imports.waits.word('NEUTRAL', 1, 0)).count())
      .toBe(0)
  })

  test('asks about a Fee in column of several currencies with Currency at None', async () => {
    const { page } = await launch(aHome())
    await threeAccounts(page)
    await eachReady(page)
    await pickColumn(page, copy.imports.columns.feeIn, 'Currency')
    const stop = copy.imports.mixed.feeIn('Currency', ['CAD', 'CZK', 'EUR'])
    await expect.poll(() => page.getByText(stop).count()).toBe(1)
    await expect.poll(() => yes(page).count()).toBe(1)
    await expect.poll(() => keepNone(page).count()).toBe(0)
    await expect.poll(() => confirm(page).count()).toBe(0)
  })

  test('asks about Fee in over Target currency and takes the right pick through Keep None', async () => {
    const { page } = await launch(aHome())
    await threeAccounts(page)
    await dropFile(page, 'wise.csv', WISE)
    await mapTo(page, 'wise:cad', {
      date: 'Finished on',
      amount: 'Source amount (after fees)',
      description: 'Target name',
    })
    await pickColumn(page, copy.imports.columns.direction, 'Direction')
    await pickColumn(page, copy.imports.direction.out, 'OUT')
    await pickColumn(page, copy.imports.columns.fee, 'Source fee amount')
    await pickColumn(page, copy.imports.fee.label, copy.imports.fee.top)
    await pickColumn(page, copy.imports.columns.feeIn, 'Target currency')
    const feeStop = copy.imports.mixed.feeIn('Target currency', ['EUR', 'CZK'])
    await expect.poll(() => page.getByText(feeStop).count()).toBe(1)
    await expect.poll(() => yes(page).count()).toBe(1)
    await expect.poll(() => keepNone(page).count()).toBe(0)
    await expect.poll(() => confirm(page, ['wise:cad']).count()).toBe(0)
    await pickColumn(page, copy.imports.columns.feeIn, 'Source fee currency')
    const stop = copy.imports.mixed.stop('Target currency', ['EUR', 'CZK'], 'CAD')
    await expect.poll(() => page.getByText(stop).count()).toBe(1)
    await keepNone(page).click()
    await expect.poll(() => confirm(page, ['wise:cad']).count()).toBe(1)
    await confirm(page, ['wise:cad']).click()
    const words = copy.imports.written('wise.csv', 'wise:cad', {
      written: 2,
      skipped: 0,
      other: 0,
      fees: 2,
    })
    await expect
      .poll(() => region(page).getByRole('button', { name: words, exact: true }).count())
      .toBe(1)
  })

  test('asks the money-in question after Keep None and writes the rows after both answers', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await dropFile(
      page,
      'ask.csv',
      'Date,Amount,Description,Currency\n2026-07-14,10.00,Coffee,CZK\n2026-07-15,20.00,Tea,EUR',
    )
    await mapTo(page, 'wise:czk')
    const stop = copy.imports.mixed.stop('Currency', ['CZK', 'EUR'], 'CZK')
    await expect.poll(() => page.getByText(stop).count()).toBe(1)
    await expect.poll(() => page.getByText(copy.imports.waits.side(false, 2)).count()).toBe(0)
    await keepNone(page).click()
    await expect.poll(() => page.getByText(copy.imports.waits.side(false, 2)).count()).toBe(1)
    await expect.poll(() => focusedText(page)).toBe(copy.imports.waits.side(false, 2))
    await page.keyboard.press('Tab')
    await expect.poll(() => focusedText(page)).toBe(copy.imports.yes)
    await page.keyboard.press('Enter')
    await expect.poll(() => focusedText(page)).toBe(copy.imports.confirm('wise:czk'))
    await page.keyboard.press('Enter')
    const words = copy.imports.written('ask.csv', 'wise:czk', {
      written: 2,
      skipped: 0,
      other: 0,
    })
    await expect
      .poll(() => region(page).getByRole('button', { name: words, exact: true }).count())
      .toBe(1)
  })

  test('moves the cursor from Keep None to the Fee in question', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await dropFile(
      page,
      'fees.csv',
      'Date,Amount,Description,Charge,Charge in,Paid in\n2026-07-14,-250.00,Bakery,5.00,CZK,CZK\n2026-07-15,-230.00,Ramen,1.00,EUR,USD',
    )
    await mapTo(page, 'wise:czk')
    await openGroups(page)
    await pickColumn(page, copy.imports.columns.fee, 'Charge')
    await pickColumn(page, copy.imports.fee.label, copy.imports.fee.top)
    await pickColumn(page, copy.imports.columns.feeIn, 'Charge in')
    const stop = copy.imports.mixed.stop('Paid in', ['CZK', 'USD'], 'CZK')
    await expect.poll(() => page.getByText(stop).count()).toBe(1)
    await keepNone(page).focus()
    await page.keyboard.press('Enter')
    const feeStop = copy.imports.mixed.feeIn('Charge in', ['CZK', 'EUR'])
    await expect.poll(() => page.getByText(feeStop).count()).toBe(1)
    await expect.poll(() => focusedText(page)).toBe(feeStop)
    await page.keyboard.press('Enter')
    await expect.poll(() => page.getByText(feeStop).count()).toBe(1)
    await expect.poll(() => yes(page).count()).toBe(1)
    await expect.poll(() => confirm(page).count()).toBe(0)
    await page.keyboard.press('Tab')
    await expect.poll(() => focusedText(page)).toBe(copy.imports.yes)
  })

  test('writes once when the last yes is double-clicked where the Import button lands', async () => {
    const { page } = await launch(aHome())
    await page.setViewportSize({ width: 420, height: 700 })
    await onImport(page)
    await dropFile(page, 'in.csv', IN)
    await mapTo(page, 'wise:czk')
    await expect.poll(() => yes(page).count()).toBe(1)
    await yes(page).dblclick()
    const importButton = page.getByRole('button', {
      name: copy.imports.confirm('wise:czk'),
      exact: true,
      disabled: false,
    })
    await expect.poll(() => importButton.count()).toBe(1)
    await importButton.click()
    const words = copy.imports.written('in.csv', 'wise:czk', {
      written: 2,
      skipped: 0,
      other: 0,
    })
    await expect
      .poll(() => region(page).getByRole('button', { name: words, exact: true }).count())
      .toBe(1)
  })
})

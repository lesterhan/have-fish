// Asking before a file's rows would be read the wrong way: all on one side, or by a word with no
// meaning, and the cursor each answer moves.

import type { Locator, Page } from 'playwright-core'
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
  EACH,
  eachReady,
  keepNone,
  mapTo,
  noMoney,
  onImport,
  openGroups,
  owedSwitch,
  pickColumn,
  region,
  sideYes,
  threeAccounts,
} from './statement'

const IN = 'Date,Amount,Description\n2026-07-14,12.50,Coffee\n2026-07-15,40.00,Gift'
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
const WORD_ACCOUNTS = `${EACH}\n2026-07-19,30.00,USD,Souvenirs,NEUTRAL,,,`

const groupLine = (page: Page, name: string) => region(page).locator('summary', { hasText: name })

/** Drops in.csv, maps it into wise:czk, and waits for the money question. */
async function inMapped(page: Page): Promise<void> {
  await dropFile(page, 'in.csv', IN)
  await mapTo(page, 'wise:czk')
  await expect.poll(() => page.getByText(copy.imports.waits.side(false, 2)).count()).toBe(1)
}

/** Says the rows are all on one side, and waits for the Import button. */
async function withYes(page: Page): Promise<void> {
  await sideYes(page).click()
  await expect.poll(() => confirm(page).count()).toBe(1)
}

/** Checks a reason and its button stay inside a 1280 by 800 window. */
async function insideWindow(target: Locator): Promise<void> {
  await expect.poll(() => target.count()).toBe(1)
  await expect.poll(() => target.isVisible()).toBe(true)
  const box = await target.boundingBox()
  if (box === null) throw new Error('expected a box in the window')
  expect(box.y).toBeGreaterThanOrEqual(0)
  expect(box.y + box.height).toBeLessThanOrEqual(800)
}

describe('Import, asking before rows are read the wrong way', () => {
  test('asks the yes under a file that would be all money in and keeps Money in and out open', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await inMapped(page)
    await expect.poll(() => sideYes(page).count()).toBe(1)
    await expect
      .poll(() => page.getByRole('combobox', { name: copy.imports.columns.direction }).isVisible())
      .toBe(true)
    await expect.poll(() => confirm(page).count()).toBe(0)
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
    await sideYes(page).click()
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
    await owedSwitch(page).click()
    await expect.poll(() => page.getByText(copy.imports.waits.side(true, 2)).count()).toBe(1)
    await expect.poll(() => confirm(page).count()).toBe(0)
    await expect.poll(() => focusedId(page)).toBe('import-liability')
    await owedSwitch(page).click()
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
    await expect.poll(() => owedSwitch(page).isChecked()).toBe(false)
    await expect.poll(() => page.getByText(copy.imports.waits.side(false, 2)).count()).toBe(1)
    await withYes(page)
    await page
      .getByRole('combobox', { name: copy.imports.account.label })
      .selectOption({ label: 'visa' })
    await expect.poll(() => owedSwitch(page).isChecked()).toBe(true)
    await expect.poll(() => page.getByText(copy.imports.waits.side(true, 2)).count()).toBe(1)
    await expect.poll(() => confirm(page, ['visa']).count()).toBe(0)
    await sideYes(page).click()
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
    await expect.poll(() => owedSwitch(page).isChecked()).toBe(true)
    await expect.poll(() => page.getByText(copy.imports.waits.side(false, 2)).count()).toBe(1)
    await expect.poll(() => confirm(page, ['visa']).count()).toBe(0)
    await owedSwitch(page).click()
    await expect.poll(() => page.getByText(copy.imports.waits.side(false, 2)).count()).toBe(0)
    await expect.poll(() => confirm(page, ['visa']).count()).toBe(1)
  })

  test('asks the money question again when the same file is dropped again without importing', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await inMapped(page)
    await sideYes(page).click()
    await expect.poll(() => confirm(page).count()).toBe(1)
    await dropFile(page, 'in.csv', IN)
    await mapTo(page, 'wise:czk')
    await expect.poll(() => page.getByText(copy.imports.waits.side(false, 2)).count()).toBe(1)
    await expect.poll(() => sideYes(page).count()).toBe(1)
  })

  test('asks nothing and shows nothing new when every row of the file was imported before', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await inMapped(page)
    await sideYes(page).click()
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
    await expect.poll(() => sideYes(page).count()).toBe(0)
    await expect.poll(() => confirm(page).count()).toBe(0)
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
    await expect.poll(() => noMoney(page, 1).count()).toBe(1)
    await expect
      .poll(() => page.getByRole('combobox', { name: copy.imports.direction.move }).isVisible())
      .toBe(true)
    await expect.poll(() => confirm(page).count()).toBe(0)
    await noMoney(page, 1).click()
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

  test('brings the next word after an answer and puts the cursor on its button', async () => {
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
    await noMoney(page, 1).click()
    await expect.poll(() => page.getByText(copy.imports.waits.word('HOLD', 1, 0)).count()).toBe(1)
    await expect.poll(() => focusedText(page)).toBe(copy.imports.waits.noMoney(1))
  })

  test('puts the cursor on the first waiting currency after the yes', async () => {
    const { page } = await launch(aHome())
    await threeAccounts(page)
    await dropFile(page, 'each.csv', EACH)
    await mapTo(page, 'wise:czk', { currency: 'Currency' })
    await expect.poll(() => page.getByText(copy.imports.waits.side(false, 6)).count()).toBe(1)
    await sideYes(page).click()
    await expect.poll(() => focusedId(page)).toBe('import-to-cad')
    await expect
      .poll(() => page.getByText(copy.imports.waits.accounts(['CAD', 'EUR'])).count())
      .toBe(1)
  })

  test('stops on a Fee in column of several currencies with Currency at None', async () => {
    const { page } = await launch(aHome())
    await threeAccounts(page)
    await eachReady(page)
    await pickColumn(page, copy.imports.columns.feeIn, 'Currency')
    const stop = copy.imports.mixed.stop('Currency', ['CAD', 'CZK', 'EUR'], 'CZK')
    await expect.poll(() => page.getByText(stop).count()).toBe(1)
    await expect.poll(() => keepNone(page).count()).toBe(1)
    await expect.poll(() => confirm(page).count()).toBe(0)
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
    await expect.poll(() => focusedText(page)).toBe(copy.imports.waits.sideYes)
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

  test('tabs from the Which rows count line to the rows’ scroll box and then to sideYes', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await inMapped(page)
    await groupLine(page, copy.imports.groups.status).focus()
    await page.keyboard.press('Tab')
    await expect.poll(() => focusedText(page)).toContain('Coffee')
    await page.keyboard.press('Tab')
    await expect.poll(() => focusedText(page)).toBe(copy.imports.waits.sideYes)
  })

  test('keeps the word question, its button and the accounts line inside 1280 by 800 with every group open', async () => {
    const { page } = await launch(aHome())
    await page.setViewportSize({ width: 1280, height: 800 })
    await threeAccounts(page)
    await eachReady(page, 'wise:czk', WORD_ACCOUNTS)
    await pickColumn(page, copy.imports.direction.in, 'IN')
    await openGroups(page)
    await insideWindow(page.getByText(copy.imports.waits.word('NEUTRAL', 1, 0)))
    await insideWindow(noMoney(page, 1))
    await insideWindow(page.getByText(copy.imports.waits.accounts(['CAD', 'EUR'])))
  })

  test('keeps the money question, its button and the accounts line inside 1280 by 800 with every group open', async () => {
    const { page } = await launch(aHome())
    await page.setViewportSize({ width: 1280, height: 800 })
    await threeAccounts(page)
    await dropFile(page, 'each.csv', EACH)
    await mapTo(page, 'wise:czk', { currency: 'Currency' })
    await openGroups(page)
    await insideWindow(page.getByText(copy.imports.waits.side(false, 6)))
    await insideWindow(sideYes(page))
    await insideWindow(page.getByText(copy.imports.waits.accounts(['CAD', 'EUR'])))
  })
})

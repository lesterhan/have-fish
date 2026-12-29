// Importing a file that says in or out in a column of its own: its words picked, its rows read.

import type { Page } from 'playwright-core'
import { describe, expect, test } from 'vitest'
import { copy } from '../copy'
import { addAccount, aHome, cellsOf, focusedId, launch, rows, shownDay } from './app'
import {
  confirm,
  dropFile,
  forward,
  mapTo,
  noMoney,
  onImport,
  owedSwitch,
  pickColumn,
  region,
  table,
  toRows,
  toSetup,
} from './statement'

const TYPED = 'Date,Amount,Description,Type\n2026-07-14,12.50,Coffee,OUT\n2026-07-15,40.00,Gift,IN'
const SWAP = `${TYPED}\n2026-07-16,5.00,Swap,NEUTRAL`

async function pickDirection(
  page: Page,
  column: string,
  out: string,
  into?: string,
): Promise<void> {
  await pickColumn(page, copy.imports.columns.direction, column)
  await pickColumn(page, copy.imports.direction.out, out)
  if (into !== undefined) await pickColumn(page, copy.imports.direction.in, into)
}

/** Drop typed.csv with SWAP, map it into wise:czk and pick In or out = Type, OUT. */
async function directionReady(page: Page): Promise<void> {
  await onImport(page)
  await dropFile(page, 'typed.csv', SWAP)
  await mapTo(page, 'wise:czk')
  await pickDirection(page, 'Type', 'OUT')
}

/** Drop typed.csv with SWAP, map it in, pick both words, and wait for its three rows. */
async function leftOutReady(page: Page): Promise<void> {
  await directionReady(page)
  await pickColumn(page, copy.imports.direction.in, 'IN')
  await expect.poll(() => table(page).locator('tbody tr').count()).toBe(3)
}

describe('Import, a file that says in or out in its own column', () => {
  test('shows an OUT row under Out and an IN row under In', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await dropFile(page, 'typed.csv', TYPED)
    await mapTo(page, 'wise:czk')
    await pickDirection(page, 'Type', 'OUT')
    await expect.poll(() => table(page).locator('tbody tr').count()).toBe(2)
    const [coffee, gift] = await cellsOf(table(page).locator('tbody tr'))
    if (coffee === undefined || gift === undefined) throw new Error('expected two rows')

    expect(coffee[0]).toBe(shownDay('2026-07-14'))
    expect(coffee[1]).toBe('Coffee')
    expect(coffee[2]).toBe('12.50 CZK')
    expect(coffee[3]).toBe('')
    expect(gift[0]).toBe(shownDay('2026-07-15'))
    expect(gift[1]).toBe('Gift')
    expect(gift[2]).toBe('')
    expect(gift[3]).toBe('+40.00 CZK')
  })

  test('says the other word is money in when there are two', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await dropFile(page, 'typed.csv', TYPED)
    await mapTo(page, 'wise:czk')
    await pickDirection(page, 'Type', 'OUT')
    await toSetup(
      page,
      page.getByRole('combobox', { name: copy.imports.columns.direction, exact: true }),
    )

    await expect
      .poll(() => page.getByRole('combobox', { name: copy.imports.direction.in }).count())
      .toBe(0)
    await expect.poll(() => page.getByText(copy.imports.direction.rest('IN')).count()).toBe(1)
  })

  test('picks the direction selects by Tab and a letter', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await dropFile(page, 'typed.csv', TYPED)
    await mapTo(page, 'wise:czk')
    await toSetup(page, owedSwitch(page))

    await owedSwitch(page).focus()
    await page.keyboard.press('Tab')
    await expect.poll(() => focusedId(page)).toBe('import-direction')
    await page.keyboard.press('t')
    await expect
      .poll(() =>
        page
          .getByRole('combobox', { name: copy.imports.columns.direction })
          .evaluate(
            (element) =>
              (element as HTMLSelectElement).selectedOptions[0]?.textContent?.trim() ?? '',
          ),
      )
      .toBe('Type')
    await expect
      .poll(() => page.getByRole('combobox', { name: copy.imports.direction.out }).count())
      .toBe(1)
    await page.keyboard.press('Tab')
    await expect.poll(() => focusedId(page)).toBe('import-out')
    await page.keyboard.press('o')

    await toRows(page)
    await expect
      .poll(
        async () =>
          (await cellsOf(table(page).locator('tbody tr').filter({ hasText: 'Coffee' })))[0]?.[2],
      )
      .toBe('12.50 CZK')
  })

  test('hides the switch on a card while In or out is mapped and reads the word', async () => {
    const { page } = await launch(aHome())
    await addAccount(page, 'visa', 'card', 'CZK')
    await onImport(page)
    await dropFile(page, 'typed.csv', TYPED)
    await mapTo(page, 'visa')
    await toSetup(page, owedSwitch(page))
    await expect.poll(() => owedSwitch(page).isChecked()).toBe(true)

    await pickDirection(page, 'Type', 'OUT')
    await toSetup(
      page,
      page.getByRole('combobox', { name: copy.imports.columns.direction, exact: true }),
    )

    await expect.poll(() => owedSwitch(page).count()).toBe(0)
    await toRows(page)
    await expect
      .poll(async () =>
        (await cellsOf(table(page).locator('tbody tr'))).map((cells) => [cells[2], cells[3]]),
      )
      .toEqual([
        ['12.50 CZK', ''],
        ['', '+40.00 CZK'],
      ])
  })

  test('puts the switch back checked when In or out returns to None', async () => {
    const { page } = await launch(aHome())
    await addAccount(page, 'visa', 'card', 'CZK')
    await onImport(page)
    await dropFile(page, 'typed.csv', TYPED)
    await mapTo(page, 'visa')
    await pickDirection(page, 'Type', 'OUT')
    await toSetup(
      page,
      page.getByRole('combobox', { name: copy.imports.columns.direction, exact: true }),
    )
    await pickColumn(page, copy.imports.columns.direction, copy.imports.columns.noDirection)
    await toSetup(page, owedSwitch(page))

    await expect.poll(() => owedSwitch(page).isChecked()).toBe(true)
    await toRows(page)
    await expect
      .poll(async () =>
        (await cellsOf(table(page).locator('tbody tr'))).map((cells) => [cells[2], cells[3]]),
      )
      .toEqual([
        ['12.50 CZK', ''],
        ['40.00 CZK', ''],
      ])
  })

  test('waits for both words before showing rows', async () => {
    const { page } = await launch(aHome())
    await directionReady(page)

    await expect
      .poll(() => page.getByRole('combobox', { name: copy.imports.direction.in }).count())
      .toBe(1)
    await expect
      .poll(() => page.getByText(copy.imports.setup.missing([copy.imports.direction.in])).count())
      .toBe(1)
    await forward(page).click()
    await expect.poll(() => table(page).locator('tbody tr').count()).toBe(0)
    await expect.poll(() => confirm(page).count()).toBe(0)
  })

  test('shows a row whose word isn’t said yet as holding the import', async () => {
    const { page } = await launch(aHome())
    await leftOutReady(page)
    const [, , swap] = await cellsOf(table(page).locator('tbody tr'))
    if (swap === undefined) throw new Error('expected the swap row')

    expect(swap[1]).toContain(copy.imports.preview.wordWaits('NEUTRAL'))
    expect(swap[2]).toBe('')
    expect(swap[3]).toBe('')
    await expect
      .poll(() => page.getByText(copy.imports.preview.summary('typed.csv', 3)).count())
      .toBe(1)
  })

  test('leaves out a row and counts it once its word moved no money', async () => {
    const { page } = await launch(aHome())
    await leftOutReady(page)
    await noMoney(page, 'NEUTRAL', 1).click()
    const [, , swap] = await cellsOf(table(page).locator('tbody tr'))
    if (swap === undefined) throw new Error('expected the swap row')

    expect(swap[1]).toContain(copy.imports.preview.neither('NEUTRAL'))
    await expect
      .poll(() =>
        page
          .getByText(
            copy.imports.preview.withNeither(copy.imports.preview.summary('typed.csv', 2), 1),
          )
          .count(),
      )
      .toBe(1)
  })

  test('gives a row whose word isn’t said yet the same description colour as a written row', async () => {
    const { page } = await launch(aHome())
    await leftOutReady(page)
    const swapDescription = table(page)
      .locator('tbody tr')
      .filter({ hasText: 'Swap' })
      .getByText('Swap', { exact: true })
    const giftDescription = table(page)
      .locator('tbody tr')
      .filter({ hasText: 'Gift' })
      .getByText('Gift', { exact: true })

    await expect
      .poll(async () => {
        const [swap, gift] = await Promise.all([
          swapDescription.evaluate((element) => getComputedStyle(element).color),
          giftDescription.evaluate((element) => getComputedStyle(element).color),
        ])
        return swap === gift
      })
      .toBe(true)
  })

  test('writes the matched rows and leaves the third word out', async () => {
    const { page, press } = await launch(aHome())
    await leftOutReady(page)
    const words = copy.imports.written('typed.csv', 'wise:czk', {
      written: 2,
      skipped: 0,
      other: 0,
      neither: 1,
    })

    await noMoney(page, 'NEUTRAL', 1).click()
    await confirm(page).click()

    await expect
      .poll(() => region(page).getByRole('button', { name: words, exact: true }).count())
      .toBe(1)
    press('ctrl+1')
    await expect
      .poll(() => rows(page))
      .toEqual([
        `${shownDay('2026-07-15')} | Gift | +40.00 CZK`,
        `${shownDay('2026-07-14')} | Coffee | 12.50 CZK`,
      ])
  })

  test('shows a nothing-new preview with left-out rows and closes it on Esc', async () => {
    const { page } = await launch(aHome())
    await leftOutReady(page)
    const words = copy.imports.written('typed.csv', 'wise:czk', {
      written: 2,
      skipped: 0,
      other: 0,
      neither: 1,
    })
    await noMoney(page, 'NEUTRAL', 1).click()
    await confirm(page).click()
    await expect
      .poll(() => region(page).getByRole('button', { name: words, exact: true }).count())
      .toBe(1)

    await dropFile(page, 'typed.csv', SWAP)
    await mapTo(page, 'wise:czk')
    await pickDirection(page, 'Type', 'OUT', 'IN')

    await expect
      .poll(() =>
        page
          .getByText(
            copy.imports.preview.withNeither(copy.imports.preview.nothingNew('typed.csv', 2), 1),
          )
          .count(),
      )
      .toBe(1)
    await expect.poll(() => confirm(page).count()).toBe(0)
    await page.keyboard.press('Escape')
    await expect.poll(() => table(page).count()).toBe(0)
    await expect
      .poll(() =>
        page.getByRole('listbox', { name: copy.imports.list.label }).getByRole('option').count(),
      )
      .toBe(1)
  })
})

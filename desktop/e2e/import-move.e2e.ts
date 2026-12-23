// Importing a move between two accounts of mine: its word, the other account, then written.

import type { Page } from 'playwright-core'
import { describe, expect, test } from 'vitest'
import { copy } from '../copy'
import { accountLines, addAccount, aHome, focusedId, goTo, launch, rows, shownDay } from './app'
import { paintOf } from './rates'
import {
  cellsAt,
  confirm,
  dropFile,
  mapTo,
  onImport,
  pickColumn,
  region,
  rowAt,
  selectedOption,
  table,
} from './statement'

const MOVE = [
  'Date,Amount,Description,Direction,Got,Got in,Charge',
  '2026-07-14,250.00,Bakery,OUT,,,',
  '2026-07-15,400.00,To my dollars,NEUTRAL,24.00,CAD,5.00',
  '2026-07-16,1000.00,Salary,IN,,,',
  '2026-07-17,100.00,To my euros,NEUTRAL,4.00,EUR,',
].join('\n')

async function twoAccounts(page: Page): Promise<void> {
  await addAccount(page, 'wise:cad', 'bank', 'CAD')
  await onImport(page)
}

async function movePicks(page: Page, text = MOVE, move = true): Promise<void> {
  await dropFile(page, 'move.csv', text)
  await mapTo(page, 'wise:czk')
  await pickColumn(page, copy.imports.columns.direction, 'Direction')
  await pickColumn(page, copy.imports.direction.out, 'OUT')
  await pickColumn(page, copy.imports.direction.in, 'IN')
  await pickColumn(page, copy.imports.columns.paid, 'Got')
  await pickColumn(page, copy.imports.columns.paidIn, 'Got in')
  if (move) {
    await pickColumn(page, copy.imports.direction.move, 'NEUTRAL')
    await pickColumn(page, copy.imports.move.label, 'wise:cad')
  }
}

async function moveReady(page: Page, text = MOVE, move = true): Promise<void> {
  await twoAccounts(page)
  await movePicks(page, text, move)
}

async function importMove(page: Page, counts: Parameters<typeof copy.imports.written>[2]) {
  const words = copy.imports.written('move.csv', 'wise:czk', counts)
  await confirm(page).click()
  await expect
    .poll(() => region(page).getByRole('button', { name: words, exact: true }).count())
    .toBe(1)
}

describe('Import, a move out of my account into another of mine', () => {
  test('starts the move word at None with the file’s words in order and asks for no other account', async () => {
    const { page } = await launch(aHome())
    await moveReady(page, MOVE, false)

    await expect
      .poll(() =>
        selectedOption(page, copy.imports.direction.move, copy.imports.direction.noMove).count(),
      )
      .toBe(1)
    await expect
      .poll(async () =>
        page
          .getByRole('combobox', { name: copy.imports.direction.move, exact: true })
          .getByRole('option')
          .allTextContents(),
      )
      .toEqual([copy.imports.direction.noMove, 'NEUTRAL', 'IN'])
    await expect
      .poll(() =>
        page.getByRole('combobox', { name: copy.imports.move.label, exact: true }).count(),
      )
      .toBe(0)
    await expect
      .poll(async () => (await cellsAt(page, 'To my dollars'))[1])
      .toContain(copy.imports.preview.neither('NEUTRAL'))
  })

  test('asks for the other account and shows no rows until it is picked', async () => {
    const { page } = await launch(aHome())
    await moveReady(page, MOVE, false)

    await pickColumn(page, copy.imports.direction.move, 'NEUTRAL')
    await expect
      .poll(() =>
        selectedOption(page, copy.imports.move.label, copy.imports.account.choose).count(),
      )
      .toBe(1)
    await expect
      .poll(async () =>
        page
          .getByRole('combobox', { name: copy.imports.move.label, exact: true })
          .getByRole('option')
          .allTextContents(),
      )
      .toEqual([copy.imports.account.choose, 'wise:cad'])
    await expect.poll(() => table(page).locator('tbody tr').count()).toBe(0)
    await expect.poll(() => confirm(page).count()).toBe(0)

    await pickColumn(page, copy.imports.move.label, 'wise:cad')
    await expect.poll(() => table(page).locator('tbody tr').count()).toBe(4)
  })

  test('shows what left under Out and Arrives as by what reached, muted', async () => {
    const { page } = await launch(aHome())
    await moveReady(page)

    await expect.poll(async () => (await cellsAt(page, 'To my dollars'))[2]).toBe('400.00 CZK')
    await expect
      .poll(async () => (await cellsAt(page, 'To my dollars'))[1])
      .toContain(`${copy.imports.preview.arrives} 24.00 CAD`)
    await expect
      .poll(async () => (await cellsAt(page, 'Bakery'))[1])
      .not.toContain(copy.imports.preview.arrives)
    const arrives = rowAt(page, 'To my dollars').getByText(copy.imports.preview.arrives)
    await expect.poll(() => arrives.count()).toBe(1)
    const muted = await paintOf(page, '--color-muted')
    await expect
      .poll(() => arrives.evaluate((element) => getComputedStyle(element).color))
      .toBe(muted)
  })

  test('leaves out a move to a currency the other account does not hold and says why', async () => {
    const { page } = await launch(aHome())
    await moveReady(page)

    await expect
      .poll(async () => (await cellsAt(page, 'To my euros'))[1])
      .toContain(copy.imports.preview.moveOther('EUR'))
    await expect.poll(async () => (await cellsAt(page, 'To my euros'))[2]).toBe('')
  })

  test('writes the move and its fee, moving both balances', async () => {
    const { page } = await launch(aHome())
    await moveReady(page)
    await pickColumn(page, copy.imports.columns.fee, 'Charge')
    await pickColumn(page, copy.imports.fee.label, copy.imports.fee.top)

    await importMove(page, {
      written: 3,
      skipped: 0,
      other: 0,
      neither: 1,
      moves: 1,
      fees: 1,
    })
    await goTo(page, 'Accounts')
    await expect
      .poll(() => accountLines(page))
      .toEqual(expect.arrayContaining([':czk | 345.00 CZK', ':cad | 24.00 CAD']))
  })

  test('shows the move and its fee in the Ledger', async () => {
    const { page, press } = await launch(aHome())
    await moveReady(page)
    await pickColumn(page, copy.imports.columns.fee, 'Charge')
    await pickColumn(page, copy.imports.fee.label, copy.imports.fee.top)
    await importMove(page, {
      written: 3,
      skipped: 0,
      other: 0,
      neither: 1,
      moves: 1,
      fees: 1,
    })

    press('ctrl+1')
    await expect
      .poll(() => rows(page))
      .toEqual(
        expect.arrayContaining([
          `${shownDay('2026-07-15')} | To my dollars | ⇄ 24.00`,
          `${shownDay('2026-07-15')} | Fee for To my dollars | 5.00 CZK`,
        ]),
      )
  })

  test('brings a move in on a second import and leaves what was written known', async () => {
    const { page } = await launch(aHome())
    await moveReady(page, MOVE, false)
    await importMove(page, { written: 2, skipped: 0, other: 0, neither: 2 })

    await movePicks(page)
    await expect
      .poll(async () => (await cellsAt(page, 'Bakery'))[1])
      .toContain(copy.imports.preview.known)
    await expect
      .poll(async () => (await cellsAt(page, 'To my dollars'))[1])
      .not.toContain(copy.imports.preview.known)
    await importMove(page, { written: 1, skipped: 2, other: 0, neither: 1, moves: 1 })
  })

  test('puts the other account back at Choose when Into becomes it', async () => {
    const { page } = await launch(aHome())
    await moveReady(page)

    await pickColumn(page, copy.imports.account.label, 'wise:cad')
    await expect
      .poll(() =>
        selectedOption(page, copy.imports.move.label, copy.imports.account.choose).count(),
      )
      .toBe(1)
    await expect.poll(() => table(page).locator('tbody tr').count()).toBe(0)
  })

  test('forgets the other account when its adding is undone while the import is open', async () => {
    const { page, press } = await launch(aHome())
    await addAccount(page, 'wise:czk', 'bank', 'CZK')
    await addAccount(page, 'wise:cad', 'bank', 'CAD')
    await goTo(page, 'Import')
    await movePicks(page)

    await goTo(page, 'Accounts')
    press('ctrl+z')
    await expect
      .poll(async () => (await accountLines(page)).some((line) => line.includes(':cad')))
      .toBe(false)
    await goTo(page, 'Import')
    await expect
      .poll(() =>
        selectedOption(page, copy.imports.move.label, copy.imports.account.choose).count(),
      )
      .toBe(1)
    await expect.poll(() => table(page).locator('tbody tr').count()).toBe(0)
    await expect.poll(() => confirm(page).count()).toBe(0)
  })

  test('reaches A move is and The other account by Tab and picks the account by letter', async () => {
    const { page } = await launch(aHome())
    await moveReady(page, MOVE, false)

    await page.getByRole('combobox', { name: copy.imports.direction.in, exact: true }).focus()
    await page.keyboard.press('Tab')
    await expect.poll(() => focusedId(page)).toBe('import-move')
    await page
      .getByRole('combobox', { name: copy.imports.direction.move, exact: true })
      .selectOption({ label: 'NEUTRAL' })
    await page.getByRole('combobox', { name: copy.imports.direction.move, exact: true }).focus()
    await page.keyboard.press('Tab')
    await expect.poll(() => focusedId(page)).toBe('import-move-to')
    await page.keyboard.press('w')
    await expect
      .poll(() => selectedOption(page, copy.imports.move.label, 'wise:cad').count())
      .toBe(1)
    await expect.poll(() => table(page).locator('tbody tr').count()).toBe(4)
  })
})

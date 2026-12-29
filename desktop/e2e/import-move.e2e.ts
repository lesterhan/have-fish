// Importing moves between my accounts: the move word, each currency's account, then written.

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
  noMoney,
  onImport,
  pickColumn,
  region,
  rowAt,
  selectedOption,
  table,
  toRows,
  toSetup,
} from './statement'

const MOVE = [
  'Date,Amount,Description,Direction,Got,Got in,Charge',
  '2026-07-14,250.00,Bakery,OUT,,,',
  '2026-07-15,400.00,To my dollars,NEUTRAL,24.00,CAD,5.00',
  '2026-07-16,1000.00,Salary,IN,,,',
  '2026-07-17,100.00,To my euros,NEUTRAL,4.00,EUR,',
].join('\n')

const ONE_MOVE = MOVE.split('\n')
  .filter((line) => !line.includes('To my euros'))
  .join('\n')

const WITHIN = [
  'Date,Amount,Currency,Description,Direction,Got,Got in',
  '2026-07-14,250.00,CZK,Bakery,OUT,,',
  '2026-07-15,10.00,CAD,To my jar,NEUTRAL,,',
  '2026-07-16,20.00,CAD,Dollars to euros,NEUTRAL,13.00,EUR',
  '2026-07-17,1000.00,CZK,Salary,IN,,',
].join('\n')

const WHOLE = [
  'Date,Amount,Currency,Description,Direction,Got,Got in,Charge',
  '2026-07-01,900.00,CZK,Salary,IN,,,',
  '2026-07-02,200.00,CZK,Crowns to dollars,NEUTRAL,12.00,CAD,2.00',
  '2026-07-02,200.00,CZK,Crowns to dollars,NEUTRAL,12.00,CAD,2.00',
  '2026-07-03,250.00,CZK,Crowns to euros,NEUTRAL,10.00,EUR,2.00',
  '2026-07-04,20.00,CAD,Dollars to euros,NEUTRAL,13.00,EUR,0.50',
  '2026-07-05,6.00,EUR,Euros to crowns,NEUTRAL,150.00,CZK,0.20',
  '2026-07-06,15.00,CAD,Museum,OUT,10.00,EUR,0.40',
  '2026-07-07,4.00,EUR,Tram,OUT,,,',
  '2026-07-08,30.00,CAD,Gift,IN,,,',
].join('\n')

async function twoAccounts(page: Page): Promise<void> {
  await addAccount(page, 'wise:cad', 'bank', 'CAD')
  await onImport(page)
}

async function moveColumns(page: Page): Promise<void> {
  await pickColumn(page, copy.imports.columns.direction, 'Direction')
  await pickColumn(page, copy.imports.direction.out, 'OUT')
  await pickColumn(page, copy.imports.direction.in, 'IN')
  await pickColumn(page, copy.imports.columns.paid, 'Got')
  await pickColumn(page, copy.imports.columns.paidIn, 'Got in')
}

async function movePicks(page: Page, text = MOVE, move = true): Promise<void> {
  await dropFile(page, 'move.csv', text)
  await mapTo(page, 'wise:czk')
  await moveColumns(page)
  if (move) {
    await pickColumn(page, copy.imports.direction.move, 'NEUTRAL')
    await pickColumn(page, copy.imports.to.row('CAD'), 'wise:cad')
  }
}

async function moveReady(page: Page, text = MOVE, move = true): Promise<void> {
  await twoAccounts(page)
  await movePicks(page, text, move)
}

async function wholeReady(page: Page): Promise<void> {
  await dropFile(page, 'whole.csv', WHOLE)
  await mapTo(page, 'wise:czk', { currency: 'Currency' })
  await moveColumns(page)
  await pickColumn(page, copy.imports.direction.move, 'NEUTRAL')
  await pickColumn(page, copy.imports.columns.fee, 'Charge')
  await pickColumn(page, copy.imports.fee.label, copy.imports.fee.top)
  await pickColumn(page, copy.imports.to.row('CAD'), 'wise:cad')
  await pickColumn(page, copy.imports.to.row('EUR'), 'wise:eur')
}

async function wholeAccounts(page: Page): Promise<void> {
  await addAccount(page, 'wise:cad', 'bank', 'CAD')
  await addAccount(page, 'wise:eur', 'bank', 'EUR')
  await onImport(page)
}

async function importMove(
  page: Page,
  counts: Parameters<typeof copy.imports.written>[2],
  names: readonly string[] = ['wise:czk', 'wise:cad'],
  file = 'move.csv',
): Promise<void> {
  const words = copy.imports.written(file, copy.imports.accounts(names), counts)
  await confirm(page, names).click()
  await expect
    .poll(() => region(page).getByRole('button', { name: words, exact: true }).count())
    .toBe(1)
}

async function importWhole(page: Page): Promise<void> {
  await importMove(
    page,
    { written: 9, skipped: 0, other: 0, neither: 0, fees: 6, moves: 5 },
    ['wise:czk', 'wise:cad', 'wise:eur'],
    'whole.csv',
  )
}

describe('Import, a move out of my account into another of mine', () => {
  test('starts the move word at None with the file’s words in order and asks for no other account', async () => {
    const { page } = await launch(aHome())
    await moveReady(page, MOVE, false)
    await toSetup(
      page,
      page.getByRole('combobox', { name: copy.imports.direction.move, exact: true }),
    )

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
        page.getByRole('combobox', { name: copy.imports.to.row('CAD'), exact: true }).count(),
      )
      .toBe(0)
    await toRows(page)
    await expect
      .poll(async () => (await cellsAt(page, 'To my dollars'))[1])
      .toContain(copy.imports.preview.wordWaits('NEUTRAL'))
  })

  test('offers an account for each currency the moves reach, each waiting for one', async () => {
    const { page } = await launch(aHome())
    await addAccount(page, 'jar:cad', 'bank', 'CAD')
    await onImport(page)
    await movePicks(page, MOVE, false)
    await pickColumn(page, copy.imports.direction.move, 'NEUTRAL')
    await toSetup(
      page,
      page.getByRole('combobox', { name: copy.imports.to.row('CAD'), exact: true }),
    )

    await expect
      .poll(() =>
        selectedOption(page, copy.imports.to.row('CAD'), copy.imports.account.choose).count(),
      )
      .toBe(1)
    await expect
      .poll(() =>
        selectedOption(page, copy.imports.to.row('EUR'), copy.imports.account.choose).count(),
      )
      .toBe(1)
    await expect
      .poll(async () =>
        page
          .getByRole('combobox', { name: copy.imports.to.row('CAD'), exact: true })
          .getByRole('option')
          .allTextContents(),
      )
      .toEqual([copy.imports.account.choose, 'jar:cad'])
    await expect
      .poll(async () =>
        page
          .getByRole('combobox', { name: copy.imports.to.row('EUR'), exact: true })
          .getByRole('option')
          .allTextContents(),
      )
      .toEqual([copy.imports.account.choose])
    await toRows(page)
    await expect.poll(() => table(page).locator('tbody tr').count()).toBe(4)
    await expect
      .poll(async () => (await cellsAt(page, 'To my dollars'))[1])
      .toContain(copy.imports.preview.moveNone('CAD'))
    await expect
      .poll(() => page.getByText(copy.imports.waits.accounts(['CAD', 'EUR'])).count())
      .toBe(1)
    await expect.poll(() => confirm(page).count()).toBe(0)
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

  test('waits for an account for a move to a currency with none picked', async () => {
    const { page } = await launch(aHome())
    await moveReady(page)

    await expect
      .poll(async () => (await cellsAt(page, 'To my euros'))[1])
      .toContain(copy.imports.preview.moveNone('EUR'))
    await expect.poll(async () => (await cellsAt(page, 'To my euros'))[2]).toBe('')
    await expect.poll(() => page.getByText(copy.imports.waits.accounts(['EUR'])).count()).toBe(1)
    await expect.poll(() => confirm(page, ['wise:czk', 'wise:cad']).count()).toBe(0)
    await expect
      .poll(() =>
        page.getByText(copy.imports.preview.summary('move.csv', 4), { exact: true }).count(),
      )
      .toBe(1)
  })

  test('waits for a move’s currency when every other line was imported before', async () => {
    const { page } = await launch(aHome())
    await moveReady(page, ONE_MOVE)
    await importMove(page, { written: 3, skipped: 0, other: 0, neither: 0, moves: 1 })

    await movePicks(page)
    await expect
      .poll(() =>
        page.getByText(copy.imports.preview.someKnown('move.csv', 4, 3), { exact: true }).count(),
      )
      .toBe(1)
    await expect.poll(() => page.getByText(copy.imports.waits.accounts(['EUR'])).count()).toBe(1)
    await expect.poll(() => confirm(page, ['wise:czk', 'wise:cad']).count()).toBe(0)
    await page.keyboard.press('Escape')
    await expect.poll(() => table(page).count()).toBe(1)
  })

  test('writes the move and its fee, moving both balances', async () => {
    const { page } = await launch(aHome())
    await moveReady(page, ONE_MOVE)
    await pickColumn(page, copy.imports.columns.fee, 'Charge')
    await pickColumn(page, copy.imports.fee.label, copy.imports.fee.top)

    await importMove(
      page,
      {
        written: 3,
        skipped: 0,
        other: 0,
        neither: 0,
        moves: 1,
        fees: 1,
      },
      ['wise:czk', 'wise:cad'],
    )
    await goTo(page, 'Accounts')
    await expect
      .poll(() => accountLines(page))
      .toEqual(expect.arrayContaining([':czk | 345.00 CZK', ':cad | 24.00 CAD']))
  })

  test('shows the move and its fee in the Ledger', async () => {
    const { page, press } = await launch(aHome())
    await moveReady(page, ONE_MOVE)
    await pickColumn(page, copy.imports.columns.fee, 'Charge')
    await pickColumn(page, copy.imports.fee.label, copy.imports.fee.top)
    await importMove(page, {
      written: 3,
      skipped: 0,
      other: 0,
      neither: 0,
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
    await moveReady(page, ONE_MOVE, false)
    await noMoney(page, 'NEUTRAL', 1).click()
    await importMove(page, { written: 2, skipped: 0, other: 0, neither: 1 }, ['wise:czk'])

    await movePicks(page, ONE_MOVE)
    await expect
      .poll(async () => (await cellsAt(page, 'Bakery'))[1])
      .toContain(copy.imports.preview.known)
    await expect
      .poll(async () => (await cellsAt(page, 'To my dollars'))[1])
      .not.toContain(copy.imports.preview.known)
    await importMove(page, { written: 1, skipped: 2, other: 0, neither: 0, moves: 1 })
  })

  test('asks where a move within the account’s own currency went', async () => {
    const { page } = await launch(aHome())
    await moveReady(page)

    await pickColumn(page, copy.imports.account.label, 'wise:cad')
    await toSetup(page)
    await expect
      .poll(() =>
        page.getByRole('combobox', { name: copy.imports.to.row('CAD'), exact: true }).count(),
      )
      .toBe(0)
    await toRows(page)
    await expect
      .poll(async () => (await cellsAt(page, 'To my dollars'))[1])
      .toContain(copy.imports.preview.moveWithin('CAD'))
    await expect
      .poll(async () => (await cellsAt(page, 'To my euros'))[1])
      .toContain(copy.imports.preview.moveNone('EUR'))
    const dollars = copy.imports.moves.row('To my dollars', shownDay('2026-07-15'), '400.00 CAD')
    await expect
      .poll(() => selectedOption(page, dollars, copy.imports.account.choose).count())
      .toBe(1)
    await expect
      .poll(async () =>
        page
          .getByRole('combobox', { name: dollars, exact: true })
          .getByRole('option')
          .allTextContents(),
      )
      .toEqual([copy.imports.account.choose])
    await expect.poll(() => confirm(page, ['wise:cad']).count()).toBe(0)
    await pickColumn(page, copy.imports.account.label, 'wise:czk')
    await toSetup(
      page,
      page.getByRole('combobox', { name: copy.imports.to.row('CAD'), exact: true }),
    )
    await expect
      .poll(() => selectedOption(page, copy.imports.to.row('CAD'), 'wise:cad').count())
      .toBe(1)
  })

  test('tells a move within a picked currency from one to a currency with no account', async () => {
    const { page } = await launch(aHome())
    await twoAccounts(page)
    await dropFile(page, 'within.csv', WITHIN)
    await mapTo(page, 'wise:czk', { currency: 'Currency' })
    await moveColumns(page)
    await pickColumn(page, copy.imports.direction.move, 'NEUTRAL')
    await pickColumn(page, copy.imports.to.row('CAD'), 'wise:cad')

    await expect
      .poll(async () => (await cellsAt(page, 'To my jar'))[1])
      .toContain(copy.imports.preview.moveWithin('CAD'))
    await expect
      .poll(async () => (await cellsAt(page, 'Dollars to euros'))[1])
      .toContain(copy.imports.preview.moveNone('EUR'))
    await toSetup(
      page,
      page.getByRole('combobox', { name: copy.imports.to.row('EUR'), exact: true }),
    )
    await expect
      .poll(() =>
        selectedOption(page, copy.imports.to.row('EUR'), copy.imports.account.choose).count(),
      )
      .toBe(1)
  })

  test('waits for CAD’s account again when its adding is undone while the import is open', async () => {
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
    await toSetup(
      page,
      page.getByRole('combobox', { name: copy.imports.to.row('CAD'), exact: true }),
    )
    await expect
      .poll(() =>
        selectedOption(page, copy.imports.to.row('CAD'), copy.imports.account.choose).count(),
      )
      .toBe(1)
    await toRows(page)
    await expect
      .poll(async () => (await cellsAt(page, 'To my dollars'))[1])
      .toContain(copy.imports.preview.moveNone('CAD'))
    await expect.poll(() => table(page).locator('tbody tr').count()).toBe(4)
    await expect
      .poll(() => page.getByText(copy.imports.waits.accounts(['CAD', 'EUR'])).count())
      .toBe(1)
    await expect.poll(() => confirm(page).count()).toBe(0)
  })

  test('reaches A move is by Tab, then picks the first currency’s account by letter on its step', async () => {
    const { page } = await launch(aHome())
    await moveReady(page, MOVE, false)
    await toSetup(
      page,
      page.getByRole('combobox', { name: copy.imports.columns.direction, exact: true }),
    )

    await page.getByRole('combobox', { name: copy.imports.direction.in, exact: true }).focus()
    await page.keyboard.press('Tab')
    await expect.poll(() => focusedId(page)).toBe('import-move')
    await page
      .getByRole('combobox', { name: copy.imports.direction.move, exact: true })
      .selectOption({ label: 'NEUTRAL' })
    await toSetup(
      page,
      page.getByRole('combobox', { name: copy.imports.to.row('CAD'), exact: true }),
    )
    await expect.poll(() => focusedId(page)).toBe('import-to-cad')
    await page.keyboard.press('w')
    await expect
      .poll(() => selectedOption(page, copy.imports.to.row('CAD'), 'wise:cad').count())
      .toBe(1)
    await toRows(page)
    await expect
      .poll(async () => (await cellsAt(page, 'To my dollars'))[1])
      .toContain(copy.imports.preview.arrives)
  })

  test('imports moves between every currency at once, each balance right', async () => {
    const { page } = await launch(aHome())
    await wholeAccounts(page)
    await wholeReady(page)

    await importWhole(page)
    await goTo(page, 'Accounts')
    await expect
      .poll(() => accountLines(page))
      .toEqual(
        expect.arrayContaining([':czk | 394.00 CZK', ':cad | 18.10 CAD', ':eur | 12.80 EUR']),
      )
  })

  test('writes nothing when the same file comes again', async () => {
    const { page } = await launch(aHome())
    await wholeAccounts(page)
    await wholeReady(page)
    await importWhole(page)

    await wholeReady(page)
    await expect
      .poll(async () => (await cellsAt(page, 'Salary'))[1])
      .toContain(copy.imports.preview.known)
    await expect
      .poll(() =>
        page
          .getByRole('button', {
            name: copy.imports.confirm(copy.imports.accounts(['wise:czk', 'wise:cad', 'wise:eur'])),
            exact: true,
          })
          .count(),
      )
      .toBe(0)
    await goTo(page, 'Accounts')
    await expect
      .poll(() => accountLines(page))
      .toEqual(
        expect.arrayContaining([':czk | 394.00 CZK', ':cad | 18.10 CAD', ':eur | 12.80 EUR']),
      )
  })

  test('takes the whole file back with one Ctrl+Z', async () => {
    const { page, press } = await launch(aHome())
    await wholeAccounts(page)
    await wholeReady(page)
    await importWhole(page)

    press('ctrl+z')
    await goTo(page, 'Ledger')
    await expect.poll(() => rows(page)).toEqual([])
  })
})

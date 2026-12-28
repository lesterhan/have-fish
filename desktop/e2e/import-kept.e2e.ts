// A bank's next file set up as its last one was: the rows' screen, Into, words never met.

import type { Page } from 'playwright-core'
import { describe, expect, test } from 'vitest'
import { copy } from '../copy'
import { addAccount, aHome, focusedId, focusedLabel, goTo, launch, rows } from './app'
import { eachReady, importEach, threeAccounts } from './each'
import {
  AUG,
  augWords,
  changeSetup,
  confirm,
  confirmJuly,
  dropFile,
  dropTarget,
  forward,
  JULY,
  keepNone,
  mapTo,
  noMoney,
  onImport,
  owedSwitch,
  pickColumn,
  region,
  rowAt,
  selectedOption,
  stepHeading,
  table,
  yes,
} from './statement'

const BAR = copy.imports.kept.into(copy.imports.accounts(['wise:czk']))
const WRITTEN_JULY = copy.imports.written('july.csv', 'wise:czk', {
  written: 2,
  skipped: 0,
  other: 0,
})
const NEXT_EACH = [
  'Date,Amount,Currency,Description,Direction,Got,Got in,Charge',
  '2026-08-13,100.00,CAD,Gift,IN,,,',
  '2026-08-14,250.00,CZK,Bakery,OUT,,,',
  '2026-08-17,12.00,EUR,Tram,OUT,,,',
].join('\n')

async function showsButton(page: Page, words: string): Promise<void> {
  await expect
    .poll(() => region(page).getByRole('button', { name: words, exact: true }).count())
    .toBe(1)
}

async function julyImported(page: Page): Promise<void> {
  await onImport(page)
  await confirmJuly(page)
}

/** The Ledger holds July's two rows and no Tea. */
async function julyOnlyOnLedger(page: Page): Promise<void> {
  await goTo(page, 'Ledger')
  await expect.poll(() => rows(page)).toHaveLength(2)
  const shown = await rows(page)
  expect(shown.some((line) => line.includes('Tea'))).toBe(false)
}

describe('Import, a file set up as last time', () => {
  test('opens the next month on the rows screen, set up as last time', async () => {
    const { page } = await launch(aHome())
    await julyImported(page)
    await dropFile(page, 'aug.csv', AUG)

    await expect.poll(() => region(page).locator('h1').innerText()).toBe('aug.csv')
    await expect.poll(() => stepHeading(page).isVisible()).toBe(false)
    await expect.poll(() => page.getByText(BAR, { exact: true }).count()).toBe(1)
    await expect.poll(() => rowAt(page, 'Tea').count()).toBe(1)
    await expect.poll(() => confirm(page).count()).toBe(1)
    await julyOnlyOnLedger(page)
    await goTo(page, 'Import')
    await confirm(page).click()
    await showsButton(page, augWords)
  })

  test('puts the cursor on the rows’ list after the drop', async () => {
    const { page } = await launch(aHome())
    await julyImported(page)
    await dropFile(page, 'aug.csv', AUG)

    await expect.poll(() => focusedLabel(page)).toBe(copy.imports.preview.label)
  })

  test('writes nothing on Enter, held Enter or a double Enter', async () => {
    const { page } = await launch(aHome())
    await julyImported(page)
    await dropFile(page, 'aug.csv', AUG)

    await page.keyboard.press('Enter')
    for (let i = 0; i < 5; i++) await page.keyboard.down('Enter')
    await page.keyboard.up('Enter')
    await page.keyboard.press('Enter')
    await page.keyboard.press('Enter')
    await expect.poll(() => page.getByText(BAR, { exact: true }).count()).toBe(1)
    await expect.poll(() => confirm(page).count()).toBe(1)
    await julyOnlyOnLedger(page)
  })

  test('writes nothing on a double click where the drop target was', async () => {
    const { page } = await launch(aHome())
    await julyImported(page)
    const box = await dropTarget(page).boundingBox()
    if (box === null) throw new Error('expected a drop target box')
    const at = { x: box.x + box.width / 2, y: box.y + box.height / 2 }
    await dropFile(page, 'aug.csv', AUG)
    await page.mouse.dblclick(at.x, at.y)

    await expect.poll(() => page.getByText(BAR, { exact: true }).count()).toBe(1)
    await expect.poll(() => confirm(page).count()).toBe(1)
    await julyOnlyOnLedger(page)
  })

  test('Change setup opens step 1 filled, and See the rows says Into again', async () => {
    const { page } = await launch(aHome())
    await julyImported(page)
    await dropFile(page, 'aug.csv', AUG)

    await changeSetup(page).click()
    await expect
      .poll(() => stepHeading(page).innerText())
      .toBe(copy.imports.setup.steps.title(1, 4, copy.imports.setup.steps.basics))
    await expect
      .poll(() => selectedOption(page, copy.imports.account.label, 'wise:czk').count())
      .toBe(1)
    for (const label of [
      copy.imports.columns.date,
      copy.imports.columns.amount,
      copy.imports.columns.description,
    ]) {
      await expect
        .poll(() =>
          selectedOption(
            page,
            label,
            label === copy.imports.columns.date
              ? 'Date'
              : label === copy.imports.columns.amount
                ? 'Amount'
                : 'Description',
          ).count(),
        )
        .toBe(1)
    }
    await expect.poll(() => focusedId(page)).toBe('import-account')
    await forward(page).click()
    await forward(page).click()
    await forward(page).click()
    await forward(page).click()
    await expect
      .poll(() => page.getByText(copy.imports.rows.into('wise:czk'), { exact: true }).count())
      .toBe(1)
  })

  test('sets up a many-currency file into all its accounts next month', async () => {
    const { page } = await launch(aHome())
    await threeAccounts(page)
    await eachReady(page)
    await pickColumn(page, copy.imports.to.row('CAD'), 'wise:cad')
    await pickColumn(page, copy.imports.to.row('EUR'), 'wise:eur')
    await importEach(page, ['wise:czk', 'wise:cad', 'wise:eur'], {
      written: 6,
      skipped: 0,
      other: 0,
      neither: 0,
      fees: 1,
    })

    await dropFile(page, 'next.csv', NEXT_EACH)
    const names = copy.imports.accounts(['wise:czk', 'wise:cad', 'wise:eur'])
    await expect
      .poll(() => page.getByText(copy.imports.kept.into(names), { exact: true }).count())
      .toBe(1)
    await expect.poll(() => confirm(page, ['wise:czk', 'wise:cad', 'wise:eur']).count()).toBe(1)
    await expect.poll(() => stepHeading(page).isVisible()).toBe(false)
  })

  test('opens the step for a status word not seen before', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    const first = [
      'Date,Amount,Description,Status',
      '2026-07-14,-1.00,Coffee,DONE',
      '2026-07-15,-2.00,Tea,VOID',
    ].join('\n')
    await dropFile(page, 'status.csv', first)
    await mapTo(page, 'wise:czk')
    await pickColumn(page, copy.imports.columns.status, 'Status')
    await pickColumn(page, 'DONE', copy.imports.status.through)
    await pickColumn(page, 'VOID', copy.imports.status.out)
    await expect.poll(() => confirm(page).count()).toBe(1)
    await confirm(page).click()
    await showsButton(
      page,
      copy.imports.written('status.csv', 'wise:czk', {
        written: 1,
        skipped: 0,
        other: 0,
        neither: 1,
      }),
    )

    const next = [
      'Date,Amount,Description,Status',
      '2026-08-14,-1.00,Coffee,DONE',
      '2026-08-15,-2.00,Tea,PENDING',
      '2026-08-16,-3.00,Bus,VOID',
    ].join('\n')
    await dropFile(page, 'next.csv', next)
    await expect
      .poll(() => stepHeading(page).innerText())
      .toBe(copy.imports.setup.steps.title(4, 4, copy.imports.setup.steps.status))
    const pending = page.getByRole('combobox', { name: 'PENDING', exact: true })
    await expect.poll(() => pending.count()).toBe(1)
    const pendingId = (await pending.getAttribute('id')) ?? ''
    await expect.poll(() => focusedId(page)).toBe(pendingId)
    await expect
      .poll(() =>
        page.getByText(copy.imports.setup.missing([copy.imports.setup.word('PENDING')])).count(),
      )
      .toBe(1)
    await expect
      .poll(() => dropTarget(page).innerText())
      .toContain('. Status has a word not seen before: PENDING')
    await pickColumn(page, 'PENDING', copy.imports.status.out)
    await expect.poll(() => confirm(page).count()).toBe(1)
  })

  test('opens the step for an in-or-out word not seen before', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    const first = [
      'Date,Amount,Description,Type',
      '2026-07-14,12.50,Coffee,OUT',
      '2026-07-15,40.00,Gift,IN',
    ].join('\n')
    await dropFile(page, 'typed.csv', first)
    await mapTo(page, 'wise:czk')
    await pickColumn(page, copy.imports.columns.direction, 'Type')
    await pickColumn(page, copy.imports.direction.out, 'OUT')
    await expect.poll(() => confirm(page).count()).toBe(1)
    await confirm(page).click()
    await showsButton(
      page,
      copy.imports.written('typed.csv', 'wise:czk', {
        written: 2,
        skipped: 0,
        other: 0,
      }),
    )

    const next = `${first}\n2026-07-16,5.00,Swap,BACK`
    await dropFile(page, 'next.csv', next)
    await expect
      .poll(() => stepHeading(page).innerText())
      .toBe(copy.imports.setup.steps.title(2, 4, copy.imports.setup.steps.direction))
    await expect.poll(() => focusedId(page)).toBe('import-out')
    await expect
      .poll(() => dropTarget(page).innerText())
      .toContain('. In or out has a word not seen before: BACK')
  })

  test('does not ask again about a word that moved no money last time', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    const first = [
      'Date,Amount,Description,Type',
      '2026-07-14,12.50,Coffee,OUT',
      '2026-07-15,40.00,Gift,IN',
      '2026-07-16,5.00,Swap,NEUTRAL',
    ].join('\n')
    await dropFile(page, 'swap.csv', first)
    await mapTo(page, 'wise:czk')
    await pickColumn(page, copy.imports.columns.direction, 'Type')
    await pickColumn(page, copy.imports.direction.out, 'OUT')
    await pickColumn(page, copy.imports.direction.in, 'IN')
    await expect.poll(() => noMoney(page, 'NEUTRAL', 1).count()).toBe(1)
    await noMoney(page, 'NEUTRAL', 1).click()
    await expect.poll(() => confirm(page).count()).toBe(1)
    await confirm(page).click()
    await showsButton(
      page,
      copy.imports.written('swap.csv', 'wise:czk', {
        written: 2,
        skipped: 0,
        other: 0,
        neither: 1,
      }),
    )

    const next = [
      'Date,Amount,Description,Type',
      '2026-08-14,12.50,Coffee,OUT',
      '2026-08-15,40.00,Gift,IN',
      '2026-08-16,5.00,Swap,NEUTRAL',
    ].join('\n')
    await dropFile(page, 'next.csv', next)
    await expect
      .poll(() =>
        page
          .getByText(copy.imports.kept.into(copy.imports.accounts(['wise:czk'])), { exact: true })
          .count(),
      )
      .toBe(1)
    await expect.poll(() => noMoney(page, 'NEUTRAL', 1).count()).toBe(0)
    await expect
      .poll(() => page.getByText(copy.imports.waits.word('NEUTRAL', 1, 0)).count())
      .toBe(0)
    await expect.poll(() => confirm(page).count()).toBe(1)
  })

  test('opens on the rows screen when a new currency has no account picked', async () => {
    const { page } = await launch(aHome())
    await addAccount(page, 'wise:eur', 'bank', 'EUR')
    await onImport(page)
    const first = [
      'Date,Amount,Currency,Description',
      '2026-07-14,-10.00,EUR,Coffee',
      '2026-07-15,-20.00,EUR,Tea',
    ].join('\n')
    await dropFile(page, 'eur.csv', first)
    await mapTo(page, 'wise:czk', { currency: 'Currency' })
    await pickColumn(page, copy.imports.to.row('EUR'), 'wise:eur')
    await expect.poll(() => confirm(page, ['wise:czk', 'wise:eur']).count()).toBe(1)
    await confirm(page, ['wise:czk', 'wise:eur']).click()
    await showsButton(
      page,
      copy.imports.written('eur.csv', copy.imports.accounts(['wise:czk', 'wise:eur']), {
        written: 2,
        skipped: 0,
        other: 0,
      }),
    )

    const next = [
      'Date,Amount,Currency,Description',
      '2026-08-14,-10.00,EUR,Coffee',
      '2026-08-15,-20.00,USD,Tea',
    ].join('\n')
    await dropFile(page, 'next.csv', next)
    await expect.poll(() => table(page).count()).toBe(1)
    await expect.poll(() => page.getByText(copy.imports.waits.accounts(['USD'])).count()).toBe(1)
    await expect
      .poll(() =>
        page
          .getByRole('button', {
            name: copy.imports.rows.goTo(copy.imports.to.row('USD')),
            exact: true,
          })
          .count(),
      )
      .toBe(1)
    await expect.poll(() => confirm(page, ['wise:czk', 'wise:eur']).count()).toBe(0)
  })

  test('asks Keep None again on a mixed file', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    const mixed = [
      'Date,Amount,Description,Currency',
      '2026-07-14,-10.00,Coffee,CZK',
      '2026-07-15,-20.00,Tea,EUR',
    ].join('\n')
    await dropFile(page, 'mixed.csv', mixed)
    await mapTo(page, 'wise:czk')
    await expect.poll(() => keepNone(page).count()).toBe(1)
    await keepNone(page).click()
    await expect.poll(() => confirm(page).count()).toBe(1)
    await confirm(page).click()
    await showsButton(
      page,
      copy.imports.written('mixed.csv', 'wise:czk', {
        written: 2,
        skipped: 0,
        other: 0,
      }),
    )

    const next = [
      'Date,Amount,Description,Currency',
      '2026-08-14,-10.00,Coffee,CZK',
      '2026-08-15,-20.00,Tea,EUR',
    ].join('\n')
    await dropFile(page, 'mixed.csv', next)
    await expect
      .poll(() =>
        page.getByText(copy.imports.mixed.stop('Currency', ['CZK', 'EUR'], 'CZK')).count(),
      )
      .toBe(1)
    await expect.poll(() => keepNone(page).count()).toBe(1)
    await expect.poll(() => confirm(page).count()).toBe(0)
  })

  test('asks the yes again on a file that would be all money in', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await dropFile(
      page,
      'in.csv',
      'Date,Amount,Description\n2026-07-14,12.50,Coffee\n2026-07-15,40.00,Gift',
    )
    await mapTo(page, 'wise:czk')
    await expect.poll(() => page.getByText(copy.imports.waits.side(false, 2)).count()).toBe(1)
    await expect.poll(() => confirm(page).count()).toBe(0)
    await yes(page).click()
    await expect.poll(() => confirm(page).count()).toBe(1)
    await confirm(page).click()
    await showsButton(
      page,
      copy.imports.written('in.csv', 'wise:czk', {
        written: 2,
        skipped: 0,
        other: 0,
      }),
    )

    await dropFile(
      page,
      'in2.csv',
      'Date,Amount,Description\n2026-08-14,12.50,Coffee\n2026-08-15,40.00,Gift',
    )
    await expect.poll(() => page.getByText(copy.imports.waits.side(false, 2)).count()).toBe(1)
    await expect.poll(() => confirm(page).count()).toBe(0)
    await yes(page).click()
    await expect.poll(() => confirm(page).count()).toBe(1)
  })

  test('asks for Into when two accounts have that layout', async () => {
    const { page } = await launch(aHome())
    await addAccount(page, 'savings', 'bank', 'CZK')
    await onImport(page)
    await confirmJuly(page)
    await dropFile(page, 'aug.csv', AUG)
    await mapTo(page, 'savings')
    await expect.poll(() => confirm(page, ['savings']).count()).toBe(1)
    await confirm(page, ['savings']).click()
    await showsButton(
      page,
      copy.imports.written('aug.csv', 'savings', { written: 1, skipped: 0, other: 0 }),
    )

    const sep = 'Date,Amount,Description\n2026-09-02,-4.00,Gift'
    await dropFile(page, 'sep.csv', sep)
    const which = 'sep.csv: set up as last time for savings and wise:czk; pick one in Into'
    await expect
      .poll(() =>
        selectedOption(page, copy.imports.account.label, copy.imports.account.choose).count(),
      )
      .toBe(1)
    await expect.poll(() => focusedId(page)).toBe('import-account')
    await expect.poll(() => dropTarget(page).innerText()).toContain(which)
    await page
      .getByRole('combobox', { name: copy.imports.account.label, exact: true })
      .selectOption({ label: 'wise:czk' })
    await expect
      .poll(() => dropTarget(page).innerText())
      .toContain('sep.csv: set up as last time, into wise:czk')
  })

  test('opens a file of other columns on the setup as on main', async () => {
    const { page } = await launch(aHome())
    await julyImported(page)
    const other = 'Date,Amount,Description,Balance\n2026-08-02,-3.00,Tea,10.00'
    await dropFile(page, 'new.csv', other)

    await expect
      .poll(() => stepHeading(page).innerText())
      .toBe(copy.imports.setup.steps.title(1, 4, copy.imports.setup.steps.basics))
    await expect
      .poll(() => selectedOption(page, copy.imports.account.label, 'wise:czk').count())
      .toBe(1)
    for (const label of [
      copy.imports.columns.date,
      copy.imports.columns.amount,
      copy.imports.columns.description,
    ]) {
      await expect
        .poll(() => page.getByRole('combobox', { name: label, exact: true }).inputValue())
        .toBe('')
    }
    await expect.poll(() => dropTarget(page).innerText()).toContain(copy.imports.drop.prompt)
  })

  test('keeps the format across a restart', async () => {
    const home = aHome()
    const first = await launch(home)
    await julyImported(first.page)
    await first.quit()
    const again = await launch(home)
    await goTo(again.page, 'Import')
    await dropFile(again.page, 'aug.csv', AUG)

    await expect.poll(() => region(again.page).locator('h1').innerText()).toBe('aug.csv')
    await expect.poll(() => again.page.getByText(BAR, { exact: true }).count()).toBe(1)
    await expect.poll(() => confirm(again.page).count()).toBe(1)
  })

  test('keeps the format through Ctrl+Z of its import', async () => {
    const { page, press } = await launch(aHome())
    await onImport(page)
    await confirmJuly(page)
    press('ctrl+z')
    await goTo(page, 'Import')
    await dropFile(page, 'july.csv', JULY)

    await expect.poll(() => page.getByText(BAR, { exact: true }).count()).toBe(1)
    await expect.poll(() => stepHeading(page).isVisible()).toBe(false)
    await expect.poll(() => confirm(page).count()).toBe(1)
  })

  test('keeps Import as what I owe on the next file', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await dropFile(page, 'july.csv', JULY)
    await mapTo(page, 'wise:czk')
    await changeSetup(page).click()
    await expect
      .poll(() => stepHeading(page).innerText())
      .toBe(copy.imports.setup.steps.title(1, 4, copy.imports.setup.steps.basics))
    await forward(page).click()
    await expect
      .poll(() => stepHeading(page).innerText())
      .toBe(copy.imports.setup.steps.title(2, 4, copy.imports.setup.steps.direction))
    await expect.poll(() => owedSwitch(page).isVisible()).toBe(true)
    await owedSwitch(page).click()
    await expect.poll(() => owedSwitch(page).isChecked()).toBe(true)
    await forward(page).click()
    await expect
      .poll(() => stepHeading(page).innerText())
      .toBe(copy.imports.setup.steps.title(3, 4, copy.imports.setup.steps.currencies))
    await forward(page).click()
    await expect
      .poll(() => stepHeading(page).innerText())
      .toBe(copy.imports.setup.steps.title(4, 4, copy.imports.setup.steps.status))
    await forward(page).click()
    await expect.poll(() => confirm(page).count()).toBe(1)
    await confirm(page).click()
    await showsButton(page, WRITTEN_JULY)

    await dropFile(page, 'aug.csv', AUG)
    await changeSetup(page).click()
    await expect
      .poll(() => stepHeading(page).innerText())
      .toBe(copy.imports.setup.steps.title(1, 4, copy.imports.setup.steps.basics))
    await forward(page).click()
    await expect
      .poll(() => stepHeading(page).innerText())
      .toBe(copy.imports.setup.steps.title(2, 4, copy.imports.setup.steps.direction))
    await expect.poll(() => owedSwitch(page).isChecked()).toBe(true)
  })
})

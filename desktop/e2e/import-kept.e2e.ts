// A bank's next file set up as its last one was: the rows' screen, Into, words never met.

import type { Page } from 'playwright-core'
import { describe, expect, test } from 'vitest'
import { copy } from '../copy'
import { addAccount, aHome, focusedId, focusedLabel, goTo, launch, rows } from './app'
import { eachReady, importEach, threeAccounts } from './each'
import {
  AUG,
  augWords,
  barAt,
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
  rowsBox,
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
const SWAP_FIRST = [
  'Date,Amount,Description,Type',
  '2026-07-14,12.50,Coffee,OUT',
  '2026-07-15,40.00,Gift,IN',
  '2026-07-16,5.00,Swap,NEUTRAL',
].join('\n')
const SWAP_NEXT = [
  'Date,Amount,Description,Type',
  '2026-08-14,12.50,Coffee,OUT',
  '2026-08-15,40.00,Gift,IN',
  '2026-08-16,5.00,Swap,NEUTRAL',
].join('\n')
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

/** Sets up and imports swap.csv with its one NEUTRAL word answered. */
async function swapImported(page: Page): Promise<void> {
  await dropFile(page, 'swap.csv', SWAP_FIRST)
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
    await expect.poll(() => barAt(page, BAR).count()).toBe(1)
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
    await expect.poll(() => focusedLabel(page)).toBe(copy.imports.preview.label)

    await page.keyboard.press('Enter')
    for (let i = 0; i < 5; i++) await page.keyboard.down('Enter')
    await page.keyboard.up('Enter')
    await page.keyboard.press('Enter')
    await page.keyboard.press('Enter')
    await expect.poll(() => barAt(page, BAR).count()).toBe(1)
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
    await expect.poll(() => focusedLabel(page)).toBe(copy.imports.preview.label)
    await page.mouse.dblclick(at.x, at.y)

    await expect.poll(() => barAt(page, BAR).count()).toBe(1)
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
    await expect.poll(() => barAt(page, copy.imports.kept.into(names)).count()).toBe(1)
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
      .toContain('Set up as last time, into wise:czk')
    await expect.poll(() => dropTarget(page).innerText()).not.toContain('not seen before')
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
    await swapImported(page)
    await dropFile(page, 'next.csv', SWAP_NEXT)
    await expect.poll(() => barAt(page, BAR).count()).toBe(1)
    await expect.poll(() => noMoney(page, 'NEUTRAL', 1).count()).toBe(0)
    await expect
      .poll(() => page.getByText(copy.imports.waits.word('NEUTRAL', 1, 0)).count())
      .toBe(0)
    await expect.poll(() => confirm(page).count()).toBe(1)
  })

  test('recalls the saved setup again for a file dropped over one it opened unchanged', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await swapImported(page)

    await dropFile(page, 'next.csv', SWAP_NEXT)
    await expect.poll(() => barAt(page, BAR).count()).toBe(1)
    await expect.poll(() => noMoney(page, 'NEUTRAL', 1).count()).toBe(0)

    await dropFile(page, 'next.csv', SWAP_NEXT)
    await expect.poll(() => barAt(page, BAR).count()).toBe(1)
    await expect.poll(() => confirm(page).count()).toBe(1)
    await expect.poll(() => noMoney(page, 'NEUTRAL', 1).count()).toBe(0)
    await expect
      .poll(() => page.getByText(copy.imports.waits.word('NEUTRAL', 1, 0)).count())
      .toBe(0)
  })

  test('asks the None answers again when a column nobody picked says FAILED', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await dropFile(
      page,
      's1.csv',
      'Date,Amount,Description,Status\n2026-07-03,-120.00,Bakery,DONE\n2026-07-05,-40.00,Tram,DONE',
    )
    await mapTo(page, 'wise:czk')
    await expect.poll(() => confirm(page).count()).toBe(1)

    await dropFile(
      page,
      's2.csv',
      'Date,Amount,Description,Status\n2026-07-03,-120.00,Bakery,DONE\n2026-07-05,-900.00,Rent,FAILED',
    )
    await expect.poll(() => focusedId(page)).toBe('import-currency')
    await expect.poll(() => stepHeading(page).isVisible()).toBe(true)
    await expect.poll(() => confirm(page).count()).toBe(0)
  })

  test('keeps the setup through a visit to another place', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await dropFile(page, 'july.csv', JULY)
    await mapTo(page, 'wise:czk')
    await goTo(page, 'Ledger')
    await goTo(page, 'Import')
    await dropFile(page, 'july.csv', JULY)
    await expect.poll(() => barAt(page, BAR).count()).toBe(1)
    await expect.poll(() => stepHeading(page).isVisible()).toBe(false)
    await expect.poll(() => rowsBox(page).isVisible()).toBe(true)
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
    const which = 'Set up as last time for savings and wise:czk; pick one in Into'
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
      .toContain('Set up as last time, into wise:czk')
  })

  test('puts the prompt back when Into picks an account with no format of that layout', async () => {
    const { page } = await launch(aHome())
    await addAccount(page, 'savings', 'bank', 'CZK')
    await addAccount(page, 'spare', 'bank', 'CZK')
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
    await expect.poll(() => focusedId(page)).toBe('import-account')
    await page
      .getByRole('combobox', { name: copy.imports.account.label, exact: true })
      .selectOption({ label: 'spare' })
    await expect.poll(() => dropTarget(page).innerText()).toContain(copy.imports.drop.prompt)
    await expect
      .poll(() => selectedOption(page, copy.imports.account.label, 'spare').count())
      .toBe(1)
    for (const [label, option] of [
      [copy.imports.columns.date, 'Date'],
      [copy.imports.columns.amount, 'Amount'],
      [copy.imports.columns.description, 'Description'],
    ] as const) {
      await expect.poll(() => selectedOption(page, label, option).count()).toBe(1)
    }
  })

  test('keeps same-key amount columns in their own places whatever the order', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    const first = [
      'Date,Description,Amount (CZK),Amount (EUR)',
      '2026-07-14,Coffee,-12.50,-0.50',
    ].join('\n')
    await dropFile(page, 'crossed.csv', first)
    await mapTo(page, 'wise:czk', { amount: 'Amount (CZK)' })
    await expect.poll(() => confirm(page).count()).toBe(1)
    await confirm(page).click()
    await showsButton(
      page,
      copy.imports.written('crossed.csv', 'wise:czk', {
        written: 1,
        skipped: 0,
        other: 0,
      }),
    )

    const next = ['Date,Description,Amount (EUR),Amount (CZK)', '2026-08-02,Tea,-0.12,-3.00'].join(
      '\n',
    )
    await dropFile(page, 'crossed-next.csv', next)
    await expect.poll(() => barAt(page, BAR).count()).toBe(1)
    await expect.poll(() => rowAt(page, 'Tea').count()).toBe(1)
    await expect.poll(async () => await rowAt(page, 'Tea').innerText()).toContain('3.00')
    expect(await rowAt(page, 'Tea').innerText()).not.toContain('0.12')
  })

  test('asks again for Amount when its bracket changed, and says which', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    const first = [
      'Date,Description,Amount (CZK),Amount (EUR)',
      '2026-07-14,Coffee,-12.50,-0.50',
    ].join('\n')
    await dropFile(page, 'crossed.csv', first)
    await mapTo(page, 'wise:czk', { amount: 'Amount (CZK)' })
    await confirm(page).click()
    await showsButton(
      page,
      copy.imports.written('crossed.csv', 'wise:czk', {
        written: 1,
        skipped: 0,
        other: 0,
      }),
    )

    const next = ['Date,Description,Amount (USD),Amount (GBP)', '2026-08-02,Tea,-0.12,-3.00'].join(
      '\n',
    )
    await dropFile(page, 'renamed.csv', next)
    await expect
      .poll(() => stepHeading(page).innerText())
      .toBe(copy.imports.setup.steps.title(1, 4, copy.imports.setup.steps.basics))
    await expect
      .poll(() =>
        selectedOption(page, copy.imports.columns.amount, copy.imports.columns.choose).count(),
      )
      .toBe(1)
    await expect.poll(() => focusedId(page)).toBe('import-amount')
    await expect
      .poll(() => page.getByText(copy.imports.setup.missing([copy.imports.columns.amount])).count())
      .toBe(1)
    await expect
      .poll(() => dropTarget(page).innerText())
      .toContain('Set up as last time, into wise:czk. Pick Amount again: its column has a new name')
  })

  test('keeps the drop target short and the forward button in the window at 360 by 400', async () => {
    const LONG = 'wise statement of every currency for July 2026.csv'
    const small = async (page: Page): Promise<void> => {
      const box = await forward(page).boundingBox()
      if (box === null) throw new Error('expected a forward button')
      expect(box.y + box.height).toBeLessThanOrEqual(400)
      const scrolls = await page.evaluate(() => {
        const root = document.scrollingElement
        return root !== null && root.scrollHeight > innerHeight
      })
      expect(scrolls).toBe(false)
      await page.setViewportSize({ width: 1280, height: 800 })
      await expect
        .poll(async () => {
          const at = await forward(page).boundingBox()
          return at === null ? null : { x: Math.round(at.x), y: Math.round(at.y * 10) / 10 }
        })
        .toEqual({ x: 192, y: 754.4 })
    }

    const status = await launch(aHome())
    await status.page.setViewportSize({ width: 360, height: 400 })
    await onImport(status.page)
    const statusFirst = [
      'Date,Amount,Description,Status',
      '2026-07-14,-1.00,Coffee,DONE',
      '2026-07-15,-2.00,Tea,VOID',
    ].join('\n')
    await dropFile(status.page, LONG, statusFirst)
    await mapTo(status.page, 'wise:czk')
    await pickColumn(status.page, copy.imports.columns.status, 'Status')
    await pickColumn(status.page, 'DONE', copy.imports.status.through)
    await pickColumn(status.page, 'VOID', copy.imports.status.out)
    await expect.poll(() => confirm(status.page).count()).toBe(1)
    await confirm(status.page).click()
    await showsButton(
      status.page,
      copy.imports.written(LONG, 'wise:czk', {
        written: 1,
        skipped: 0,
        other: 0,
        neither: 1,
      }),
    )
    const statusNext = [
      'Date,Amount,Description,Status',
      '2026-08-14,-1.00,Coffee,DONE',
      '2026-08-15,-2.00,Tea,PENDING',
      '2026-08-16,-3.00,Bus,ON_HOLD',
      '2026-08-17,-4.00,Tram,REVERSED',
    ].join('\n')
    await dropFile(status.page, LONG, statusNext)
    await expect
      .poll(() => stepHeading(status.page).innerText())
      .toBe(copy.imports.setup.steps.title(4, 4, copy.imports.setup.steps.status))
    await expect
      .poll(() => dropTarget(status.page).innerText())
      .toContain('Set up as last time, into wise:czk')
    await small(status.page)

    const direction = await launch(aHome())
    await direction.page.setViewportSize({ width: 360, height: 400 })
    await onImport(direction.page)
    const directionFirst = [
      'Date,Amount,Description,Type',
      '2026-07-14,12.50,Coffee,OUT',
      '2026-07-15,40.00,Gift,IN',
    ].join('\n')
    await dropFile(direction.page, LONG, directionFirst)
    await mapTo(direction.page, 'wise:czk')
    await pickColumn(direction.page, copy.imports.columns.direction, 'Type')
    await pickColumn(direction.page, copy.imports.direction.out, 'OUT')
    await expect.poll(() => confirm(direction.page).count()).toBe(1)
    await confirm(direction.page).click()
    await showsButton(
      direction.page,
      copy.imports.written(LONG, 'wise:czk', {
        written: 2,
        skipped: 0,
        other: 0,
      }),
    )
    const directionNext = [
      'Date,Amount,Description,Type',
      '2026-08-14,12.50,Coffee,OUT',
      '2026-08-15,40.00,Gift,IN',
      '2026-08-16,5.00,Swap,BACK',
      '2026-08-17,6.00,Tea,HELD',
      '2026-08-18,7.00,Bus,SWAP',
    ].join('\n')
    await dropFile(direction.page, LONG, directionNext)
    await expect
      .poll(() => stepHeading(direction.page).innerText())
      .toBe(copy.imports.setup.steps.title(2, 4, copy.imports.setup.steps.direction))
    await expect
      .poll(() => dropTarget(direction.page).innerText())
      .toContain(
        'Set up as last time, into wise:czk. In or out has words not seen before: BACK, HELD and SWAP',
      )
    await small(direction.page)

    const two = await launch(aHome())
    await two.page.setViewportSize({ width: 360, height: 400 })
    await addAccount(two.page, 'savings for the house', 'bank', 'CZK')
    await onImport(two.page)
    await dropFile(two.page, LONG, JULY)
    await mapTo(two.page, 'wise:czk')
    await confirm(two.page).click()
    await showsButton(
      two.page,
      copy.imports.written(LONG, 'wise:czk', { written: 2, skipped: 0, other: 0 }),
    )
    await dropFile(two.page, LONG, AUG)
    await mapTo(two.page, 'savings for the house')
    await expect.poll(() => confirm(two.page, ['savings for the house']).count()).toBe(1)
    await confirm(two.page, ['savings for the house']).click()
    await showsButton(
      two.page,
      copy.imports.written(LONG, 'savings for the house', {
        written: 1,
        skipped: 0,
        other: 0,
      }),
    )
    const sep = 'Date,Amount,Description\n2026-09-02,-4.00,Gift'
    await dropFile(two.page, LONG, sep)
    await expect
      .poll(() =>
        selectedOption(two.page, copy.imports.account.label, copy.imports.account.choose).count(),
      )
      .toBe(1)
    await small(two.page)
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
    await expect.poll(() => barAt(again.page, BAR).count()).toBe(1)
    await expect.poll(() => confirm(again.page).count()).toBe(1)
  })

  test('keeps the format through Ctrl+Z of its import', async () => {
    const { page, press } = await launch(aHome())
    await onImport(page)
    await confirmJuly(page)
    press('ctrl+z')
    await goTo(page, 'Import')
    await dropFile(page, 'july.csv', JULY)

    await expect.poll(() => barAt(page, BAR).count()).toBe(1)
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

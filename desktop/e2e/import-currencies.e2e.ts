// Importing one file into an account for each of its currencies, picked, shown and written.

import type { Page } from 'playwright-core'
import { describe, expect, test } from 'vitest'
import { copy } from '../copy'
import {
  accountLines,
  addAccount,
  aHome,
  descriptionOf,
  focusedId,
  goTo,
  launch,
  rows,
} from './app'
import {
  EACH,
  EACH_USD,
  eachReady,
  eachWritten,
  importEach,
  rowSelect,
  threeAccounts,
} from './each'
import {
  cellsAt,
  confirm,
  dropFile,
  mapTo,
  onImport,
  pickColumn,
  selectedOption,
  toRows,
  toSetup,
} from './statement'

function theList(page: Page) {
  return page.getByRole('region', { name: copy.imports.to.label })
}

const CAD_ONLY = EACH.split('\n')
  .filter((line) => line.startsWith('Date,') || line.includes(',CAD,'))
  .join('\n')
const CZK_ONLY = EACH.split('\n')
  .filter((line) => line.startsWith('Date,') || line.includes(',CZK,'))
  .join('\n')

/** Three accounts, each.csv with a USD row, CAD and EUR picked: USD waits. */
async function usdWaiting(page: Page): Promise<void> {
  await threeAccounts(page)
  await eachReady(page, 'wise:czk', EACH_USD)
  await pickColumn(page, copy.imports.to.row('CAD'), 'wise:cad')
  await pickColumn(page, copy.imports.to.row('EUR'), 'wise:eur')
  await expect.poll(() => page.getByText(copy.imports.waits.accounts(['USD'])).count()).toBe(1)
  await expect.poll(() => confirm(page, ['wise:czk', 'wise:cad', 'wise:eur']).count()).toBe(0)
  await toSetup(page, rowSelect(page, 'USD'))
  await expect
    .poll(() =>
      selectedOption(page, copy.imports.to.row('USD'), copy.imports.account.choose).count(),
    )
    .toBe(1)
  await expect
    .poll(async () => rowSelect(page, 'USD').getByRole('option').allTextContents())
    .toEqual([copy.imports.account.choose])
}

describe('Import, each currency into its own account', () => {
  test('waits for USD’s account, saying so in place of the Import button', async () => {
    const { page } = await launch(aHome())
    await usdWaiting(page)
  })

  test('keeps every pick while I add an account for USD, then imports into all four', async () => {
    const { page } = await launch(aHome())
    await usdWaiting(page)

    const note = page.locator('#import-to-usd-note')
    await expect
      .poll(async () => {
        const text = (await note.innerText()).trim()
        return (
          text.startsWith(copy.imports.to.noAccount('USD')) &&
          text.endsWith(copy.imports.to.picksStay)
        )
      })
      .toBe(true)
    await expect.poll(() => note.locator('kbd').allInnerTexts()).toEqual(['Ctrl', 'Shift', 'N'])

    await addAccount(page, 'wise:usd', 'bank', 'USD')
    await goTo(page, 'Import')
    await expect
      .poll(() => selectedOption(page, copy.imports.to.row('CAD'), 'wise:cad').count())
      .toBe(1)
    await expect
      .poll(() => selectedOption(page, copy.imports.to.row('EUR'), 'wise:eur').count())
      .toBe(1)
    await pickColumn(page, copy.imports.to.row('USD'), 'wise:usd')
    await expect
      .poll(() => page.getByText(copy.imports.preview.summary('each.csv', 7)).count())
      .toBe(1)
    await importEach(page, ['wise:czk', 'wise:cad', 'wise:eur', 'wise:usd'], {
      written: 7,
      skipped: 0,
      other: 0,
      neither: 0,
      fees: 1,
    })
  })

  test('asks for an account for the one other currency of a file', async () => {
    const { page } = await launch(aHome())
    await threeAccounts(page)

    await dropFile(
      page,
      'usd.csv',
      'Date,Amount,Currency,Description\n2026-07-14,-20.00,USD,Museum\n2026-07-15,-5.00,USD,Tram',
    )
    await mapTo(page, 'wise:czk', { currency: 'Currency' })

    await expect.poll(() => page.getByText(copy.imports.waits.accounts(['USD'])).count()).toBe(1)
    await expect.poll(() => confirm(page).count()).toBe(0)
    await toSetup(page, rowSelect(page, 'USD'))
    await expect.poll(() => theList(page).count()).toBe(1)
    await expect
      .poll(() =>
        selectedOption(page, copy.imports.to.row('USD'), copy.imports.account.choose).count(),
      )
      .toBe(1)
  })

  test('asks for no account for what a purchase paid in another currency', async () => {
    const { page } = await launch(aHome())
    await threeAccounts(page)

    await dropFile(
      page,
      'abroad.csv',
      'Date,Amount,Currency,Description,Got,Got in\n2026-07-14,-20.00,CAD,Museum,15.00,EUR\n2026-07-15,-5.00,CAD,Tram,,',
    )
    await mapTo(page, 'wise:cad', { currency: 'Currency' })
    await pickColumn(page, copy.imports.columns.paid, 'Got')
    await pickColumn(page, copy.imports.columns.paidIn, 'Got in')

    await expect
      .poll(async () => (await cellsAt(page, 'Museum'))[1])
      .toContain(copy.imports.preview.paid)
    await expect.poll(() => confirm(page, ['wise:cad']).count()).toBe(1)
    await toSetup(page)
    await expect.poll(() => theList(page).count()).toBe(0)
  })

  test('draws the currency pickers as the pickers above them', async () => {
    const { page } = await launch(aHome())
    await threeAccounts(page)
    await eachReady(page)
    await toSetup(page)

    const styleOf = (selector: string) =>
      page.locator(selector).evaluate((element) => {
        const style = getComputedStyle(element)
        return {
          padding: style.padding,
          borderTopWidth: style.borderTopWidth,
          borderRadius: style.borderRadius,
          fontSize: style.fontSize,
          color: style.color,
        }
      })
    const into = await styleOf('#import-account')
    const intoLabel = await styleOf('label[for=import-account]')
    const above = await page.evaluate(() => {
      const box = (selector: string) => {
        const element = document.querySelector(selector)
        if (element === null) throw new Error(`expected ${selector}`)
        return element.getBoundingClientRect()
      }
      return box('#import-date').left - box('#import-account').right
    })
    await toSetup(page, rowSelect(page, 'CAD'))

    const picker = await styleOf('#import-to-cad')
    expect(picker.padding).toBe(into.padding)
    expect(picker.borderTopWidth).toBe(into.borderTopWidth)
    expect(picker.borderRadius).toBe(into.borderRadius)
    expect(picker.fontSize).toBe(into.fontSize)

    const label = await styleOf('label[for=import-to-cad]')
    expect(label.fontSize).toBe(intoLabel.fontSize)
    expect(label.color).toBe(intoLabel.color)

    // Read in one go: the pickers can still be sliding into place, all together.
    const laidOut = () =>
      page.evaluate(() => {
        const box = (selector: string) => {
          const element = document.querySelector(selector)
          if (element === null) throw new Error(`expected ${selector}`)
          return element.getBoundingClientRect()
        }
        const label = box('label[for=import-to-cad]')
        const cad = box('#import-to-cad')
        const eur = box('#import-to-eur')
        const gap = eur.left - cad.right
        return {
          labelOver: label.bottom - cad.top,
          topsOff: Math.abs(cad.y - eur.y),
          gap,
        }
      })
    await expect.poll(async () => (await laidOut()).labelOver).toBeLessThanOrEqual(0)
    await expect.poll(async () => (await laidOut()).topsOff).toBeLessThanOrEqual(1)
    await expect.poll(async () => (await laidOut()).gap).toBeGreaterThan(0)
    await expect.poll(async () => Math.abs((await laidOut()).gap - above)).toBeLessThanOrEqual(1)
  })

  test('shows a picked currency’s row as written and names its account', async () => {
    const { page } = await launch(aHome())
    await threeAccounts(page)
    await eachReady(page)

    await pickColumn(page, copy.imports.to.row('CAD'), 'wise:cad')
    await pickColumn(page, copy.imports.to.row('EUR'), 'wise:eur')

    await expect
      .poll(async () => (await cellsAt(page, 'Museum'))[1])
      .not.toContain(copy.imports.preview.other('CAD', 'CZK'))
    await expect
      .poll(async () => (await cellsAt(page, 'Museum'))[1])
      .toContain(`${copy.imports.preview.fee} 0.50 CAD`)
    await expect.poll(async () => (await cellsAt(page, 'Museum'))[2]).toBe('20.00')
    await expect.poll(async () => (await cellsAt(page, 'Bakery'))[2]).toBe('250.00 CZK')
    await expect.poll(async () => (await cellsAt(page, 'Tram'))[2]).toBe('12.00 EUR')
    await expect.poll(() => confirm(page, ['wise:czk', 'wise:cad', 'wise:eur']).count()).toBe(1)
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
    await pickColumn(page, copy.imports.to.row('CAD'), 'wise:cad')

    await expect
      .poll(async () => (await cellsAt(page, 'Museum'))[1])
      .toContain(copy.imports.preview.feeOther('EUR', 'CAD'))
  })

  test('writes each currency into its own account', async () => {
    const { page } = await launch(aHome())
    await threeAccounts(page)
    await eachReady(page)
    await eachWritten(page)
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
    await eachWritten(page)

    press('ctrl+z')
    await goTo(page, 'Ledger')

    await expect.poll(() => rows(page)).toEqual([])
  })

  test('imports a file again without writing its known rows twice', async () => {
    const { page } = await launch(aHome())
    await threeAccounts(page)
    await eachReady(page, 'wise:cad', CAD_ONLY)
    await importEach(page, ['wise:cad'], {
      written: 2,
      skipped: 0,
      other: 0,
      neither: 0,
      fees: 1,
    })

    await eachReady(page)
    await toSetup(page, rowSelect(page, 'CAD'))
    await expect
      .poll(() => selectedOption(page, copy.imports.to.row('CAD'), 'wise:cad').count())
      .toBe(1)
    await expect
      .poll(() => selectedOption(page, copy.imports.to.row('EUR'), 'wise:eur').count())
      .toBe(1)
    await pickColumn(page, copy.imports.to.row('CAD'), 'wise:cad')
    await pickColumn(page, copy.imports.to.row('EUR'), 'wise:eur')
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
      other: 0,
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
    await eachReady(page, 'wise:czk', CZK_ONLY)
    await importEach(page, ['wise:czk'], {
      written: 2,
      skipped: 0,
      other: 0,
      neither: 0,
    })

    await eachReady(page)
    await pickColumn(page, copy.imports.to.row('CAD'), 'wise:cad')
    await pickColumn(page, copy.imports.to.row('EUR'), 'wise:eur')

    await expect
      .poll(() => page.getByText(copy.imports.preview.someKnown('each.csv', 6, 2)).count())
      .toBe(1)
    await expect.poll(() => confirm(page, ['wise:czk', 'wise:cad', 'wise:eur']).count()).toBe(1)
  })

  test('moves the list when Into changes to another currency', async () => {
    const { page } = await launch(aHome())
    await addAccount(page, 'jar:cad', 'bank', 'CAD')
    await threeAccounts(page)
    await eachReady(page)
    await pickColumn(page, copy.imports.to.row('CAD'), 'jar:cad')

    await pickColumn(page, copy.imports.account.label, 'wise:cad')
    await toSetup(page, rowSelect(page, 'CZK'))
    await expect.poll(() => rowSelect(page, 'CAD').count()).toBe(0)
    await expect
      .poll(() => selectedOption(page, copy.imports.to.row('CZK'), 'wise:czk').count())
      .toBe(1)
    await toRows(page)
    await expect
      .poll(async () => (await cellsAt(page, 'Bakery'))[1])
      .not.toContain(copy.imports.preview.other('CZK', 'CAD'))
    await expect.poll(async () => (await cellsAt(page, 'Bakery'))[2]).toBe('250.00 CZK')
    await expect.poll(() => confirm(page, ['wise:cad', 'wise:czk', 'wise:eur']).count()).toBe(1)

    await pickColumn(page, copy.imports.account.label, 'wise:czk')
    await toSetup(page, rowSelect(page, 'CAD'))
    await expect
      .poll(() => selectedOption(page, copy.imports.to.row('CAD'), 'jar:cad').count())
      .toBe(1)
    await expect.poll(() => descriptionOf(rowSelect(page, 'CAD'))).toBe('')
  })

  test('forgets a picked account when its adding is undone while the file is open', async () => {
    const { page, press } = await launch(aHome())
    await addAccount(page, 'wise:cad', 'bank', 'CAD')
    await onImport(page)
    await addAccount(page, 'wise:eur', 'bank', 'EUR')
    await goTo(page, 'Import')
    await eachReady(page)
    await pickColumn(page, copy.imports.to.row('CAD'), 'wise:cad')
    await pickColumn(page, copy.imports.to.row('EUR'), 'wise:eur')

    await goTo(page, 'Accounts')
    press('ctrl+z')
    await expect
      .poll(async () => (await accountLines(page)).some((line) => line.includes(':eur')))
      .toBe(false)
    await goTo(page, 'Import')

    await toSetup(page, rowSelect(page, 'EUR'))
    await expect
      .poll(() =>
        selectedOption(page, copy.imports.to.row('EUR'), copy.imports.account.choose).count(),
      )
      .toBe(1)
    await toRows(page)
    await expect.poll(() => page.getByText(copy.imports.waits.accounts(['EUR'])).count()).toBe(1)
    await expect.poll(() => confirm(page, ['wise:czk', 'wise:cad']).count()).toBe(0)
  })

  test('starts the accounts step on the first currency’s account and picks it by letter', async () => {
    const { page } = await launch(aHome())
    await threeAccounts(page)
    await eachReady(page)
    await toSetup(page, rowSelect(page, 'CAD'))

    await expect.poll(() => focusedId(page)).toBe('import-to-cad')
    await page.keyboard.press('w')
    await expect
      .poll(() => selectedOption(page, copy.imports.to.row('CAD'), 'wise:cad').count())
      .toBe(1)
    await toRows(page)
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

    await expect
      .poll(() =>
        page.getByRole('button', { name: copy.imports.confirm('wise:czk'), exact: true }).count(),
      )
      .toBe(1)
    await toSetup(page)
    await expect.poll(() => theList(page).count()).toBe(0)
  })
})

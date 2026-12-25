// Importing a plain file asks only the four pickers it needs, with the rest in groups that open.

import type { Page } from 'playwright-core'
import { describe, expect, test } from 'vitest'
import { copy } from '../copy'
import { addAccount, aHome, focusedId, focusedText, goTo, launch, twoFrames } from './app'
import {
  cellsAt,
  dropFile,
  eachReady,
  eachWritten,
  mapTo,
  onImport,
  owedSwitch,
  pickColumn,
  region,
  selectedOption,
  threeAccounts,
  toSetup,
} from './statement'

const CHEQUING = [
  'Date,Amount,Description,Balance',
  '2026-07-14,-12.50,Coffee,100.00',
  '2026-07-15,40.00,Salary,140.00',
].join('\n')
const CARD =
  'Date,Amount,Description\n2026-07-14,12.50,Coffee\n2026-07-15,3.00,Tea\n2026-07-16,-40.00,Payment'
const FEE = 'Date,Amount,Description,Charge\n2026-07-14,-12.50,Coffee,0.50\n2026-07-15,-3.00,Tea,'

const line = (page: Page, name: string) => region(page).locator('summary', { hasText: name })

const lineText = async (page: Page, name: string): Promise<string> =>
  (await line(page, name).textContent())?.trim() ?? ''

const isOpen = (page: Page, name: string) =>
  line(page, name).evaluate((element) => (element.parentElement as HTMLDetailsElement).open)

async function toggleLine(page: Page, name: string): Promise<void> {
  await line(page, name).focus()
  await page.keyboard.press('Enter')
}

describe('Import, the pickers in groups', () => {
  test('asks only the four pickers a plain file needs, with every group closed', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await dropFile(page, 'chequing.csv', CHEQUING)

    for (const label of [
      copy.imports.account.label,
      copy.imports.columns.date,
      copy.imports.columns.amount,
      copy.imports.columns.description,
    ]) {
      await expect.poll(() => region(page).getByRole('combobox', { name: label }).count()).toBe(1)
    }
    await expect.poll(() => region(page).getByRole('combobox').count()).toBe(4)
    for (const name of [
      copy.imports.groups.currencies,
      copy.imports.groups.direction,
      copy.imports.groups.status,
    ]) {
      await expect.poll(async () => await lineText(page, name)).toBe(name)
    }

    await mapTo(page, 'wise:czk')
    await expect
      .poll(() =>
        region(page)
          .getByRole('button', { name: copy.imports.confirm('wise:czk'), exact: true })
          .count(),
      )
      .toBe(1)
    await expect.poll(() => region(page).locator('details[open]').count()).toBe(0)
  })

  test('keeps the switch checked on a card account and every group closed', async () => {
    const { page } = await launch(aHome())
    await addAccount(page, 'visa', 'card', 'CZK')
    await goTo(page, 'Import')
    await dropFile(page, 'card.csv', CARD)

    await expect.poll(() => owedSwitch(page).count()).toBe(1)
    await expect.poll(() => owedSwitch(page).isChecked()).toBe(true)
    await mapTo(page, 'visa')
    await expect
      .poll(() =>
        region(page)
          .getByRole('button', { name: copy.imports.confirm('visa'), exact: true })
          .count(),
      )
      .toBe(1)
    await expect.poll(() => region(page).locator('details[open]').count()).toBe(0)
  })

  test('closing groups keeps their answers and lists the picks on their lines', async () => {
    const { page } = await launch(aHome())
    await threeAccounts(page)
    await eachReady(page)
    await toSetup(page)
    await toggleLine(page, copy.imports.groups.currencies)
    await toggleLine(page, copy.imports.groups.direction)
    await expect.poll(() => isOpen(page, copy.imports.groups.currencies)).toBe(false)
    await expect.poll(() => isOpen(page, copy.imports.groups.direction)).toBe(false)
    await expect
      .poll(() =>
        page.getByRole('combobox', { name: copy.imports.columns.currency, exact: true }).count(),
      )
      .toBe(0)

    await expect
      .poll(async () => await lineText(page, copy.imports.groups.currencies))
      .toBe(
        copy.imports.groups.picked(copy.imports.groups.currencies, [
          copy.imports.columns.currency,
          copy.imports.columns.paid,
          copy.imports.columns.paidIn,
          copy.imports.columns.fee,
        ]),
      )
    await expect
      .poll(async () => await lineText(page, copy.imports.groups.direction))
      .toBe(
        copy.imports.groups.picked(copy.imports.groups.direction, [copy.imports.columns.direction]),
      )
    await pickColumn(page, copy.imports.to.row('CAD'), 'wise:cad')
    await expect
      .poll(async () => (await cellsAt(page, 'Museum'))[1] ?? '')
      .toContain(copy.imports.preview.paid)
    await expect
      .poll(async () => (await cellsAt(page, 'Museum'))[1] ?? '')
      .toContain(copy.imports.preview.fee)
    await eachWritten(page)
  })

  test('refuses to close a group whose fee answer still waits, keeping the cursor on its line', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await dropFile(page, 'fee.csv', FEE)
    await mapTo(page, 'wise:czk')
    await toSetup(page)
    await toggleLine(page, copy.imports.groups.currencies)
    await pickColumn(page, copy.imports.columns.fee, 'Charge')
    await expect
      .poll(() => selectedOption(page, copy.imports.fee.label, copy.imports.fee.choose).count())
      .toBe(1)

    await line(page, copy.imports.groups.currencies).evaluate((element) => {
      const details = element.parentElement as HTMLDetailsElement
      let count = 0
      details.addEventListener('toggle', () => {
        count += 1
      })
      ;(window as unknown as { groupToggles: () => number }).groupToggles = () => count
    })
    const toggles = () =>
      page.evaluate(() => (window as unknown as { groupToggles: () => number }).groupToggles())

    await line(page, copy.imports.groups.currencies).focus()
    await page.keyboard.press('Enter')
    await twoFrames(page)
    await expect.poll(() => isOpen(page, copy.imports.groups.currencies)).toBe(true)
    await expect.poll(toggles).toBe(0)
    await expect
      .poll(() => page.getByRole('combobox', { name: copy.imports.fee.label, exact: true }).count())
      .toBe(1)
    await expect
      .poll(() => focusedText(page))
      .toBe(copy.imports.groups.picked(copy.imports.groups.currencies, [copy.imports.columns.fee]))

    await line(page, copy.imports.groups.currencies).click()
    await twoFrames(page)
    await expect.poll(toggles).toBe(0)
    await expect.poll(() => isOpen(page, copy.imports.groups.currencies)).toBe(true)
    await expect
      .poll(() => focusedText(page))
      .toBe(copy.imports.groups.picked(copy.imports.groups.currencies, [copy.imports.columns.fee]))
  })

  test('tabs through the first line and a group, then each group line in order', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await dropFile(page, 'chequing.csv', CHEQUING)
    await page.getByRole('combobox', { name: copy.imports.account.label, exact: true }).focus()

    for (const id of ['import-date', 'import-amount', 'import-description', 'import-liability']) {
      await page.keyboard.press('Tab')
      await expect.poll(() => focusedId(page)).toBe(id)
    }
    await page.keyboard.press('Tab')
    await expect.poll(() => focusedText(page)).toBe(copy.imports.groups.currencies)
    await page.keyboard.press('Enter')
    for (const id of [
      'import-currency',
      'import-paid',
      'import-paid-in',
      'import-fee',
      'import-fee-in',
    ]) {
      await page.keyboard.press('Tab')
      await expect.poll(() => focusedId(page)).toBe(id)
    }
    await page.keyboard.press('Tab')
    await expect.poll(() => focusedText(page)).toBe(copy.imports.groups.direction)
    await page.keyboard.press('Tab')
    await expect.poll(() => focusedText(page)).toBe(copy.imports.groups.status)
  })

  test('keeps the cursor on the line after closing a group with Shift+Tab from its first picker', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await dropFile(page, 'chequing.csv', CHEQUING)
    await toggleLine(page, copy.imports.groups.currencies)
    await page.getByRole('combobox', { name: copy.imports.columns.currency, exact: true }).focus()
    await expect.poll(() => focusedId(page)).toBe('import-currency')

    await page.keyboard.press('Shift+Tab')
    await expect.poll(() => focusedText(page)).toBe(copy.imports.groups.currencies)
    await page.keyboard.press('Enter')
    await twoFrames(page)
    await expect.poll(() => isOpen(page, copy.imports.groups.currencies)).toBe(false)
    await expect
      .poll(() =>
        page.getByRole('combobox', { name: copy.imports.columns.currency, exact: true }).count(),
      )
      .toBe(0)
    await expect.poll(() => focusedText(page)).toBe(copy.imports.groups.currencies)
  })

  test('Tab during a closing group skips its pickers and stays on the next line', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await dropFile(page, 'chequing.csv', CHEQUING)
    await line(page, copy.imports.groups.currencies).focus()
    await page.keyboard.press('Enter')
    await page.keyboard.press('Enter')
    await page.keyboard.press('Tab')
    await expect.poll(() => focusedText(page)).toBe(copy.imports.groups.direction)
    await expect.poll(() => isOpen(page, copy.imports.groups.currencies)).toBe(false)
    // The closed group's pickers are still drawn until the fold has shrunk.
    await expect.poll(() => region(page).locator('#import-currency').isVisible()).toBe(false)
    await expect.poll(() => focusedText(page)).toBe(copy.imports.groups.direction)
  })

  test('a new file closes every group and clears the first line', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await dropFile(page, 'chequing.csv', CHEQUING)
    await mapTo(page, 'wise:czk')
    await toSetup(page)
    await toggleLine(page, copy.imports.groups.currencies)
    await expect
      .poll(() =>
        page.getByRole('combobox', { name: copy.imports.columns.currency, exact: true }).count(),
      )
      .toBe(1)

    await dropFile(page, 'chequing.csv', CHEQUING)
    await expect
      .poll(() =>
        page.getByRole('combobox', { name: copy.imports.columns.currency, exact: true }).count(),
      )
      .toBe(0)
    for (const name of [
      copy.imports.groups.currencies,
      copy.imports.groups.direction,
      copy.imports.groups.status,
    ]) {
      await expect.poll(async () => await lineText(page, name)).toBe(name)
    }
    await expect
      .poll(() =>
        selectedOption(page, copy.imports.columns.date, copy.imports.columns.choose).count(),
      )
      .toBe(1)
  })

  test('a new file leaves the cursor on a first line picker', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await dropFile(page, 'chequing.csv', CHEQUING)
    await mapTo(page, 'wise:czk')
    await toSetup(page)
    await page.getByRole('combobox', { name: copy.imports.columns.date, exact: true }).focus()
    await expect.poll(() => focusedId(page)).toBe('import-date')

    await dropFile(page, 'chequing.csv', CHEQUING)
    await expect
      .poll(() =>
        selectedOption(page, copy.imports.columns.date, copy.imports.columns.choose).count(),
      )
      .toBe(1)
    await expect.poll(() => focusedId(page)).toBe('import-date')
  })

  test('a new file puts the cursor on the line of the group it closes', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await dropFile(page, 'chequing.csv', CHEQUING)
    await mapTo(page, 'wise:czk')
    await toSetup(page)
    await toggleLine(page, copy.imports.groups.currencies)
    await page.getByRole('combobox', { name: copy.imports.columns.currency, exact: true }).focus()
    await expect.poll(() => focusedId(page)).toBe('import-currency')

    await dropFile(page, 'chequing.csv', CHEQUING)
    await expect
      .poll(() =>
        page.getByRole('combobox', { name: copy.imports.columns.currency, exact: true }).count(),
      )
      .toBe(0)
    await expect.poll(() => focusedText(page)).toBe(copy.imports.groups.currencies)
  })

  test('a long closed line wraps inside the mapping at the narrowest window', async () => {
    const { page } = await launch(aHome())
    await page.setViewportSize({ width: 360, height: 700 })
    await threeAccounts(page)
    await eachReady(page)
    await toSetup(page)
    await toggleLine(page, copy.imports.groups.currencies)

    const text = copy.imports.groups.picked(copy.imports.groups.currencies, [
      copy.imports.columns.currency,
      copy.imports.columns.paid,
      copy.imports.columns.paidIn,
      copy.imports.columns.fee,
    ])
    const closed = line(page, text)
    await expect.poll(() => closed.count()).toBe(1)
    const box = await closed.boundingBox()
    const area = await region(page).boundingBox()
    if (box === null || area === null) throw new Error('expected boxes')
    expect(box.x + box.width).toBeLessThanOrEqual(area.x + area.width)
    expect(box.x + box.width).toBeLessThanOrEqual(360)
  })
})

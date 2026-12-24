// Importing a statement over one already imported: the preview marks the rows there, and
// offers no import when none is new.

import type { Page } from 'playwright-core'
import { describe, expect, test } from 'vitest'
import { copy } from '../copy'
import { addAccount, aHome, cellsOf, goTo, launch, rows, writeDown } from './app'
import {
  confirm,
  confirmJuly,
  dropFile,
  JULY,
  mapTo,
  onImport,
  region,
  sideYes,
  table,
} from './statement'

const JULY_ON =
  'Date,Amount,Description\n2026-07-15,1500,Salary\n2026-07-16,-80.00,Rent\n2026-07-17,-3.00,Tea'
const SALARY = 'Date,Amount,Description\n2026-07-15,1500,Salary'

const markedIn = async (page: Page) => {
  const all = await cellsOf(table(page).locator('tbody tr'))
  return all.map((cells) => [
    (cells[1] ?? '').split(copy.imports.preview.known)[0]?.trim(),
    (cells[1] ?? '').includes(copy.imports.preview.known),
  ])
}

describe('Import, a statement already imported', () => {
  test('says nothing is new when July is imported again and leaves its two rows', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await confirmJuly(page)

    await dropFile(page, 'july.csv', JULY)
    await mapTo(page, 'wise:czk')

    await expect
      .poll(() => page.getByText(copy.imports.preview.nothingNew('july.csv', 2)).count())
      .toBe(1)
    await expect.poll(() => confirm(page).count()).toBe(0)
    await goTo(page, 'Ledger')
    await expect.poll(() => rows(page)).toHaveLength(2)
  })

  test('marks the rows imported before and counts them in the summary', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await confirmJuly(page)

    await dropFile(page, 'july-on.csv', JULY_ON)
    await mapTo(page, 'wise:czk')

    await expect
      .poll(() => page.getByText(copy.imports.preview.someKnown('july-on.csv', 3, 1)).count())
      .toBe(1)
    await expect
      .poll(() => markedIn(page))
      .toEqual([
        ['Salary', true],
        ['Rent', false],
        ['Tea', false],
      ])
  })

  test('keeps a nothing-new preview when another place writes a spend', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await confirmJuly(page)
    await dropFile(page, 'july.csv', JULY)
    await mapTo(page, 'wise:czk')
    await expect
      .poll(() => page.getByText(copy.imports.preview.nothingNew('july.csv', 2)).count())
      .toBe(1)

    await page.evaluate(
      ({ label, words }) => {
        const seen = { confirm: false }
        ;(window as unknown as { seen: typeof seen }).seen = seen
        const check = () => {
          for (const place of document.querySelectorAll('section[aria-label]')) {
            if (place.getAttribute('aria-label') !== label) continue
            for (const button of place.querySelectorAll('button')) {
              if (button.textContent?.trim() === words) seen.confirm = true
            }
          }
        }
        new MutationObserver(check).observe(document, { childList: true, subtree: true })
        check()
      },
      { label: copy.imports.title, words: copy.imports.confirm('wise:czk') },
    )

    await goTo(page, 'Ledger')
    await writeDown(page, '4', 'Tea')
    await expect.poll(() => rows(page)).toHaveLength(3)

    await goTo(page, 'Import')
    expect(
      await page.evaluate(() => (window as unknown as { seen: { confirm: boolean } }).seen.confirm),
    ).toBe(false)
    await expect
      .poll(() => page.getByText(copy.imports.preview.nothingNew('july.csv', 2)).count())
      .toBe(1)
  })

  test('closes a nothing-new preview on Esc and shows the imports list', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await confirmJuly(page)
    await dropFile(page, 'july.csv', JULY)
    await mapTo(page, 'wise:czk')
    await expect
      .poll(() => page.getByText(copy.imports.preview.nothingNew('july.csv', 2)).count())
      .toBe(1)

    await page.keyboard.press('Escape')

    await expect.poll(() => table(page).count()).toBe(0)
    await expect
      .poll(() =>
        region(page).getByRole('button', { name: copy.imports.drop.prompt, exact: true }).count(),
      )
      .toBe(1)
    const list = page.getByRole('listbox', { name: copy.imports.list.label })
    await expect.poll(() => list.getByRole('option').count()).toBe(1)
    await expect.poll(() => list.getByRole('option').innerText()).toContain('july.csv')
  })

  test('leaves a preview with new rows alone on Esc', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await confirmJuly(page)
    await dropFile(page, 'july-on.csv', JULY_ON)
    await mapTo(page, 'wise:czk')
    await expect
      .poll(() => page.getByText(copy.imports.preview.someKnown('july-on.csv', 3, 1)).count())
      .toBe(1)

    await page.keyboard.press('Escape')

    await expect.poll(() => table(page).count()).toBe(1)
    await expect.poll(() => confirm(page).count()).toBe(1)
  })

  test('mutes the amounts of a row imported before', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await confirmJuly(page)
    await dropFile(page, 'july-on.csv', JULY_ON)
    await mapTo(page, 'wise:czk')
    const row = table(page).locator('tbody tr').filter({ hasText: 'Salary' })
    const words = row.getByText(copy.imports.preview.known, { exact: true })
    await expect.poll(() => words.count()).toBe(1)

    await expect
      .poll(async () => {
        const [amount, mark] = await Promise.all([
          row.locator('[data-money=figure]').evaluate((el) => getComputedStyle(el).color),
          words.evaluate((el) => getComputedStyle(el).color),
        ])
        return amount === mark
      })
      .toBe(true)
  })

  test('marks what each account holds for July and offers its own import', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await addAccount(page, 'savings', 'bank', 'CZK')
    await goTo(page, 'Import')
    await confirmJuly(page)
    await dropFile(page, 'salary.csv', SALARY)
    await mapTo(page, 'savings')
    await expect.poll(() => page.getByText(copy.imports.waits.side(false, 1)).count()).toBe(1)
    await sideYes(page).click()
    const savingsConfirm = page.getByRole('button', {
      name: copy.imports.confirm('savings'),
      exact: true,
    })
    await expect.poll(() => savingsConfirm.count()).toBe(1)
    await savingsConfirm.click()
    await expect
      .poll(() =>
        page
          .getByRole('button', {
            name: copy.imports.written('salary.csv', 'savings', {
              written: 1,
              skipped: 0,
              other: 0,
            }),
            exact: true,
          })
          .count(),
      )
      .toBe(1)

    await dropFile(page, 'july.csv', JULY)
    await mapTo(page, 'wise:czk')
    await expect
      .poll(() => page.getByText(copy.imports.preview.nothingNew('july.csv', 2)).count())
      .toBe(1)
    await expect.poll(() => confirm(page).count()).toBe(0)

    await page
      .getByRole('combobox', { name: copy.imports.account.label })
      .selectOption({ label: 'savings' })
    await expect
      .poll(() => page.getByText(copy.imports.preview.someKnown('july.csv', 2, 1)).count())
      .toBe(1)
    await expect
      .poll(() => markedIn(page))
      .toEqual([
        ['Coffee', false],
        ['Salary', true],
      ])
    await expect.poll(() => savingsConfirm.count()).toBe(1)
  })
})

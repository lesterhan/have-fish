// Importing a statement over one already imported: the preview marks the rows there, and
// offers no import when none is new.

import { describe, expect, test } from 'vitest'
import { copy } from '../copy'
import { addAccount, aHome, cellsOf, goTo, launch, rows } from './app'
import { confirm, confirmJuly, dropFile, JULY, mapTo, onImport, table } from './statement'

const JULY_ON =
  'Date,Amount,Description\n2026-07-15,1500,Salary\n2026-07-16,-80.00,Rent\n2026-07-17,-3.00,Tea'
const SALARY = 'Date,Amount,Description\n2026-07-15,1500,Salary'

const markedIn = async (page: Parameters<typeof table>[0]) => {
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

  test('marks what each account holds for July and offers its own import', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await addAccount(page, 'savings', 'bank', 'CZK')
    await goTo(page, 'Import')
    await confirmJuly(page)
    await dropFile(page, 'salary.csv', SALARY)
    await mapTo(page, 'savings')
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

// Importing a file again after removing or undoing its import: the preview, the rows, Ctrl+Z.

import type { Page } from 'playwright-core'
import { describe, expect, test } from 'vitest'
import { copy } from '../copy'
import { aHome, goTo, launch, rows, selectedRow } from './app'
import { importLines, importOptions, pressDelete } from './imports-list'
import { cellsAt, confirm, confirmJuly, dropFile, JULY, mapTo, onImport, region } from './statement'

async function removeAndDrop(page: Page): Promise<void> {
  await pressDelete(page, 'july.csv')
  await expect.poll(() => importOptions(page).count()).toBe(0)
  await dropFile(page, 'july.csv', JULY)
  await mapTo(page, 'wise:czk')
}

describe('Import, a file again', () => {
  test('writes a removed file’s rows again under a new import and one line', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await confirmJuly(page)
    await removeAndDrop(page)
    await expect.poll(() => confirm(page).count()).toBe(1)
    await confirm(page).click()
    const words = copy.imports.written('july.csv', 'wise:czk', {
      written: 2,
      skipped: 0,
      other: 0,
    })

    await expect
      .poll(() => region(page).getByRole('button', { name: words, exact: true }).count())
      .toBe(1)
    await expect
      .poll(async () => (await importLines(page)).find((line) => line.includes('july.csv')) ?? '')
      .toContain(copy.imports.list.left(2))
    expect(await importLines(page)).toHaveLength(1)
  })

  test('takes the new import back on Ctrl+Z and the removed import back on the next', async () => {
    const { page, press } = await launch(aHome())
    await onImport(page)
    await confirmJuly(page)
    await removeAndDrop(page)
    await expect.poll(() => confirm(page).count()).toBe(1)
    await confirm(page).click()
    const words = copy.imports.written('july.csv', 'wise:czk', {
      written: 2,
      skipped: 0,
      other: 0,
    })
    await expect
      .poll(() => region(page).getByRole('button', { name: words, exact: true }).count())
      .toBe(1)

    press('ctrl+z')
    await goTo(page, 'Ledger')
    await expect.poll(() => rows(page)).toEqual([])
    press('ctrl+z')
    await goTo(page, 'Import')

    await expect
      .poll(async () => (await importLines(page)).find((line) => line.includes('july.csv')) ?? '')
      .toContain(copy.imports.list.left(2))
    expect(await importLines(page)).toHaveLength(1)
  })

  test('keeps a row deleted by hand imported before while writing the rest', async () => {
    const { page, press } = await launch(aHome())
    await onImport(page)
    await confirmJuly(page)
    await goTo(page, 'Ledger')
    await page.locator('ol[aria-label=Ledger]').focus()
    await page.keyboard.press('End')
    await expect.poll(async () => await selectedRow(page).innerText()).toContain('Coffee')
    press('Delete')
    await expect.poll(() => rows(page)).toHaveLength(1)
    await goTo(page, 'Import')
    await removeAndDrop(page)

    await expect
      .poll(() => page.getByText(copy.imports.preview.someKnown('july.csv', 2, 1)).count())
      .toBe(1)
    await expect
      .poll(async () => (await cellsAt(page, 'Coffee'))[1])
      .toContain(copy.imports.preview.known)
    await expect
      .poll(async () => (await cellsAt(page, 'Salary'))[1])
      .not.toContain(copy.imports.preview.known)
    await expect.poll(() => confirm(page).count()).toBe(1)
    await confirm(page).click()
    const words = copy.imports.written('july.csv', 'wise:czk', {
      written: 1,
      skipped: 1,
      other: 0,
    })
    await expect
      .poll(() => region(page).getByRole('button', { name: words, exact: true }).count())
      .toBe(1)
    await goTo(page, 'Ledger')

    await expect.poll(() => rows(page)).toHaveLength(1)
    expect(await rows(page)).toEqual([expect.stringContaining(' | Salary | ')])
  })

  test('writes an undone import’s rows again after Ctrl+Z', async () => {
    const { page, press } = await launch(aHome())
    await onImport(page)
    await confirmJuly(page)

    press('ctrl+z')
    await goTo(page, 'Ledger')
    await expect.poll(() => rows(page)).toEqual([])
    await goTo(page, 'Import')
    await confirmJuly(page)
    await goTo(page, 'Ledger')

    await expect.poll(() => rows(page)).toHaveLength(2)
    const shown = await rows(page)
    expect(shown.find((line) => line.includes(' | Coffee | '))).toBeDefined()
    expect(shown.find((line) => line.includes(' | Salary | '))).toBeDefined()
  })
})

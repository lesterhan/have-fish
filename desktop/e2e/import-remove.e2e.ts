// Removing an import's file: Delete on a line or the opened import's button, the ask, Ctrl+Z.

import type { Locator, Page } from 'playwright-core'
import { describe, expect, test } from 'vitest'
import { copy } from '../copy'
import {
  aHome,
  focusedLabel,
  focusedText,
  fromLine,
  goTo,
  launch,
  openChip,
  openSelected,
  rows,
  selectedRow,
  toastIn,
} from './app'
import { eachReady, eachWritten, threeAccounts } from './each'
import {
  importLines,
  importOptions,
  importsList,
  openImport,
  pressDelete,
  selectedLine,
} from './imports-list'
import {
  AUG,
  augWords,
  cellsAt,
  confirmFile,
  confirmJuly,
  dropFile,
  homeWithFood,
  JULY,
  mapTo,
  onImport,
  refile,
  region,
} from './statement'

const ASKS = copy.imports.remove.ask('', 1, []).replace('1 row', '').trim()

const removeNotice = (page: Page): Locator =>
  region(page).getByRole('alert').filter({ hasText: ASKS })

const fileAndAccount = async (page: Page) =>
  (await importLines(page)).map((line) => {
    const [file = '', account = ''] = line.split(' | ')
    return `${file} ${account}`
  })

describe('Import, removing an import', () => {
  test('removes the import on Delete and leaves the drop target holding the cursor', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await confirmJuly(page)
    await importsList(page).focus()
    await expect
      .poll(async () => await selectedLine(importsList(page)).locator('kbd').allInnerTexts())
      .toContain('Delete')

    await page.keyboard.press('Delete')

    await expect.poll(() => importsList(page).count()).toBe(0)
    await expect.poll(() => focusedLabel(page)).toBe('BUTTON')
    await expect
      .poll(() => focusedText(page))
      .toContain(copy.imports.written('july.csv', 'wise:czk', { written: 2, skipped: 0, other: 0 }))
    await goTo(page, 'Ledger')
    await expect.poll(() => rows(page)).toEqual([])
  })

  test('shows no toast when a removal changed one account', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await confirmJuly(page)
    await pressDelete(page, 'july.csv')
    await expect
      .poll(() => focusedText(page))
      .toContain(copy.imports.written('july.csv', 'wise:czk', { written: 2, skipped: 0, other: 0 }))

    expect(await toastIn(page).innerText()).toBe('')
  })

  test('keeps a gap between the Enter and Delete hints', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await confirmJuly(page)
    await importsList(page).focus()
    const line = selectedLine(importsList(page))
    const enter = line.getByText(copy.imports.list.open, { exact: true }).locator('..')
    const remove = line.getByText(copy.imports.remove.action, { exact: true }).locator('..')
    await expect.poll(() => enter.boundingBox()).not.toBeNull()
    const enterBox = await enter.boundingBox()
    const deleteBox = await remove.boundingBox()
    if (enterBox === null || deleteBox === null) throw new Error('expected both hints')

    expect(deleteBox.x - (enterBox.x + enterBox.width)).toBeGreaterThanOrEqual(4)
  })

  test('ctrl+z brings a removed import back on Import, selected', async () => {
    const { page, press } = await launch(aHome())
    await onImport(page)
    await confirmJuly(page)
    await pressDelete(page, 'july.csv')
    await expect.poll(() => importsList(page).count()).toBe(0)

    press('ctrl+z')

    await expect.poll(() => region(page).locator('h1').innerText()).toBe(copy.imports.title)
    await expect
      .poll(async () => (await importLines(page)).find((line) => line.includes('july.csv')) ?? '')
      .toContain(copy.imports.list.left(2))
    await expect.poll(() => selectedLine(importsList(page)).innerText()).toContain('july.csv')
  })

  test('selects the line below a removed import', async () => {
    const { page } = await launch(aHome())
    await threeAccounts(page)
    await confirmJuly(page)
    await eachReady(page)
    await eachWritten(page)
    await confirmFile(page, 'aug.csv', AUG, augWords)
    await expect
      .poll(() => fileAndAccount(page))
      .toEqual([
        'aug.csv wise:czk',
        'each.csv wise:czk',
        'each.csv wise:cad',
        'each.csv wise:eur',
        'july.csv wise:czk',
      ])

    await pressDelete(page, 'each.csv', 'wise:cad')

    await expect.poll(() => fileAndAccount(page)).toEqual(['aug.csv wise:czk', 'july.csv wise:czk'])
    await expect.poll(() => selectedLine(importsList(page)).innerText()).toContain('july.csv')
    await expect.poll(() => focusedLabel(page)).toBe(copy.imports.list.label)
  })

  test('selects the line above when the last import is removed', async () => {
    const { page } = await launch(aHome())
    await threeAccounts(page)
    await confirmJuly(page)
    await eachReady(page)
    await eachWritten(page)
    await confirmFile(page, 'aug.csv', AUG, augWords)
    await expect
      .poll(() => fileAndAccount(page))
      .toEqual([
        'aug.csv wise:czk',
        'each.csv wise:czk',
        'each.csv wise:cad',
        'each.csv wise:eur',
        'july.csv wise:czk',
      ])

    await pressDelete(page, 'july.csv')

    await expect
      .poll(() => fileAndAccount(page))
      .toEqual(['aug.csv wise:czk', 'each.csv wise:czk', 'each.csv wise:cad', 'each.csv wise:eur'])
    await expect.poll(() => selectedLine(importsList(page)).innerText()).toContain('wise:eur')
  })

  test('asks before removing an import with a sorted row', async () => {
    const { page } = await launch(homeWithFood())
    await onImport(page)
    await confirmJuly(page)
    await goTo(page, 'Ledger')
    await refile(page, 'Coffee')
    await goTo(page, 'Import')

    await pressDelete(page, 'july.csv')

    await expect
      .poll(() => removeNotice(page).innerText())
      .toContain(copy.imports.remove.ask('july.csv', 1, ['wise:czk']))
    await expect.poll(() => focusedText(page)).toBe(copy.imports.remove.confirm(1))
    await expect
      .poll(async () => (await importLines(page)).some((line) => line.includes('july.csv')))
      .toBe(true)
  })

  test('Enter on the ask removes the import and its rows', async () => {
    const { page } = await launch(homeWithFood())
    await onImport(page)
    await confirmJuly(page)
    await goTo(page, 'Ledger')
    await refile(page, 'Coffee')
    await goTo(page, 'Import')
    await pressDelete(page, 'july.csv')
    await expect.poll(() => removeNotice(page).count()).toBe(1)

    await page.keyboard.press('Enter')

    await expect.poll(() => removeNotice(page).count()).toBe(0)
    await expect.poll(() => importsList(page).count()).toBe(0)
    await goTo(page, 'Ledger')
    await expect.poll(() => rows(page)).toEqual([])
  })

  test('Escape puts the ask away and keeps the import', async () => {
    const { page } = await launch(homeWithFood())
    await onImport(page)
    await confirmJuly(page)
    await goTo(page, 'Ledger')
    await refile(page, 'Coffee')
    await goTo(page, 'Import')
    await pressDelete(page, 'july.csv')
    await expect.poll(() => removeNotice(page).count()).toBe(1)

    await page.keyboard.press('Escape')

    await expect.poll(() => removeNotice(page).count()).toBe(0)
    await expect
      .poll(async () => (await importLines(page)).find((line) => line.includes('july.csv')) ?? '')
      .toContain(copy.imports.list.left(1))
    await expect.poll(() => focusedLabel(page)).toBe(copy.imports.list.label)
  })

  test('asks again with the new count after a row is sorted', async () => {
    const { page } = await launch(homeWithFood())
    await onImport(page)
    await confirmJuly(page)
    await goTo(page, 'Ledger')
    await refile(page, 'Coffee')
    await goTo(page, 'Import')
    await pressDelete(page, 'july.csv')
    await expect.poll(() => removeNotice(page).count()).toBe(1)

    await goTo(page, 'Ledger')
    await page.locator('ol[aria-label=Ledger]').focus()
    await page.keyboard.press('Home')
    await expect.poll(async () => await selectedRow(page).innerText()).toContain('Salary')
    await openSelected(page)
    await openChip(page, 'from')
    await page.keyboard.type('salary')
    await page.keyboard.press('Enter')
    await expect.poll(async () => await fromLine(page).textContent()).toContain('salary')
    await goTo(page, 'Import')
    await expect
      .poll(() => removeNotice(page).innerText())
      .toContain(copy.imports.remove.ask('july.csv', 1, ['wise:czk']))

    await page.getByRole('button', { name: copy.imports.remove.confirm(1), exact: true }).click()

    await expect
      .poll(() => removeNotice(page).innerText())
      .toContain(copy.imports.remove.ask('july.csv', 2, ['wise:czk']))
    await expect.poll(() => focusedText(page)).toBe(copy.imports.remove.confirm(2))
    await expect
      .poll(async () => (await importLines(page)).some((line) => line.includes('july.csv')))
      .toBe(true)
  })

  test('removes the opened import from its button', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await confirmJuly(page)
    await openImport(page, 'july.csv')

    await page.getByRole('button', { name: copy.imports.remove.action, exact: true }).click()

    await expect.poll(() => importsList(page).count()).toBe(0)
    await expect.poll(() => focusedLabel(page)).toBe('BUTTON')
    await expect
      .poll(() => focusedText(page))
      .toContain(copy.imports.written('july.csv', 'wise:czk', { written: 2, skipped: 0, other: 0 }))
    await goTo(page, 'Ledger')
    await expect.poll(() => rows(page)).toEqual([])
  })

  test('removes the whole file and names every account in the toast', async () => {
    const { page } = await launch(aHome())
    await threeAccounts(page)
    await eachReady(page)
    await eachWritten(page)
    await expect
      .poll(async () => (await importLines(page)).filter((line) => line.includes('each.csv')))
      .toHaveLength(3)

    await pressDelete(page, 'each.csv', 'wise:cad')

    await expect.poll(() => importsList(page).count()).toBe(0)
    await expect
      .poll(() => toastIn(page).innerText())
      .toContain(copy.imports.remove.done('each.csv', 7, ['wise:czk', 'wise:cad', 'wise:eur']))
    await expect.poll(() => region(page).getByRole('alert').count()).toBe(0)
  })

  test('ctrl+z brings the whole file back in its order with the line pressed selected', async () => {
    const { page, press } = await launch(aHome())
    await threeAccounts(page)
    await eachReady(page)
    await eachWritten(page)
    await pressDelete(page, 'each.csv', 'wise:cad')
    await expect.poll(() => importsList(page).count()).toBe(0)

    press('ctrl+z')

    await expect
      .poll(async () => (await importLines(page)).map((line) => line.split(' | ')[1]))
      .toEqual(['wise:czk', 'wise:cad', 'wise:eur'])
    await expect
      .poll(async () => (await importLines(page)).every((line) => line.includes('each.csv')))
      .toBe(true)
    await expect.poll(() => selectedLine(importsList(page)).innerText()).toContain('wise:cad')
  })

  test('shows a removed file’s rows as new on a later drop', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await confirmJuly(page)
    await confirmFile(page, 'aug.csv', AUG, augWords)
    await pressDelete(page, 'july.csv')
    await expect.poll(() => importOptions(page).count()).toBe(1)

    const julyWithTea = `${JULY}\n${AUG.slice(AUG.indexOf('\n') + 1)}`
    await dropFile(page, 'july.csv', julyWithTea)
    await mapTo(page, 'wise:czk')

    await expect
      .poll(() => page.getByText(copy.imports.preview.someKnown('july.csv', 3, 1)).count())
      .toBe(1)
    await expect
      .poll(async () => (await cellsAt(page, 'Tea'))[1])
      .toContain(copy.imports.preview.known)
    await expect
      .poll(async () => (await cellsAt(page, 'Coffee'))[1])
      .not.toContain(copy.imports.preview.known)
    await expect
      .poll(async () => (await cellsAt(page, 'Salary'))[1])
      .not.toContain(copy.imports.preview.known)
  })
})

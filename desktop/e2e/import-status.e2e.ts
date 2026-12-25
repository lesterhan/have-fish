// Importing a file whose status column says which payments went through: the rest left out.

import type { Locator, Page } from 'playwright-core'
import { describe, expect, test } from 'vitest'
import { copy } from '../copy'
import { aHome, cellsOf, focusedId, launch, rows, shownDay } from './app'
import {
  confirm,
  dropFile,
  mapTo,
  onImport,
  pickColumn,
  region,
  seeRows,
  table,
  toRows,
  toSetup,
} from './statement'

const PAID = [
  'Date,Amount,Description,Status',
  '2026-07-14,-12.50,Coffee,DONE',
  '2026-07-15,-40.00,Lamp,HELD',
  '2026-07-16,-8.00,Tea,VOID',
].join('\n')

const NOTES = [
  'Date,Amount,Description,Note,Status',
  ...Array.from(
    { length: 13 },
    (_, i) => `2026-07-${String(i + 1).padStart(2, '0')},-${i + 1}.00,Row ${i + 1},N${i + 1},DONE`,
  ),
].join('\n')

async function pickStatus(page: Page, column = 'Status'): Promise<void> {
  await pickColumn(page, copy.imports.columns.status, column)
}

async function sortWord(page: Page, word: string, label: string): Promise<void> {
  await pickColumn(page, word, label)
}

async function fileReady(page: Page, name = 'paid.csv', text = PAID): Promise<void> {
  await dropFile(page, name, text)
  await mapTo(page, 'wise:czk')
}

async function statusReady(page: Page, name = 'paid.csv', text = PAID): Promise<void> {
  await fileReady(page, name, text)
  await pickStatus(page)
}

async function sortedReady(page: Page, name = 'paid.csv', text = PAID): Promise<void> {
  await statusReady(page, name, text)
  await sortWord(page, 'DONE', copy.imports.status.through)
  await sortWord(page, 'HELD', copy.imports.status.out)
  await sortWord(page, 'VOID', copy.imports.status.out)
  await expect.poll(() => table(page).locator('tbody tr').count()).toBe(3)
}

async function shownOption(select: Locator): Promise<string> {
  return await select.evaluate(
    (element) => (element as HTMLSelectElement).selectedOptions[0]?.textContent?.trim() ?? '',
  )
}

describe('Import, a file with a status column', () => {
  test('starts at None and reads every row', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await fileReady(page)
    await toSetup(
      page,
      page.getByRole('combobox', { name: copy.imports.columns.status, exact: true }),
    )

    const status = page.getByRole('combobox', { name: copy.imports.columns.status, exact: true })
    await expect.poll(() => shownOption(status)).toBe(copy.imports.columns.noStatus)
    await expect
      .poll(() => page.getByRole('combobox', { name: 'DONE', exact: true }).count())
      .toBe(0)
    await toRows(page)
    await expect.poll(() => table(page).locator('tbody tr').count()).toBe(3)
    const cells = await cellsOf(table(page).locator('tbody tr'))
    expect(cells.map((row) => [row[0], row[2], row[3]])).toEqual([
      [shownDay('2026-07-14'), '12.50 CZK', ''],
      [shownDay('2026-07-15'), '40.00 CZK', ''],
      [shownDay('2026-07-16'), '8.00 CZK', ''],
    ])
  })

  test('shows each status word at Choose with no rows until all are sorted', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await statusReady(page)

    for (const word of ['DONE', 'HELD', 'VOID']) {
      const select = page.getByRole('combobox', { name: word, exact: true })
      await expect.poll(() => select.count()).toBe(1)
      await expect.poll(() => shownOption(select)).toBe(copy.imports.status.choose)
    }
    const missing = copy.imports.setup.missing(
      ['DONE', 'HELD', 'VOID'].map((word) => copy.imports.setup.word(word)),
    )
    await expect.poll(() => page.getByText(missing).count()).toBe(1)
    await seeRows(page).click()
    await expect.poll(() => table(page).locator('tbody tr').count()).toBe(0)
    await expect.poll(() => confirm(page).count()).toBe(0)
  })

  test('still shows no rows while one status word is at Choose', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await statusReady(page)
    await sortWord(page, 'DONE', copy.imports.status.through)
    await sortWord(page, 'HELD', copy.imports.status.out)

    const held = page.getByRole('combobox', { name: 'HELD', exact: true })
    await expect.poll(() => shownOption(held)).toBe(copy.imports.status.out)
    await expect
      .poll(() =>
        page.getByText(copy.imports.setup.missing([copy.imports.setup.word('VOID')])).count(),
      )
      .toBe(1)
    await seeRows(page).click()
    await expect.poll(() => table(page).locator('tbody tr').count()).toBe(0)
    await expect.poll(() => confirm(page).count()).toBe(0)
  })

  test('shows left-out rows in their places with why and counts them', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await sortedReady(page)

    const [coffee, lamp, tea] = await cellsOf(table(page).locator('tbody tr'))
    if (coffee === undefined || lamp === undefined || tea === undefined) {
      throw new Error('expected three rows')
    }
    expect(coffee[0]).toBe(shownDay('2026-07-14'))
    expect(coffee[1]).toBe('Coffee')
    expect(coffee[2]).toBe('12.50 CZK')
    expect(coffee[3]).toBe('')
    expect(lamp[1]).toContain(copy.imports.preview.notThrough('HELD'))
    expect(lamp[2]).toBe('')
    expect(lamp[3]).toBe('')
    expect(tea[1]).toContain(copy.imports.preview.notThrough('VOID'))
    await expect
      .poll(() =>
        page
          .getByText(
            copy.imports.preview.withNeither(copy.imports.preview.summary('paid.csv', 1), 2),
          )
          .count(),
      )
      .toBe(1)
  })

  test('writes only the rows that went through and says how many were left out', async () => {
    const { page, press } = await launch(aHome())
    await onImport(page)
    await sortedReady(page)
    const words = copy.imports.written('paid.csv', 'wise:czk', {
      written: 1,
      skipped: 0,
      other: 0,
      neither: 2,
    })

    await confirm(page).click()

    await expect
      .poll(() => region(page).getByRole('button', { name: words, exact: true }).count())
      .toBe(1)
    press('ctrl+1')
    await expect.poll(() => rows(page)).toEqual([`${shownDay('2026-07-14')} | Coffee | 12.50 CZK`])
  })

  test('shows every row left out and keeps Import when every word is out', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await statusReady(page)
    await sortWord(page, 'DONE', copy.imports.status.out)
    await sortWord(page, 'HELD', copy.imports.status.out)
    await sortWord(page, 'VOID', copy.imports.status.out)
    await expect.poll(() => table(page).locator('tbody tr').count()).toBe(3)

    const expected = [
      ['2026-07-14', 'Coffee', 'DONE'],
      ['2026-07-15', 'Lamp', 'HELD'],
      ['2026-07-16', 'Tea', 'VOID'],
    ] as const
    const cells = await cellsOf(table(page).locator('tbody tr'))
    expect(cells).toHaveLength(3)
    for (const [i, [date, description, word]] of expected.entries()) {
      const row = cells[i]
      if (row === undefined) throw new Error('expected three rows')
      expect(row[0]).toBe(shownDay(date))
      expect(row[1]).toContain(description)
      expect(row[1]).toContain(copy.imports.preview.notThrough(word))
      expect(row[2]).toBe('')
      expect(row[3]).toBe('')
    }
    await expect
      .poll(() =>
        page
          .getByText(
            copy.imports.preview.withNeither(copy.imports.preview.summary('paid.csv', 0), 3),
          )
          .count(),
      )
      .toBe(1)
    await expect.poll(() => confirm(page).count()).toBe(1)
  })

  test('writes nothing and says how many were left out when every word is out', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await statusReady(page)
    await sortWord(page, 'DONE', copy.imports.status.out)
    await sortWord(page, 'HELD', copy.imports.status.out)
    await sortWord(page, 'VOID', copy.imports.status.out)
    await expect.poll(() => confirm(page).count()).toBe(1)
    const words = copy.imports.written('paid.csv', 'wise:czk', {
      written: 0,
      skipped: 0,
      other: 0,
      neither: 3,
    })

    await confirm(page).click()

    await expect
      .poll(() => region(page).getByRole('button', { name: words, exact: true }).count())
      .toBe(1)
  })

  test('writes a row a later file says went through', async () => {
    const { page, press } = await launch(aHome())
    await onImport(page)
    await sortedReady(page)
    const firstWords = copy.imports.written('paid.csv', 'wise:czk', {
      written: 1,
      skipped: 0,
      other: 0,
      neither: 2,
    })
    await confirm(page).click()
    await expect
      .poll(() => region(page).getByRole('button', { name: firstWords, exact: true }).count())
      .toBe(1)

    await statusReady(page, 'later.csv', PAID.replace('HELD', 'DONE'))
    await sortWord(page, 'DONE', copy.imports.status.through)
    await sortWord(page, 'VOID', copy.imports.status.out)
    await expect
      .poll(() =>
        page
          .getByText(
            copy.imports.preview.withNeither(copy.imports.preview.someKnown('later.csv', 2, 1), 1),
          )
          .count(),
      )
      .toBe(1)
    const words = copy.imports.written('later.csv', 'wise:czk', {
      written: 1,
      skipped: 1,
      other: 0,
      neither: 1,
    })

    await confirm(page).click()

    await expect
      .poll(() => region(page).getByRole('button', { name: words, exact: true }).count())
      .toBe(1)
    press('ctrl+1')
    await expect
      .poll(() => rows(page))
      .toEqual([
        `${shownDay('2026-07-15')} | Lamp | 40.00 CZK`,
        `${shownDay('2026-07-14')} | Coffee | 12.50 CZK`,
      ])
  })

  test('reads every row again when Status goes back to None', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await sortedReady(page)
    await pickStatus(page, copy.imports.columns.noStatus)
    await toSetup(
      page,
      page.getByRole('combobox', { name: copy.imports.columns.status, exact: true }),
    )

    await expect
      .poll(() => page.getByRole('combobox', { name: 'DONE', exact: true }).count())
      .toBe(0)
    await toRows(page)
    await expect
      .poll(async () =>
        (await cellsOf(table(page).locator('tbody tr'))).map((cells) => [cells[2], cells[3]]),
      )
      .toEqual([
        ['12.50 CZK', ''],
        ['40.00 CZK', ''],
        ['8.00 CZK', ''],
      ])
    await expect
      .poll(() => page.getByText(copy.imports.preview.summary('paid.csv', 3)).count())
      .toBe(1)
  })

  test('reaches the status word selects by Tab from Status and picks by letter', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await statusReady(page)

    await page.getByRole('combobox', { name: copy.imports.columns.status, exact: true }).focus()
    await page.keyboard.press('Tab')
    await expect.poll(() => focusedId(page)).toBe('import-status-0')
    await page.keyboard.press('w')
    await expect
      .poll(() => shownOption(page.getByRole('combobox', { name: 'DONE', exact: true })))
      .toBe(copy.imports.status.through)
  })

  test('shows no day for a left-out row whose day can’t be read', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    const blank = PAID.replace('2026-07-15,-40.00,Lamp,HELD', ',-40.00,Lamp,HELD')
    await sortedReady(page, 'blank.csv', blank)

    const cells = await cellsOf(table(page).locator('tbody tr'))
    const lamp = cells[1]
    if (lamp === undefined) throw new Error('expected three rows')
    expect(lamp[0]).toBe('')
    expect(lamp[1]).toContain(copy.imports.preview.notThrough('HELD'))
    await expect.poll(() => confirm(page).count()).toBe(1)
  })

  test('says a status column holds more than twelve words and shows no rows', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await fileReady(page, 'notes.csv', NOTES)
    await pickStatus(page, 'Note')

    await expect.poll(() => page.getByText(copy.imports.status.more('Note', 12)).count()).toBe(1)
    await expect
      .poll(() => page.getByText(copy.imports.setup.missing([copy.imports.columns.status])).count())
      .toBe(1)
    await expect.poll(() => page.getByRole('combobox', { name: 'N1', exact: true }).count()).toBe(0)
    await seeRows(page).click()
    await expect.poll(() => table(page).locator('tbody tr').count()).toBe(0)
  })

  test('shows another column’s words again when it replaces too many', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await fileReady(page, 'notes.csv', NOTES)
    await pickStatus(page, 'Note')
    await expect.poll(() => page.getByText(copy.imports.status.more('Note', 12)).count()).toBe(1)

    await pickStatus(page)

    await expect.poll(() => page.getByText(copy.imports.status.more('Note', 12)).count()).toBe(0)
    const done = page.getByRole('combobox', { name: 'DONE', exact: true })
    await expect.poll(() => done.count()).toBe(1)
    await expect.poll(() => shownOption(done)).toBe(copy.imports.status.choose)
    await sortWord(page, 'DONE', copy.imports.status.through)
    await expect.poll(() => table(page).locator('tbody tr').count()).toBe(13)
  })
})

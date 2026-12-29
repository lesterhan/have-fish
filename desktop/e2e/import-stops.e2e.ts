// Importing a file whose rows stop it: why on each row, the one line in Import's place, and what
// is written once those lines are taken out.

import type { Page } from 'playwright-core'
import { describe, expect, test } from 'vitest'
import { copy } from '../copy'
import { accountLines, addAccount, aHome, focusedId, focusedText, goTo, launch } from './app'
import {
  barAt,
  cellsAt,
  confirm,
  dropFile,
  dropTarget,
  mapTo,
  noMoney,
  onImport,
  pickColumn,
  region,
  rowsBox,
  selectedOption,
  stepHeading,
  toSetup,
} from './statement'

const MONTH = [
  'Date,Amount,Currency,Description,Direction,Got,Got in,Charge,Charge in',
  '2026-07-01,900.00,CZK,Salary,IN,,,,',
  '2026-07-03,120.00,CZK,Bakery,OUT,,,2.00,CZK',
  '2026-07-04,15.00,CAD,Museum,OUT,10.00,EUR,0.40,EUR',
  '2026-07-06,400.00,CZK,Crowns to dollars,NEUTRAL,24.00,CAD,5.00,CZK',
  '2026-07-08,30.00,CAD,Refund,IN,,,,',
  '2026-07-09,10.00,EUR,From a friend,IN,250.00,CZK,,',
  '2026-07-10,0.00,CZK,Card check,NEUTRAL,,,,',
  '2026-07-11,0.00,CZK,Jar fee,NEUTRAL,,,1.00,CZK',
].join('\n')

const keptLines = (text: string, lines: readonly number[]): string => {
  const all = text.split('\n')
  return [all[0] ?? '', ...lines.map((line) => all[line - 1] ?? '')].join('\n')
}

const TRIMMED = keptLines(MONTH, [2, 3, 5, 6, 8])
const MONTH_SWAP = `${MONTH}\n2026-07-12,5.00,CZK,Swap,SWAP,,,,`
const MONTH14 = [
  MONTH,
  ...Array.from({ length: 6 }, (_, i) => `2026-07-2${i + 1},${i + 1}.00,CZK,Tram ${i + 1},OUT,,,,`),
].join('\n')

const LONG = MONTH.split('\n')
const trams = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => `2026-07-03,1.00,CZK,Tram ${from + i},OUT,,,,`)
const MONTH_LONG = [
  ...LONG.slice(0, 3),
  ...trams(1, 110),
  ...LONG.slice(3, 6),
  ...trams(111, 120),
  ...LONG.slice(6, 8),
  ...trams(121, 130),
  ...LONG.slice(8, 9),
].join('\n')

const MONTH_LONG_SPAN = MONTH_LONG.replace(
  '2026-07-04,15.00,CAD,Museum,OUT,10.00,EUR,0.40,EUR',
  '2026-07-04,15.00,CAD,"Museum\n",OUT,10.00,EUR,0.40,EUR',
)

const NAMES = ['wise:czk', 'wise:cad']
const KEPT = copy.imports.kept.into(copy.imports.accounts(['wise:czk']))
const FEE_HEADER = 'Date,Amount,Currency,Description,Charge,Charge in'
const JUNE = [FEE_HEADER, '2026-06-03,-120.00,CZK,Bakery,,', '2026-06-05,-40.00,CZK,Tram,,'].join(
  '\n',
)
const JULY_FEES = [
  FEE_HEADER,
  '2026-07-03,-120.00,CZK,Bakery,2.00,CZK',
  '2026-07-04,-15.00,CAD,Museum,0.40,EUR',
  '2026-07-05,-40.00,CZK,Tram,,',
].join('\n')
const JULY_CUT = [
  FEE_HEADER,
  '2026-07-03,-120.00,CZK,Bakery,2.00,CZK',
  '2026-07-05,-40.00,CZK,Tram,,',
].join('\n')

async function twoAccounts(page: Page): Promise<void> {
  await addAccount(page, 'wise:cad', 'bank', 'CAD')
  await onImport(page)
}

async function monthMapped(page: Page, text = MONTH, name = 'month.csv'): Promise<void> {
  await dropFile(page, name, text)
  await mapTo(page, 'wise:czk', { currency: 'Currency' })
  await pickColumn(page, copy.imports.columns.direction, 'Direction')
  await pickColumn(page, copy.imports.direction.out, 'OUT')
  await pickColumn(page, copy.imports.direction.in, 'IN')
  await pickColumn(page, copy.imports.direction.move, 'NEUTRAL')
  await pickColumn(page, copy.imports.columns.paid, 'Got')
  await pickColumn(page, copy.imports.columns.paidIn, 'Got in')
  await pickColumn(page, copy.imports.columns.fee, 'Charge')
  await pickColumn(page, copy.imports.columns.feeIn, 'Charge in')
  await pickColumn(page, copy.imports.fee.label, copy.imports.fee.top)
}

async function monthReady(page: Page, text = MONTH, name = 'month.csv'): Promise<void> {
  await monthMapped(page, text, name)
  await pickColumn(page, copy.imports.to.row('CAD'), 'wise:cad')
}

async function writeRest(page: Page): Promise<void> {
  await confirm(page, NAMES).click()
  const words = copy.imports.written('month.csv', copy.imports.accounts(NAMES), {
    written: 4,
    skipped: 0,
    other: 0,
    neither: 1,
    fees: 2,
    moves: 1,
  })
  await expect
    .poll(() => region(page).getByRole('button', { name: words, exact: true }).count())
    .toBe(1)
}

async function takenOut(page: Page): Promise<void> {
  await twoAccounts(page)
  await monthReady(page, TRIMMED)
  await expect.poll(() => page.getByText(copy.imports.stops([[9], [7], [4]])).count()).toBe(0)
  await writeRest(page)
}

describe('Import, a file with rows that stop it', () => {
  test('says on each row why it stops or is left out', async () => {
    const { page } = await launch(aHome())
    await twoAccounts(page)
    await monthReady(page)

    await expect
      .poll(async () => (await cellsAt(page, 'Museum'))[1])
      .toContain(copy.imports.preview.feeOther('EUR', 'CAD'))
    await expect
      .poll(async () => (await cellsAt(page, 'From a friend'))[1])
      .toContain(copy.imports.preview.arrived('CZK'))
    await expect
      .poll(async () => (await cellsAt(page, 'Jar fee'))[1])
      .toContain(copy.imports.preview.zeroFee)
    await expect
      .poll(async () => (await cellsAt(page, 'Card check'))[1])
      .toContain(copy.imports.preview.zero)
  })

  test('puts one stop line in Import’s place and offers no Import button', async () => {
    const { page } = await launch(aHome())
    await twoAccounts(page)
    await monthReady(page)

    await expect
      .poll(() => page.getByText(copy.imports.stops([[9], [7], [4]]), { exact: true }).count())
      .toBe(1)
    await expect.poll(() => confirm(page, NAMES).count()).toBe(0)
  })

  test('counts the rows that stop as rows and only the zero move as left out', async () => {
    const { page } = await launch(aHome())
    await twoAccounts(page)
    await monthReady(page)

    await expect
      .poll(() =>
        page
          .getByText(
            copy.imports.preview.withNeither(copy.imports.preview.summary('month.csv', 7), 1),
            { exact: true },
          )
          .count(),
      )
      .toBe(1)
  })

  test('writes the rest once the stopping lines are taken out', async () => {
    const { page } = await launch(aHome())
    await takenOut(page)

    await goTo(page, 'Accounts')
    await expect
      .poll(() => accountLines(page))
      .toEqual(expect.arrayContaining([':czk | 373.00 CZK', ':cad | 54.00 CAD']))
  })

  test('reads the four rows as imported before and stops the whole month again', async () => {
    const { page } = await launch(aHome())
    await takenOut(page)

    await monthReady(page)
    await expect
      .poll(async () => (await cellsAt(page, 'Salary'))[1])
      .toContain(copy.imports.preview.known)
    await expect
      .poll(() => page.getByText(copy.imports.stops([[9], [7], [4]]), { exact: true }).count())
      .toBe(1)
    await expect.poll(() => confirm(page, NAMES).count()).toBe(0)
    await expect
      .poll(() =>
        page
          .getByText(
            copy.imports.preview.withNeither(copy.imports.preview.someKnown('month.csv', 7, 4), 1),
          )
          .count(),
      )
      .toBe(1)
    await expect
      .poll(() => page.getByText(copy.imports.preview.nothingNew('month.csv', 4)).count())
      .toBe(0)
  })

  test('reads the trimmed file as nothing new, with its left-out move counted', async () => {
    const { page } = await launch(aHome())
    await takenOut(page)

    await monthReady(page, TRIMMED)
    await expect
      .poll(() =>
        page
          .getByText(
            copy.imports.preview.withNeither(copy.imports.preview.nothingNew('month.csv', 4), 1),
          )
          .count(),
      )
      .toBe(1)
    await expect.poll(() => confirm(page, NAMES).count()).toBe(0)
  })

  test('moves the cursor to the stop line once the word moved no money', async () => {
    const { page } = await launch(aHome())
    await twoAccounts(page)
    await monthReady(page, MONTH_SWAP)

    await noMoney(page, 'SWAP', 1).click()
    await expect.poll(() => focusedText(page)).toBe(copy.imports.stops([[9], [7], [4]]))
  })

  test('moves the cursor to the stop line, not the accounts wait, once the word moved no money', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await monthMapped(page, MONTH_SWAP)

    await expect.poll(() => page.getByText(copy.imports.waits.accounts(['CAD'])).count()).toBe(1)
    await noMoney(page, 'SWAP', 1).click()
    await expect.poll(() => focusedText(page)).toBe(copy.imports.stops([[9], [7]]))
  })

  test('shows a word not yet said beside the step as waiting', async () => {
    const { page } = await launch(aHome())
    await onImport(page)
    await dropFile(
      page,
      'swap.csv',
      [
        'Date,Amount,Description,Type',
        '2026-07-14,12.50,Coffee,OUT',
        '2026-07-15,40.00,Gift,IN',
        '2026-07-16,5.00,Swap,SWAP',
      ].join('\n'),
    )
    await mapTo(page, 'wise:czk')
    await pickColumn(page, copy.imports.columns.direction, 'Type')
    await pickColumn(page, copy.imports.direction.out, 'OUT')
    await pickColumn(page, copy.imports.direction.in, 'IN')
    await toSetup(
      page,
      page.getByRole('combobox', { name: copy.imports.direction.out, exact: true }),
    )
    const box = page.getByRole('region', { name: copy.imports.beside.read, exact: true })
    await expect
      .poll(async () => (await box.innerText()).includes(copy.imports.beside.word('SWAP')))
      .toBe(true)
    await expect
      .poll(async () => (await box.innerText()).includes(copy.imports.preview.neither('SWAP')))
      .toBe(false)
  })

  test('shows at least ten whole rows at 1280 by 800 and keeps the stop line in view', async () => {
    const { page } = await launch(aHome())
    await page.setViewportSize({ width: 1280, height: 800 })
    await twoAccounts(page)
    await monthReady(
      page,
      MONTH14,
      'wise statement of every currency for July 2026 with a really long name.csv',
    )

    await expect
      .poll(() =>
        rowsBox(page).evaluate((box) => {
          const outer = box.getBoundingClientRect()
          return [...box.querySelectorAll('tbody tr')].filter((row) => {
            const rect = row.getBoundingClientRect()
            return rect.top >= outer.top && rect.bottom <= outer.bottom
          }).length
        }),
      )
      .toBeGreaterThanOrEqual(10)
    const stop = page.getByText(copy.imports.stops([[9], [7], [4]]), { exact: true })
    await expect.poll(() => stop.count()).toBe(1)
    await expect
      .poll(async () => {
        const box = await stop.boundingBox()
        const size = page.viewportSize()
        if (box === null || size === null) return false
        return (
          box.x >= 0 &&
          box.y >= 0 &&
          box.x + box.width <= size.width &&
          box.y + box.height <= size.height
        )
      })
      .toBe(true)
  })

  test('keeps the rows’ box and a stop line of three-digit lines in view at 360 by 400', async () => {
    const { page } = await launch(aHome())
    await page.setViewportSize({ width: 360, height: 400 })
    await twoAccounts(page)
    await monthReady(page, MONTH_LONG)

    const stop = page.getByText(copy.imports.stops([[139], [127], [114]]), { exact: true })
    await expect.poll(() => stop.count()).toBe(1)
    await expect
      .poll(async () => (await rowsBox(page).boundingBox())?.height ?? 0)
      .toBeGreaterThanOrEqual(120)
    await expect
      .poll(async () => {
        const box = await stop.boundingBox()
        if (box === null) return false
        return box.x >= 0 && box.y >= 0 && box.x + box.width <= 360 && box.y + box.height <= 400
      })
      .toBe(true)
    await expect
      .poll(() =>
        page.evaluate(
          () =>
            (document.scrollingElement?.scrollHeight ?? 0) <=
            (document.scrollingElement?.clientHeight ?? 0),
        ),
      )
      .toBe(true)
  })

  test('keeps a stop line naming a row spanning lines whole and in view at 360 by 400', async () => {
    const { page } = await launch(aHome())
    await page.setViewportSize({ width: 360, height: 400 })
    await twoAccounts(page)
    await monthReady(page, MONTH_LONG_SPAN)

    const stop = page.getByText(copy.imports.stops([[140], [128], [115, 114]]), { exact: true })
    await expect.poll(() => stop.count()).toBe(1)
    await expect
      .poll(async () => (await rowsBox(page).boundingBox())?.height ?? 0)
      .toBeGreaterThanOrEqual(120)
    await stop.scrollIntoViewIfNeeded()
    await expect
      .poll(async () => {
        const box = await stop.boundingBox()
        if (box === null) return false
        return box.x >= 0 && box.y >= 0 && box.x + box.width <= 360 && box.y + box.height <= 400
      })
      .toBe(true)
    await expect
      .poll(() =>
        page.evaluate(
          () =>
            (document.scrollingElement?.scrollWidth ?? 0) <=
            (document.scrollingElement?.clientWidth ?? 0),
        ),
      )
      .toBe(true)
  })

  test('opens the trimmed file on its rows with the setup kept', async () => {
    const { page } = await launch(aHome())
    await twoAccounts(page)
    await monthReady(page)
    await expect
      .poll(() => page.getByText(copy.imports.stops([[9], [7], [4]]), { exact: true }).count())
      .toBe(1)

    await dropFile(page, 'month.csv', TRIMMED)
    await expect.poll(() => barAt(page, KEPT).count()).toBe(1)
    await expect.poll(() => stepHeading(page).isVisible()).toBe(false)
    await expect
      .poll(() => page.getByText(copy.imports.stops([[9], [7], [4]]), { exact: true }).count())
      .toBe(0)
    await expect.poll(() => confirm(page, NAMES).count()).toBe(1)
  })

  test('writes the trimmed file’s rows with the setup kept', async () => {
    const { page } = await launch(aHome())
    await twoAccounts(page)
    await monthReady(page)
    await expect
      .poll(() => page.getByText(copy.imports.stops([[9], [7], [4]]), { exact: true }).count())
      .toBe(1)

    await dropFile(page, 'month.csv', TRIMMED)
    await expect.poll(() => barAt(page, KEPT).count()).toBe(1)
    await writeRest(page)
  })

  test('asks In or out again when the file dropped again holds a word not seen', async () => {
    const { page } = await launch(aHome())
    await twoAccounts(page)
    await monthReady(page)

    await dropFile(page, 'month.csv', MONTH_SWAP)
    await expect.poll(() => focusedId(page)).toBe('import-out')
    await expect
      .poll(() => dropTarget(page).innerText())
      .toContain(copy.imports.kept.fresh(copy.imports.columns.direction, ['SWAP']))
  })

  test('keeps Fee picked over the saved setup when the cut file is dropped again', async () => {
    const { page } = await launch(aHome())
    await twoAccounts(page)
    await dropFile(page, 'june.csv', JUNE)
    await mapTo(page, 'wise:czk', { currency: 'Currency' })
    await confirm(page).click()
    const words = copy.imports.written('june.csv', 'wise:czk', {
      written: 2,
      skipped: 0,
      other: 0,
    })
    await expect
      .poll(() => region(page).getByRole('button', { name: words, exact: true }).count())
      .toBe(1)

    await dropFile(page, 'july.csv', JULY_FEES)
    await expect.poll(() => barAt(page, KEPT).count()).toBe(1)
    await pickColumn(page, copy.imports.columns.fee, 'Charge')
    await pickColumn(page, copy.imports.columns.feeIn, 'Charge in')
    await pickColumn(page, copy.imports.fee.label, copy.imports.fee.top)
    await expect
      .poll(() => page.getByText(copy.imports.stops([[3]]), { exact: true }).count())
      .toBe(1)

    await dropFile(page, 'july.csv', JULY_CUT)
    await expect.poll(() => barAt(page, KEPT).count()).toBe(1)
    await expect
      .poll(() => page.getByText(copy.imports.stops([[3]]), { exact: true }).count())
      .toBe(0)
    await barAt(page, KEPT).hover()
    await toSetup(page, page.getByRole('combobox', { name: copy.imports.columns.fee, exact: true }))
    await expect
      .poll(() => selectedOption(page, copy.imports.columns.fee, 'Charge').count())
      .toBe(1)
  })
})

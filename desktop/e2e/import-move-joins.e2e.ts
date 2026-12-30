// A move within one currency asked, once Went to is answered, whether it is a transfer the
// ledger already holds with the account it reached: a yes joins it, a no warns, and the keys,
// another row's answer, undo and the narrow and wide layouts hold.

import type { Locator, Page } from 'playwright-core'
import { describe, expect, test } from 'vitest'
import { copy } from '../copy'
import { anAccount, aSpendIn } from '../main/ledger/fixtures'
import { aJoinedPair, anImport, importedFrom } from '../main/ledger/imports.fixtures'
import { accountLines, aHome, focusedId, goTo, launch, shownDay, writeInto } from './app'
import { importLines, pressDelete } from './imports-list'
import {
  confirm,
  dropFile,
  inView,
  mapTo,
  pickColumn,
  region,
  rowAt,
  rowsBox,
  selectedOption,
} from './statement'
import { seenBy, watch } from './watch'

const WISE = [
  'Date,Amount,Currency,Description,Direction,Got,Got in,Charge',
  '2026-07-01,900.00,CAD,Salary,IN,,,',
  '2026-07-03,12.00,CAD,Bakery,OUT,,,',
  '2026-07-14,200.00,CAD,To my jar,NEUTRAL,,,',
].join('\n')

const WISE_CHEQUING = `${WISE}\n2026-07-03,500.00,CAD,To chequing,OUT,,,`

const WISE_FOURTEEN = [
  WISE,
  ...Array.from(
    { length: 11 },
    (_, i) => `2026-07-${String(i + 4).padStart(2, '0')},-${i + 1}.00,CAD,Row ${i + 1},OUT,,,`,
  ),
].join('\n')

type World = { pair?: boolean; chequing?: boolean; long?: boolean }

/** The invented home: wise:cad, its jar, and chequing, banks in CAD, with the jar's transfer. */
function homeOf({ pair = true, chequing = false, long = false }: World = {}): string {
  const home = aHome()
  const wise = anAccount({ path: 'assets:wise:cad', kind: 'bank', currency: 'CAD' })
  const jar = anAccount({
    path: long ? 'assets:wise:household-joint-everyday-jar' : 'assets:wise:jar',
    kind: 'bank',
    currency: 'CAD',
  })
  const bank = anAccount({ path: 'assets:bank:chequing', kind: 'bank', currency: 'CAD' })
  const docs: unknown[] = [wise, jar, bank]
  if (pair) {
    const { impW, W, impC, C } = aJoinedPair(wise.id, jar.id, {
      amount: '200.00',
      date: '2026-07-14',
      toDay: '2026-07-15',
    })
    docs.push(
      { ...impW, file: 'wise.csv' },
      {
        ...W,
        description: 'To my jar',
        origin: { ...W.origin, file: 'wise.csv', text: 'To my jar' },
      },
      { ...impC, file: 'jar.csv', hash: 'a'.repeat(64) },
      {
        ...C,
        description: 'From Wise',
        origin: { ...C.origin, file: 'jar.csv', text: 'From Wise' },
      },
    )
  }
  if (chequing) {
    const impBank = anImport({ accountId: bank.id, file: 'chequing.csv', hash: 'c'.repeat(64) })
    docs.push(
      impBank,
      aSpendIn('CAD', wise.id, bank.id, '500.00', {
        date: '2026-07-06',
        description: 'WISE PAYMENTS',
        origin: importedFrom(impBank, 2),
      }),
    )
  }
  writeInto(home, docs)
  return home
}

/** Drops wise.csv and sets it up into wise:cad, as import-within's monthReady does. */
async function setupWise(page: Page, text = WISE): Promise<void> {
  await dropFile(page, 'wise.csv', text)
  await mapTo(page, 'wise:cad', { currency: 'Currency' })
  await pickColumn(page, copy.imports.columns.direction, 'Direction')
  await pickColumn(page, copy.imports.direction.out, 'OUT')
  await pickColumn(page, copy.imports.direction.in, 'IN')
  await pickColumn(page, copy.imports.columns.paid, 'Got')
  await pickColumn(page, copy.imports.columns.paidIn, 'Got in')
  await pickColumn(page, copy.imports.direction.move, 'NEUTRAL')
  await pickColumn(page, copy.imports.columns.fee, 'Charge')
  await pickColumn(page, copy.imports.fee.label, copy.imports.fee.top)
}

/** Removes wise.csv's import, bringing the jar's row back as the transfer, then drops it again. */
async function wiseAgain(page: Page, text = WISE): Promise<void> {
  await goTo(page, 'Import')
  await pressDelete(page, 'wise.csv')
  await expect
    .poll(async () => (await importLines(page)).some((line) => line.includes('wise.csv')))
    .toBe(false)
  await setupWise(page, text)
}

const moveName = (): string =>
  copy.imports.moves.row('To my jar', shownDay('2026-07-14'), '200.00 CAD')
const joinName = (): string =>
  copy.imports.joins.row('To my jar', shownDay('2026-07-14'), '200.00 CAD')

async function askMove(page: Page, account = 'wise:jar'): Promise<void> {
  await page
    .getByRole('combobox', { name: moveName(), exact: true })
    .selectOption({ label: account })
  await expect
    .poll(() =>
      rowAt(page, 'To my jar').getByRole('combobox', { name: joinName(), exact: true }).count(),
    )
    .toBe(1)
}

async function importMove(page: Page, answer: string): Promise<void> {
  await wiseAgain(page)
  await askMove(page)
  const picker = rowAt(page, 'To my jar').getByRole('combobox', { name: joinName(), exact: true })
  await picker.selectOption({ label: answer })
  await expect.poll(() => confirm(page, ['wise:cad']).count()).toBe(1)
  await confirm(page, ['wise:cad']).click()
}

const writtenMove = (): string =>
  copy.imports.written('wise.csv', 'wise:cad', { written: 3, skipped: 0, other: 0, moves: 1 })

const WENT = [
  'Date,Amount,Currency,Description,Direction,Got,Got in,Charge',
  '2026-07-01,900.00,CAD,Salary,IN,,,',
  '2026-07-03,12.00,CAD,Bakery,OUT,,,',
  '2026-07-14,200.00,CAD,To my jar,NEUTRAL,,,',
  '2026-07-15,50.00,CAD,To my jar again,NEUTRAL,,,',
  '2026-07-17,3.00,CAD,Coffee,OUT,,,',
].join('\n')

/** The review's world: Wise's 200.00 to the jar written by the jar's import, and 300.00 to
 * chequing written by chequing's. */
function wentWorld(): string {
  const home = aHome()
  const wise = anAccount({ path: 'assets:wise:cad', kind: 'bank', currency: 'CAD' })
  const jar = anAccount({ path: 'assets:wise:jar', kind: 'bank', currency: 'CAD' })
  const bank = anAccount({ path: 'assets:bank:chequing', kind: 'bank', currency: 'CAD' })
  const impJar = anImport({ accountId: jar.id, file: 'jar.csv', hash: 'a'.repeat(64) })
  const impBank = anImport({ accountId: bank.id, file: 'chequing.csv', hash: 'c'.repeat(64) })
  const toJar = aSpendIn('CAD', wise.id, jar.id, '200.00', {
    date: '2026-07-14',
    description: 'To my jar',
    origin: importedFrom(impJar, 2),
  })
  const toBank = aSpendIn('CAD', wise.id, bank.id, '300.00', {
    date: '2026-07-10',
    description: 'To bank',
    origin: importedFrom(impBank, 2),
  })
  writeInto(home, [wise, jar, bank, impJar, impBank, toJar, toBank])
  return home
}

const COUNT1 = copy.imports.joins.count(1)
const STUCK = 241.6
const countLine = (box: Locator) => box.locator('[aria-live="polite"]')
const countText = (box: Locator) => countLine(box).innerText()
const boxHeight = (box: Locator) =>
  box.evaluate((element) => {
    const style = getComputedStyle(element)
    return (
      element.getBoundingClientRect().height -
      Number.parseFloat(style.borderTopWidth) -
      Number.parseFloat(style.borderBottomWidth)
    )
  })
const innerBox = (box: Locator) =>
  box.evaluate((element) => {
    const rect = element.getBoundingClientRect()
    const style = getComputedStyle(element)
    const top = rect.top + Number.parseFloat(style.borderTopWidth)
    return { top, bottom: top + element.clientHeight }
  })

type Still = { pickerMoved: number; importMoved: number | null; uncovered: boolean }

async function still(page: Page, picker: Locator, pick: () => Promise<void>): Promise<Still> {
  const box = rowsBox(page)
  const button = confirm(page, ['wise:cad'])
  const beforePicker = await picker.boundingBox()
  const beforeImport = (await button.count()) > 0 ? await button.boundingBox() : null
  const beforeText = await countText(box)
  await pick()
  await expect.poll(() => countText(box)).not.toBe(beforeText)
  const afterPicker = await picker.boundingBox()
  const afterImport = (await button.count()) > 0 ? await button.boundingBox() : null
  if (beforePicker === null || afterPicker === null) throw new Error('expected a picker box')
  const uncovered = await picker.evaluate((element) => {
    const rect = element.getBoundingClientRect()
    const at = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2)
    return at !== null && (at === element || element.contains(at))
  })
  return {
    pickerMoved: afterPicker.y - beforePicker.y,
    importMoved:
      beforeImport !== null && afterImport !== null ? afterImport.y - beforeImport.y : null,
    uncovered,
  }
}

async function toEdge(page: Page, picker: Locator): Promise<void> {
  const box = rowsBox(page)
  const inner = await innerBox(box)
  const height = await boxHeight(box)
  const line = await countLine(box).evaluate((element) => {
    const rect = element.parentElement?.getBoundingClientRect()
    return rect === undefined ? null : { top: rect.top, bottom: rect.bottom }
  })
  const stuck = height >= STUCK && line !== null && Math.abs(line.bottom - inner.bottom) <= 1
  const desired = (stuck && line !== null ? line.top : inner.bottom) - 2
  const boxBox = await box.boundingBox()
  const pickerBox = await picker.boundingBox()
  if (boxBox === null || pickerBox === null) throw new Error('expected boxes')
  const scrollTop = await box.evaluate((element) => element.scrollTop)
  const max = await box.evaluate((element) => element.scrollHeight - element.clientHeight)
  const target = Math.min(max, Math.max(0, scrollTop + (pickerBox.y + pickerBox.height - desired)))
  await box.evaluate((element, top) => {
    element.scrollTop = top
  }, target)
  await box.evaluate(
    () =>
      new Promise<void>((resolve) => {
        requestAnimationFrame(() => resolve())
      }),
  )
}

describe('Import, a move that could be a transfer', () => {
  test('shows Went to at Choose and says where one move went, with no Import', async () => {
    const { page } = await launch(homeOf())
    await wiseAgain(page)
    const picker = page.getByRole('combobox', { name: moveName(), exact: true })

    await expect
      .poll(() => selectedOption(page, moveName(), copy.imports.account.choose).count())
      .toBe(1)
    await expect
      .poll(() =>
        rowAt(page, 'To my jar').getByRole('combobox', { name: joinName(), exact: true }).count(),
      )
      .toBe(0)
    await expect.poll(() => picker.count()).toBe(1)
    await expect.poll(() => page.getByText(copy.imports.moves.waiting(1)).count()).toBe(1)
    await expect.poll(() => confirm(page, ['wise:cad']).count()).toBe(0)
  })

  test('asks whether a move is the transfer to the account it reached, once Went to is chosen', async () => {
    const { page } = await launch(homeOf())
    await wiseAgain(page)
    await askMove(page)
    const picker = rowAt(page, 'To my jar').getByRole('combobox', { name: joinName(), exact: true })

    await expect
      .poll(() => selectedOption(page, joinName(), copy.imports.joins.choose).count())
      .toBe(1)
    await expect
      .poll(() => picker.getByRole('option').allTextContents())
      .toEqual([
        copy.imports.joins.choose,
        copy.imports.joins.to('wise:jar', shownDay('2026-07-15')),
        copy.imports.joins.none,
      ])
    expect(
      await rowAt(page, 'To my jar')
        .getByRole('combobox')
        .evaluateAll((items) => items.map((item) => item.id)),
    ).toEqual(['import-moved-4', 'import-joined-4'])
    await expect.poll(() => page.getByText(copy.imports.joins.waiting(1)).count()).toBe(1)
    await expect.poll(() => confirm(page, ['wise:cad']).count()).toBe(0)
  })

  test('shows no Import between a Went to pick and the move’s question', async () => {
    const { page } = await launch(homeOf())
    await wiseAgain(page)
    await watch(page, joinName(), copy.imports.confirm(copy.imports.accounts(['wise:cad'])))
    await askMove(page)
    expect(await seenBy(page)).toEqual({ picker: true, words: false })
  })

  test('joins a move to the transfer I already have and holds the jar’s 200.00', async () => {
    const { page } = await launch(homeOf())
    await importMove(page, copy.imports.joins.to('wise:jar', shownDay('2026-07-15')))

    await expect
      .poll(() => region(page).getByRole('button', { name: writtenMove(), exact: true }).count())
      .toBe(1)
    await goTo(page, 'Accounts')
    await expect
      .poll(() => accountLines(page))
      .toEqual(expect.arrayContaining([':jar | 200.00 CAD']))
  })

  test('says a move left as its own holds the jar twice and writes it as its own', async () => {
    const { page } = await launch(homeOf())
    await wiseAgain(page)
    await askMove(page)
    await rowAt(page, 'To my jar')
      .getByRole('combobox', { name: joinName(), exact: true })
      .selectOption({ label: copy.imports.joins.none })

    await expect
      .poll(() =>
        rowAt(page, 'To my jar')
          .getByText(copy.imports.joins.twiceIn('wise:jar', '200.00 CAD', 'wise:cad'), {
            exact: true,
          })
          .count(),
      )
      .toBe(1)
    await expect.poll(() => confirm(page, ['wise:cad']).count()).toBe(1)
    await confirm(page, ['wise:cad']).click()
    await expect
      .poll(() => region(page).getByRole('button', { name: writtenMove(), exact: true }).count())
      .toBe(1)
    await goTo(page, 'Accounts')
    await expect
      .poll(() => accountLines(page))
      .toEqual(expect.arrayContaining([':jar | 400.00 CAD']))
  })

  test('drops the answer and asks again from Choose when Went to changes after answering', async () => {
    const { page } = await launch(homeOf())
    await wiseAgain(page)
    await askMove(page)
    const picker = rowAt(page, 'To my jar').getByRole('combobox', { name: joinName(), exact: true })
    await picker.selectOption({ label: copy.imports.joins.to('wise:jar', shownDay('2026-07-15')) })
    await expect.poll(() => confirm(page, ['wise:cad']).count()).toBe(1)

    await page
      .getByRole('combobox', { name: moveName(), exact: true })
      .selectOption({ label: 'bank:chequing' })
    await expect
      .poll(() =>
        rowAt(page, 'To my jar').getByRole('combobox', { name: joinName(), exact: true }).count(),
      )
      .toBe(0)
    await expect.poll(() => confirm(page, ['wise:cad']).count()).toBe(1)
    await page
      .getByRole('combobox', { name: moveName(), exact: true })
      .selectOption({ label: 'wise:jar' })
    await expect
      .poll(() =>
        rowAt(page, 'To my jar').getByRole('combobox', { name: joinName(), exact: true }).count(),
      )
      .toBe(1)
    await expect
      .poll(() => selectedOption(page, joinName(), copy.imports.joins.choose).count())
      .toBe(1)
    await expect.poll(() => page.getByText(copy.imports.joins.waiting(1)).count()).toBe(1)
    await expect.poll(() => confirm(page, ['wise:cad']).count()).toBe(0)
  })

  test('imports the file again with nothing new and asks nothing', async () => {
    const { page } = await launch(homeOf())
    await importMove(page, copy.imports.joins.to('wise:jar', shownDay('2026-07-15')))
    await expect
      .poll(() => region(page).getByRole('button', { name: writtenMove(), exact: true }).count())
      .toBe(1)

    await dropFile(page, 'wise.csv', WISE)
    await expect
      .poll(() =>
        region(page)
          .getByText(copy.imports.preview.nothingNew('wise.csv', 3), { exact: true })
          .count(),
      )
      .toBe(1)
    await expect
      .poll(() => page.getByRole('combobox', { name: joinName(), exact: true }).count())
      .toBe(0)
  })

  test('puts the question away when Ctrl+Z undoes the removal', async () => {
    const { page, press } = await launch(homeOf())
    await wiseAgain(page)
    await askMove(page)
    await expect
      .poll(() => selectedOption(page, joinName(), copy.imports.joins.choose).count())
      .toBe(1)

    await goTo(page, 'Ledger')
    press('ctrl+z')
    await goTo(page, 'Import')
    await expect
      .poll(() => page.getByRole('combobox', { name: joinName(), exact: true }).count())
      .toBe(0)
  })

  test('keeps another row’s answer while Went to is picked again', async () => {
    const { page } = await launch(homeOf({ chequing: true }))
    await wiseAgain(page, WISE_CHEQUING)
    const chequingRow = copy.imports.joins.row('To chequing', shownDay('2026-07-03'), '500.00 CAD')
    const toChequing = copy.imports.joins.to('bank:chequing', shownDay('2026-07-06'))
    const chequingPicker = rowAt(page, 'To chequing').getByRole('combobox', {
      name: chequingRow,
      exact: true,
    })
    await expect.poll(() => chequingPicker.count()).toBe(1)

    await askMove(page)
    await chequingPicker.selectOption({ label: toChequing })
    await expect.poll(() => selectedOption(page, chequingRow, toChequing).count()).toBe(1)
    await page
      .getByRole('combobox', { name: moveName(), exact: true })
      .selectOption({ label: 'bank:chequing' })
    await expect.poll(() => selectedOption(page, chequingRow, toChequing).count()).toBe(1)
    await expect
      .poll(() => selectedOption(page, chequingRow, copy.imports.joins.choose).count())
      .toBe(0)
    await expect
      .poll(() =>
        rowAt(page, 'To my jar').getByRole('combobox', { name: joinName(), exact: true }).count(),
      )
      .toBe(0)
    await expect.poll(() => confirm(page, ['wise:cad']).count()).toBe(1)
    await expect.poll(() => selectedOption(page, chequingRow, toChequing).count()).toBe(1)
    await expect
      .poll(() => selectedOption(page, chequingRow, copy.imports.joins.choose).count())
      .toBe(0)
  })

  test('puts the cursor on a move’s question and Tabs from Went to to it', async () => {
    const { page } = await launch(homeOf())
    await wiseAgain(page)
    await askMove(page)

    await page.getByRole('button', { name: copy.imports.joins.first, exact: true }).click()
    await expect.poll(() => focusedId(page)).toBe('import-joined-4')
    await page.getByRole('combobox', { name: moveName(), exact: true }).focus()
    await page.keyboard.press('Tab')
    await expect.poll(() => focusedId(page)).toBe('import-joined-4')
  })

  test('writes a move with nothing to join as it does on main', async () => {
    const { page } = await launch(homeOf({ pair: false }))
    await goTo(page, 'Import')
    await setupWise(page)
    await page
      .getByRole('combobox', { name: moveName(), exact: true })
      .selectOption({ label: 'wise:jar' })

    await expect
      .poll(() =>
        rowAt(page, 'To my jar').getByRole('combobox', { name: joinName(), exact: true }).count(),
      )
      .toBe(0)
    await expect.poll(() => confirm(page, ['wise:cad']).count()).toBe(1)
    await confirm(page, ['wise:cad']).click()
    await expect
      .poll(() => region(page).getByRole('button', { name: writtenMove(), exact: true }).count())
      .toBe(1)
  })

  test('fits the move’s pickers and No words inside the rows’ box at 360 by 400', async () => {
    const { page } = await launch(homeOf({ long: true }))
    await page.setViewportSize({ width: 360, height: 400 })
    await wiseAgain(page)
    const jarName = 'wise:household-joint-everyday-jar'
    await askMove(page, jarName)
    const box = rowsBox(page)
    const waiting = page.getByText(copy.imports.joins.waiting(1))
    const first = page.getByRole('button', { name: copy.imports.joins.first, exact: true })
    const picker = rowAt(page, 'To my jar').getByRole('combobox', { name: joinName(), exact: true })

    await expect
      .poll(async () => (await box.boundingBox())?.height ?? 0)
      .toBeGreaterThanOrEqual(120)
    await inView(page, waiting)
    await inView(page, first)
    await expect
      .poll(async () => {
        const words = await waiting.boundingBox()
        const button = await first.boundingBox()
        const outer = await box.boundingBox()
        if (words === null || button === null || outer === null) return false
        return (
          words.height <= button.height && button.y + button.height <= outer.y + outer.height + 56
        )
      })
      .toBe(true)
    await expect
      .poll(() => page.evaluate(() => document.scrollingElement?.scrollWidth ?? 0))
      .toBeLessThanOrEqual(360)

    await picker.selectOption({ label: copy.imports.joins.none })
    const moveSelect = page.getByRole('combobox', { name: moveName(), exact: true })
    const note = rowAt(page, 'To my jar').getByText(
      copy.imports.joins.twiceIn(jarName, '200.00 CAD', 'wise:cad'),
      { exact: true },
    )
    await expect.poll(() => note.count()).toBe(1)
    const shownRight = () =>
      box.evaluate((element) => {
        element.scrollLeft = 0
        return element.getBoundingClientRect().left + element.clientWidth
      })
    for (const target of [moveSelect, picker, note]) {
      await expect
        .poll(async () => {
          const edge = await shownRight()
          return target.evaluate(
            (element, right) => element.getBoundingClientRect().right <= right,
            edge,
          )
        })
        .toBe(true)
    }
    await expect
      .poll(() => note.evaluate((element) => element.scrollWidth <= element.clientWidth))
      .toBe(true)
  })

  test('names a move’s transfer once it is left as its own, and never before main answers', async () => {
    const { page } = await launch(homeOf())
    await wiseAgain(page, `${WISE}\n2026-07-17,3.00,CAD,Coffee,OUT,,,`)
    const said = copy.imports.joins.missingOut(
      'wise:cad',
      '200.00 CAD',
      'wise:jar',
      shownDay('2026-07-15'),
      'wise:cad',
    )
    await watch(page, joinName(), said)
    await askMove(page)
    expect(await seenBy(page)).toEqual({ picker: true, words: false })

    const question = rowAt(page, 'To my jar').getByRole('combobox', {
      name: joinName(),
      exact: true,
    })
    await question.selectOption({ label: copy.imports.joins.none })
    await expect.poll(() => page.getByText(said, { exact: true }).count()).toBe(1)

    await page
      .getByRole('combobox', { name: moveName(), exact: true })
      .selectOption({ label: 'bank:chequing' })
    await expect.poll(() => confirm(page, ['wise:cad']).count()).toBe(1)
    expect(await page.getByText(said, { exact: true }).count()).toBe(1)

    await askMove(page)
    await expect
      .poll(() => selectedOption(page, joinName(), copy.imports.joins.choose).count())
      .toBe(1)
    expect(await page.getByText(said, { exact: true }).count()).toBe(0)
  })

  test('keeps a move’s picker and Import still as the count comes once every move is placed', async () => {
    for (const size of [
      { width: 1280, height: 800 },
      { width: 360, height: 498 },
    ]) {
      const { page } = await launch(wentWorld())
      await page.setViewportSize(size)
      await goTo(page, 'Import')
      await setupWise(page, WENT)
      const box = rowsBox(page)
      await expect.poll(() => countLine(box).count()).toBe(1)
      await expect.poll(() => countText(box)).toBe('')
      await expect
        .poll(async () => {
          const height = await countLine(box).evaluate(
            (element) => element.parentElement?.getBoundingClientRect().height ?? 0,
          )
          return height >= 30
        })
        .toBe(true)

      const first = page.getByRole('combobox', {
        name: copy.imports.moves.row('To my jar', shownDay('2026-07-14'), '200.00 CAD'),
        exact: true,
      })
      await first.selectOption({ label: 'wise:jar' })
      await expect
        .poll(() =>
          rowAt(page, 'To my jar').getByRole('combobox', { name: joinName(), exact: true }).count(),
        )
        .toBe(1)
      const second = page.getByRole('combobox', {
        name: copy.imports.moves.row('To my jar again', shownDay('2026-07-15'), '50.00 CAD'),
        exact: true,
      })
      await toEdge(page, second)
      const moved = await still(page, second, () => second.selectOption({ label: 'bank:chequing' }))
      expect(await countText(box)).toBe(COUNT1)
      expect(Math.abs(moved.pickerMoved)).toBeLessThanOrEqual(0.5)
      if (moved.importMoved !== null) expect(Math.abs(moved.importMoved)).toBeLessThanOrEqual(0.5)
      expect(moved.uncovered).toBe(true)
    }
  })

  test('shows ten whole rows at 1280 by 800 with a move’s two questions open', async () => {
    const { page } = await launch(homeOf())
    await page.setViewportSize({ width: 1280, height: 800 })
    await wiseAgain(page, WISE_FOURTEEN)
    await askMove(page)
    const box = rowsBox(page)
    const wholeRows = () =>
      box.evaluate((element) => {
        const outer = element.getBoundingClientRect()
        return [...element.querySelectorAll('tbody tr')].filter((row) => {
          const rect = row.getBoundingClientRect()
          return rect.top >= outer.top && rect.bottom <= outer.bottom
        }).length
      })

    // All 14 rows show whole at 1280 by 800 with the move’s two questions open.
    await expect.poll(wholeRows).toBeGreaterThanOrEqual(10)
  })
})

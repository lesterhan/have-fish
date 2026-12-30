// A transfer a bank's file holds, in the built app: a row that could be one asks in its own place,
// a yes joins it, a no warns, and the keys, twins, card, jar and undo hold.

import type { Locator, Page } from 'playwright-core'
import { describe, expect, test } from 'vitest'
import { copy } from '../copy'
import { anAccount, aSpendIn } from '../main/ledger/fixtures'
import { anImport, importedFrom } from '../main/ledger/imports.fixtures'
import {
  aHome,
  focusedDescription,
  focusedId,
  focusedText,
  goTo,
  launch,
  openSpend,
  PANE,
  rows,
  shownDay,
  writeInto,
} from './app'
import { importLines, pressDelete } from './imports-list'
import {
  confirm,
  dropFile,
  inView,
  mapTo,
  region,
  rowAt,
  rowsBox,
  scrolledTo,
  selectedOption,
  table,
  toRows,
  toSetup,
} from './statement'

const CHEQUING = [
  'Date,Amount,Description',
  '2026-07-06,500.00,WISE PAYMENTS',
  '2026-07-07,-12.00,Coffee',
].join('\n')

const TAKEN = [
  'Date,Amount,Description',
  '2026-07-06,500.00,WISE PAYMENTS',
  '2026-07-08,500.00,WISE PAYMENTS AGAIN',
  '2026-07-09,-12.00,Coffee',
].join('\n')

const EIGHT = [
  'Date,Amount,Description',
  ...Array.from(
    { length: 8 },
    (_, i) => `2026-07-${String(i + 2).padStart(2, '0')},${101 + i}.00,WISE PAYMENTS`,
  ),
  '2026-07-10,-12.00,Coffee',
].join('\n')

const FOURTEEN = [
  'Date,Amount,Description',
  '2026-07-06,500.00,WISE PAYMENTS',
  '2026-07-08,500.00,WISE PAYMENTS AGAIN',
  ...Array.from(
    { length: 12 },
    (_, i) => `2026-07-${String(i + 9).padStart(2, '0')},-${i + 1}.00,Row ${i + 1}`,
  ),
].join('\n')

const VISA = [
  'Date,Amount,Description',
  '2026-07-10,25.00,Bookshop',
  '2026-07-12,8.00,Bakery',
  '2026-07-16,-300.00,Card paid',
].join('\n')

const JAR = ['Date,Amount,Description', '2026-07-14,200.00,From Wise'].join('\n')

const NARROW = [
  'Date,Amount,Description',
  '2026-07-06,500.00,WISE PAYMENTS',
  '2026-07-07,-12.00,Coffee',
  '2026-07-08,500.00,WISE PAYMENTS AGAIN',
].join('\n')

type World = {
  noWise?: boolean
  savings?: boolean
  jar?: boolean
  card?: boolean
  twins?: boolean
  many?: boolean
  long?: boolean
}

/** The invented home: wise:cad, bank:chequing and visa, with the transfers a file may ask about. */
function homeOf({
  noWise = false,
  savings = false,
  jar = false,
  card = false,
  twins = false,
  many = false,
  long = false,
}: World = {}): string {
  const home = aHome()
  const wise = anAccount({
    path: long ? 'assets:wise:household-joint-everyday-cad' : 'assets:wise:cad',
    kind: 'bank',
    currency: 'CAD',
  })
  const chequing = anAccount({ path: 'assets:bank:chequing', kind: 'bank', currency: 'CAD' })
  const visa = anAccount({ path: 'liabilities:visa', kind: 'card', currency: 'CAD' })
  const impWise = anImport({ accountId: wise.id, file: 'wise.csv', hash: 'b'.repeat(64) })
  const transfer = (date: string, amount: string, description: string, line: number) =>
    aSpendIn('CAD', wise.id, chequing.id, amount, {
      date,
      description,
      origin: importedFrom(impWise, line),
    })
  const docs: unknown[] = [wise, chequing, visa, impWise]
  if (!noWise) {
    docs.push(transfer('2026-07-03', '500.00', 'To L. Example chequing', 2))
    if (twins) docs.push(transfer('2026-07-07', '500.00', 'To L. Example chequing', 3))
  }
  if (many) {
    for (let n = 1; n <= 8; n++) {
      docs.push(transfer(`2026-07-0${n}`, `${100 + n}.00`, `Wise transfer ${n}`, 10 + n))
    }
  }
  if (card) {
    const impChequing = anImport({
      accountId: chequing.id,
      file: 'chequing.csv',
      hash: 'c'.repeat(64),
    })
    docs.push(
      impChequing,
      aSpendIn('CAD', chequing.id, visa.id, '300.00', {
        date: '2026-07-15',
        description: 'Visa payment',
        origin: importedFrom(impChequing, 2),
      }),
    )
  }
  if (jar) {
    const jarAccount = anAccount({ path: 'assets:wise:jar', kind: 'bank', currency: 'CAD' })
    docs.push(
      jarAccount,
      aSpendIn('CAD', wise.id, jarAccount.id, '200.00', {
        date: '2026-07-14',
        description: 'To my jar',
        origin: importedFrom(impWise, 4),
      }),
    )
  }
  if (savings) docs.push(anAccount({ path: 'assets:bank:savings', kind: 'bank', currency: 'CAD' }))
  writeInto(home, docs)
  return home
}

const pickerFor = (page: Page, description: string, date: string, amount: string) =>
  page.getByRole('combobox', {
    name: copy.imports.joins.row(description, shownDay(date), amount),
    exact: true,
  })

const FROM_WISE = () => copy.imports.joins.from('wise:cad', shownDay('2026-07-03'))

/** Whether `target`'s bottom sits at most 56px under the box's, false while either has no box. */
async function endsUnder(box: Locator, target: Locator): Promise<boolean> {
  const outer = await box.boundingBox()
  const end = await target.boundingBox()
  if (outer === null || end === null) return false
  return end.y + end.height <= outer.y + outer.height + 56
}

/** How many of the rows' rows show whole above the count's line inside its box. */
const wholeRows = (box: Locator) =>
  box.evaluate((element) => {
    const outer = element.getBoundingClientRect()
    const innerBottom = outer.top + element.clientTop + element.clientHeight
    const live = element.querySelector('[aria-live="polite"]')
    const line = live?.parentElement?.getBoundingClientRect() ?? null
    const limit = line !== null && line.height > 0 ? Math.min(innerBottom, line.top) : innerBottom
    return [...element.querySelectorAll('tbody tr')].filter((row) => {
      const rect = row.getBoundingClientRect()
      return rect.top >= outer.top && rect.bottom <= limit
    }).length
  })

async function onRows(
  page: Page,
  file: string,
  text: string,
  into = 'bank:chequing',
): Promise<void> {
  await goTo(page, 'Import')
  await dropFile(page, file, text)
  await mapTo(page, into)
}

describe('Import, a row that could be a transfer', () => {
  test('asks in the row that could be a transfer, at Choose, with no Import until it is answered', async () => {
    const { page } = await launch(homeOf())
    await onRows(page, 'chequing.csv', CHEQUING)
    const name = copy.imports.joins.row('WISE PAYMENTS', shownDay('2026-07-06'), '500.00 CAD')
    const picker = rowAt(page, 'WISE PAYMENTS').getByRole('combobox', { name, exact: true })

    await expect.poll(() => picker.count()).toBe(1)
    await expect.poll(() => selectedOption(page, name, copy.imports.joins.choose).count()).toBe(1)
    await expect
      .poll(() => picker.getByRole('option').allTextContents())
      .toEqual([
        copy.imports.joins.choose,
        copy.imports.joins.from('wise:cad', shownDay('2026-07-03')),
        copy.imports.joins.none,
      ])
    await expect.poll(() => page.getByText(copy.imports.joins.waiting(1)).count()).toBe(1)
    await expect
      .poll(() => page.getByRole('button', { name: copy.imports.joins.first, exact: true }).count())
      .toBe(1)
    await expect.poll(() => confirm(page, ['bank:chequing']).count()).toBe(0)
    expect(await rowAt(page, 'Coffee').getByRole('combobox').count()).toBe(0)
  })

  test('a yes joins the row into the transfer and says one row joined', async () => {
    const { page } = await launch(homeOf())
    await onRows(page, 'chequing.csv', CHEQUING)
    const picker = pickerFor(page, 'WISE PAYMENTS', '2026-07-06', '500.00 CAD')
    await expect.poll(() => picker.count()).toBe(1)
    await picker.selectOption({ label: FROM_WISE() })

    await expect.poll(() => page.getByText(copy.imports.joins.waiting(1)).count()).toBe(0)
    await expect.poll(() => confirm(page, ['bank:chequing']).count()).toBe(1)
    await confirm(page, ['bank:chequing']).click()
    const words = copy.imports.written('chequing.csv', 'bank:chequing', {
      written: 2,
      skipped: 0,
      other: 0,
      joined: 1,
    })
    await expect
      .poll(() => region(page).getByRole('button', { name: words, exact: true }).count())
      .toBe(1)

    await goTo(page, 'Ledger')
    await expect
      .poll(async () => (await rows(page)).some((row) => row.includes('WISE PAYMENTS')))
      .toBe(false)
    await expect
      .poll(
        async () => (await rows(page)).find((row) => row.includes('To L. Example chequing')) ?? '',
      )
      .toContain('500.00')
    await openSpend(
      page.locator('ol[aria-label=Ledger] li', { hasText: 'To L. Example chequing' }).first(),
    )
    const arrival = copy.spends.joined.arrived('bank:chequing', shownDay('2026-07-06'))
    await expect.poll(() => page.locator(PANE).getByText(arrival, { exact: true }).count()).toBe(1)
  })

  test('a no shows the words of the twice-held amount and writes the row as its own', async () => {
    const { page } = await launch(homeOf())
    await onRows(page, 'chequing.csv', CHEQUING)
    const picker = pickerFor(page, 'WISE PAYMENTS', '2026-07-06', '500.00 CAD')
    await expect.poll(() => picker.count()).toBe(1)
    await picker.selectOption({ label: copy.imports.joins.none })
    const twice = copy.imports.joins.twiceIn('bank:chequing', '500.00 CAD', 'wise:cad')
    await expect
      .poll(() => rowAt(page, 'WISE PAYMENTS').getByText(twice, { exact: true }).count())
      .toBe(1)
    await expect.poll(() => confirm(page, ['bank:chequing']).count()).toBe(1)
    await confirm(page, ['bank:chequing']).click()
    const words = copy.imports.written('chequing.csv', 'bank:chequing', {
      written: 2,
      skipped: 0,
      other: 0,
    })
    await expect
      .poll(() => region(page).getByRole('button', { name: words, exact: true }).count())
      .toBe(1)

    await goTo(page, 'Ledger')
    await expect
      .poll(async () => {
        const shown = await rows(page)
        return (
          shown.some((row) => row.includes('WISE PAYMENTS')) &&
          shown.some((row) => row.includes('To L. Example chequing'))
        )
      })
      .toBe(true)
  })

  test('Go to the first puts the cursor on the picker, and n then ArrowUp picks No then the transfer', async () => {
    const { page } = await launch(homeOf())
    await onRows(page, 'chequing.csv', CHEQUING)
    const name = copy.imports.joins.row('WISE PAYMENTS', shownDay('2026-07-06'), '500.00 CAD')
    await expect.poll(() => page.getByRole('combobox', { name, exact: true }).count()).toBe(1)
    await page.getByRole('button', { name: copy.imports.joins.first, exact: true }).click()
    await expect.poll(() => focusedId(page)).toBe('import-joined-2')

    await page.keyboard.press('n')
    await expect.poll(() => selectedOption(page, name, copy.imports.joins.none).count()).toBe(1)
    await expect
      .poll(() => focusedDescription(page))
      .toBe(copy.imports.joins.twiceIn('bank:chequing', '500.00 CAD', 'wise:cad'))

    await page.keyboard.press('ArrowUp')
    await expect.poll(() => selectedOption(page, name, FROM_WISE()).count()).toBe(1)
    await expect.poll(() => focusedDescription(page)).toBe('')
  })

  test('offers both transfers from one account on one row, the one that left before it first', async () => {
    const { page } = await launch(homeOf({ twins: true }))
    await onRows(page, 'chequing.csv', CHEQUING)
    const picker = pickerFor(page, 'WISE PAYMENTS', '2026-07-06', '500.00 CAD')

    await expect.poll(() => picker.count()).toBe(1)
    await expect
      .poll(() => picker.getByRole('option').allTextContents())
      .toEqual([
        copy.imports.joins.choose,
        copy.imports.joins.from('wise:cad', shownDay('2026-07-03')),
        copy.imports.joins.from('wise:cad', shownDay('2026-07-07')),
        copy.imports.joins.none,
      ])
  })

  test('takes the picked transfer out of the other row, which then goes in as its own', async () => {
    const { page } = await launch(homeOf())
    await goTo(page, 'Import')
    await dropFile(page, 'chequing.csv', TAKEN)
    await mapTo(page, 'bank:chequing')
    await expect.poll(() => page.getByText(copy.imports.joins.waiting(2)).count()).toBe(1)
    const picker = pickerFor(page, 'WISE PAYMENTS', '2026-07-06', '500.00 CAD')
    await expect.poll(() => picker.count()).toBe(1)
    await picker.selectOption({ label: FROM_WISE() })

    await expect
      .poll(() => rowAt(page, 'WISE PAYMENTS AGAIN').getByRole('combobox').count())
      .toBe(0)
    await expect.poll(() => page.getByText(copy.imports.joins.waiting(2)).count()).toBe(0)
    await expect.poll(() => confirm(page, ['bank:chequing']).count()).toBe(1)
    await confirm(page, ['bank:chequing']).click()
    const words = copy.imports.written('chequing.csv', 'bank:chequing', {
      written: 3,
      skipped: 0,
      other: 0,
      joined: 1,
    })
    await expect
      .poll(() => region(page).getByRole('button', { name: words, exact: true }).count())
      .toBe(1)
  })

  test('walks eight waiting pickers with the arrows and Tab, then reaches Import', async () => {
    const { page } = await launch(homeOf({ many: true }))
    await goTo(page, 'Import')
    await dropFile(page, 'chequing.csv', EIGHT)
    await mapTo(page, 'bank:chequing')
    await expect.poll(() => page.getByText(copy.imports.joins.waiting(8)).count()).toBe(1)
    await page.getByRole('button', { name: copy.imports.joins.first, exact: true }).click()
    await expect.poll(() => focusedId(page)).toBe('import-joined-2')

    for (let n = 1; n <= 8; n++) {
      const rowDate = `2026-07-${String(n + 1).padStart(2, '0')}`
      const transferDate = `2026-07-${String(n).padStart(2, '0')}`
      const name = copy.imports.joins.row('WISE PAYMENTS', shownDay(rowDate), `${100 + n}.00 CAD`)
      await page.keyboard.press('ArrowDown')
      await expect
        .poll(() =>
          selectedOption(
            page,
            name,
            copy.imports.joins.from('wise:cad', shownDay(transferDate)),
          ).count(),
        )
        .toBe(1)
      await page.keyboard.press('Tab')
      if (n < 8) await expect.poll(() => focusedId(page)).toBe(`import-joined-${n + 2}`)
    }
    await expect.poll(() => focusedText(page)).toBe(copy.imports.joins.see(1))
    await page.keyboard.press('Tab')
    await expect
      .poll(() => focusedText(page))
      .toBe(copy.imports.confirm(copy.imports.accounts(['bank:chequing'])))
  })

  test('Ctrl+Z takes the import back, and dropping the file again asks from Choose', async () => {
    const { page, press } = await launch(homeOf())
    await onRows(page, 'chequing.csv', CHEQUING)
    const picker = pickerFor(page, 'WISE PAYMENTS', '2026-07-06', '500.00 CAD')
    await expect.poll(() => picker.count()).toBe(1)
    await picker.selectOption({ label: FROM_WISE() })
    await expect.poll(() => confirm(page, ['bank:chequing']).count()).toBe(1)
    await confirm(page, ['bank:chequing']).click()
    const words = copy.imports.written('chequing.csv', 'bank:chequing', {
      written: 2,
      skipped: 0,
      other: 0,
      joined: 1,
    })
    await expect
      .poll(() => region(page).getByRole('button', { name: words, exact: true }).count())
      .toBe(1)

    press('ctrl+z')
    await goTo(page, 'Import')
    await expect
      .poll(async () => (await importLines(page)).some((line) => line.includes('chequing.csv')))
      .toBe(false)
    await dropFile(page, 'chequing.csv', CHEQUING)
    await expect
      .poll(() => selectedOption(page, pickerName(), copy.imports.joins.choose).count())
      .toBe(1)
  })

  test('removing the joined import and dropping the file again asks again and joins again', async () => {
    const { page } = await launch(homeOf())
    await onRows(page, 'chequing.csv', CHEQUING)
    const name = pickerName()
    const picker = page.getByRole('combobox', { name, exact: true })
    await expect.poll(() => picker.count()).toBe(1)
    await picker.selectOption({ label: FROM_WISE() })
    await expect.poll(() => confirm(page, ['bank:chequing']).count()).toBe(1)
    await confirm(page, ['bank:chequing']).click()
    const words = copy.imports.written('chequing.csv', 'bank:chequing', {
      written: 2,
      skipped: 0,
      other: 0,
      joined: 1,
    })
    await expect
      .poll(() => region(page).getByRole('button', { name: words, exact: true }).count())
      .toBe(1)

    await pressDelete(page, 'chequing.csv')
    await expect
      .poll(async () => (await importLines(page)).some((line) => line.includes('chequing.csv')))
      .toBe(false)
    await dropFile(page, 'chequing.csv', CHEQUING)
    await expect.poll(() => selectedOption(page, name, copy.imports.joins.choose).count()).toBe(1)
    await page.getByRole('combobox', { name, exact: true }).selectOption({ label: FROM_WISE() })
    await expect.poll(() => confirm(page, ['bank:chequing']).count()).toBe(1)
    await confirm(page, ['bank:chequing']).click()
    await expect
      .poll(() => region(page).getByRole('button', { name: words, exact: true }).count())
      .toBe(1)
  })

  test('changing Into away and back asks the row again', async () => {
    const { page } = await launch(homeOf({ savings: true }))
    await onRows(page, 'chequing.csv', CHEQUING)
    const name = pickerName()
    const picker = page.getByRole('combobox', { name, exact: true })
    await expect.poll(() => picker.count()).toBe(1)
    await picker.selectOption({ label: FROM_WISE() })
    await expect.poll(() => confirm(page, ['bank:chequing']).count()).toBe(1)

    await toSetup(page)
    const into = page.getByRole('combobox', { name: copy.imports.account.label, exact: true })
    await expect.poll(() => into.count()).toBe(1)
    await into.selectOption({ label: 'bank:savings' })
    await into.selectOption({ label: 'bank:chequing' })
    await toRows(page)
    await expect.poll(() => selectedOption(page, name, copy.imports.joins.choose).count()).toBe(1)
    await expect.poll(() => page.getByText(copy.imports.joins.waiting(1)).count()).toBe(1)
  })

  test('dropping the same file again asks from Choose', async () => {
    const { page } = await launch(homeOf())
    await onRows(page, 'chequing.csv', CHEQUING)
    const name = pickerName()
    const picker = page.getByRole('combobox', { name, exact: true })
    await expect.poll(() => picker.count()).toBe(1)
    await picker.selectOption({ label: FROM_WISE() })
    await expect.poll(() => confirm(page, ['bank:chequing']).count()).toBe(1)

    await dropFile(page, 'chequing.csv', CHEQUING)
    await expect.poll(() => selectedOption(page, name, copy.imports.joins.choose).count()).toBe(1)
  })

  test('going to the Ledger and back keeps the answer and shows Import', async () => {
    const { page } = await launch(homeOf())
    await onRows(page, 'chequing.csv', CHEQUING)
    const name = pickerName()
    const picker = page.getByRole('combobox', { name, exact: true })
    await expect.poll(() => picker.count()).toBe(1)
    await picker.selectOption({ label: FROM_WISE() })
    await expect.poll(() => confirm(page, ['bank:chequing']).count()).toBe(1)

    await goTo(page, 'Ledger')
    await goTo(page, 'Import')
    await expect.poll(() => selectedOption(page, name, FROM_WISE()).count()).toBe(1)
    await expect.poll(() => confirm(page, ['bank:chequing']).count()).toBe(1)
  })

  test('changing the ledger asks the row again, and undo restores its answer', async () => {
    const { page, press } = await launch(homeOf())
    await onRows(page, 'chequing.csv', CHEQUING)
    const name = pickerName()
    const picker = page.getByRole('combobox', { name, exact: true })
    await expect.poll(() => picker.count()).toBe(1)
    await picker.selectOption({ label: FROM_WISE() })
    await expect.poll(() => confirm(page, ['bank:chequing']).count()).toBe(1)

    const list = 'ol[aria-label=Ledger]'
    await goTo(page, 'Ledger')
    await page.locator(list).focus()
    await expect.poll(() => rows(page)).toHaveLength(1)
    press('Delete')
    await expect.poll(() => rows(page)).toEqual([])
    await goTo(page, 'Import')
    await expect.poll(() => table(page).getByRole('combobox').count()).toBe(0)
    await expect.poll(() => confirm(page, ['bank:chequing']).count()).toBe(1)

    await goTo(page, 'Ledger')
    await page.locator(list).focus()
    press('ctrl+z')
    await expect.poll(() => rows(page)).toHaveLength(1)
    await goTo(page, 'Import')
    await expect.poll(() => selectedOption(page, name, FROM_WISE()).count()).toBe(1)
  })

  test('a card’s own file asks about the payment sorted to the card', async () => {
    const { page } = await launch(homeOf({ card: true }))
    await onRows(page, 'visa.csv', VISA, 'visa')
    const name = copy.imports.joins.row('Card paid', shownDay('2026-07-16'), '300.00 CAD')
    const picker = rowAt(page, 'Card paid').getByRole('combobox', { name, exact: true })

    await expect.poll(() => picker.count()).toBe(1)
    await expect
      .poll(() => picker.getByRole('option').allTextContents())
      .toEqual([
        copy.imports.joins.choose,
        copy.imports.joins.from('bank:chequing', shownDay('2026-07-15')),
        copy.imports.joins.none,
      ])
    await picker.selectOption({ label: copy.imports.joins.none })
    await expect
      .poll(() =>
        rowAt(page, 'Card paid')
          .getByText(copy.imports.joins.twicePaid('visa', '300.00 CAD', 'bank:chequing'), {
            exact: true,
          })
          .count(),
      )
      .toBe(1)
  })

  test('a jar’s own file asks about the move Wise’s file wrote into it', async () => {
    const { page } = await launch(homeOf({ jar: true }))
    await onRows(page, 'jar.csv', JAR, 'wise:jar')
    const name = copy.imports.joins.row('From Wise', shownDay('2026-07-14'), '200.00 CAD')
    const picker = rowAt(page, 'From Wise').getByRole('combobox', { name, exact: true })

    await expect.poll(() => picker.count()).toBe(1)
    await expect
      .poll(() => picker.getByRole('option').allTextContents())
      .toEqual([
        copy.imports.joins.choose,
        copy.imports.joins.from('wise:cad', shownDay('2026-07-14')),
        copy.imports.joins.none,
      ])
  })

  test('an answer in a wait leaves the cursor on the first picker still waiting', async () => {
    const { page } = await launch(homeOf({ jar: true }))
    await onRows(page, 'jar.csv', JAR, 'wise:jar')
    const yes = page.getByRole('button', { name: copy.imports.yes, exact: true })
    await expect.poll(() => yes.count()).toBe(1)
    await yes.focus()
    await page.keyboard.press('Enter')

    await expect.poll(() => page.getByText(copy.imports.joins.waiting(1)).count()).toBe(1)
    await expect.poll(() => focusedId(page)).toBe('import-joined-2')
  })

  test('a file with no transfer to ask about shows Import at once and writes as before', async () => {
    const { page } = await launch(homeOf({ noWise: true }))
    await onRows(page, 'chequing.csv', CHEQUING)
    const name = copy.imports.joins.row('WISE PAYMENTS', shownDay('2026-07-06'), '500.00 CAD')

    await expect.poll(() => confirm(page, ['bank:chequing']).count()).toBe(1)
    expect(await page.getByRole('combobox', { name, exact: true }).count()).toBe(0)
    expect(await page.getByText(copy.imports.joins.waiting(1)).count()).toBe(0)
    await confirm(page, ['bank:chequing']).click()
    const words = copy.imports.written('chequing.csv', 'bank:chequing', {
      written: 2,
      skipped: 0,
      other: 0,
    })
    await expect
      .poll(() => region(page).getByRole('button', { name: words, exact: true }).count())
      .toBe(1)
  })

  test('keeps the rows’ box, the line and the button in view at 360 by 400', async () => {
    const { page } = await launch(homeOf({ long: true, twins: true, many: true }))
    await page.setViewportSize({ width: 360, height: 400 })
    await onRows(page, 'chequing.csv', NARROW)
    const box = rowsBox(page)
    const first = page.getByRole('button', { name: copy.imports.joins.first, exact: true })
    const waiting = page.getByText(copy.imports.joins.waiting(2))
    const longName = 'wise:household-joint-everyday-cad'
    const mon6 = copy.imports.joins.row('WISE PAYMENTS', shownDay('2026-07-06'), '500.00 CAD')
    const wed8 = copy.imports.joins.row('WISE PAYMENTS AGAIN', shownDay('2026-07-08'), '500.00 CAD')

    await expect.poll(() => waiting.count()).toBe(1)
    await expect
      .poll(async () => (await box.boundingBox())?.height ?? 0)
      .toBeGreaterThanOrEqual(120)
    await inView(page, waiting)
    await inView(page, first)
    await expect
      .poll(async () => {
        const words = await waiting.boundingBox()
        const button = await first.boundingBox()
        return (
          words !== null &&
          button !== null &&
          words.height <= button.height &&
          (await endsUnder(box, first))
        )
      })
      .toBe(true)
    await expect
      .poll(() => page.evaluate(() => document.scrollingElement?.scrollWidth ?? 0))
      .toBeLessThanOrEqual(360)

    const picked = page.getByRole('combobox', { name: mon6, exact: true })
    const still = page.getByRole('combobox', { name: wed8, exact: true })
    await picked.selectOption({ label: copy.imports.joins.from(longName, shownDay('2026-07-03')) })
    await expect.poll(() => selectedOption(page, wed8, copy.imports.joins.choose).count()).toBe(1)
    await still.selectOption({ label: copy.imports.joins.none })
    const note = rowAt(page, 'WISE PAYMENTS AGAIN').getByText(
      copy.imports.joins.twiceIn('bank:chequing', '500.00 CAD', longName),
    )
    await expect.poll(() => note.count()).toBe(1)
    // What the rows' box shows, with its sideways scroll back at the start.
    const shownRight = () =>
      box.evaluate((element) => {
        element.scrollLeft = 0
        return element.getBoundingClientRect().left + element.clientWidth
      })
    for (const target of [picked, still, note]) {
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
      .poll(() =>
        picked.evaluate(
          (element) => (element as HTMLSelectElement).selectedOptions[0]?.textContent?.trim() ?? '',
        ),
      )
      .toMatch(new RegExp(`^${shownDay('2026-07-03')},`))
    await expect
      .poll(() => note.evaluate((element) => element.scrollWidth <= element.clientWidth))
      .toBe(true)
    await expect
      .poll(async () => (await box.boundingBox())?.height ?? 0)
      .toBeGreaterThanOrEqual(120)
    await expect
      .poll(() => page.evaluate(() => document.scrollingElement?.scrollWidth ?? 0))
      .toBeLessThanOrEqual(360)

    await page.setViewportSize({ width: 1280, height: 800 })
    await expect
      .poll(() =>
        picked.evaluate((element) => {
          const before = element.getBoundingClientRect().width
          const prior = element.style.width
          element.style.width = 'max-content'
          const after = element.getBoundingClientRect().width
          element.style.width = prior
          return before >= after
        }),
      )
      .toBe(true)
    await page.setViewportSize({ width: 360, height: 400 })

    await dropFile(page, 'chequing.csv', EIGHT)
    const many = page.getByText(copy.imports.joins.waiting(8))
    await expect.poll(() => many.count()).toBe(1)
    await expect
      .poll(async () => (await box.boundingBox())?.height ?? 0)
      .toBeGreaterThanOrEqual(120)
    await inView(page, many)
    await inView(page, first)
    await expect
      .poll(async () => {
        const words = await many.boundingBox()
        const button = await first.boundingBox()
        return (
          words !== null &&
          button !== null &&
          words.height <= button.height &&
          (await endsUnder(box, first))
        )
      })
      .toBe(true)
    await expect
      .poll(() => page.evaluate(() => document.scrollingElement?.scrollWidth ?? 0))
      .toBeLessThanOrEqual(360)
  })

  test('shows ten whole rows at 1280 by 800 with two rows asked, and keeps the line in view with eight', async () => {
    const { page } = await launch(homeOf({ many: true }))
    await page.setViewportSize({ width: 1280, height: 800 })
    await onRows(page, 'chequing.csv', FOURTEEN)
    const box = rowsBox(page)
    const waiting = page.getByText(copy.imports.joins.waiting(2))
    await expect.poll(() => waiting.count()).toBe(1)
    await expect
      .poll(() => pickerFor(page, 'WISE PAYMENTS', '2026-07-06', '500.00 CAD').count())
      .toBe(1)
    await expect
      .poll(() => pickerFor(page, 'WISE PAYMENTS AGAIN', '2026-07-08', '500.00 CAD').count())
      .toBe(1)
    // All 14 rows show whole at 1280 by 800 with two rows asked and two lines told; 5 show
    // with eight asked and one line told.
    await expect.poll(() => wholeRows(box)).toBeGreaterThanOrEqual(10)
    await inView(page, waiting)

    await dropFile(page, 'chequing.csv', EIGHT)
    const many = page.getByText(copy.imports.joins.waiting(8))
    await expect.poll(() => many.count()).toBe(1)
    const first = page.getByRole('button', { name: copy.imports.joins.first, exact: true })
    await inView(page, many)
    await inView(page, first)
    await expect.poll(() => scrolledTo(page)).toBe(0)
  })
})

describe('Import, a transfer with no row in the file', () => {
  const FEE = [
    'Date,Amount,Description',
    '2026-07-01,-12.00,Coffee',
    '2026-07-06,498.50,WISE PAYMENTS',
    '2026-07-10,-8.00,Bakery',
  ].join('\n')
  const MISSED = [
    'Date,Amount,Description',
    '2026-07-01,-12.00,Coffee',
    '2026-07-06,500.00,WISE PAYMENTS',
    '2026-07-09,498.50,WISE PAYMENTS AGAIN',
    '2026-07-14,-8.00,Bakery',
  ].join('\n')
  const MONTH = [
    'Date,Amount,Description',
    '2026-07-01,-12.00,Coffee',
    '2026-07-06,500.00,WISE PAYMENTS',
    '2026-07-08,500.00,WISE PAYMENTS AGAIN',
    '2026-07-31,-8.00,Bakery',
  ].join('\n')
  const WIDE = [
    'Date,Amount,Description',
    '2026-07-01,2000.00,Pay',
    ...Array.from(
      { length: 13 },
      (_, i) => `2026-07-${String(i + 2).padStart(2, '0')},-${i + 1}.00,Coffee`,
    ),
  ].join('\n')
  const LONG = [
    'Date,Amount,Description',
    ...Array.from(
      { length: 24 },
      (_, i) => `2026-07-${i % 2 === 0 ? '01' : '05'},-${i + 1}.00,Tea`,
    ),
    '2026-07-06,500.00,WISE PAYMENTS',
    '2026-07-09,498.50,WISE PAYMENTS AGAIN',
    ...Array.from(
      { length: 24 },
      (_, i) => `2026-07-${i % 2 === 0 ? '12' : '14'},-${i + 1}.00,Tea`,
    ),
  ].join('\n')
  const LATE = [
    'Date,Amount,Description',
    ...Array.from(
      { length: 24 },
      (_, i) => `2026-07-${i % 2 === 0 ? '01' : '05'},-${i + 1}.00,Tea`,
    ),
    '2026-07-11,500.00,WISE PAYMENTS',
    ...Array.from(
      { length: 18 },
      (_, i) => `2026-07-${i % 2 === 0 ? '12' : '14'},-${i + 1}.00,Tea`,
    ),
  ].join('\n')
  const AUGUST = [
    'Date,Amount,Description',
    ...Array.from(
      { length: 50 },
      (_, i) => `2026-08-${String(3 + (i % 26)).padStart(2, '0')},-${i + 1}.00,Tea`,
    ),
  ].join('\n')
  const SAID3 = copy.imports.joins.missingIn(
    'wise:cad',
    '500.00 CAD',
    'bank:chequing',
    shownDay('2026-07-03'),
    'bank:chequing',
  )
  const SAID7 = copy.imports.joins.missingIn(
    'wise:cad',
    '500.00 CAD',
    'bank:chequing',
    shownDay('2026-07-07'),
    'bank:chequing',
  )
  const COUNT1 = copy.imports.joins.count(1)
  const COUNT2 = copy.imports.joins.count(2)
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
    const button = confirm(page, ['bank:chequing'])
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
    const target = Math.min(
      max,
      Math.max(0, scrollTop + (pickerBox.y + pickerBox.height - desired)),
    )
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

  async function boxAt(page: Page, px: number): Promise<void> {
    const box = rowsBox(page)
    const viewport = page.viewportSize()
    if (viewport === null) throw new Error('expected a viewport')
    const now = await boxHeight(box)
    const height = Math.round(viewport.height + (px - now))
    await page.setViewportSize({ width: viewport.width, height })
    await expect.poll(async () => Math.abs((await boxHeight(box)) - px)).toBeLessThanOrEqual(0.5)
  }

  test('tells a transfer the file has no row of after the rows, and keeps Import', async () => {
    const { page } = await launch(homeOf())
    await onRows(page, 'chequing.csv', FEE)
    const box = rowsBox(page)

    await expect.poll(() => box.getByText(COUNT1, { exact: true }).count()).toBe(1)
    await expect
      .poll(() => box.getByRole('button', { name: copy.imports.joins.see(1), exact: true }).count())
      .toBe(1)
    await expect.poll(() => box.getByText(SAID3, { exact: true }).count()).toBe(1)
    await expect
      .poll(async () => {
        const last = await box.locator('tbody tr').last().boundingBox()
        const sentence = await box.getByText(SAID3, { exact: true }).boundingBox()
        return last !== null && sentence !== null && sentence.y >= last.y + last.height - 0.5
      })
      .toBe(true)
    await expect.poll(() => confirm(page, ['bank:chequing']).count()).toBe(1)
    expect(await box.getByRole('combobox').count()).toBe(0)
  })

  test('tells nothing while the transfer’s row could still come after the file’s last day', async () => {
    const { page } = await launch(homeOf())
    await onRows(page, 'chequing.csv', FEE.replace('2026-07-10', '2026-07-09'))

    await expect.poll(() => confirm(page, ['bank:chequing']).count()).toBe(1)
    expect(await rowsBox(page).getByText(SAID3, { exact: true }).count()).toBe(0)
  })

  test('tells nothing while the transfer’s row could have come before the file’s first day', async () => {
    const { page } = await launch(homeOf())
    await onRows(page, 'chequing.csv', FEE.replace('2026-07-01', '2026-07-03'))

    await expect.poll(() => confirm(page, ['bank:chequing']).count()).toBe(1)
    expect(await rowsBox(page).getByText(SAID3, { exact: true }).count()).toBe(0)
  })

  test('names a transfer at Choose or picked nowhere, and names its twin as answers are given', async () => {
    const { page } = await launch(homeOf({ twins: true }))
    await onRows(page, 'chequing.csv', MISSED)
    const said = (words: string) => rowsBox(page).getByText(words, { exact: true })
    const picker = pickerFor(page, 'WISE PAYMENTS', '2026-07-06', '500.00 CAD')

    await expect.poll(() => page.getByText(copy.imports.joins.waiting(1)).count()).toBe(1)
    expect(await said(SAID3).count()).toBe(0)
    expect(await said(SAID7).count()).toBe(0)

    await picker.focus()
    await picker.selectOption({ label: FROM_WISE() })
    await expect.poll(() => said(SAID7).count()).toBe(1)
    expect(await said(SAID3).count()).toBe(0)
    await expect.poll(() => focusedId(page)).toBe('import-joined-3')

    await picker.selectOption({ label: copy.imports.joins.none })
    await expect.poll(() => said(SAID3).count()).toBe(1)
    await expect.poll(() => said(SAID7).count()).toBe(1)
    await expect
      .poll(async () => {
        const first = await said(SAID3).boundingBox()
        const second = await said(SAID7).boundingBox()
        return first !== null && second !== null && first.y + first.height <= second.y
      })
      .toBe(true)

    await picker.selectOption({
      label: copy.imports.joins.from('wise:cad', shownDay('2026-07-07')),
    })
    await expect.poll(() => said(SAID3).count()).toBe(1)
    await expect.poll(() => said(SAID7).count()).toBe(0)
  })

  test('tells nothing for a transfer an earlier file joined', async () => {
    const { page } = await launch(homeOf())
    await onRows(page, 'chequing.csv', CHEQUING)
    await pickerFor(page, 'WISE PAYMENTS', '2026-07-06', '500.00 CAD').selectOption({
      label: FROM_WISE(),
    })
    await expect.poll(() => confirm(page, ['bank:chequing']).count()).toBe(1)
    await confirm(page, ['bank:chequing']).click()
    const words = copy.imports.written('chequing.csv', 'bank:chequing', {
      written: 2,
      skipped: 0,
      other: 0,
      joined: 1,
    })
    await expect
      .poll(() => region(page).getByRole('button', { name: words, exact: true }).count())
      .toBe(1)

    const next = [
      'Date,Amount,Description',
      '2026-07-01,-12.00,Coffee',
      '2026-07-10,-8.00,Bakery',
    ].join('\n')
    await dropFile(page, 'chequing-2.csv', next)
    await expect.poll(() => confirm(page, ['bank:chequing']).count()).toBe(1)
    expect(await rowsBox(page).getByText(SAID3, { exact: true }).count()).toBe(0)
  })

  test('tells a transfer the file has no row of in a polite live region', async () => {
    const { page } = await launch(homeOf({ twins: true }))
    await onRows(page, 'chequing.csv', MISSED)
    const box = rowsBox(page)
    const live = box.locator('[aria-live="polite"]')

    await expect.poll(() => live.count()).toBe(1)
    await expect.poll(() => live.innerText()).toBe('')
    await pickerFor(page, 'WISE PAYMENTS', '2026-07-06', '500.00 CAD').selectOption({
      label: copy.imports.joins.none,
    })
    await expect.poll(() => live.innerText()).toBe(COUNT2)
    expect(await live.getByText(SAID3, { exact: true }).count()).toBe(0)
    expect(await live.getByText(SAID7, { exact: true }).count()).toBe(0)
  })

  test('fits two lines inside the rows’ box at 360 by 400 and keeps Import in view', async () => {
    const { page } = await launch(homeOf({ twins: true }))
    await page.setViewportSize({ width: 360, height: 400 })
    await onRows(page, 'chequing.csv', MISSED)
    await pickerFor(page, 'WISE PAYMENTS', '2026-07-06', '500.00 CAD').selectOption({
      label: copy.imports.joins.none,
    })
    const box = rowsBox(page)
    await expect.poll(() => box.getByText(COUNT2, { exact: true }).count()).toBe(1)
    const sentences = [SAID3, SAID7].map((words) => box.getByText(words, { exact: true }))
    for (const sentence of sentences) await expect.poll(() => sentence.count()).toBe(1)
    await expect
      .poll(async () => (await box.boundingBox())?.height ?? 0)
      .toBeGreaterThanOrEqual(120)
    const button = confirm(page, ['bank:chequing'])
    await inView(page, button)
    await expect.poll(() => endsUnder(box, button)).toBe(true)
    await expect
      .poll(() => page.evaluate(() => document.scrollingElement?.scrollWidth ?? 0))
      .toBeLessThanOrEqual(360)
    for (const sentence of sentences) {
      await expect
        .poll(() => sentence.evaluate((element) => element.scrollWidth <= element.clientWidth))
        .toBe(true)
      await expect
        .poll(async () => {
          const last = await box.locator('tbody tr').last().boundingBox()
          const own = await sentence.boundingBox()
          return last !== null && own !== null && own.y >= last.y + last.height - 0.5
        })
        .toBe(true)
    }
  })

  test('names nothing through a correct month, at Choose, after the right picks and on a second drop', async () => {
    const { page } = await launch(homeOf({ twins: true }))
    await onRows(page, 'chequing.csv', MONTH)
    const box = rowsBox(page)
    const live = box.locator('[aria-live="polite"]')

    await expect.poll(() => box.locator('li').count()).toBe(0)
    await expect.poll(() => live.innerText()).toBe('')
    await pickerFor(page, 'WISE PAYMENTS', '2026-07-06', '500.00 CAD').selectOption({
      label: FROM_WISE(),
    })
    await pickerFor(page, 'WISE PAYMENTS AGAIN', '2026-07-08', '500.00 CAD').selectOption({
      label: copy.imports.joins.from('wise:cad', shownDay('2026-07-07')),
    })
    await expect.poll(() => confirm(page, ['bank:chequing']).count()).toBe(1)
    expect(await box.locator('li').count()).toBe(0)
    expect(await live.innerText()).toBe('')
    await confirm(page, ['bank:chequing']).click()
    const words = copy.imports.written('chequing.csv', 'bank:chequing', {
      written: 4,
      skipped: 0,
      other: 0,
      joined: 2,
    })
    await expect
      .poll(() => region(page).getByRole('button', { name: words, exact: true }).count())
      .toBe(1)

    await dropFile(page, 'chequing.csv', MONTH)
    await expect
      .poll(() =>
        region(page)
          .getByText(copy.imports.preview.nothingNew('chequing.csv', 4), { exact: true })
          .count(),
      )
      .toBe(1)
    expect(await rowsBox(page).locator('li').count()).toBe(0)
  })

  test('shows both lines and at least ten whole rows at 1280 by 800', async () => {
    const { page } = await launch(homeOf({ twins: true }))
    await page.setViewportSize({ width: 1280, height: 800 })
    await onRows(page, 'chequing.csv', WIDE)
    const box = rowsBox(page)

    await expect.poll(() => box.getByText(SAID3, { exact: true }).count()).toBe(1)
    await expect.poll(() => box.getByText(SAID7, { exact: true }).count()).toBe(1)
    // All 14 rows show whole at 1280 by 800 above the count's line.
    await expect.poll(() => wholeRows(box)).toBeGreaterThanOrEqual(10)
  })

  test('keeps the picker and Import still as the count comes, goes or changes', async () => {
    for (const size of [
      { width: 360, height: 400 },
      { width: 1280, height: 800 },
    ]) {
      for (const long of [false, true]) {
        const { page } = await launch(homeOf({ twins: true }))
        await page.setViewportSize(size)
        await onRows(page, 'chequing.csv', long ? LONG : MISSED)
        const box = rowsBox(page)
        await box.evaluate((element) => {
          element.scrollTop = 0
        })
        const picker = pickerFor(page, 'WISE PAYMENTS', '2026-07-06', '500.00 CAD')
        await expect.poll(() => picker.count()).toBe(1)
        if (long) await toEdge(page, picker)
        const moves = [
          await still(page, picker, () => picker.selectOption({ label: FROM_WISE() })),
          await still(page, picker, () => picker.selectOption({ label: copy.imports.joins.none })),
          await still(page, picker, () =>
            picker.selectOption({
              label: copy.imports.joins.from('wise:cad', shownDay('2026-07-07')),
            }),
          ),
        ]
        expect(await countText(box)).toBe(COUNT1)
        expect(moves[1]?.importMoved).not.toBeNull()
        for (const move of moves) {
          expect(Math.abs(move.pickerMoved)).toBeLessThanOrEqual(0.5)
          if (move.importMoved !== null) {
            expect(Math.abs(move.importMoved)).toBeLessThanOrEqual(0.5)
          }
          expect(move.uncovered).toBe(true)
        }
      }
    }
  })

  test('sticks the count to the box’s bottom only from 15.1rem, keeping it after the last row below', async () => {
    for (const width of [360, 1280]) {
      const { page } = await launch(homeOf({ twins: true }))
      await page.setViewportSize({ width, height: 800 })
      await onRows(page, 'chequing.csv', LONG)
      await pickerFor(page, 'WISE PAYMENTS', '2026-07-06', '500.00 CAD').selectOption({
        label: copy.imports.joins.none,
      })
      const box = rowsBox(page)
      await box.evaluate((element) => {
        element.scrollTop = 0
      })
      await expect.poll(() => countText(box)).toBe(COUNT2)
      const live = countLine(box)

      await boxAt(page, 237.6)
      await expect
        .poll(async () => {
          const whole = await live.boundingBox()
          const inner = await innerBox(box)
          return whole !== null && whole.y >= inner.bottom - 0.5
        })
        .toBe(true)
      await boxAt(page, 245.6)
      await expect
        .poll(async () => {
          const whole = await live.boundingBox()
          const inner = await innerBox(box)
          return (
            whole !== null &&
            whole.y >= inner.top - 0.5 &&
            whole.y + whole.height <= inner.bottom + 0.5
          )
        })
        .toBe(true)
      await expect
        .poll(async () => {
          const lineBottom = await live.evaluate(
            (element) => element.parentElement?.getBoundingClientRect().bottom ?? Number.NaN,
          )
          return Math.abs(lineBottom - (await innerBox(box)).bottom)
        })
        .toBeLessThanOrEqual(1)
    }
  })

  test('reaches the count and each sentence by scrolling and See them', async () => {
    const { page } = await launch(homeOf({ twins: true }))
    await page.setViewportSize({ width: 360, height: 400 })
    await onRows(page, 'chequing.csv', LATE)
    const box = rowsBox(page)

    await expect.poll(() => box.getByText(SAID3, { exact: true }).count()).toBe(1)
    await pickerFor(page, 'WISE PAYMENTS', '2026-07-11', '500.00 CAD').selectOption({
      label: copy.imports.joins.none,
    })
    await expect.poll(() => countText(box)).toBe(COUNT2)
    const seen = await box.evaluate(
      (element, sentences) => {
        const rect = element.getBoundingClientRect()
        const top = rect.top + element.clientTop
        const bottom = top + element.clientHeight
        const live = element.querySelector('[aria-live="polite"]')
        const line = live?.parentElement ?? null
        const list = [...element.querySelectorAll('li')]
        const whole = (one: DOMRect | undefined) =>
          one !== undefined && one.top >= top - 1 && one.bottom <= bottom + 1
        const found = { line: false, sentences: sentences.map(() => false) }
        const max = element.scrollHeight
        for (let at = 0; at <= max; at += 4) {
          element.scrollTop = at
          if (whole(line?.getBoundingClientRect())) found.line = true
          for (const [index, text] of sentences.entries()) {
            const match = list.find((one) => (one.textContent ?? '').trim() === text)
            if (whole(match?.getBoundingClientRect())) found.sentences[index] = true
          }
        }
        element.scrollTop = 0
        return found
      },
      [SAID3, SAID7],
    )
    expect(seen.line).toBe(true)
    expect(seen.sentences).toEqual([true, true])
    const first = box.getByText(SAID3, { exact: true })
    await box.evaluate((element) => {
      element.scrollTop = 0
    })
    await box
      .getByRole('button', { name: copy.imports.joins.see(2), exact: true })
      .evaluate((element) => {
        if (element instanceof HTMLElement) element.click()
      })
    await expect
      .poll(async () => {
        const inner = await innerBox(box)
        const own = await first.boundingBox()
        return own !== null && own.y >= inner.top - 1 && own.y <= inner.bottom + 1
      })
      .toBe(true)
  })

  test('draws no strip for a file with nothing due', async () => {
    const { page } = await launch(homeOf({ twins: true }))
    await page.setViewportSize({ width: 1280, height: 800 })
    await onRows(page, 'chequing.csv', AUGUST)
    const box = rowsBox(page)

    await expect.poll(() => box.locator('[aria-live="polite"]').count()).toBe(1)
    await expect.poll(() => countText(box)).toBe('')
    await box.evaluate((element) => {
      element.scrollTop = element.scrollHeight
    })
    await expect
      .poll(async () => {
        const inner = await innerBox(box)
        const last = await box.locator('tbody tr').last().boundingBox()
        return last === null ? 99 : Math.abs(last.y + last.height - inner.bottom)
      })
      .toBeLessThanOrEqual(1)
    await expect
      .poll(() =>
        countLine(box).evaluate(
          (element) => element.parentElement?.getBoundingClientRect().height ?? 0,
        ),
      )
      .toBeLessThanOrEqual(1)
  })
})

function pickerName(): string {
  return copy.imports.joins.row('WISE PAYMENTS', shownDay('2026-07-06'), '500.00 CAD')
}

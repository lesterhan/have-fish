// A move to another account of mine in the same currency: asked on the rows, by hand, each time.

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
  shownDay,
} from './app'
import {
  cellsAt,
  confirm,
  dropFile,
  mapTo,
  onImport,
  pickColumn,
  region,
  selectedOption,
  table,
  toSetup,
} from './statement'

const MONTH = [
  'Date,Amount,Currency,Description,Direction,Got,Got in,Charge',
  '2026-07-01,900.00,CZK,Salary,IN,,,',
  '2026-07-03,120.00,CZK,Bakery,OUT,,,',
  '2026-07-05,200.00,CZK,To savings,NEUTRAL,200.00,CZK,',
  '2026-07-09,50.00,CZK,To trip jar,NEUTRAL,,,3.00',
  '2026-07-12,400.00,CZK,Crowns to dollars,NEUTRAL,24.00,CAD,5.00',
].join('\n')

const HEADER = 'Date,Amount,Currency,Description,Direction,Got,Got in,Charge'

const MONTH14 = [
  HEADER,
  '2026-07-01,900.00,CZK,Salary,IN,,,',
  '2026-07-03,120.00,CZK,Bakery,OUT,,,',
  '2026-07-05,200.00,CZK,To savings,NEUTRAL,200.00,CZK,',
  '2026-07-09,50.00,CZK,To trip jar,NEUTRAL,,,3.00',
  '2026-07-12,400.00,CZK,Crowns to dollars,NEUTRAL,24.00,CAD,5.00',
  '2026-07-13,1.00,CZK,Row 1,OUT,,,',
  '2026-07-14,2.00,CZK,Row 2,IN,,,',
  '2026-07-15,3.00,CZK,Row 3,OUT,,,',
  '2026-07-16,4.00,CZK,Row 4,IN,,,',
  '2026-07-17,5.00,CZK,Row 5,OUT,,,',
  '2026-07-18,6.00,CZK,Row 6,IN,,,',
  '2026-07-19,7.00,CZK,Row 7,OUT,,,',
  '2026-07-20,8.00,CAD,Row 8,IN,,,',
  '2026-07-21,9.00,CZK,Row 9,OUT,,,',
].join('\n')

const MANY = [
  HEADER,
  '2026-07-01,900.00,CZK,Salary,IN,,,',
  '2026-07-21,20.00,CAD,Souvenirs,OUT,,,',
  ...Array.from(
    { length: 12 },
    (_, i) =>
      `2026-07-${String(i + 4).padStart(2, '0')},${(i + 1) * 10}.00,CZK,To jar ${i + 1},NEUTRAL,,,`,
  ),
].join('\n')

const ONLY = [
  HEADER,
  '2026-07-01,900.00,CZK,Salary,IN,,,',
  '2026-07-03,120.00,CZK,Bakery,OUT,,,',
  '2026-07-12,400.00,CZK,Crowns to dollars,NEUTRAL,24.00,CAD,5.00',
].join('\n')

const AUGUST = [
  HEADER,
  '2026-08-05,200.00,CZK,To savings,NEUTRAL,,,',
  '2026-08-09,50.00,CZK,To trip jar,NEUTRAL,,,',
].join('\n')

const ALIKE = [
  HEADER,
  '2026-07-12,400.00,CZK,Crowns to dollars,NEUTRAL,24.00,CAD,5.00',
  '2026-07-03,120.00,CZK,Bakery,OUT,,,',
  '2026-07-05,200.00,CZK,To savings,NEUTRAL,,,',
  '2026-07-01,900.00,CZK,Salary,IN,,,',
  '2026-07-02,10.00,CZK,Coffee,OUT,,,',
  '2026-07-19,200.00,CZK,To savings,NEUTRAL,,,',
].join('\n')

const ALIKE_SAME = [
  HEADER,
  '2026-07-12,400.00,CZK,Crowns to dollars,NEUTRAL,24.00,CAD,5.00',
  '2026-07-03,120.00,CZK,Bakery,OUT,,,',
  '2026-07-05,200.00,CZK,To savings,NEUTRAL,,,',
  '2026-07-01,900.00,CZK,Salary,IN,,,',
  '2026-07-02,10.00,CZK,Coffee,OUT,,,',
  '2026-07-05,200.00,CZK,To savings,NEUTRAL,,,',
].join('\n')

const JULY_AGAIN = [
  HEADER,
  '2026-07-01,900.00,CZK,Salary,IN,,,',
  '2026-07-03,120.00,CZK,Bakery,OUT,,,',
  '2026-07-05,200.00,CZK,To savings,NEUTRAL,200.00,CZK,',
  '2026-07-09,50.00,CZK,To trip jar,NEUTRAL,,,3.00',
  '2026-07-12,400.00,CZK,Crowns to dollars,NEUTRAL,24.00,CAD,5.00',
  '2026-07-20,30.00,CZK,To savings,NEUTRAL,,,',
  '2026-07-21,20.00,CZK,To trip jar,NEUTRAL,,,',
].join('\n')

async function jars(page: Page): Promise<void> {
  await addAccount(page, 'wise:czk-savings', 'bank', 'CZK')
  await addAccount(page, 'wise:czk-trip', 'bank', 'CZK')
  await addAccount(page, 'wise:cad', 'bank', 'CAD')
  await onImport(page)
}

async function monthReady(page: Page, text = MONTH): Promise<void> {
  await dropFile(page, 'month.csv', text)
  await mapTo(page, 'wise:czk', { currency: 'Currency' })
  await pickColumn(page, copy.imports.columns.direction, 'Direction')
  await pickColumn(page, copy.imports.direction.out, 'OUT')
  await pickColumn(page, copy.imports.direction.in, 'IN')
  await pickColumn(page, copy.imports.columns.paid, 'Got')
  await pickColumn(page, copy.imports.columns.paidIn, 'Got in')
  await pickColumn(page, copy.imports.direction.move, 'NEUTRAL')
  await pickColumn(page, copy.imports.columns.fee, 'Charge')
  await pickColumn(page, copy.imports.fee.label, copy.imports.fee.top)
  await pickColumn(page, copy.imports.to.row('CAD'), 'wise:cad')
}

async function answer(
  page: Page,
  date: string,
  amount: string,
  description: string,
  name: string,
): Promise<void> {
  const label = copy.imports.moves.row(description, shownDay(date), amount)
  await page.getByRole('combobox', { name: label, exact: true }).selectOption({ label: name })
}

const inside = (
  box: { x: number; y: number; width: number; height: number },
  w: number,
  h: number,
) => box.x >= 0 && box.y >= 0 && box.x + box.width <= w && box.y + box.height <= h

describe('Import, a move within one currency', () => {
  test('asks in each move’s row, with the accounts that hold its currency, and holds Import', async () => {
    const { page } = await launch(aHome())
    await jars(page)
    await monthReady(page)
    const rows = [
      copy.imports.moves.row('To savings', shownDay('2026-07-05'), '200.00 CZK'),
      copy.imports.moves.row('To trip jar', shownDay('2026-07-09'), '50.00 CZK'),
    ]

    for (const label of rows) {
      await expect
        .poll(() => selectedOption(page, label, copy.imports.account.choose).count())
        .toBe(1)
      await expect
        .poll(async () =>
          page
            .getByRole('combobox', { name: label, exact: true })
            .getByRole('option')
            .allTextContents(),
        )
        .toEqual([copy.imports.account.choose, 'wise:czk-savings', 'wise:czk-trip'])
    }
    await expect
      .poll(async () => (await cellsAt(page, 'To savings'))[1])
      .toContain(copy.imports.preview.moveWithin('CZK'))
    await expect
      .poll(async () => (await cellsAt(page, 'To savings'))[1])
      .toContain(copy.imports.moves.wentTo)
    await expect.poll(() => page.getByText(copy.imports.moves.waiting(2)).count()).toBe(1)
    await expect.poll(() => confirm(page, ['wise:czk', 'wise:cad']).count()).toBe(0)
  })

  test('says one move is left once the other is answered, and still holds Import', async () => {
    const { page } = await launch(aHome())
    await jars(page)
    await monthReady(page)

    await answer(page, '2026-07-05', '200.00 CZK', 'To savings', 'wise:czk-savings')

    await expect.poll(() => page.getByText(copy.imports.moves.waiting(1)).count()).toBe(1)
    await expect
      .poll(() =>
        selectedOption(
          page,
          copy.imports.moves.row('To trip jar', shownDay('2026-07-09'), '50.00 CZK'),
          copy.imports.account.choose,
        ).count(),
      )
      .toBe(1)
    await expect.poll(() => confirm(page, ['wise:czk', 'wise:cad']).count()).toBe(0)
  })

  test('imports each move into its jar and shows the balances written', async () => {
    const { page } = await launch(aHome())
    await jars(page)
    await monthReady(page)
    await answer(page, '2026-07-05', '200.00 CZK', 'To savings', 'wise:czk-savings')
    await answer(page, '2026-07-09', '50.00 CZK', 'To trip jar', 'wise:czk-trip')
    await expect.poll(() => page.getByText(copy.imports.moves.waiting(1)).count()).toBe(0)
    await expect.poll(() => page.getByText(copy.imports.moves.waiting(2)).count()).toBe(0)

    await confirm(page, ['wise:czk', 'wise:cad']).click()
    const words = copy.imports.written(
      'month.csv',
      copy.imports.accounts(['wise:czk', 'wise:cad']),
      { written: 5, skipped: 0, other: 0, neither: 0, fees: 2, moves: 3 },
    )
    await expect
      .poll(() => region(page).getByRole('button', { name: words, exact: true }).count())
      .toBe(1)
    await goTo(page, 'Accounts')
    await expect
      .poll(() => accountLines(page))
      .toEqual(
        expect.arrayContaining([
          ':czk | 122.00 CZK',
          ':czk-savings | 200.00 CZK',
          ':czk-trip | 50.00 CZK',
          ':cad | 24.00 CAD',
        ]),
      )
  })

  test('reads the moves imported before and asks nothing when the file comes again', async () => {
    const { page } = await launch(aHome())
    await jars(page)
    await monthReady(page)
    await answer(page, '2026-07-05', '200.00 CZK', 'To savings', 'wise:czk-savings')
    await answer(page, '2026-07-09', '50.00 CZK', 'To trip jar', 'wise:czk-trip')
    await confirm(page, ['wise:czk', 'wise:cad']).click()
    const words = copy.imports.written(
      'month.csv',
      copy.imports.accounts(['wise:czk', 'wise:cad']),
      { written: 5, skipped: 0, other: 0, neither: 0, fees: 2, moves: 3 },
    )
    await expect
      .poll(() => region(page).getByRole('button', { name: words, exact: true }).count())
      .toBe(1)

    await monthReady(page)
    for (const description of ['To savings', 'To trip jar']) {
      await expect
        .poll(async () => (await cellsAt(page, description))[1])
        .toContain(copy.imports.preview.known)
    }
    for (const [date, amount] of [
      ['2026-07-05', '200.00 CZK'],
      ['2026-07-09', '50.00 CZK'],
    ] as const) {
      const label = copy.imports.moves.row(
        date === '2026-07-05' ? 'To savings' : 'To trip jar',
        shownDay(date),
        amount,
      )
      await expect
        .poll(() => page.getByRole('combobox', { name: label, exact: true }).count())
        .toBe(0)
    }
    await expect.poll(() => page.getByText(copy.imports.moves.waiting(1)).count()).toBe(0)
    await expect.poll(() => page.getByText(copy.imports.moves.waiting(2)).count()).toBe(0)
    await expect.poll(() => confirm(page, ['wise:czk', 'wise:cad']).count()).toBe(0)
  })

  test('asks again after an undo of the import', async () => {
    const { page, press } = await launch(aHome())
    await jars(page)
    await monthReady(page)
    await answer(page, '2026-07-05', '200.00 CZK', 'To savings', 'wise:czk-savings')
    await answer(page, '2026-07-09', '50.00 CZK', 'To trip jar', 'wise:czk-trip')
    await confirm(page, ['wise:czk', 'wise:cad']).click()
    const words = copy.imports.written(
      'month.csv',
      copy.imports.accounts(['wise:czk', 'wise:cad']),
      { written: 5, skipped: 0, other: 0, neither: 0, fees: 2, moves: 3 },
    )
    await expect
      .poll(() => region(page).getByRole('button', { name: words, exact: true }).count())
      .toBe(1)

    press('ctrl+z')
    await goTo(page, 'Import')
    await monthReady(page)
    for (const [date, amount, description] of [
      ['2026-07-05', '200.00 CZK', 'To savings'],
      ['2026-07-09', '50.00 CZK', 'To trip jar'],
    ] as const) {
      const label = copy.imports.moves.row(description, shownDay(date), amount)
      await expect
        .poll(() => selectedOption(page, label, copy.imports.account.choose).count())
        .toBe(1)
    }
    await expect.poll(() => page.getByText(copy.imports.moves.waiting(2)).count()).toBe(1)
  })

  test('asks again for the next month set up as last time, remembering nothing', async () => {
    const { page } = await launch(aHome())
    await jars(page)
    await monthReady(page)
    await answer(page, '2026-07-05', '200.00 CZK', 'To savings', 'wise:czk-savings')
    await answer(page, '2026-07-09', '50.00 CZK', 'To trip jar', 'wise:czk-trip')
    await confirm(page, ['wise:czk', 'wise:cad']).click()
    const written = copy.imports.written(
      'month.csv',
      copy.imports.accounts(['wise:czk', 'wise:cad']),
      { written: 5, skipped: 0, other: 0, neither: 0, fees: 2, moves: 3 },
    )
    await expect
      .poll(() => region(page).getByRole('button', { name: written, exact: true }).count())
      .toBe(1)

    await dropFile(page, 'august.csv', AUGUST)
    const bar = copy.imports.kept.into(copy.imports.accounts(['wise:czk']))
    await expect.poll(() => region(page).locator('p').filter({ hasText: bar }).count()).toBe(1)
    for (const [date, amount, description] of [
      ['2026-08-05', '200.00 CZK', 'To savings'],
      ['2026-08-09', '50.00 CZK', 'To trip jar'],
    ] as const) {
      const label = copy.imports.moves.row(description, shownDay(date), amount)
      await expect
        .poll(() => selectedOption(page, label, copy.imports.account.choose).count())
        .toBe(1)
    }
  })

  test('says no other account holds the currency, and offers one added in Accounts', async () => {
    const { page } = await launch(aHome())
    await addAccount(page, 'wise:cad', 'bank', 'CAD')
    await onImport(page)
    await monthReady(page)
    const label = copy.imports.moves.row('To savings', shownDay('2026-07-05'), '200.00 CZK')

    await expect
      .poll(() => selectedOption(page, label, copy.imports.account.choose).count())
      .toBe(1)
    await expect
      .poll(async () =>
        page
          .getByRole('combobox', { name: label, exact: true })
          .getByRole('option')
          .allTextContents(),
      )
      .toEqual([copy.imports.account.choose])
    const picker = page.getByRole('combobox', { name: label, exact: true })
    const description = await descriptionOf(picker)
    expect(description).toContain(copy.imports.moves.noOther('CZK'))
    expect(description).toContain(copy.imports.to.picksStay)
    await addAccount(page, 'wise:czk-savings', 'bank', 'CZK')
    await goTo(page, 'Import')
    await expect
      .poll(async () =>
        page
          .getByRole('combobox', { name: label, exact: true })
          .getByRole('option')
          .allTextContents(),
      )
      .toEqual([copy.imports.account.choose, 'wise:czk-savings'])
    await toSetup(
      page,
      page.getByRole('combobox', { name: copy.imports.to.row('CAD'), exact: true }),
    )
    await expect
      .poll(() => selectedOption(page, copy.imports.to.row('CAD'), 'wise:cad').count())
      .toBe(1)
  })

  test('drops the pick and asks again when the jar it picked is undone', async () => {
    const { page, press } = await launch(aHome())
    await jars(page)
    await monthReady(page)
    await addAccount(page, 'wise:czk-jar', 'bank', 'CZK')
    await goTo(page, 'Import')
    await answer(page, '2026-07-05', '200.00 CZK', 'To savings', 'wise:czk-jar')

    press('ctrl+z')
    await expect
      .poll(() => page.locator('nav[aria-label=Places] [aria-current=page]').innerText())
      .toMatch(/^Accounts/)
    await expect
      .poll(async () => (await accountLines(page)).some((line) => line.includes(':czk-jar')))
      .toBe(false)
    await goTo(page, 'Import')
    const label = copy.imports.moves.row('To savings', shownDay('2026-07-05'), '200.00 CZK')
    await expect
      .poll(() => selectedOption(page, label, copy.imports.account.choose).count())
      .toBe(1)
    await expect.poll(() => page.getByText(copy.imports.moves.waiting(2)).count()).toBe(1)
  })

  test('says Target amount is unread on every move and goes to it', async () => {
    const { page } = await launch(aHome())
    await jars(page)
    await dropFile(page, 'month.csv', MONTH)
    await mapTo(page, 'wise:czk', { currency: 'Currency' })
    await pickColumn(page, copy.imports.columns.direction, 'Direction')
    await pickColumn(page, copy.imports.direction.out, 'OUT')
    await pickColumn(page, copy.imports.direction.in, 'IN')
    await pickColumn(page, copy.imports.direction.move, 'NEUTRAL')
    await pickColumn(page, copy.imports.columns.fee, 'Charge')
    await pickColumn(page, copy.imports.fee.label, copy.imports.fee.top)

    for (const description of ['To savings', 'To trip jar', 'Crowns to dollars']) {
      await expect
        .poll(async () => (await cellsAt(page, description))[1])
        .toContain(copy.imports.preview.moveUnread)
    }
    await expect.poll(() => table(page).getByRole('combobox').count()).toBe(0)
    await expect.poll(() => page.getByText(copy.imports.moves.unread(3)).count()).toBe(1)
    await expect.poll(() => confirm(page, ['wise:czk', 'wise:cad']).count()).toBe(0)
    await page
      .getByRole('button', {
        name: copy.imports.rows.goTo(copy.imports.columns.paid),
        exact: true,
      })
      .click()
    await expect.poll(() => focusedId(page)).toBe('import-paid')
  })

  test('asks nothing for a file with no move within one currency', async () => {
    const { page } = await launch(aHome())
    await jars(page)
    await monthReady(page, ONLY)

    await expect.poll(() => page.getByRole('combobox', { name: /^Where / }).count()).toBe(0)
    await expect.poll(() => page.getByText(copy.imports.moves.waiting(1)).count()).toBe(0)
    await expect.poll(() => page.getByText(copy.imports.moves.waiting(2)).count()).toBe(0)
    await expect.poll(() => confirm(page, ['wise:czk', 'wise:cad']).count()).toBe(1)
  })

  test('goes to the first waiting picker, then to the next one left', async () => {
    const { page } = await launch(aHome())
    await jars(page)
    await monthReady(page)
    const first = page.getByRole('button', { name: copy.imports.moves.first, exact: true })

    await first.click()
    await expect.poll(() => focusedId(page)).toBe('import-moved-4')
    await answer(page, '2026-07-05', '200.00 CZK', 'To savings', 'wise:czk-savings')
    await first.click()
    await expect.poll(() => focusedId(page)).toBe('import-moved-5')
  })

  test('tells two moves alike in description, day and amount apart by their line order', async () => {
    const { page } = await launch(aHome())
    await jars(page)
    await monthReady(page, ALIKE)

    for (const date of ['2026-07-05', '2026-07-19']) {
      const label = copy.imports.moves.row('To savings', shownDay(date), '200.00 CZK')
      await expect
        .poll(() => page.getByRole('combobox', { name: label, exact: true }).count())
        .toBe(1)
    }
    await monthReady(page, ALIKE_SAME)
    const same = copy.imports.moves.row('To savings', shownDay('2026-07-05'), '200.00 CZK')
    await expect.poll(() => page.getByRole('combobox', { name: same, exact: true }).count()).toBe(2)
    const ids = await page
      .getByRole('combobox', { name: same, exact: true })
      .evaluateAll((items) => items.map((item) => item.id))
    expect(ids).toEqual(['import-moved-4', 'import-moved-7'])
  })

  test('shows neither Import nor an imported move’s picker between a pick and main’s answer', async () => {
    const { page } = await launch(aHome())
    await jars(page)
    await monthReady(page)
    await answer(page, '2026-07-05', '200.00 CZK', 'To savings', 'wise:czk-savings')
    await answer(page, '2026-07-09', '50.00 CZK', 'To trip jar', 'wise:czk-trip')
    await confirm(page, ['wise:czk', 'wise:cad']).click()
    const written = copy.imports.written(
      'month.csv',
      copy.imports.accounts(['wise:czk', 'wise:cad']),
      { written: 5, skipped: 0, other: 0, neither: 0, fees: 2, moves: 3 },
    )
    await expect
      .poll(() => region(page).getByRole('button', { name: written, exact: true }).count())
      .toBe(1)

    await dropFile(page, 'july-again.csv', JULY_AGAIN)
    await expect
      .poll(async () => (await cellsAt(page, 'To savings'))[1])
      .toContain(copy.imports.preview.known)
    await expect
      .poll(async () => (await cellsAt(page, 'To trip jar'))[1])
      .toContain(copy.imports.preview.known)
    await page.evaluate(
      (words) => {
        const seen = { picker: false, confirm: false }
        ;(window as unknown as { seen: typeof seen }).seen = seen
        const check = () => {
          for (const select of document.querySelectorAll('select[aria-label]')) {
            if ((select.getAttribute('aria-label') ?? '').includes('200.00 CZK')) seen.picker = true
          }
          for (const button of document.querySelectorAll('button')) {
            if (button.textContent?.trim() === words) seen.confirm = true
          }
        }
        new MutationObserver(check).observe(document, { childList: true, subtree: true })
        check()
      },
      copy.imports.confirm(copy.imports.accounts(['wise:czk', 'wise:cad'])),
    )
    await answer(page, '2026-07-20', '30.00 CZK', 'To savings', 'wise:czk-savings')
    await expect.poll(() => page.getByText(copy.imports.moves.waiting(1)).count()).toBe(1)
    expect(
      await page.evaluate(
        () => (window as unknown as { seen: { picker: boolean; confirm: boolean } }).seen,
      ),
    ).toEqual({ picker: false, confirm: false })
  })

  test('keeps the count and the way to the first in view at 1280 by 800 with twelve moves', async () => {
    const { page } = await launch(aHome())
    await page.setViewportSize({ width: 1280, height: 800 })
    await jars(page)
    await monthReady(page, MANY)
    const waiting = page.getByText(copy.imports.moves.waiting(12))
    const first = page.getByRole('button', { name: copy.imports.moves.first, exact: true })

    await expect.poll(() => waiting.count()).toBe(1)
    for (const target of [waiting, first]) {
      await expect
        .poll(async () => {
          const box = await target.boundingBox()
          return box !== null && inside(box, 1280, 800)
        })
        .toBe(true)
    }
    for (let i = 0; i < 12; i++) {
      const date = `2026-07-${String(i + 4).padStart(2, '0')}`
      await answer(page, date, `${(i + 1) * 10}.00 CZK`, `To jar ${i + 1}`, 'wise:czk-savings')
    }
    await expect.poll(() => waiting.count()).toBe(0)
    const confirmBox = await confirm(page, ['wise:czk', 'wise:cad']).boundingBox()
    expect(confirmBox).not.toBeNull()
    expect(confirmBox?.y).toBeGreaterThanOrEqual(0)
    expect((confirmBox?.y ?? 0) + (confirmBox?.height ?? 0)).toBeLessThanOrEqual(800)
    expect(await page.evaluate(() => document.scrollingElement?.scrollTop ?? -1)).toBe(0)
  })

  test('shows at least ten whole rows at 1280 by 800 with two moves asked', async () => {
    const { page } = await launch(aHome())
    await page.setViewportSize({ width: 1280, height: 800 })
    await jars(page)
    await monthReady(page, MONTH14)

    await expect
      .poll(() =>
        page
          .getByRole('region', { name: copy.imports.preview.label, exact: true })
          .evaluate((box) => {
            const outer = box.getBoundingClientRect()
            return [...box.querySelectorAll('tbody tr')].filter((row) => {
              const rect = row.getBoundingClientRect()
              return rect.top >= outer.top && rect.bottom <= outer.bottom
            }).length
          }),
      )
      .toBeGreaterThanOrEqual(10)
    const waiting = page.getByText(copy.imports.moves.waiting(2))
    await expect.poll(() => waiting.count()).toBe(1)
    await expect
      .poll(async () => {
        const box = await waiting.boundingBox()
        return box !== null && inside(box, 1280, 800)
      })
      .toBe(true)
  })

  test('keeps the layout at 360 by 400 with two and with twelve moves', async () => {
    const { page } = await launch(aHome())
    await page.setViewportSize({ width: 360, height: 400 })
    await jars(page)
    await monthReady(page, MONTH14)
    const box = page.getByRole('region', { name: copy.imports.preview.label, exact: true })
    const waiting2 = page.getByText(copy.imports.moves.waiting(2))
    const first = page.getByRole('button', { name: copy.imports.moves.first, exact: true })

    await expect.poll(() => waiting2.count()).toBe(1)
    const smallBox = await box.boundingBox()
    expect(smallBox?.height ?? 0).toBeGreaterThanOrEqual(120)
    for (const target of [waiting2, first]) {
      await expect
        .poll(async () => {
          const rect = await target.boundingBox()
          return rect !== null && inside(rect, 360, 400)
        })
        .toBe(true)
    }
    await answer(page, '2026-07-05', '200.00 CZK', 'To savings', 'wise:czk-savings')
    await answer(page, '2026-07-09', '50.00 CZK', 'To trip jar', 'wise:czk-trip')
    const confirmBox = await confirm(page, ['wise:czk', 'wise:cad']).boundingBox()
    expect(confirmBox).not.toBeNull()
    expect((confirmBox?.y ?? 0) + (confirmBox?.height ?? 0)).toBeLessThanOrEqual(400)

    await monthReady(page, MANY)
    const waiting12 = page.getByText(copy.imports.moves.waiting(12))
    await expect.poll(() => waiting12.count()).toBe(1)
    const manyBox = await box.boundingBox()
    expect(manyBox?.height ?? 0).toBeGreaterThanOrEqual(120)
    for (const target of [waiting12, first]) {
      await expect
        .poll(async () => {
          const rect = await target.boundingBox()
          return rect !== null && inside(rect, 360, 400)
        })
        .toBe(true)
    }

    await dropFile(page, 'month14-unread.csv', MONTH14)
    await mapTo(page, 'wise:czk', { currency: 'Currency' })
    await pickColumn(page, copy.imports.columns.direction, 'Direction')
    await pickColumn(page, copy.imports.direction.out, 'OUT')
    await pickColumn(page, copy.imports.direction.in, 'IN')
    await pickColumn(page, copy.imports.direction.move, 'NEUTRAL')
    await pickColumn(page, copy.imports.columns.fee, 'Charge')
    await pickColumn(page, copy.imports.fee.label, copy.imports.fee.top)
    await pickColumn(page, copy.imports.to.row('CAD'), 'wise:cad')
    await expect
      .poll(() => region(page).locator('p').filter({ hasText: 'Into wise:czk' }).count())
      .toBe(1)
    const barText = await region(page).innerText()
    expect(barText).toContain('wise:czk')
    expect(barText).toContain('wise:cad')
    const unread = page.getByText(copy.imports.moves.unread(3))
    await expect.poll(() => unread.count()).toBe(1)
    const goTarget = page.getByRole('button', {
      name: copy.imports.rows.goTo(copy.imports.columns.paid),
      exact: true,
    })
    for (const target of [unread, goTarget]) {
      await expect
        .poll(async () => {
          const rect = await target.boundingBox()
          return rect !== null && inside(rect, 360, 400)
        })
        .toBe(true)
    }
  })
})

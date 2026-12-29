// A transfer both banks' files hold, in the built app: where the card says it arrived, what
// deleting it takes off both accounts, and what moving it leaves back as a row of its own.

import type { Page } from 'playwright-core'
import { describe, expect, test } from 'vitest'
import { copy } from '../copy'
import { anAccount, aSpendIn } from '../main/ledger/fixtures'
import { aJoinedPair } from '../main/ledger/imports.fixtures'
import {
  aHome,
  chip,
  launch,
  offeredPaths,
  openChip,
  openSelected,
  openSpend,
  PANE,
  pickPath,
  rows,
  selectedRow,
  shownDay,
  toastIn,
  writeInto,
} from './app'

const LIST = 'ol[aria-label=Ledger]'
const AMOUNT = `${PANE} input[name=amount]`
const W_ROW = 'To L. Example chequing'

/** The home holding wise and chequing, a joined pair, and optionally a plain transfer. */
function joinedHome(withPlain = false): string {
  const home = aHome()
  const wise = anAccount({ path: 'assets:wise:cad', kind: 'bank', currency: 'CAD' })
  const chequing = anAccount({ path: 'assets:bank:chequing', kind: 'bank', currency: 'CAD' })
  const visa = anAccount({ path: 'liabilities:visa', kind: 'card', currency: 'CAD' })
  const pair = aJoinedPair(wise.id, chequing.id, { date: '2026-07-03', toDay: '2026-07-06' })
  if (pair.W.origin.source !== 'import' || pair.C.origin.source !== 'import') {
    throw new Error('expected import origins')
  }
  const impW = { ...pair.impW, file: 'wise.csv' }
  const impC = { ...pair.impC, file: 'chequing.csv', hash: 'a'.repeat(64) }
  const W = {
    ...pair.W,
    description: W_ROW,
    origin: { ...pair.W.origin, file: 'wise.csv' },
  }
  const C = {
    ...pair.C,
    description: 'WISE PAYMENTS',
    origin: { ...pair.C.origin, text: 'WISE PAYMENTS', file: 'chequing.csv' },
  }
  const docs: unknown[] = [wise, chequing, visa, impW, W, impC, C]
  if (withPlain) {
    docs.push(
      aSpendIn('CAD', wise.id, visa.id, '40.00', {
        date: '2026-07-01',
        description: 'Card payment',
      }),
    )
  }
  writeInto(home, docs)
  return home
}

const row = (page: Page, text: string) => page.locator(`${LIST} li`, { hasText: text }).first()

const waitForW = (page: Page) =>
  expect.poll(() => rows(page)).toContain(`${shownDay('2026-07-03')} | ${W_ROW} | ⇄ 500.00`)

const arrival = () => copy.spends.joined.arrived('bank:chequing', shownDay('2026-07-06'))

describe('a transfer both banks’ files hold', () => {
  test("shows where a joined transfer arrived under its row's day", async () => {
    const { page } = await launch(joinedHome())
    await waitForW(page)
    await openSelected(page)

    await expect
      .poll(() => page.locator(PANE).getByText(arrival(), { exact: true }).count())
      .toBe(1)
  })

  test('says what deleting a joined transfer took off both accounts, and Undo brings it back', async () => {
    const { page, press } = await launch(joinedHome())
    await waitForW(page)
    await page.focus(LIST)
    press('Delete')

    await expect
      .poll(() => toastIn(page).innerText())
      .toContain(copy.spends.joined.removed('500.00 CAD', 'wise:cad', 'bank:chequing'))
    await expect
      .poll(() => rows(page))
      .not.toContain(`${shownDay('2026-07-03')} | ${W_ROW} | ⇄ 500.00`)

    press('ctrl+z')
    await waitForW(page)
    await expect.poll(() => selectedRow(page).innerText()).toContain(W_ROW)
    await expect.poll(() => page.locator(PANE).count()).toBe(0)
    await openSelected(page)
    await expect
      .poll(() => page.locator(PANE).getByText(arrival(), { exact: true }).count())
      .toBe(1)
  })

  test("says the other bank's row is back as its own after moving a joined transfer", async () => {
    const { page } = await launch(joinedHome())
    await waitForW(page)
    await openSelected(page)
    await openChip(page, 'to')
    await pickPath(page, `${PANE} input[name=to]`, 'visa')

    await expect
      .poll(() => toastIn(page).innerText())
      .toContain(copy.spends.joined.back('bank:chequing', '500.00 CAD', shownDay('2026-07-06')))
    await expect
      .poll(async () => {
        const back = (await rows(page)).find((one) =>
          one.startsWith(`${shownDay('2026-07-06')} | WISE PAYMENTS | `),
        )
        return back ?? ''
      })
      .toContain('500.00')
    await expect.poll(() => page.locator(PANE).count()).toBe(1)
    await expect.poll(() => page.locator(PANE).getByText(W_ROW).count()).toBe(1)
    await expect
      .poll(() => page.locator(PANE).getByText(arrival(), { exact: false }).count())
      .toBe(0)
  })

  test("says the other bank's row is back after refiling a joined transfer from the list", async () => {
    const { page } = await launch(joinedHome())
    await waitForW(page)
    await page.locator(LIST).focus()
    await page.keyboard.press('r')
    const options = `${LIST} [role=listbox][aria-label="Your categories and accounts"]`
    await expect.poll(() => page.locator(`${LIST} input[name=to]`).isVisible()).toBe(true)

    await page.keyboard.type('visa')
    await expect
      .poll(() => offeredPaths(page.locator(`${options} [role=option]`)))
      .toEqual(['liabilities:visa'])
    await page.keyboard.press('Enter')

    await expect
      .poll(() => toastIn(page).innerText())
      .toContain(copy.spends.joined.back('bank:chequing', '500.00 CAD', shownDay('2026-07-06')))
    await expect
      .poll(async () => {
        const back = (await rows(page)).find((one) =>
          one.startsWith(`${shownDay('2026-07-06')} | WISE PAYMENTS | `),
        )
        return back ?? ''
      })
      .toContain('500.00')
  })

  test("refuses a joined transfer's new amount under the chip", async () => {
    const { page } = await launch(joinedHome())
    await waitForW(page)
    await openSelected(page)
    await openChip(page, 'amount')
    await page.fill(AMOUNT, '600')
    await page.press(AMOUNT, 'Enter')

    await expect
      .poll(() => page.locator(`${PANE} [role=alert]`).innerText())
      .toBe(copy.errors.codes.TRANSFER_JOINED)
    expect(await page.locator(chip('amount')).count()).toBe(0)
    expect(await rows(page)).toContain(`${shownDay('2026-07-03')} | ${W_ROW} | ⇄ 500.00`)
  })

  test('lists a transfer with nothing joined as before, and Delete shows no toast', async () => {
    const { page, press } = await launch(joinedHome(true))
    await expect
      .poll(() => rows(page))
      .toContain(`${shownDay('2026-07-01')} | Card payment | ⇄ 40.00`)
    await openSpend(row(page, 'Card payment'))
    expect(await page.locator(PANE).getByText("Both banks' files", { exact: false }).count()).toBe(
      0,
    )

    press('Delete')
    await expect
      .poll(async () => (await rows(page)).some((one) => one.includes('Card payment')))
      .toBe(false)
    await expect.poll(() => toastIn(page).innerText()).toBe('')
  })

  test("wraps a joined transfer's arrival line and toast inside a narrow window", async () => {
    const { page, press } = await launch(joinedHome())
    await page.setViewportSize({ width: 360, height: 400 })
    await waitForW(page)
    await openSpend(row(page, W_ROW))

    const line = page.locator(PANE).getByText(arrival(), { exact: true })
    await expect.poll(() => line.count()).toBe(1)
    const lineBox = await line.boundingBox()
    expect(lineBox).not.toBeNull()
    expect(lineBox?.x ?? -1).toBeGreaterThanOrEqual(0)
    expect((lineBox?.x ?? 0) + (lineBox?.width ?? 0)).toBeLessThanOrEqual(360)
    expect(await line.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)

    press('Delete')
    const words = toastIn(page).getByText(
      copy.spends.joined.removed('500.00 CAD', 'wise:cad', 'bank:chequing'),
    )
    await expect.poll(() => words.count()).toBe(1)
    const wordsBox = await words.boundingBox()
    const dismissBox = await toastIn(page)
      .getByRole('button', { name: copy.app.toast.dismiss })
      .boundingBox()
    expect(wordsBox).not.toBeNull()
    expect(wordsBox?.x ?? -1).toBeGreaterThanOrEqual(0)
    expect((wordsBox?.x ?? 0) + (wordsBox?.width ?? 0)).toBeLessThanOrEqual(360)
    expect((wordsBox?.height ?? 0) > (dismissBox?.height ?? 0)).toBe(true)
    expect(await words.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
  })

  test("shows a joined transfer's removal on one line in a wide window", async () => {
    const { page, press } = await launch(joinedHome())
    await page.setViewportSize({ width: 1280, height: 800 })
    await waitForW(page)
    await page.focus(LIST)
    press('Delete')

    const words = toastIn(page).getByText(
      copy.spends.joined.removed('500.00 CAD', 'wise:cad', 'bank:chequing'),
    )
    await expect.poll(() => words.count()).toBe(1)
    const wordsBox = await words.boundingBox()
    const dismissBox = await toastIn(page)
      .getByRole('button', { name: copy.app.toast.dismiss })
      .boundingBox()
    expect(wordsBox).not.toBeNull()
    expect((wordsBox?.height ?? Infinity) <= (dismissBox?.height ?? 0)).toBe(true)
  })
})

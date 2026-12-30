// Sorting a bank row onto another account of mine that already holds the same money: the
// question, its answers and its fit, in the built app.

import type { Locator, Page } from 'playwright-core'
import { describe, expect, test } from 'vitest'
import { copy } from '../copy'
import { anAccount, aSpendIn } from '../main/ledger/fixtures'
import { aJoinedPair, anImport, importedFrom } from '../main/ledger/imports.fixtures'
import { ACTIONS } from '../shared/actions'
import {
  aHome,
  chip,
  focusedIn,
  focusedText,
  launch,
  openChip,
  openSelected,
  PANE,
  pickPath,
  rows,
  selectedRow,
  shownDay,
  writeInto,
} from './app'

const LIST = 'ol[aria-label=Ledger]'
const REFILE = `${LIST} input[name=to]`
const W_ROW = 'To L. Example chequing'
const NAV = 'nav[aria-label=Places]'

/** An accelerator as xdotool names its keys, CmdOrCtrl as Ctrl. */
const xdotool = (accelerator: string) =>
  accelerator
    .split(/\+(?!$)/)
    .map((part) => {
      const lower = part.toLowerCase()
      if (lower === 'cmdorctrl' || lower === 'ctrl') return 'ctrl'
      if (lower === 'shift' || lower === 'alt') return lower
      if (part === '=') return 'equal'
      if (part === ',') return 'comma'
      if (part === '-') return 'minus'
      if (part === 'Delete') return 'Delete'
      return lower
    })
    .join('+')
const row = (page: Page, text: string) => page.locator(`${LIST} li`, { hasText: text }).first()
const offered = (page: Page) =>
  page.locator(`${LIST} [role=listbox][aria-label="Your categories and accounts"] [role=option]`)

function sortHome(options: { twinned?: boolean; long?: boolean } = {}): string {
  const home = aHome()
  const wise = anAccount({ path: 'assets:wise:cad', kind: 'bank', currency: 'CAD' })
  const chequing = anAccount({
    path: options.long ? 'assets:bank:everyday chequing joint account' : 'assets:bank:chequing',
    kind: 'bank',
    currency: 'CAD',
  })
  const visa = anAccount({ path: 'liabilities:visa', kind: 'card', currency: 'CAD' })
  const income = anAccount({ path: 'income:unsorted', kind: 'income' })
  const unsorted = anAccount({ path: 'expenses:unsorted', kind: 'category' })
  const food = anAccount({ path: 'expenses:food', kind: 'category' })
  const impW = anImport({ accountId: wise.id, file: 'wise.csv' })
  const impC = anImport({
    accountId: chequing.id,
    file: 'chequing.csv',
    hash: 'a'.repeat(64),
  })
  const W = aSpendIn('CAD', wise.id, unsorted.id, '500.00', {
    date: '2026-10-16',
    description: W_ROW,
    origin: importedFrom(impW, 14),
  })
  const C = aSpendIn('CAD', income.id, chequing.id, '500.00', {
    date: '2026-10-19',
    description: options.long
      ? 'WISE PAYMENTS REFERENCE 0012345678 FROM L EXAMPLE'
      : 'WISE PAYMENTS',
    origin: importedFrom(impC, 31),
  })
  const docs: unknown[] = [wise, chequing, visa, income, unsorted, food, impW, impC, W, C]
  if (options.twinned === true || options.long === true) {
    const gifts = anAccount({ path: 'income:gifts', kind: 'income' })
    const G = aSpendIn('CAD', gifts.id, chequing.id, '500.00', {
      date: '2026-10-20',
      description: options.long
        ? 'GIFT FROM A FRIEND E-TRANSFER AUTODEPOSIT 1234567890'
        : 'GIFT FROM A FRIEND',
      origin: importedFrom(impC, 32),
    })
    docs.push(gifts, G)
  }
  writeInto(home, docs)
  return home
}

function joinedHome(): string {
  const home = aHome()
  const wise = anAccount({ path: 'assets:wise:cad', kind: 'bank', currency: 'CAD' })
  const chequing = anAccount({ path: 'assets:bank:chequing', kind: 'bank', currency: 'CAD' })
  const visa = anAccount({ path: 'liabilities:visa', kind: 'card', currency: 'CAD' })
  const pair = aJoinedPair(wise.id, chequing.id, { date: '2026-07-03', toDay: '2026-07-06' })
  const impW = { ...pair.impW, file: 'wise.csv' }
  const impC = { ...pair.impC, file: 'chequing.csv', hash: 'a'.repeat(64) }
  const W = { ...pair.W, description: W_ROW, origin: { ...pair.W.origin, file: 'wise.csv' } }
  const C = {
    ...pair.C,
    description: 'WISE PAYMENTS',
    origin: { ...pair.C.origin, text: 'WISE PAYMENTS', file: 'chequing.csv' },
  }
  writeInto(home, [wise, chequing, visa, impW, W, impC, C])
  return home
}

const question = (page: Page, title: string) => page.getByRole('dialog', { name: title })
const openDialog = (page: Page) => page.locator('dialog[open]')

async function opensFromList(page: Page, rowText: string, to: string) {
  const selected = await selectedRow(page).innerText()
  if (!selected.includes(rowText)) await row(page, rowText).click()
  await page.locator(LIST).focus()
  await page.keyboard.press('r')
  await expect.poll(() => page.locator(REFILE).isVisible()).toBe(true)
  await page.keyboard.type(to)
  await expect.poll(() => offered(page).count()).toBeGreaterThan(0)
  await page.keyboard.press('Enter')
}

async function waitForRow(page: Page, text: string) {
  await expect.poll(() => rows(page)).toContainEqual(expect.stringContaining(text))
}

describe('sorting a row onto an account whose file holds the same money', () => {
  test('asks before a sort joins a row the other file holds, and a held Enter does not answer it', async () => {
    const { page } = await launch(sortHome())
    await waitForRow(page, W_ROW)
    await opensFromList(page, W_ROW, 'bank:chequing')

    const title = 'Is it already in bank:chequing’s file?'
    await question(page, title).waitFor()
    const dialog = openDialog(page)
    await expect
      .poll(() => dialog.innerText())
      .toContain(
        'bank:chequing’s file has a row of 500.00 CAD arriving that could be this transfer.',
      )
    await expect
      .poll(() =>
        dialog
          .getByRole('button', { name: `Yes, ${shownDay('2026-10-19')}: WISE PAYMENTS` })
          .count(),
      )
      .toBe(1)
    await expect.poll(() => dialog.getByRole('button', { name: 'No, keep both' }).count()).toBe(1)
    await expect
      .poll(() => dialog.getByRole('button', { name: copy.spends.same.cancel }).count())
      .toBe(1)
    await expect
      .poll(() => dialog.innerText())
      .toContain('Then bank:chequing holds 500.00 CAD twice.')
    await expect.poll(() => focusedText(page)).toBe(title)

    for (let i = 0; i < 4; i += 1) await page.keyboard.down('Enter')
    await page.keyboard.up('Enter')
    await expect.poll(() => dialog.count()).toBe(1)
    await expect.poll(() => focusedText(page)).toBe(title)

    await page.keyboard.press('Tab')
    await expect.poll(() => focusedText(page)).toBe(`Yes, ${shownDay('2026-10-19')}: WISE PAYMENTS`)
    await expect.poll(() => dialog.count()).toBe(1)
    const stillUnsorted = (await rows(page)).find((one) => one.startsWith(shownDay('2026-10-16')))
    expect(stillUnsorted).toContain(W_ROW)
    expect(stillUnsorted).not.toContain('⇄')

    await page.keyboard.press('Enter')
    await expect.poll(() => openDialog(page).count()).toBe(0)
    await expect
      .poll(() => rows(page))
      .toContainEqual(`${shownDay('2026-10-16')} | ${W_ROW} | ⇄ 500.00`)
    await expect.poll(() => rows(page)).not.toContainEqual(expect.stringContaining('WISE PAYMENTS'))
    await expect.poll(() => focusedIn(page)).toBe('Ledger OL')
  })

  test('No keeps both rows listed', async () => {
    const { page } = await launch(sortHome())
    await waitForRow(page, W_ROW)
    await opensFromList(page, W_ROW, 'bank:chequing')
    await question(page, 'Is it already in bank:chequing’s file?').waitFor()
    await expect.poll(() => focusedText(page)).toBe('Is it already in bank:chequing’s file?')
    await page.keyboard.press('Tab')
    await page.keyboard.press('Tab')
    await page.keyboard.press('Enter')
    await expect.poll(() => openDialog(page).count()).toBe(0)
    await expect
      .poll(() => rows(page))
      .toContainEqual(`${shownDay('2026-10-16')} | ${W_ROW} | ⇄ 500.00`)
    await expect.poll(() => rows(page)).toContainEqual(expect.stringContaining('WISE PAYMENTS'))
  })

  test('Escape puts the question away and saves nothing', async () => {
    const { page, press } = await launch(sortHome())
    await waitForRow(page, W_ROW)
    await opensFromList(page, W_ROW, 'bank:chequing')
    await question(page, 'Is it already in bank:chequing’s file?').waitFor()
    await expect.poll(() => focusedText(page)).toBe('Is it already in bank:chequing’s file?')
    await page.keyboard.press('Escape')
    await expect.poll(() => openDialog(page).count()).toBe(0)

    press('ctrl+k')
    const palette = page.getByRole('dialog', { name: 'Do anything' })
    await palette.waitFor()
    await expect
      .poll(async () => {
        const options = await palette.locator('[role=option]').allInnerTexts()
        return options.map((text) => text.replace(/\s+/g, ' ').trim())
      })
      .toContain('Undo Ctrl Z')
    await page.keyboard.press('Escape')
    await expect.poll(() => palette.count()).toBe(0)

    const stillUnsorted = (await rows(page)).find((one) => one.startsWith(shownDay('2026-10-16')))
    expect(stillUnsorted).toContain(W_ROW)
    expect(stillUnsorted).not.toContain('⇄')
    expect(await rows(page)).toContainEqual(expect.stringContaining('WISE PAYMENTS'))
  })

  test('Cancel puts the question away and gives the list the cursor', async () => {
    const { page, press } = await launch(sortHome())
    await waitForRow(page, W_ROW)
    await opensFromList(page, W_ROW, 'bank:chequing')
    await question(page, 'Is it already in bank:chequing’s file?').waitFor()
    await openDialog(page).getByRole('button', { name: copy.spends.same.cancel }).click()
    await expect.poll(() => openDialog(page).count()).toBe(0)
    await expect.poll(() => focusedIn(page)).toBe('Ledger OL')

    press('ctrl+k')
    const palette = page.getByRole('dialog', { name: 'Do anything' })
    await palette.waitFor()
    await expect
      .poll(async () => {
        const options = await palette.locator('[role=option]').allInnerTexts()
        return options.map((text) => text.replace(/\s+/g, ' ').trim())
      })
      .toContain('Undo Ctrl Z')
    await page.keyboard.press('Escape')
    await expect.poll(() => palette.count()).toBe(0)

    const stillUnsorted = (await rows(page)).find((one) => one.startsWith(shownDay('2026-10-16')))
    expect(stillUnsorted).toContain(W_ROW)
    expect(stillUnsorted).not.toContain('⇄')
    expect(await rows(page)).toContainEqual(expect.stringContaining('WISE PAYMENTS'))
  })

  test('the window stands every shortcut down while the question is open', async () => {
    const { page, press } = await launch(sortHome())
    await waitForRow(page, W_ROW)
    await opensFromList(page, W_ROW, 'food')
    await expect.poll(() => row(page, W_ROW).innerText()).toContain('food')

    await opensFromList(page, W_ROW, 'bank:chequing')
    const dialog = question(page, 'Is it already in bank:chequing’s file?')
    await dialog.waitFor()
    await expect.poll(() => focusedText(page)).toBe('Is it already in bank:chequing’s file?')

    press('ctrl+z')
    await page.keyboard.press('Tab')
    await expect.poll(() => focusedText(page)).toBe(`Yes, ${shownDay('2026-10-19')}: WISE PAYMENTS`)
    await expect.poll(() => row(page, W_ROW).innerText()).toContain('food')

    for (const action of ACTIONS) {
      if ('role' in action) continue
      for (const key of [action.accelerator, action.alternate]) {
        if (key === undefined) continue
        press(xdotool(key))
      }
    }
    for (const key of ['R', 'G', 'P', 'C', 'Delete']) press(xdotool(key))

    await page.keyboard.press('Shift+Tab')
    await page.keyboard.press('Tab')
    await expect.poll(() => focusedText(page)).toBe(`Yes, ${shownDay('2026-10-19')}: WISE PAYMENTS`)
    await expect.poll(() => openDialog(page).count()).toBe(1)
    expect(await page.getByRole('dialog', { name: 'Do anything' }).count()).toBe(0)
    await expect
      .poll(() => page.locator(`${NAV} [aria-current=page]`).innerText())
      .toMatch(/^Ledger/)
    await expect.poll(() => row(page, W_ROW).innerText()).toContain('food')

    await page.keyboard.press('Escape')
    await expect.poll(() => openDialog(page).count()).toBe(0)
    press('ctrl+z')
    await expect.poll(() => row(page, W_ROW).innerText()).toContain('unsorted')
    await expect.poll(() => row(page, W_ROW).innerText()).not.toContain('food')
  })

  test('Escape on the To chip leaves the chip open with what was typed', async () => {
    const { page } = await launch(sortHome())
    await waitForRow(page, W_ROW)
    await row(page, W_ROW).click()
    await openSelected(page)
    await openChip(page, 'to')
    const input = page.locator(`${PANE} input[name=to]`)
    await input.focus()
    await page.keyboard.press('ControlOrMeta+A')
    await page.keyboard.type('bank:chequing')
    const before = await input.boundingBox()
    await page.keyboard.press('Enter')
    await question(page, 'Is it already in bank:chequing’s file?').waitFor()
    await page.keyboard.press('Escape')
    await expect.poll(() => openDialog(page).count()).toBe(0)
    await expect.poll(() => input.inputValue()).toBe('bank:chequing')
    await expect.poll(() => focusedIn(page)).toBe('The spend to')
    expect(await input.boundingBox()).toEqual(before)
    await page.keyboard.press('Escape')
    await page.keyboard.press('Escape')
    await expect.poll(() => page.locator(`${PANE} input[name=to]`).count()).toBe(0)
    await expect.poll(() => page.locator(chip('to')).innerText()).toContain('unsorted')
  })

  test('sorting to a category asks nothing', async () => {
    const { page } = await launch(sortHome())
    await waitForRow(page, W_ROW)
    await opensFromList(page, W_ROW, 'food')
    await expect.poll(() => row(page, W_ROW).innerText()).toContain('food')
    expect(await openDialog(page).count()).toBe(0)
  })

  test('two rows get a Yes each in day order with the bank words', async () => {
    const { page } = await launch(sortHome({ twinned: true }))
    await waitForRow(page, W_ROW)
    await opensFromList(page, W_ROW, 'bank:chequing')
    const dialog = question(page, 'Is it already in bank:chequing’s file?')
    await dialog.waitFor()
    const yes = dialog.getByRole('button', { name: /^Yes, / })
    await expect
      .poll(() => yes.allInnerTexts())
      .toEqual([
        `Yes, ${shownDay('2026-10-19')}: WISE PAYMENTS`,
        `Yes, ${shownDay('2026-10-20')}: GIFT FROM A FRIEND, in gifts`,
      ])
    await expect
      .poll(() => dialog.innerText())
      .toContain(
        'bank:chequing’s file has 2 rows of 500.00 CAD arriving that could be this transfer.',
      )
  })

  test('a row in an income source shows its source in the Yes and a yes hides it', async () => {
    const { page } = await launch(sortHome())
    await waitForRow(page, W_ROW)
    const rowC = row(page, 'WISE PAYMENTS')
    await rowC.click()
    await openSelected(page)
    await openChip(page, 'from')
    await pickPath(page, `${PANE} input[name=from]`, 'transfers')
    await expect.poll(() => page.locator(chip('from')).innerText()).toContain('transfers')

    await opensFromList(page, W_ROW, 'bank:chequing')
    const dialog = question(page, 'Is it already in bank:chequing’s file?')
    await dialog.waitFor()
    await expect
      .poll(() => dialog.getByRole('button', { name: /^Yes, / }).allInnerTexts())
      .toEqual([`Yes, ${shownDay('2026-10-19')}: WISE PAYMENTS, in transfers`])
    await dialog.getByRole('button', { name: /^Yes, / }).click()
    await expect.poll(() => openDialog(page).count()).toBe(0)
    await expect.poll(() => rows(page)).not.toContainEqual(expect.stringContaining('WISE PAYMENTS'))
  })

  test('moving a joined transfer off and back asks, and a yes joins it again', async () => {
    const { page } = await launch(joinedHome())
    await waitForRow(page, W_ROW)
    await opensFromList(page, W_ROW, 'visa')
    await expect.poll(() => rows(page)).toContainEqual(expect.stringContaining('WISE PAYMENTS'))
    await expect.poll(() => openDialog(page).count()).toBe(0)
    await opensFromList(page, W_ROW, 'bank:chequing')
    const dialog = question(page, 'Is it already in bank:chequing’s file?')
    await dialog.waitFor()
    await expect
      .poll(() => dialog.getByRole('button', { name: /^Yes, / }).allInnerTexts())
      .toEqual([`Yes, ${shownDay('2026-07-06')}: WISE PAYMENTS`])
    await expect.poll(() => focusedText(page)).toBe('Is it already in bank:chequing’s file?')
    await page.keyboard.press('Tab')
    await page.keyboard.press('Enter')
    await expect.poll(() => openDialog(page).count()).toBe(0)
    await openSelected(page)
    await expect
      .poll(() =>
        page
          .locator(PANE)
          .getByText(copy.spends.joined.arrived('bank:chequing', shownDay('2026-07-06')))
          .count(),
      )
      .toBe(1)
  })

  const inside = async (dialog: Locator) => {
    const box = await dialog.boundingBox()
    if (box === null) throw new Error('the dialog has no box')
    expect(box.x).toBeGreaterThanOrEqual(-0.5)
    expect(box.y).toBeGreaterThanOrEqual(-0.5)
    expect(box.x + box.width).toBeLessThanOrEqual(360.5)
    expect(box.y + box.height).toBeLessThanOrEqual(400.5)
    expect(await dialog.evaluate((el) => el.scrollWidth === el.clientWidth)).toBe(true)
    return box
  }
  const whole = async (
    target: Locator,
    dialogBox: { x: number; y: number; width: number; height: number },
  ) => {
    await target.scrollIntoViewIfNeeded()
    const box = await target.boundingBox()
    if (box === null) throw new Error('the control has no box')
    expect(box.x).toBeGreaterThanOrEqual(dialogBox.x - 0.5)
    expect(box.y).toBeGreaterThanOrEqual(dialogBox.y - 0.5)
    expect(box.x + box.width).toBeLessThanOrEqual(dialogBox.x + dialogBox.width + 0.5)
    expect(box.y + box.height).toBeLessThanOrEqual(dialogBox.y + dialogBox.height + 0.5)
  }

  test('the question fits at 360 by 400 with long names and bank words', async () => {
    const first = await launch(sortHome({ twinned: true }))
    await first.page.setViewportSize({ width: 360, height: 400 })
    await waitForRow(first.page, W_ROW)
    await opensFromList(first.page, W_ROW, 'bank:chequing')
    await question(first.page, 'Is it already in bank:chequing’s file?').waitFor()
    const one = await inside(openDialog(first.page))
    const yesOne = openDialog(first.page).getByRole('button', { name: /^Yes, / })
    for (const each of await yesOne.all()) await whole(each, one)
    await whole(openDialog(first.page).getByRole('heading'), one)
    await whole(openDialog(first.page).getByRole('button', { name: 'No, keep both' }), one)
    await whole(openDialog(first.page).getByText('Then bank:chequing holds 500.00 CAD twice.'), one)
    await whole(openDialog(first.page).getByRole('button', { name: copy.spends.same.cancel }), one)
    const content = await openDialog(first.page).evaluate((el) => {
      const style = getComputedStyle(el)
      return (
        el.clientWidth -
        Number.parseFloat(style.paddingLeft) -
        Number.parseFloat(style.paddingRight)
      )
    })
    for (const each of await yesOne.all()) {
      const box = await each.boundingBox()
      expect(box?.width ?? Infinity).toBeLessThanOrEqual(content + 0.5)
    }

    const second = await launch(sortHome({ long: true }))
    await second.page.setViewportSize({ width: 360, height: 400 })
    await waitForRow(second.page, W_ROW)
    await opensFromList(second.page, W_ROW, 'bank:chequing')
    const title = 'Is it already in bank:everyday chequing joint account’s file?'
    await question(second.page, title).waitFor()
    const two = await inside(openDialog(second.page))
    await whole(openDialog(second.page).getByRole('heading'), two)
    const yesTwo = openDialog(second.page).getByRole('button', { name: /^Yes, / })
    for (const each of await yesTwo.all()) await whole(each, two)
    await whole(openDialog(second.page).getByRole('button', { name: 'No, keep both' }), two)
    await whole(
      openDialog(second.page).getByText(
        'Then bank:everyday chequing joint account holds 500.00 CAD twice.',
      ),
      two,
    )
    await whole(openDialog(second.page).getByRole('button', { name: copy.spends.same.cancel }), two)
  })

  test('the question is at most 28rem wide and the window behind is inert', async () => {
    const { page } = await launch(sortHome({ twinned: true }))
    await page.setViewportSize({ width: 1280, height: 800 })
    await waitForRow(page, W_ROW)
    await opensFromList(page, W_ROW, 'bank:chequing')
    await question(page, 'Is it already in bank:chequing’s file?').waitFor()
    const box = await openDialog(page).boundingBox()
    if (box === null) throw new Error('the dialog has no box')
    expect(box.width).toBeLessThanOrEqual(448.5)
    expect(Math.abs(box.x + box.width / 2 - 640)).toBeLessThanOrEqual(1)
    const selected = await selectedRow(page).innerText()
    expect(selected).toContain(W_ROW)
    const other = row(page, 'WISE PAYMENTS')
    const target = await other.boundingBox()
    if (target === null) throw new Error('the row has no box')
    const x = Math.min(
      target.x + target.width - 10,
      Math.max(target.x + 10, box.x + box.width + 10),
    )
    await page.mouse.click(x, target.y + target.height / 2)
    await expect.poll(() => selectedRow(page).innerText()).toContain(W_ROW)
    await expect.poll(() => openDialog(page).count()).toBe(1)
  })

  test('refuses moving a bank row to another account from the list and keeps it', async () => {
    const { page } = await launch(sortHome())
    await waitForRow(page, W_ROW)
    await opensFromList(page, 'WISE PAYMENTS', 'wise:cad')
    await expect
      .poll(() => page.getByText(copy.errors.codes.IMPORTED_ROW_MOVED).isVisible())
      .toBe(true)
    await expect.poll(() => selectedRow(page).innerText()).toContain('bank:chequing')
    expect(await selectedRow(page).innerText()).not.toContain('wise:cad')
  })

  test('refuses moving a bank row to another account under the To chip and keeps it', async () => {
    const { page } = await launch(sortHome())
    await waitForRow(page, W_ROW)
    await row(page, 'WISE PAYMENTS').click()
    await openSelected(page)
    await openChip(page, 'to')
    await pickPath(page, `${PANE} input[name=to]`, 'wise:cad')
    await expect
      .poll(() => page.locator(`${PANE} [role=alert]`).innerText())
      .toBe(copy.errors.codes.IMPORTED_ROW_MOVED)
    await expect.poll(() => page.locator(`${PANE} input[name=to]`).inputValue()).toBe('wise:cad')
    await expect.poll(() => selectedRow(page).innerText()).toContain('bank:chequing')
    expect(await selectedRow(page).innerText()).not.toContain('wise:cad')
  })
})

// Refiling a spend from the list: R opens the path picker on its To, a pick saves at once, undo
// takes it back, and the selected row shows its key. Entry-23's acceptance. On a row whose
// details are open, R changes the card's into chip instead, and its key shows there.

import type { Page } from 'playwright-core'
import { describe, expect, test } from 'vitest'
import { copy } from '../copy'
import {
  aHome,
  chip,
  focusedIn,
  launch,
  offeredPaths,
  openComposer,
  openSelected,
  PANE,
  pickPath,
  rows,
  selectedRow,
  WRITE,
} from './app'

const LIST = 'ol[aria-label=Ledger]'
const OPTIONS = `${LIST} [role=listbox][aria-label="Your categories and accounts"]`
const REFILE = `${LIST} input[name=to]`
const INTO = `${PANE} input[name=to]`

const row = (page: Page, text: string) => page.locator(`${LIST} li`, { hasText: text })
const offered = (page: Page) => offeredPaths(page.locator(`${OPTIONS} [role=option]`))

/** A spend in `category`, written through the form. */
async function writeIn(page: Page, amount: string, description: string, category: string) {
  const before = (await rows(page)).length
  await openComposer(page)
  await page.fill(`${WRITE} input[name=amount]`, amount)
  await page.fill(`${WRITE} input[name=description]`, description)
  await pickPath(page, `${WRITE} input[name=to]`, category)
  await page.locator(`${WRITE} input[name=amount]`).press('Enter')
  await expect.poll(() => rows(page)).toHaveLength(before + 1)
}

describe('refiling a spend from the list', () => {
  test('R opens the path picker on its To, a pick saves at once, and undo takes it back', async () => {
    const { page } = await launch(aHome())
    await writeIn(page, '3', 'Bus', 'transport:transit')
    await writeIn(page, '4', 'Coffee', 'food:coffee')

    await page.locator(LIST).focus()
    const selected = selectedRow(page)
    expect(await selected.innerText()).toContain('Coffee')
    await expect.poll(() => selected.innerText()).toContain(copy.spends.list.refile)

    await page.keyboard.press('r')
    await expect.poll(() => page.locator(REFILE).isVisible()).toBe(true)
    // At the row's level, its To in the picker.
    await expect.poll(() => offered(page)).toEqual(['expenses:food:coffee'])

    await page.keyboard.type('trans')
    await expect.poll(() => offered(page)).toEqual(['expenses:transport:transit'])
    await page.keyboard.press('Enter')

    await expect.poll(() => row(page, 'Coffee').innerText()).toContain('transport:transit')
    expect(await selected.innerText()).toContain('Coffee')

    await page.locator(LIST).focus()
    await page.keyboard.press('Control+z')
    await expect.poll(() => row(page, 'Coffee').innerText()).toContain('food:coffee')
  })

  test('R, P and G typed in a field are letters, never Refile, Show postings or Fix guessed rates', async () => {
    const { page, press } = await launch(aHome())
    await writeIn(page, '4', 'Coffee', 'food:coffee')
    await openComposer(page)
    await page.focus(`${WRITE} input[name=description]`)

    // Through xdotool, as the menu would see them.
    press('r')
    press('p')
    press('g')
    await expect.poll(() => page.inputValue(`${WRITE} input[name=description]`)).toBe('rpg')
    expect(await page.locator(REFILE).count()).toBe(0)
  })

  test('Esc closes the picker and gives the list its cursor, and arrows select rows', async () => {
    const { page } = await launch(aHome())
    await writeIn(page, '3', 'Bus', 'transport:transit')
    await writeIn(page, '4', 'Coffee', 'food:coffee')
    await page.locator(LIST).focus()
    expect(await selectedRow(page).innerText()).toContain('Coffee')

    await page.keyboard.press('r')
    await expect.poll(() => page.locator(OPTIONS).isVisible()).toBe(true)
    await page.keyboard.press('Escape')
    await expect.poll(() => page.locator(REFILE).isVisible()).toBe(false)
    await expect.poll(() => focusedIn(page)).toBe('Ledger OL')

    await page.keyboard.press('ArrowDown')
    expect(await selectedRow(page).innerText()).toContain('Bus')
  })

  test("R on an open row changes its card's into chip, and the hint sits beside it", async () => {
    const { page } = await launch(aHome())
    await writeIn(page, '3', 'Bus', 'transport:transit')
    await writeIn(page, '4', 'Coffee', 'food:coffee')
    await openSelected(page)

    // The key shows by the chip it changes, not on the row.
    await expect.poll(() => page.locator(PANE).innerText()).toContain(copy.spends.list.refile)
    expect(await selectedRow(page).innerText()).not.toContain(copy.spends.list.refile)

    await page.locator(LIST).focus()
    await page.keyboard.press('r')
    await expect.poll(() => focusedIn(page)).toBe('The spend to')
    expect(await page.locator(INTO).isVisible()).toBe(true)
    expect(await page.locator(REFILE).count()).toBe(0)

    await page.keyboard.type('trans')
    await expect
      .poll(() => offeredPaths(page.locator(`${PANE} [role=option]`)))
      .toContain('expenses:transport:transit')
    await page.keyboard.press('Enter')
    await expect.poll(() => row(page, 'Coffee').innerText()).toContain('transport:transit')
  })

  test('R’s hint sits after the To chip, and leaves when a chip opens', async () => {
    const { page } = await launch(aHome())
    await writeIn(page, '4', 'Coffee', 'food:coffee')
    await openSelected(page)

    await expect
      .poll(() =>
        page.locator(chip('to')).evaluate((to) => to.nextElementSibling?.textContent ?? ''),
      )
      .toContain(copy.spends.list.refile)
    const hint = () =>
      page.locator(PANE).getByText(copy.spends.list.refile, { exact: true }).count()
    await expect.poll(hint).toBe(1)

    await page.keyboard.press('Enter')
    await expect.poll(hint).toBe(0)
  })
})

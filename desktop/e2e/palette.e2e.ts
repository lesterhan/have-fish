// Ctrl+K's palette, as a person uses it, in the built app: Entry-19's acceptance. Ctrl+K goes
// through xdotool, as the menu's keys do; the rest is typed into the palette.

import type { Page } from 'playwright-core'
import { describe, expect, test } from 'vitest'
import { copy } from '../copy'
import {
  aHome,
  BEHIND,
  focusedIn,
  goTo,
  launch,
  openSpend,
  PICKED,
  rows,
  WRITE,
  writeDown,
} from './app'

const PALETTE = 'role=dialog[name="Do anything"]'
const INPUT = `${PALETTE} >> input[name=palette]`
const LIST = `${PALETTE} >> ol[aria-label=Actions]`

/** Each action listed, under its heading: `Actions: New spend Ctrl N`. */
const listed = (page: Page) =>
  page.locator(`${LIST} [role=option]`).evaluateAll((items) => {
    let heading = ''
    return items.map((li) => {
      const band = li.querySelector(':scope > div')
      heading = band?.textContent?.trim() ?? heading
      const cells = [...li.children].filter((c) => c !== band)
      return `${heading}: ${cells
        .map((c) => c.textContent?.trim())
        .filter(Boolean)
        .join(' ')}`
    })
  })

async function open(page: Page, press: (keys: string) => void) {
  press('ctrl+k')
  await page.waitForSelector(INPUT)
  await expect.poll(() => focusedIn(page)).toBe('Do anything palette')
}

/** Lunch written, then opened beside Reports' tree. */
async function lunchOpenInReports(page: Page) {
  await writeDown(page, '12', 'Lunch')
  await expect.poll(() => rows(page)).toHaveLength(1)
  await goTo(page, 'Reports')
  await openSpend(page.locator(`${BEHIND} li`, { hasText: 'Lunch' }), PICKED)
}

describe('do anything from Ctrl+K', () => {
  test('it opens as glass over the window with every action, under headings, each with its keys', async () => {
    const { page, press } = await launch(aHome())
    await writeDown(page, '4.50', 'Coffee')
    await expect.poll(() => rows(page)).toHaveLength(1)
    // Tall enough for every action: the list draws a row only where it shows.
    await page.setViewportSize({ width: 960, height: 1200 })

    await open(page, press)

    const all = await listed(page)
    expect(all.slice(0, 5)).toEqual([
      'Actions: New spend Ctrl N',
      'Actions: Add account Ctrl Shift N',
      // Undo names its step, as the menu does.
      'Actions: Undo write Coffee Ctrl Z',
      'Actions: Redo Ctrl Shift Z',
      'Actions: Remove spend Delete',
    ])
    expect(all).toContain('Go to: Reports Ctrl 3')
    expect(all).toContain('Actions: Fix guessed rates G')
    expect(all).toContain('Go to: Settings Ctrl ,')
    expect(all).toContain('Settings: Follow the system')
    // The window behind is left as it is; the panel itself is the frosted glass.
    const { behind, panel } = await page.locator(PALETTE).evaluate((el) => ({
      behind: getComputedStyle(el, '::backdrop').backdropFilter,
      panel: getComputedStyle(el).backdropFilter,
    }))
    expect(behind).toBe('none')
    expect(panel).toMatch(/blur/)
  })

  test('typing lists the actions with those letters in order; Enter runs one and closes it', async () => {
    const { page, press } = await launch(aHome())
    await open(page, press)

    await page.keyboard.type('accou')
    await expect
      .poll(() => listed(page))
      .toEqual(['Actions: Add account Ctrl Shift N', 'Go to: Accounts Ctrl 2'])
    // The letters typed are marked.
    expect(await page.locator(`${LIST} [role=option] mark`).first().textContent()).toBe('A')

    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('Enter')

    await page.waitForSelector(PALETTE, { state: 'detached' })
    await expect.poll(() => page.isVisible('ol[aria-label=Accounts]')).toBe(true)
  })

  test('no action has the letters: it says so', async () => {
    const { page, press } = await launch(aHome())
    await open(page, press)

    await page.keyboard.type('zqx')

    await expect
      .poll(() => page.locator(PALETTE).innerText())
      .toContain('No action has those letters.')
    expect(await page.locator(`${LIST} [role=option]`).count()).toBe(0)
  })

  test('Esc closes it and the cursor goes back where it was', async () => {
    const { page, press } = await launch(aHome())
    await page.locator(`${WRITE} input[name=description]`).focus()

    await open(page, press)
    await page.keyboard.type('led')
    await page.keyboard.press('Escape')

    await page.waitForSelector(PALETTE, { state: 'detached' })
    await expect.poll(() => focusedIn(page)).toBe('Write down a spend description')
  })

  test('a click outside closes it, and the cursor goes back where it was', async () => {
    const { page, press } = await launch(aHome())
    await page.locator(`${WRITE} input[name=description]`).focus()

    await open(page, press)
    await page.mouse.click(5, 5)

    await page.waitForSelector(PALETTE, { state: 'detached' })
    await expect.poll(() => focusedIn(page)).toBe('Write down a spend description')
  })

  test('a press inside it, off the input, leaves the cursor in the input', async () => {
    const { page, press } = await launch(aHome())
    await open(page, press)

    await page.locator(`${PALETTE} >> text=${copy.palette.close}`).click()
    await page.keyboard.type('accou')

    await expect.poll(() => focusedIn(page)).toBe('Do anything palette')
    await expect.poll(() => listed(page)).toHaveLength(2)
  })

  test('Esc with the cursor on the panel itself closes it, and the cursor goes back', async () => {
    const { page, press } = await launch(aHome())
    await page.locator(`${WRITE} input[name=description]`).focus()
    await open(page, press)

    await page.locator(PALETTE).evaluate((panel) => (panel as HTMLElement).focus())
    // On the panel, not the input: Esc reaches the browser's own close, not the input's keys.
    await expect.poll(() => focusedIn(page)).toBe('Do anything DIALOG')
    await page.keyboard.press('Escape')

    // Gone from the window, not only closed by the browser: Ctrl+K then opens it again.
    await expect.poll(() => page.locator('dialog').count()).toBe(0)
    await expect.poll(() => focusedIn(page)).toBe('Write down a spend description')
    await open(page, press)
  })

  test('Show or hide postings and Refile spend act on the spend selected', async () => {
    const { page, press } = await launch(aHome())
    await writeDown(page, '12', 'Lunch')
    await expect.poll(() => rows(page)).toHaveLength(1)
    await openSpend(page.locator('ol[aria-label=Ledger] li', { hasText: 'Lunch' }))

    await open(page, press)
    await page.keyboard.type('postings')
    await page.keyboard.press('Enter')
    await expect.poll(() => page.getByLabel(copy.spends.card.postings).isVisible()).toBe(true)

    await open(page, press)
    await page.keyboard.type('refile')
    await page.keyboard.press('Enter')
    // Its details open, so its card's into chip, not a field in the row.
    await expect.poll(() => focusedIn(page)).toBe('The spend to')
  })

  test("Show or hide postings acts on the spend open beside Reports' tree", async () => {
    const { page, press } = await launch(aHome())
    await lunchOpenInReports(page)

    await open(page, press)
    await page.keyboard.type('postings')
    await page.keyboard.press('Enter')
    await expect
      .poll(() => page.locator(PICKED).getByLabel(copy.spends.card.postings).isVisible())
      .toBe(true)
  })

  test("Refile spend opens the into chip of the spend open beside Reports' tree", async () => {
    const { page, press } = await launch(aHome())
    await lunchOpenInReports(page)

    await open(page, press)
    await page.keyboard.type('refile')
    await page.keyboard.press('Enter')
    await expect.poll(() => focusedIn(page)).toBe('The spend picked to')
  })

  test("Remove spend removes the spend open beside Reports' tree", async () => {
    const { page, press } = await launch(aHome())
    await lunchOpenInReports(page)

    await open(page, press)
    await page.keyboard.type('remove')
    await page.keyboard.press('Enter')
    await expect.poll(() => page.locator(`${BEHIND} li`).count()).toBe(0)
  })

  test('Enter on a setting runs it: the theme changes, and the palette closes', async () => {
    const { page, press } = await launch(aHome())
    await open(page, press)

    await page.keyboard.type('catppuccin mocha')
    await page.keyboard.press('Enter')

    await page.waitForSelector(PALETTE, { state: 'detached' })
    await expect
      .poll(() => page.evaluate(() => matchMedia('(prefers-color-scheme: dark)').matches))
      .toBe(true)
  })
})

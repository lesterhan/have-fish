// Settings in the built app, its two switches, the ledger file and version line: driven through
// the Places nav, the keys through xdotool as the menu's are, and settings.json under a throwaway
// home.

import { cpSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Page } from 'playwright-core'
import { describe, expect, test } from 'vitest'
import { copy } from '../copy'
import { version } from '../package.json'
import { aHome, descriptionOf, focusedId, goTo, launch, ledgerDirIn, settingsDirIn } from './app'

const NAV = 'nav[aria-label=Places]'

/** The switch on this computer's settings page. */
const theSwitch = (page: Page) => page.getByRole('switch', { name: copy.settings.rates })

/** The Check for updates switch on this computer's settings page. */
const updatesSwitch = (page: Page) => page.getByRole('switch', { name: copy.settings.updates })

/** The place button showing now, by its words: `Settings Ctrl ,`. */
const current = (page: Page) => page.locator(`${NAV} [aria-current=page]`).innerText()

/** What `settings.json` in `home` holds; nothing before anything is written. */
const keptIn = (home: string) => {
  try {
    return JSON.parse(readFileSync(join(settingsDirIn(home), 'settings.json'), 'utf8'))
  } catch {
    return {}
  }
}

/** A fresh app with the switch turned on and quit, its settings.json holding it. */
async function switchedOn(): Promise<string> {
  const home = aHome()
  const { page, quit } = await launch(home)
  await goTo(page, 'Settings')
  await theSwitch(page).click()
  await expect.poll(() => keptIn(home).lookUpRates).toBe(true)
  await quit()
  return home
}

describe('Settings, this computer’s own', () => {
  test('the Places nav has Settings as its fourth place', async () => {
    const { page } = await launch(aHome())
    const named = page.getByRole('button', { name: copy.settings.title, exact: true })

    await expect.poll(() => named.count()).toBe(1)
    await expect
      .poll(() => page.locator(`${NAV} button[aria-keyshortcuts]`).nth(3).and(named).count())
      .toBe(1)
  })

  test('that button’s keycaps read Ctrl and a comma', async () => {
    const { page } = await launch(aHome())

    await expect
      .poll(() =>
        page.locator(`${NAV} button[aria-keyshortcuts]`).nth(3).locator('kbd').allInnerTexts(),
      )
      .toEqual(['Ctrl', ','])
  })

  test('Ctrl+comma goes to Settings from the ledger', async () => {
    const { page, press } = await launch(aHome())

    press('ctrl+comma')

    await expect.poll(() => current(page)).toMatch(/^Settings/)
  })

  test('and the cursor lands on the home currency', async () => {
    const { page, press } = await launch(aHome())

    press('ctrl+comma')

    await expect.poll(() => focusedId(page)).toBe('settings-home')
  })

  test('a new home opens with the switch off', async () => {
    const { page } = await launch(aHome())
    await goTo(page, 'Settings')

    await expect.poll(() => theSwitch(page).isChecked()).toBe(false)
  })

  test('the switch says what a fetch sends, and to whom', async () => {
    const { page } = await launch(aHome())
    await goTo(page, 'Settings')

    await expect.poll(() => descriptionOf(theSwitch(page))).toBe(copy.reports.fetch.sends)
  })

  test('the switch is on again after a restart', async () => {
    const home = await switchedOn()

    const { page } = await launch(home)
    await goTo(page, 'Settings')

    await expect.poll(() => theSwitch(page).isChecked()).toBe(true)
  })

  test('another computer with the same ledger still asks', async () => {
    const home = await switchedOn()
    const other = aHome()
    cpSync(ledgerDirIn(home), ledgerDirIn(other), { recursive: true })

    const { page } = await launch(other)
    await goTo(page, 'Settings')

    await expect.poll(() => theSwitch(page).isChecked()).toBe(false)
  })

  test('a new home checks for updates', async () => {
    const { page } = await launch(aHome())
    await goTo(page, 'Settings')

    await expect.poll(() => updatesSwitch(page).isEnabled()).toBe(true)
    await expect.poll(() => updatesSwitch(page).isChecked()).toBe(true)
  })

  test('the updates switch says what a check sends, and to whom', async () => {
    const { page } = await launch(aHome())
    await goTo(page, 'Settings')

    await expect.poll(() => descriptionOf(updatesSwitch(page))).toBe(copy.settings.updatesNote)
  })

  test('turning updates off is kept across a restart', async () => {
    const home = aHome()
    const first = await launch(home)
    await goTo(first.page, 'Settings')
    await updatesSwitch(first.page).click()
    await expect.poll(() => keptIn(home).checkUpdates).toBe(false)
    await first.quit()

    const { page } = await launch(home)
    await goTo(page, 'Settings')

    await expect.poll(() => updatesSwitch(page).isEnabled()).toBe(true)
    await expect.poll(() => updatesSwitch(page).isChecked()).toBe(false)
  })

  test('shows the ledger file’s whole path', async () => {
    const home = aHome()
    const { page } = await launch(home)
    await goTo(page, 'Settings')

    const file = page.locator('#settings-file')
    await expect.poll(() => file.isVisible()).toBe(true)
    await expect.poll(() => file.innerText()).toBe(join(ledgerDirIn(home), 'ledger.sqlite'))
  })

  test('offers Back up… for the ledger file', async () => {
    const { page } = await launch(aHome())
    await goTo(page, 'Settings')

    await expect
      .poll(() => page.getByRole('button', { name: copy.settings.backUp }).isVisible())
      .toBe(true)
  })

  test('says which version this is', async () => {
    const { page } = await launch(aHome())
    await goTo(page, 'Settings')

    await expect
      .poll(() => page.getByText(copy.settings.version(version), { exact: true }).isVisible())
      .toBe(true)
  })
})

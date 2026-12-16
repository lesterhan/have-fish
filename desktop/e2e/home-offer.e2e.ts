// The home currency offered with my first account, in the built app: when it asks, each answer.

import type { Page } from 'playwright-core'
import { describe, expect, test } from 'vitest'
import { copy } from '../copy'
import { TOAST_MS } from '../renderer/parts/toast'
import {
  ADD_ACCOUNT,
  ADDING,
  addAccount,
  aHome,
  chooseHome,
  focusedLabel,
  goTo,
  keptHome,
  launch,
  toastIn,
  twoFrames,
} from './app'

/** A ledger with no home, wise added as a bank kept to CAD: the offer showing, on the Ledger. */
async function anOffer(): Promise<Page> {
  const { page } = await launch(aHome(null))
  await addAccount(page, 'wise', 'bank', 'CAD')
  await expect.poll(() => toastIn(page).innerText()).toContain(copy.accounts.homeOffer.ask('CAD'))
  return page
}

/** One of the offer's two answers, by its words, in the toast. */
const answerIn = (page: Page, words: string) =>
  toastIn(page).getByRole('button', { name: words, exact: true })

/** The Home currency select's shown choice, on Settings. */
const homeShown = (page: Page) =>
  page.getByRole('combobox', { name: copy.settings.home }).locator('option:checked').textContent()

/** The add undone: Ctrl+Z on the Ledger's list, then Accounts until its list holds no account. */
async function undoTheAdd(page: Page): Promise<void> {
  await page.getByRole('listbox', { name: copy.app.places.ledger }).focus()
  await page.keyboard.press('Control+z')
  await goTo(page, 'Accounts')
  await expect
    .poll(() =>
      page.getByRole('listbox', { name: copy.accounts.list.label }).getByRole('option').count(),
    )
    .toBe(0)
}

describe('the home currency offered with my first account', () => {
  test('an offer says Make CAD your home currency?', async () => {
    const page = await anOffer()

    expect(await toastIn(page).innerText()).toContain('Make CAD your home currency?')
  })

  test('the ask has Yes and Not now, and no dismiss button', async () => {
    const page = await anOffer()

    expect(await answerIn(page, copy.accounts.homeOffer.yes).count()).toBe(1)
    expect(await answerIn(page, copy.accounts.homeOffer.no).count()).toBe(1)
    expect(await toastIn(page).getByRole('button', { name: copy.app.toast.dismiss }).count()).toBe(
      0,
    )
  })

  test('the ask stays past the toast time with the pointer away', async () => {
    const page = await anOffer()

    await page.mouse.move(0, 0)
    await page.waitForTimeout(TOAST_MS + 1000)

    expect(await toastIn(page).innerText()).toContain(copy.accounts.homeOffer.ask('CAD'))
  })

  test('the ask stays after the pointer rests on it and leaves', async () => {
    const page = await anOffer()

    await toastIn(page).getByText(copy.accounts.homeOffer.ask('CAD')).hover()
    await page.mouse.move(0, 0)
    await page.waitForTimeout(TOAST_MS + 1000)

    expect(await toastIn(page).innerText()).toContain(copy.accounts.homeOffer.ask('CAD'))
  })

  test('an ask that replaces a words toast does not go after the toast time', async () => {
    const { page } = await launch(aHome(null))
    await goTo(page, 'Accounts')
    await page.click(ADD_ACCOUNT)
    await page.fill(`${ADDING} input[name=name]`, 'wise')
    await page.selectOption(`${ADDING} select[name=kind]`, 'bank')
    await page.selectOption(`${ADDING} select[name=currency]`, 'CAD')
    await page.getByRole('tab', { name: copy.accounts.tabs.accounts }).focus()
    await page.keyboard.press('g')
    await expect.poll(() => toastIn(page).innerText()).toContain(copy.app.toast.nothingToFix)

    await page.locator(`${ADDING} input[name=name]`).press('Enter')
    await expect.poll(() => toastIn(page).innerText()).toContain(copy.accounts.homeOffer.ask('CAD'))
    await page.waitForTimeout(TOAST_MS + 1000)

    expect(await toastIn(page).innerText()).toContain(copy.accounts.homeOffer.ask('CAD'))
  })

  test('Yes sets the offered currency as home', async () => {
    const page = await anOffer()

    await answerIn(page, copy.accounts.homeOffer.yes).click()
    await twoFrames(page)
    expect(await toastIn(page).innerText()).toBe('')

    await goTo(page, 'Settings')
    await expect.poll(() => homeShown(page)).toBe('CAD')
  })

  test('Enter on Yes puts the ask away and gives the cursor back', async () => {
    const page = await anOffer()
    await page.getByRole('listbox', { name: copy.app.places.ledger }).focus()
    const yes = answerIn(page, copy.accounts.homeOffer.yes)
    await yes.focus()
    await page.keyboard.press('Enter')
    await twoFrames(page)

    expect(await toastIn(page).innerText()).toBe('')
    await expect.poll(() => focusedLabel(page)).toBe(copy.app.places.ledger)
  })

  test('Not now puts the ask away and writes no home', async () => {
    const page = await anOffer()

    await answerIn(page, copy.accounts.homeOffer.no).click()
    await twoFrames(page)

    expect(await toastIn(page).innerText()).toBe('')
    expect(await keptHome(page)).toBeNull()
  })

  test('Enter on Not now puts the ask away and gives the cursor back', async () => {
    const page = await anOffer()
    await page.getByRole('listbox', { name: copy.app.places.ledger }).focus()
    const no = answerIn(page, copy.accounts.homeOffer.no)
    await no.focus()
    await page.keyboard.press('Enter')
    await twoFrames(page)

    expect(await toastIn(page).innerText()).toBe('')
    await expect.poll(() => focusedLabel(page)).toBe(copy.app.places.ledger)
  })

  test('after Not now another account in a currency does not ask', async () => {
    const page = await anOffer()

    await answerIn(page, copy.accounts.homeOffer.no).click()
    await addAccount(page, 'visa', 'card', 'EUR')

    expect(await toastIn(page).innerText()).toBe('')
  })

  test('after Not now Settings still sets the home currency', async () => {
    const page = await anOffer()

    await answerIn(page, copy.accounts.homeOffer.no).click()
    await chooseHome(page, 'EUR')
    await goTo(page, 'Settings')

    await expect.poll(() => homeShown(page)).toBe('EUR')
  })

  test('Yes changes nothing when a home was chosen elsewhere while the ask waited', async () => {
    const page = await anOffer()

    await chooseHome(page, 'EUR')
    await answerIn(page, copy.accounts.homeOffer.yes).click()
    await twoFrames(page)

    expect(await keptHome(page)).toBe('EUR')
  })

  test('undoing the account leaves the ask, and its Yes still sets home', async () => {
    const page = await anOffer()

    await undoTheAdd(page)
    expect(await toastIn(page).innerText()).toContain(copy.accounts.homeOffer.ask('CAD'))

    await answerIn(page, copy.accounts.homeOffer.yes).click()
    await goTo(page, 'Settings')
    await expect.poll(() => homeShown(page)).toBe('CAD')
  })

  test('after Not now and an undone add, another account in CAD is asked again', async () => {
    const page = await anOffer()

    await answerIn(page, copy.accounts.homeOffer.no).click()
    await undoTheAdd(page)
    await addAccount(page, 'visa', 'card', 'CAD')

    await expect.poll(() => toastIn(page).innerText()).toContain('Make CAD your home currency?')
  })

  test('a ledger whose home is set never asks', async () => {
    const { page } = await launch(aHome('EUR'))
    await addAccount(page, 'wise', 'bank', 'CAD')

    expect(await toastIn(page).innerText()).toBe('')
  })

  test('a cash account in Any currency does not ask', async () => {
    const { page } = await launch(aHome(null))
    await addAccount(page, 'purse', 'cash')

    expect(await toastIn(page).innerText()).toBe('')
  })

  test('an Any cash account then a CAD account still asks', async () => {
    const { page } = await launch(aHome(null))
    await addAccount(page, 'purse', 'cash')
    await addAccount(page, 'wise', 'bank', 'CAD')

    await expect.poll(() => toastIn(page).innerText()).toContain('Make CAD your home currency?')
  })

  test('words that replace an ask go by themselves again', async () => {
    const page = await anOffer()
    await page.getByRole('listbox', { name: copy.app.places.ledger }).focus()
    await page.keyboard.press('g')

    await expect.poll(() => toastIn(page).innerText()).toContain(copy.app.toast.nothingToFix)
    expect(await toastIn(page).innerText()).not.toContain(copy.accounts.homeOffer.ask('CAD'))
    await expect.poll(() => toastIn(page).innerText(), { timeout: TOAST_MS + 2000 }).toBe('')
  })
})

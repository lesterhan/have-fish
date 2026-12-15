// A toast at the window's foot, in the built app: when it goes, what holds it, and where.

import type { Page } from 'playwright-core'
import { describe, expect, test } from 'vitest'
import { copy } from '../copy'
import { TOAST_MS } from '../renderer/parts/toast'
import { aHome, focusedLabel, goTo, launch, toastIn, twoFrames } from './app'

/** A fresh app whose Ledger took a G: its list focused, the nothing-to-fix toast showing. */
async function gInTheLedger(page: Page): Promise<void> {
  await goTo(page, 'Ledger')
  await page.getByRole('listbox', { name: copy.app.places.ledger }).focus()
  await page.keyboard.press('g')
  await expect.poll(() => toastIn(page).innerText()).toContain(copy.app.toast.nothingToFix)
}

describe('a toast at the window’s foot', () => {
  test('G in Settings says there is nothing to fix', async () => {
    const { page } = await launch(aHome())
    await goTo(page, 'Settings')
    await page.getByRole('heading', { name: copy.settings.title }).click()

    await page.keyboard.press('g')

    await expect.poll(() => toastIn(page).innerText()).toContain(copy.app.toast.nothingToFix)
  })

  test('a toast goes by itself after about four seconds', async () => {
    const { page } = await launch(aHome())
    await gInTheLedger(page)

    await page.waitForTimeout(TOAST_MS - 1000)
    expect(await toastIn(page).innerText()).toContain(copy.app.toast.nothingToFix)
    await expect.poll(() => toastIn(page).innerText(), { timeout: TOAST_MS + 2000 }).toBe('')
  })

  test('the pointer holds a toast until it leaves', async () => {
    const { page } = await launch(aHome())
    await gInTheLedger(page)

    await toastIn(page).getByText(copy.app.toast.nothingToFix).hover()
    await page.waitForTimeout(TOAST_MS + 1000)
    expect(await toastIn(page).innerText()).toContain(copy.app.toast.nothingToFix)

    await page.mouse.move(0, 0)
    await expect.poll(() => toastIn(page).innerText(), { timeout: TOAST_MS + 2000 }).toBe('')
  })

  test('the cursor held on its dismiss button holds a toast until it leaves', async () => {
    const { page } = await launch(aHome())
    await gInTheLedger(page)

    await toastIn(page).getByRole('button', { name: copy.app.toast.dismiss }).focus()
    await page.waitForTimeout(TOAST_MS + 1000)
    expect(await toastIn(page).innerText()).toContain(copy.app.toast.nothingToFix)

    await page.getByRole('listbox', { name: copy.app.places.ledger }).focus()
    await expect.poll(() => toastIn(page).innerText(), { timeout: TOAST_MS + 2000 }).toBe('')
  })

  test('a toast replaced while its button holds the cursor stays held', async () => {
    const { page } = await launch(aHome())
    await gInTheLedger(page)

    await toastIn(page).getByRole('button', { name: copy.app.toast.dismiss }).focus()
    await page.keyboard.press('g')
    await page.waitForTimeout(TOAST_MS + 1000)

    expect(await toastIn(page).innerText()).toContain(copy.app.toast.nothingToFix)
  })

  test('the pointer passing over a toast held by the cursor leaves it held', async () => {
    const { page } = await launch(aHome())
    await gInTheLedger(page)

    await toastIn(page).getByRole('button', { name: copy.app.toast.dismiss }).focus()
    await toastIn(page).getByText(copy.app.toast.nothingToFix).hover()
    await page.mouse.move(0, 0)
    await page.waitForTimeout(TOAST_MS + 1000)

    expect(await toastIn(page).innerText()).toContain(copy.app.toast.nothingToFix)
  })

  test('the cursor leaving a toast the pointer holds leaves it held until the pointer goes', async () => {
    const { page } = await launch(aHome())
    await gInTheLedger(page)

    await toastIn(page).getByText(copy.app.toast.nothingToFix).hover()
    await toastIn(page).getByRole('button', { name: copy.app.toast.dismiss }).focus()
    await page.getByRole('listbox', { name: copy.app.places.ledger }).focus()
    await page.waitForTimeout(TOAST_MS + 1000)
    expect(await toastIn(page).innerText()).toContain(copy.app.toast.nothingToFix)

    await page.mouse.move(0, 0)
    await expect.poll(() => toastIn(page).innerText(), { timeout: TOAST_MS + 2000 }).toBe('')
  })

  test('clicking its dismiss button puts a toast away at once', async () => {
    const { page } = await launch(aHome())
    await gInTheLedger(page)

    await toastIn(page).getByRole('button', { name: copy.app.toast.dismiss }).click()
    await twoFrames(page)

    expect(await toastIn(page).innerText()).toBe('')
    await expect.poll(() => focusedLabel(page)).toBe(copy.app.places.ledger)
  })

  test('Enter on its dismiss button puts a toast away and gives the cursor back', async () => {
    const { page } = await launch(aHome())
    await gInTheLedger(page)

    const dismiss = toastIn(page).getByRole('button', { name: copy.app.toast.dismiss })
    await dismiss.focus()
    await dismiss.press('Enter')
    await twoFrames(page)

    expect(await toastIn(page).innerText()).toBe('')
    await expect.poll(() => focusedLabel(page)).toBe(copy.app.places.ledger)
  })

  test('a toast whose window went and came back still gives the cursor back on Enter', async () => {
    const { page } = await launch(aHome())
    await gInTheLedger(page)

    const dismiss = toastIn(page).getByRole('button', { name: copy.app.toast.dismiss })
    await dismiss.focus()
    await dismiss.evaluate((el) => {
      el.dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: null }))
      el.dispatchEvent(new FocusEvent('focusin', { bubbles: true, relatedTarget: null }))
    })
    await dismiss.press('Enter')
    await twoFrames(page)

    expect(await toastIn(page).innerText()).toBe('')
    await expect.poll(() => focusedLabel(page)).toBe(copy.app.places.ledger)
  })

  test('a toast goes when the window leaves, though it is focused', async () => {
    const { page } = await launch(aHome())
    await gInTheLedger(page)

    const dismiss = toastIn(page).getByRole('button', { name: copy.app.toast.dismiss })
    await dismiss.focus()
    await dismiss.evaluate((el) => {
      document.hasFocus = () => false
      el.dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: null }))
    })

    await expect.poll(() => toastIn(page).innerText(), { timeout: TOAST_MS + 2000 }).toBe('')
  })

  test('a second toast replaces the first and restarts its time', async () => {
    const { page } = await launch(aHome())
    await gInTheLedger(page)

    await page.waitForTimeout(TOAST_MS / 2)
    await page.keyboard.press('g')
    await page.waitForTimeout(TOAST_MS / 2 + 500)

    expect(await toastIn(page).getByText(copy.app.toast.nothingToFix).count()).toBe(1)
    expect(await toastIn(page).innerText()).toContain(copy.app.toast.nothingToFix)
  })

  test('a toast leaves the cursor where it was', async () => {
    const { page } = await launch(aHome())
    await gInTheLedger(page)

    await expect.poll(() => focusedLabel(page)).toBe(copy.app.places.ledger)
  })

  test('a toast sits at the window’s foot, centred', async () => {
    const { page } = await launch(aHome())
    await gInTheLedger(page)

    const gaps = await toastIn(page).evaluate((region) => {
      const child = region.firstElementChild
      if (child === null) throw new Error('no toast box')
      const box = child.getBoundingClientRect()
      return {
        left: box.left,
        right: window.innerWidth - box.right,
        bottom: window.innerHeight - box.bottom,
      }
    })

    expect(Math.abs(gaps.left - gaps.right)).toBeLessThanOrEqual(2)
    expect(gaps.bottom).toBeLessThanOrEqual(48)
  })
})

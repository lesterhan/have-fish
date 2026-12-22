// Checking an account's balance against a statement, in the Ledger: its form, band and toast.

import { calendarDateAt } from '@have-fish/core/calendar-date'
import { dateFrom } from '@have-fish/core/typed-date'
import type { Page } from 'playwright-core'
import { describe, expect, test } from 'vitest'
import { copy } from '../copy'
import { anAccount, aSpend } from '../main/ledger/fixtures'
import {
  aHome,
  boxOf,
  focusedName,
  focusedText,
  goTo,
  launch,
  openChip,
  openSelected,
  shownDay,
  toastIn,
  writeInto,
} from './app'

const FORM = `form[aria-label="${copy.spends.check.label}"]`
const LEDGER = 'ol[aria-label=Ledger]'
const BAND = `${LEDGER} [role=option] > div`

/** A home with chequing, food and opening, a 1,264.56 start and a 30.00 lunch on Oct 31. */
function aChequing(
  also: (accounts: { food: ReturnType<typeof anAccount> }) => unknown[] = () => [],
): string {
  const home = aHome()
  const chequing = anAccount({ path: 'assets:chequing', kind: 'bank' })
  const food = anAccount({ path: 'expenses:food', kind: 'category' })
  const opening = anAccount({ path: 'equity:opening', kind: 'opening' })
  writeInto(home, [
    chequing,
    food,
    opening,
    aSpend(opening.id, chequing.id, '1264.56', { date: '2026-10-01' }),
    aSpend(chequing.id, food.id, '30.00', { date: '2026-10-31', description: 'Lunch' }),
    ...also({ food }),
  ])
  return home
}

const bands = (page: Page) => page.locator(BAND).allInnerTexts()
const folded = (text: string) => text.replace(/\s+/g, ' ')

async function bandGap(page: Page): Promise<number> {
  return page
    .locator(`${BAND} > div`)
    .first()
    .evaluate((el) => parseFloat(getComputedStyle(el).columnGap))
}

async function boxNth(page: Page, selector: string, at: number) {
  const box = await page.locator(selector).nth(at).boundingBox()
  if (box === null) throw new Error(`${selector} has no box to measure`)
  return box
}

async function checkFrom(page: Page, account: string, day: string, amount: string) {
  await page.getByRole('button', { name: copy.actions.labels.checkBalance, exact: true }).click()
  const form = page.locator(FORM)
  await form.locator('select[name=account]').selectOption({ label: account })
  await form.locator('input[name=day]').fill(day)
  await form.locator('input[name=amount]').fill(amount)
  await form.locator('input[name=amount]').press('Enter')
  return form
}

describe('checking a balance in the Ledger', () => {
  test('a matching check shows on its day band, and the toast says it matches', async () => {
    const { page } = await launch(aChequing())
    await checkFrom(page, 'chequing', '2026-10-31', '1,234.56')

    await expect
      .poll(async () => folded((await bands(page))[0] ?? ''))
      .toContain('chequing 1,234.56 CAD matches')
    expect(folded((await bands(page))[0] ?? '')).toContain('−30.00')
    await expect
      .poll(() => toastIn(page).innerText())
      .toContain(copy.spends.check.toastMatches('chequing', shownDay('2026-10-31')))
    expect(await page.locator(FORM).count()).toBe(0)
  })

  test('a check sits against the net, the band gap from it', async () => {
    const { page } = await launch(aChequing())
    await checkFrom(page, 'chequing', '2026-10-31', '1,234.56')
    await expect
      .poll(async () => folded((await bands(page))[0] ?? ''))
      .toContain('chequing 1,234.56 CAD matches')

    const gap = await bandGap(page)
    expect(gap).toBeGreaterThan(0)
    const check = await boxOf(page, `${BAND} [data-check]`)
    const net = await boxOf(page, `${BAND} [data-net]`)
    expect(Math.abs(net.x - (check.x + check.width) - gap)).toBeLessThanOrEqual(1)
  })

  test('changing the spend makes the check fail, showing both figures and the difference', async () => {
    const { page } = await launch(aChequing())
    await checkFrom(page, 'chequing', '2026-10-31', '1,234.56')
    await expect
      .poll(async () => folded((await bands(page))[0] ?? ''))
      .toContain('chequing 1,234.56 CAD matches')

    await openSelected(page)
    await openChip(page, 'amount')
    await page.keyboard.press('ControlOrMeta+A')
    await page.keyboard.press('Backspace')
    await page.keyboard.type('60')
    await page.keyboard.press('Enter')

    await expect
      .poll(async () => folded((await bands(page))[0] ?? ''))
      .toContain('chequing 1,234.56 CAD ledger says 1,204.56 CAD 30.00 CAD off')
    await expect.poll(() => page.locator(`${BAND} [data-off]`).count()).toBe(1)
  })

  test('a card owing 30.00 is checked as -30.00', async () => {
    const home = aChequing(({ food }) => {
      const visa = anAccount({ path: 'liabilities:visa', kind: 'card' })
      return [
        visa,
        aSpend(visa.id, food.id, '30.00', {
          date: '2026-10-31',
          description: 'Dinner',
        }),
      ]
    })
    const { page } = await launch(home)
    await checkFrom(page, 'visa', '2026-10-31', '-30')

    await expect
      .poll(async () => folded((await bands(page))[0] ?? ''))
      .toContain('visa −30.00 CAD matches')
  })

  test('two checks on a day stand the band gap apart, the last against the net', async () => {
    const home = aChequing(({ food }) => {
      const visa = anAccount({ path: 'liabilities:visa', kind: 'card' })
      return [
        visa,
        aSpend(visa.id, food.id, '30.00', { date: '2026-10-31', description: 'Dinner' }),
      ]
    })
    const { page } = await launch(home)
    await checkFrom(page, 'chequing', '2026-10-31', '1,234.56')
    await checkFrom(page, 'visa', '2026-10-31', '-30')
    await expect.poll(() => page.locator(`${BAND} [data-check]`).count()).toBe(2)
    await expect
      .poll(async () => (await page.locator(`${BAND} [data-check]`).allInnerTexts()).map(folded))
      .toEqual([
        expect.stringContaining('chequing 1,234.56 CAD matches'),
        expect.stringContaining('visa −30.00 CAD matches'),
      ])

    const gap = await bandGap(page)
    const first = await boxNth(page, `${BAND} [data-check]`, 0)
    const second = await boxNth(page, `${BAND} [data-check]`, 1)
    const net = await boxOf(page, `${BAND} [data-net]`)
    expect(Math.abs(second.x - (first.x + first.width) - gap)).toBeLessThanOrEqual(1)
    expect(Math.abs(net.x - (second.x + second.width) - gap)).toBeLessThanOrEqual(1)
  })

  test('a parent with no postings of its own is refused, keeping the form and its typing', async () => {
    const home = aChequing(() => [
      anAccount({ path: 'assets:wise', kind: 'bank' }),
      anAccount({ path: 'assets:wise:cad', kind: 'bank' }),
    ])
    const { page } = await launch(home)
    const form = await checkFrom(page, 'wise', '2026-10-31', '0')

    await expect
      .poll(() => form.locator('#check-account-error').innerText())
      .toBe(copy.errors.codes.BALANCE_CHECK_PARENT_EMPTY)
    expect(await form.locator('input[name=day]').inputValue()).toBe('2026-10-31')
    expect(await form.locator('input[name=amount]').inputValue()).toBe('0')
    const shown = (await bands(page)).join('\n')
    expect(shown).not.toContain('matches')
    expect(shown).not.toContain('ledger says')
  })

  test('Ctrl+Z takes the check off its day', async () => {
    const { page, press } = await launch(aChequing())
    await checkFrom(page, 'chequing', '2026-10-31', '1,234.56')
    await expect
      .poll(async () => folded((await bands(page))[0] ?? ''))
      .toContain('chequing 1,234.56 CAD matches')

    await page.locator(LEDGER).focus()
    press('ctrl+z')

    await expect.poll(async () => folded((await bands(page))[0] ?? '')).not.toContain('matches')
  })

  test('the palette opens the form on the Ledger, and Escape returns to the list', async () => {
    const { page, press } = await launch(aChequing())
    await goTo(page, 'Reports')
    press('ctrl+k')
    await page.waitForSelector('role=dialog[name="Do anything"] >> input[name=palette]')
    await page.keyboard.type('check a')
    await page.keyboard.press('Enter')

    await expect.poll(() => focusedName(page)).toBe('account')
    expect(await page.isVisible(LEDGER)).toBe(true)
    await page.keyboard.press('Escape')
    await expect.poll(() => page.locator(FORM).count()).toBe(0)
    await expect.poll(() => focusedName(page)).toBe('OL')
  })

  test('the header button opens the form on Account, Tabs through the fields, and Escape returns to the button', async () => {
    const { page } = await launch(aChequing())
    await page.getByRole('button', { name: copy.actions.labels.checkBalance, exact: true }).click()

    await expect.poll(() => focusedName(page)).toBe('account')
    await page.keyboard.press('Tab')
    await page.keyboard.press('Tab')
    await expect.poll(() => focusedName(page)).toBe('amount')
    await page.keyboard.press('Escape')
    await expect.poll(() => focusedText(page)).toBe(copy.actions.labels.checkBalance)
  })

  test('Cancel closes the form, writing nothing, and returns to the button', async () => {
    const home = aChequing(({ food }) => {
      const visa = anAccount({ path: 'liabilities:visa', kind: 'card' })
      return [
        visa,
        aSpend(visa.id, food.id, '30.00', { date: '2026-10-31', description: 'Dinner' }),
      ]
    })
    const { page } = await launch(home)
    const before = await bands(page)
    await page.getByRole('button', { name: copy.actions.labels.checkBalance, exact: true }).click()
    const form = page.locator(FORM)
    await form.locator('input[name=day]').fill('10-31')
    await form.getByRole('button', { name: copy.spends.check.cancel, exact: true }).click()

    await expect.poll(() => page.locator(FORM).count()).toBe(0)
    expect(await bands(page)).toEqual(before)
    await expect.poll(() => focusedText(page)).toBe(copy.actions.labels.checkBalance)
  })

  test('reopening starts afresh on the first account with no typing and no refusal', async () => {
    const home = aChequing(({ food }) => {
      const visa = anAccount({ path: 'liabilities:visa', kind: 'card' })
      return [
        visa,
        aSpend(visa.id, food.id, '30.00', { date: '2026-10-31', description: 'Dinner' }),
      ]
    })
    const { page } = await launch(home)
    const openButton = page.getByRole('button', {
      name: copy.actions.labels.checkBalance,
      exact: true,
    })
    await openButton.click()
    const form = page.locator(FORM)
    await form.locator('select[name=account]').selectOption({ label: 'visa' })
    await form.locator('input[name=amount]').fill('abc')
    await form.locator('input[name=amount]').press('Enter')
    await expect.poll(() => form.locator('[role=alert]').count()).toBe(1)
    await page.keyboard.press('Escape')
    await expect.poll(() => page.locator(FORM).count()).toBe(0)

    await openButton.click()
    const first = await form.locator('select[name=account] option').first().getAttribute('value')
    expect(await form.locator('select[name=account]').inputValue()).toBe(first)
    expect(await form.locator('input[name=day]').inputValue()).toBe('')
    expect(await form.locator('input[name=amount]').inputValue()).toBe('')
    expect(await form.locator('[role=alert]').count()).toBe(0)
  })

  test('a click outside the form leaves it open', async () => {
    const { page } = await launch(aChequing())
    await page.getByRole('button', { name: copy.actions.labels.checkBalance, exact: true }).click()
    const form = page.locator(FORM)
    await form.locator('input[name=day]').fill('10-31')
    await page.locator(`${LEDGER} li`, { hasText: 'Lunch' }).click()

    expect(await form.count()).toBe(1)
    expect(await form.locator('input[name=day]').inputValue()).toBe('10-31')
  })

  test('a day it cannot read is refused on Day with the spend form words', async () => {
    const { page } = await launch(aChequing())
    const form = await checkFrom(page, 'chequing', 'blue', '1')

    await expect
      .poll(() => form.locator('#check-day-error').innerText())
      .toBe(copy.spends.dateUnread)
    expect(copy.spends.dateUnread).not.toBe(copy.errors.codes.DATE_INVALID)
    expect(await form.count()).toBe(1)
  })

  test('with no accounts the form opens empty and Check says there are none', async () => {
    const { page } = await launch(aHome())
    await page.getByRole('button', { name: copy.actions.labels.checkBalance, exact: true }).click()
    const form = page.locator(FORM)

    await expect.poll(() => form.count()).toBe(1)
    expect(await form.locator('select[name=account] option').count()).toBe(0)
    expect(await form.locator('[role=alert]').count()).toBe(0)
    await form.getByRole('button', { name: copy.spends.check.save, exact: true }).click()
    await expect
      .poll(() => form.locator('#check-account-error').innerText())
      .toBe(copy.spends.check.noAccounts)
    expect(await toastIn(page).innerText()).toBe('')
    expect(await form.count()).toBe(1)
  })

  test('a check on a quiet day says so in the toast and gets no band yet', async () => {
    const { page } = await launch(aChequing())
    const before = await bands(page)
    await checkFrom(page, 'chequing', '2026-10-20', '1,264.56')

    await expect
      .poll(() => toastIn(page).innerText())
      .toContain(copy.spends.check.toastMatches('chequing', shownDay('2026-10-20')))
    expect(await bands(page)).toEqual(before)
  })

  test('typing a short day shows the day it means under the field', async () => {
    const { page } = await launch(aChequing())
    await page.getByRole('button', { name: copy.actions.labels.checkBalance, exact: true }).click()
    const form = page.locator(FORM)
    await form.locator('input[name=day]').fill('10-31')
    const today = calendarDateAt(Date.now(), Intl.DateTimeFormat().resolvedOptions().timeZone)
    const day = dateFrom('10-31', today)
    if (day === null) throw new Error('no Oct 31')

    await expect
      .poll(async () =>
        (await form.locator('#check-day-note').innerText()).replace(/\s+/g, ' ').trim(),
      )
      .toBe(shownDay(day))
  })

  test('a narrow window cuts the checks and keeps the net whole', async () => {
    const home = aChequing(({ food }) => {
      const visa = anAccount({ path: 'liabilities:visa', kind: 'card' })
      return [
        visa,
        aSpend(visa.id, food.id, '30.00', { date: '2026-10-31', description: 'Dinner' }),
      ]
    })
    const { page } = await launch(home)
    await checkFrom(page, 'chequing', '2026-10-31', '1,234.56')
    await checkFrom(page, 'visa', '2026-10-31', '-30')
    await expect.poll(() => page.locator(`${BAND} [data-check]`).count()).toBe(2)
    await expect
      .poll(async () => folded((await bands(page))[0] ?? ''))
      .toContain('chequing 1,234.56 CAD matches')
    await page.locator(`${LEDGER} li`, { hasText: 'Lunch' }).click()
    await openSelected(page)
    await openChip(page, 'amount')
    await page.keyboard.press('ControlOrMeta+A')
    await page.keyboard.press('Backspace')
    await page.keyboard.type('60')
    await page.keyboard.press('Enter')
    await expect
      .poll(async () => folded((await bands(page))[0] ?? ''))
      .toContain('chequing 1,234.56 CAD ledger says 1,204.56 CAD 30.00 CAD off')

    const gap = await bandGap(page)
    const netBefore = await boxOf(page, `${BAND} [data-net]`)
    await page.setViewportSize({ width: 600, height: 720 })
    await expect.poll(() => page.evaluate(() => innerWidth)).toBe(600)
    const band = await boxNth(page, `${BAND} > div`, 0)
    const net = await boxOf(page, `${BAND} [data-net]`)
    expect(net.x + net.width).toBeLessThanOrEqual(band.x + band.width + 1)
    expect(Math.abs(net.width - netBefore.width)).toBeLessThanOrEqual(1)

    const checks = await page
      .locator(`${BAND} [data-check]`)
      .first()
      .evaluate((el) => {
        const box = el.parentElement as HTMLElement
        const rect = box.getBoundingClientRect()
        return {
          right: rect.right,
          scrollWidth: box.scrollWidth,
          clientWidth: box.clientWidth,
          spans: [...box.children].map((child) => ({
            scrollWidth: child.scrollWidth,
            clientWidth: child.clientWidth,
          })),
        }
      })
    expect(checks.right).toBeLessThanOrEqual(net.x - gap + 1)
    const cut =
      checks.scrollWidth > checks.clientWidth ||
      checks.spans.some((span) => span.scrollWidth > span.clientWidth)
    expect(cut).toBe(true)
  })
})

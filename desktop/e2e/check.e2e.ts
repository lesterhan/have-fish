// Checking an account's balance against a statement, in the Ledger: its form, band and toast,
// changing or removing a check, and making a start meet one.

import { randomUUID } from 'node:crypto'
import { addDays, calendarDateAt } from '@have-fish/core/calendar-date'
import { dateFrom } from '@have-fish/core/typed-date'
import type { Locator, Page } from 'playwright-core'
import { describe, expect, test } from 'vitest'
import { copy } from '../copy'
import { aBalanceCheck } from '../main/ledger/balance-checks.fixtures'
import { anAccount, aSpend, aSpendIn, MANUAL } from '../main/ledger/fixtures'
import {
  aHome,
  boxOf,
  focusedName,
  focusedText,
  goTo,
  launch,
  openChip,
  openComposer,
  openSelected,
  PANE,
  shownDay,
  toastIn,
  WRITE,
  writeInto,
} from './app'

const FORM = `form[aria-label="${copy.spends.check.label}"]`
const LEDGER = 'ol[aria-label=Ledger]'
const BAND = `${LEDGER} [role=option] > div`
const SELECTED = `${LEDGER} [role=option][aria-selected=true]`

/**
 * A home with chequing, food and opening, its Opening start (1,264.56 on Oct 1 unless given)
 * and a 30.00 lunch on Oct 31.
 */
function aChequing(
  also: (accounts: {
    chequing: ReturnType<typeof anAccount>
    food: ReturnType<typeof anAccount>
  }) => unknown[] = () => [],
  start = { amount: '1264.56', date: '2026-10-01' },
): string {
  const home = aHome()
  const chequing = anAccount({ path: 'assets:chequing', kind: 'bank' })
  const food = anAccount({ path: 'expenses:food', kind: 'category' })
  const opening = anAccount({ path: 'equity:opening', kind: 'opening' })
  writeInto(home, [
    chequing,
    food,
    opening,
    aSpend(opening.id, chequing.id, start.amount, { date: start.date, description: 'Opening' }),
    aSpend(chequing.id, food.id, '30.00', { date: '2026-10-31', description: 'Lunch' }),
    ...also({ chequing, food }),
  ])
  return home
}

/** The home of (e2e-card): chequing and a visa card owing 30.00 for Dinner on Oct 31. */
function aChequingWithCard(): string {
  return aChequing(({ food }) => {
    const visa = anAccount({ path: 'liabilities:visa', kind: 'card' })
    return [visa, aSpend(visa.id, food.id, '30.00', { date: '2026-10-31', description: 'Dinner' })]
  })
}

/** Chequing, food and opening, a 1,000.00 start on Aug 1 and a 3.00 coffee every day to Oct 31. */
function aLongChequing(): string {
  const home = aHome()
  const chequing = anAccount({ path: 'assets:chequing', kind: 'bank' })
  const food = anAccount({ path: 'expenses:food', kind: 'category' })
  const opening = anAccount({ path: 'equity:opening', kind: 'opening' })
  const coffee = []
  for (let date = '2026-08-02'; date <= '2026-10-31'; date = addDays(date, 1)) {
    if (date === '2026-08-20') continue
    coffee.push(aSpend(chequing.id, food.id, '3.00', { date, description: 'Coffee' }))
  }
  writeInto(home, [
    chequing,
    food,
    opening,
    aSpend(opening.id, chequing.id, '1000.00', { date: '2026-08-01' }),
    ...coffee,
  ])
  return home
}

const bands = (page: Page) => page.locator(BAND).allInnerTexts()
const folded = (text: string) => text.replace(/\s+/g, ' ')

/** Whether `target`'s box lies inside the Ledger list's scroller, within 1 px. */
async function inScroller(target: Locator): Promise<boolean> {
  return target.evaluate((el, ledger) => {
    const scroller = document.querySelector(ledger)?.parentElement
    if (scroller === undefined || scroller === null) return false
    const box = scroller.getBoundingClientRect()
    const rect = el.getBoundingClientRect()
    return rect.top >= box.top - 1 && rect.bottom <= box.bottom + 1
  }, LEDGER)
}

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

/** Selects the spend with `description` and changes its amount, as a person edits the chip. */
async function amountTo(page: Page, description: string, amount: string) {
  await page.locator(`${LEDGER} li`, { hasText: description }).click()
  await openSelected(page)
  await openChip(page, 'amount')
  await page.keyboard.press('ControlOrMeta+A')
  await page.keyboard.press('Backspace')
  await page.keyboard.type(amount)
  await page.keyboard.press('Enter')
}

/** Writes a matching check on the quiet day Oct 20 and waits for its band to show. */
async function quietCheck(page: Page) {
  await checkFrom(page, 'chequing', '2026-10-20', '1,264.56')
  await expect
    .poll(async () => folded((await bands(page)).join('\n')))
    .toContain('chequing 1,264.56 CAD matches')
}

/** aChequing with a matching 1,234.56 CAD check on Oct 31, written in before launch. */
function aChecked(): string {
  return aChequing(({ chequing }) => [aBalanceCheck(chequing.id)])
}

/** aChequing with a 0.00 CAD check on wise, then wise locked to USD. */
function lockedWiseHome(): string {
  const wise = anAccount({ path: 'assets:wise', kind: 'bank' })
  const home = aChequing(() => [wise, aBalanceCheck(wise.id, { amount: '0.00' })])
  writeInto(home, [{ ...wise, currency: 'USD' }])
  return home
}

/** Clicks the check holding `text` at its middle, as a person does, and returns the form. */
async function openCheck(page: Page, text: string) {
  const box = await page.locator(`${BAND} [data-check]`, { hasText: text }).boundingBox()
  if (box === null) throw new Error(`no check with ${text} to click`)
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
  const form = page.locator(FORM)
  await expect.poll(() => form.isVisible()).toBe(true)
  return form
}

/**
 * chequing started with 1,234.56 on Oct 31, 200.00 of rows on and before it, and a 1,234.56
 * check that day.
 */
function aLateStart(): string {
  return aChequing(
    ({ chequing, food }) => [
      aSpend(chequing.id, food.id, '150.00', { date: '2026-08-14' }),
      aSpend(chequing.id, food.id, '20.00', { date: '2026-09-01', description: 'Rent' }),
      aBalanceCheck(chequing.id),
    ],
    { amount: '1234.56', date: '2026-10-31' },
  )
}

/** aChecked launched, its band polled in, Opening's row selected, its check's form open. */
async function launchOnCheck() {
  const { page, press } = await launch(aChecked())
  await expect
    .poll(async () => folded((await bands(page)).join('\n')))
    .toContain('chequing 1,234.56 CAD matches')
  await page.locator(`${LEDGER} li`, { hasText: 'Opening' }).click()
  const form = await openCheck(page, 'chequing')
  await expect.poll(() => focusedName(page)).toBe('amount')
  return { page, press, form }
}

/** aLateStart launched, its band failing, Opening's row selected, its check's form open. */
async function launchOnFailing(home = aLateStart()) {
  const { page, press } = await launch(home)
  await expect.poll(async () => folded((await bands(page)).join('\n'))).toContain(' CAD off')
  await page.locator(`${LEDGER} li`, { hasText: 'Opening' }).click()
  const form = await openCheck(page, 'chequing')
  await expect.poll(() => focusedName(page)).toBe('amount')
  return { page, press, form }
}

/** Each button's left edge less the one before's right edge less the row's column gap. */
async function buttonsApart(form: Locator): Promise<number[]> {
  const buttons = form.getByRole('button')
  const count = await buttons.count()
  const boxes = await Promise.all(
    Array.from({ length: count }, (_, i) => buttons.nth(i).boundingBox()),
  )
  const gap = await buttons
    .first()
    .evaluate((el) => parseFloat(getComputedStyle(el.parentElement as Element).columnGap))
  return boxes.slice(1).flatMap((box, i) => {
    const before = boxes[i]
    if (box === null || before === undefined || before === null) return []
    return [box.x - (before.x + before.width) - gap]
  })
}

/** aChequingWithCard with matching chequing and visa checks on Oct 31, both polled on the band. */
async function checksOnCard(page: Page) {
  await checkFrom(page, 'chequing', '2026-10-31', '1,234.56')
  await checkFrom(page, 'visa', '2026-10-31', '-30')
  await expect.poll(() => page.locator(`${BAND} [data-check]`).count()).toBe(2)
  await expect
    .poll(async () => folded((await bands(page))[0] ?? ''))
    .toContain('chequing 1,234.56 CAD matches')
  await expect
    .poll(async () => folded((await bands(page))[0] ?? ''))
    .toContain('visa −30.00 CAD matches')
  await page
    .locator(`${LEDGER} [role=option]`)
    .filter({ hasText: shownDay('2026-10-31') })
    .first()
    .click()
}

/** The account the form's select shows chosen. */
const chosenAccount = (form: Locator) =>
  form
    .locator('select[name=account]')
    .evaluate((el) => (el as HTMLSelectElement).selectedOptions[0]?.textContent ?? '')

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
    const band = await boxNth(page, `${BAND} > div`, 0)
    const paddingEnd = await page
      .locator(`${BAND} > div`)
      .first()
      .evaluate((el) => parseFloat(getComputedStyle(el).paddingInlineEnd))
    const check = await boxOf(page, `${BAND} [data-check]`)
    const net = await boxOf(page, `${BAND} [data-net]`)
    expect(Math.abs(net.x - (check.x + check.width) - gap)).toBeLessThanOrEqual(1)
    expect(Math.abs(net.x + net.width - (band.x + band.width - paddingEnd))).toBeLessThanOrEqual(1)
  })

  test('changing the spend makes the check fail, showing both figures and the difference', async () => {
    const { page } = await launch(aChequing())
    await checkFrom(page, 'chequing', '2026-10-31', '1,234.56')
    await expect
      .poll(async () => folded((await bands(page))[0] ?? ''))
      .toContain('chequing 1,234.56 CAD matches')

    await amountTo(page, 'Lunch', '60')

    await expect
      .poll(async () => folded((await bands(page))[0] ?? ''))
      .toContain('chequing 1,234.56 CAD ledger says 1,204.56 CAD 30.00 CAD off')
    await expect.poll(() => page.locator(`${BAND} [data-off]`).count()).toBe(1)
  })

  test('a card owing 30.00 is checked as -30.00', async () => {
    const { page } = await launch(aChequingWithCard())
    await checkFrom(page, 'visa', '2026-10-31', '-30')

    await expect
      .poll(async () => folded((await bands(page))[0] ?? ''))
      .toContain('visa −30.00 CAD matches')
  })

  test('two checks on a day stand the band gap apart, the last against the net', async () => {
    const { page } = await launch(aChequingWithCard())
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
    const { page } = await launch(aChequingWithCard())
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
    const { page } = await launch(aChequingWithCard())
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

  test('a check on a quiet day gets a band of its own, between the days around it', async () => {
    const { page } = await launch(aChequing())
    await quietCheck(page)
    await expect.poll(async () => (await bands(page)).length).toBe(3)
    const texts = (await bands(page)).map(folded)
    expect(texts[0]).toContain(shownDay('2026-10-31'))
    expect(texts[1]?.startsWith(shownDay('2026-10-20'))).toBe(true)
    expect(texts[1]).toContain('chequing 1,264.56 CAD matches')
    expect(texts[2]).toContain(shownDay('2026-10-01'))
  })

  test('the empty day band says no net, while a day with rows still shows its own', async () => {
    const { page } = await launch(aChequing())
    await quietCheck(page)
    await expect.poll(async () => (await bands(page)).length).toBe(3)
    const quiet = page.locator(BAND).filter({ hasText: shownDay('2026-10-20') })
    expect(await quiet.locator('[data-net]').count()).toBe(0)
    expect(folded(await quiet.innerText())).not.toContain('−')
    const oct31 = page.locator(BAND).filter({ hasText: shownDay('2026-10-31') })
    expect(folded(await oct31.innerText())).toContain('−30.00')
  })

  test('changing a spend after a quiet day check makes its band fail', async () => {
    const { page } = await launch(
      aChequing(({ chequing, food }) => [
        aSpend(chequing.id, food.id, '20.00', { date: '2026-10-10', description: 'Groceries' }),
      ]),
    )
    await checkFrom(page, 'chequing', '2026-10-20', '1,244.56')
    await expect
      .poll(async () => folded((await bands(page)).join('\n')))
      .toContain('chequing 1,244.56 CAD matches')
    await amountTo(page, 'Groceries', '50')
    await expect
      .poll(async () => folded((await bands(page)).join('\n')))
      .toContain('chequing 1,244.56 CAD ledger says 1,214.56 CAD 30.00 CAD off')
    expect(await page.locator(`${BAND} [data-off]`).count()).toBe(1)
  })

  test('Ctrl+Z takes a quiet day check off, and its band with it', async () => {
    const { page, press } = await launch(aChequing())
    await expect.poll(async () => (await bands(page)).length).toBe(2)
    const before = (await bands(page)).map(folded)
    await quietCheck(page)
    await page.locator(LEDGER).focus()
    press('ctrl+z')
    await expect.poll(async () => (await bands(page)).map(folded)).toEqual(before)
  })

  test('a spend written on a checked quiet day joins its band with a net', async () => {
    const { page } = await launch(aChequing())
    await quietCheck(page)
    await openComposer(page)
    await page.fill(`${WRITE} input[name=amount]`, '12')
    await page.fill(`${WRITE} input[name=description]`, 'Tea')
    await page.fill(`${WRITE} input[name=date]`, '2026-10-20')
    await page.press(`${WRITE} input[name=date]`, 'Enter')
    const oct20 = shownDay('2026-10-20')
    await expect
      .poll(async () => {
        const matching = (await bands(page)).map(folded).filter((text) => text.startsWith(oct20))
        return matching.length === 1 && matching[0]?.includes('−12.00') === true
      })
      .toBe(true)
    const option = page.locator(`${LEDGER} [role=option]`).filter({ hasText: oct20 })
    expect(await option.count()).toBe(1)
    expect(await option.locator('[data-check]').count()).toBe(1)
    expect(await option.locator('[data-net]').count()).toBe(1)
  })

  test('the arrow keys pass over a quiet day band to the next row', async () => {
    const { page } = await launch(aChequing())
    await quietCheck(page)
    await page.locator(`${LEDGER} li`, { hasText: 'Lunch' }).click()
    await expect
      .poll(async () => folded(await page.locator(SELECTED).innerText()))
      .toContain('Lunch')
    await page.keyboard.press('ArrowDown')
    await expect
      .poll(async () => folded(await page.locator(SELECTED).innerText()))
      .toContain(shownDay('2026-10-01'))
    const sizes = await page
      .locator(`${LEDGER} [role=option]`)
      .evaluateAll((options) => options.map((option) => option.getAttribute('aria-setsize')))
    expect(sizes).toEqual(['2', '2'])
  })

  test('a check newer than the newest row sticks its band under the top edge', async () => {
    const { page } = await launch(aChequing())
    await checkFrom(page, 'chequing', '2026-11-02', '1,234.56')
    await expect
      .poll(async () => folded((await bands(page)).join('\n')))
      .toContain('chequing 1,234.56 CAD matches')
    const texts = (await bands(page)).map(folded)
    expect(texts[0]).toContain(shownDay('2026-11-02'))
    expect(texts[1]).toContain(shownDay('2026-10-31'))
    const under = await page.evaluate((ledger) => {
      const ol = document.querySelector(ledger)
      const scroller = ol?.parentElement
      if (scroller === undefined || scroller === null) return null
      const box = scroller.getBoundingClientRect()
      return document.elementFromPoint(box.left + 4, box.top + 4)?.textContent ?? null
    }, LEDGER)
    expect(under).toContain(shownDay('2026-11-02'))
    expect(under).not.toContain(shownDay('2026-10-31'))
  })

  test('writing a check on a day with no rows scrolls its band into view', async () => {
    const { page } = await launch(aLongChequing())
    await checkFrom(page, 'chequing', '2026-08-20', '100')
    const day = shownDay('2026-08-20')
    const prev = shownDay('2026-08-19')
    const band = page.locator(BAND).filter({ hasText: day })
    const selected = page.locator(SELECTED)
    await expect
      .poll(async () => {
        if ((await band.count()) !== 1 || (await selected.count()) !== 1) return false
        const text = await selected.innerText()
        return (await inScroller(band)) && text.includes(day) && text.includes(prev)
      })
      .toBe(true)
  })

  test('writing a check on a day with rows scrolls its row into view', async () => {
    const { page } = await launch(aLongChequing())
    await checkFrom(page, 'chequing', '2026-08-25', '100')
    const day = shownDay('2026-08-25')
    const row = page.locator(SELECTED)
    await expect
      .poll(async () => {
        if ((await row.count()) !== 1) return false
        const text = folded(await row.innerText())
        return text.startsWith(day) && (await inScroller(row))
      })
      .toBe(true)
  })

  test('a row carrying two bands stacks them and its open tile starts under both', async () => {
    const { page } = await launch(aChequing())
    await quietCheck(page)
    const oct20 = shownDay('2026-10-20')
    const option = page.locator(`${LEDGER} [role=option]`).filter({ hasText: oct20 })
    await expect.poll(() => option.count()).toBe(1)
    const stacked = await option.evaluate((el) => {
      const bands = [...el.querySelectorAll(':scope > div')]
      const band = parseFloat(getComputedStyle(el).getPropertyValue('--band'))
      return {
        band,
        tops: bands.map((b) => b.getBoundingClientRect().top),
        bottoms: bands.map((b) => b.getBoundingClientRect().bottom),
        cells: [...el.querySelectorAll('[data-cell]')].map(
          (cell) => cell.getBoundingClientRect().top,
        ),
      }
    })
    expect(stacked.tops).toHaveLength(2)
    expect(Math.abs((stacked.tops[1] ?? 0) - (stacked.bottoms[0] ?? 0))).toBeLessThanOrEqual(1)
    for (const [i, top] of stacked.tops.entries()) {
      expect(Math.abs((stacked.bottoms[i] ?? 0) - top - stacked.band)).toBeLessThanOrEqual(1)
    }
    for (const cell of stacked.cells) {
      expect(cell).toBeGreaterThanOrEqual((stacked.bottoms[1] ?? 0) - 1)
    }
    await page.locator(`${LEDGER} li`, { hasText: 'Lunch' }).click()
    await page.keyboard.press('ArrowDown')
    await expect.poll(async () => folded(await page.locator(SELECTED).innerText())).toContain(oct20)
    await openSelected(page)
    const tile = await option.evaluate((el) => {
      const bands = [...el.querySelectorAll(':scope > div')]
      const last = bands.at(-1)?.getBoundingClientRect().bottom ?? 0
      const box = el.getBoundingClientRect()
      const space1 = parseFloat(getComputedStyle(el).getPropertyValue('--space-1'))
      return {
        before: parseFloat(getComputedStyle(el, '::before').top),
        expected: last - box.top + space1,
      }
    })
    expect(Math.abs(tile.before - tile.expected)).toBeLessThanOrEqual(1)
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

  test('at the size the window opens a failing check keeps its last word whole', async () => {
    const { page } = await launch(aChequingWithCard())
    await checkFrom(page, 'chequing', '2026-10-31', '1,234.56')
    await checkFrom(page, 'visa', '2026-10-31', '-30')
    await expect.poll(() => page.locator(`${BAND} [data-check]`).count()).toBe(2)
    await amountTo(page, 'Lunch', '60')
    await expect.poll(async () => folded((await bands(page)).join('\n'))).toContain('30.00 CAD off')
    expect(await page.evaluate(() => innerWidth)).toBe(960)
    const failing = page.locator(`${BAND} [data-check][data-off]`)
    await expect.poll(() => failing.count()).toBe(1)
    const check = await failing.evaluate((el) => ({
      scrollWidth: el.scrollWidth,
      clientWidth: el.clientWidth,
      text: (el as HTMLElement).innerText,
    }))
    expect(check.scrollWidth).toBeLessThanOrEqual(check.clientWidth)
    expect(folded(check.text).endsWith(copy.spends.check.off)).toBe(true)
  })

  test('a narrow window cuts the checks and keeps the net whole', async () => {
    const { page } = await launch(aChequingWithCard())
    await checkFrom(page, 'chequing', '2026-10-31', '1,234.56')
    await checkFrom(page, 'visa', '2026-10-31', '-30')
    await expect.poll(() => page.locator(`${BAND} [data-check]`).count()).toBe(2)
    await expect
      .poll(async () => folded((await bands(page))[0] ?? ''))
      .toContain('chequing 1,234.56 CAD matches')
    await amountTo(page, 'Lunch', '60')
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
        const box = el.parentElement
        if (box === null) throw new Error('the check has no box to measure')
        const rect = box.getBoundingClientRect()
        return {
          right: rect.right,
          spans: [...box.children].map((child) => {
            const style = getComputedStyle(child)
            return {
              scrollWidth: child.scrollWidth,
              clientWidth: child.clientWidth,
              overflowX: style.overflowX,
              textOverflow: style.textOverflow,
            }
          }),
        }
      })
    expect(checks.right).toBeLessThanOrEqual(net.x - gap + 1)
    for (const span of checks.spans) expect(span.clientWidth).toBeGreaterThanOrEqual(24)
    const clipped = checks.spans.filter((span) => span.scrollWidth > span.clientWidth)
    expect(clipped.length).toBeGreaterThan(0)
    for (const span of clipped) {
      expect(span.overflowX).toBe('hidden')
      expect(span.textOverflow).toBe('ellipsis')
    }
  })
})

describe('changing or removing a balance check in the Ledger', () => {
  test('a check is a hand pointer, and its band is not', async () => {
    const { page } = await launch(aChecked())
    await expect
      .poll(async () => folded((await bands(page)).join('\n')))
      .toContain('chequing 1,234.56 CAD matches')
    await expect
      .poll(() =>
        page.locator(`${BAND} [data-check]`).evaluate((el) => getComputedStyle(el).cursor),
      )
      .toBe('pointer')
    await expect
      .poll(() =>
        page
          .locator(BAND)
          .first()
          .evaluate((el) => getComputedStyle(el).cursor),
      )
      .not.toBe('pointer')
  })

  test('clicking a check opens the form on it, account and day fixed', async () => {
    const { page, form } = await launchOnCheck()
    await expect.poll(() => form.locator('select[name=account]').isDisabled()).toBe(true)
    await expect.poll(() => chosenAccount(form)).toBe('chequing')
    await expect.poll(() => form.locator('input[name=day]').isDisabled()).toBe(true)
    await expect.poll(() => form.locator('input[name=day]').inputValue()).toBe('2026-10-31')
    await expect.poll(() => form.locator('input[name=amount]').inputValue()).toBe('1234.56 CAD')
    await expect.poll(() => focusedName(page)).toBe('amount')
    await expect
      .poll(() => form.getByRole('button', { name: copy.spends.check.remove }).isVisible())
      .toBe(true)
  })

  test('a click on a check in the list does not select the row under it', async () => {
    const { page } = await launch(aChequing())
    await quietCheck(page)
    await page.locator(`${LEDGER} li`, { hasText: 'Lunch' }).click()
    await expect
      .poll(async () => folded(await page.locator(SELECTED).innerText()))
      .toContain('Lunch')
    const form = await openCheck(page, 'chequing')
    await expect.poll(() => form.locator('input[name=day]').inputValue()).toBe('2026-10-20')
    await expect
      .poll(async () => folded(await page.locator(SELECTED).innerText()))
      .toContain('Lunch')
  })

  test('a click on the selected row’s check does not open the row', async () => {
    const { page } = await launch(aChequing())
    await quietCheck(page)
    await expect
      .poll(async () => folded(await page.locator(SELECTED).innerText()))
      .toContain('Opening')
    const form = await openCheck(page, 'chequing')
    await expect.poll(() => form.locator('input[name=day]').inputValue()).toBe('2026-10-20')
    await expect
      .poll(async () => folded(await page.locator(SELECTED).innerText()))
      .toContain('Opening')
    expect(await page.locator(PANE).count()).toBe(0)
  })

  test('the form’s buttons read Check, Remove, Cancel, evenly apart', async () => {
    const { form } = await launchOnCheck()
    const buttons = form.getByRole('button')
    await expect
      .poll(async () => (await buttons.allInnerTexts()).map((t) => t.trim()))
      .toEqual([copy.spends.check.save, copy.spends.check.remove, copy.spends.check.cancel])
    await expect
      .poll(async () => (await buttonsApart(form)).map((n) => Math.abs(n) <= 1))
      .toEqual([true, true])
  })

  test('changing the amount runs the check again and says how far off', async () => {
    const { page, form } = await launchOnCheck()
    const amount = form.locator('input[name=amount]')
    await amount.fill('1,200')
    await amount.press('Enter')
    await expect
      .poll(async () => folded((await bands(page))[0] ?? ''))
      .toContain('chequing 1,200.00 CAD ledger says 1,234.56 CAD 34.56 CAD off')
    await expect
      .poll(() => toastIn(page).innerText())
      .toContain(copy.spends.check.toastOff('chequing', '34.56 CAD', shownDay('2026-10-31')))
    await expect.poll(() => page.locator(FORM).count()).toBe(0)
  })

  test('changing a check selects its day’s row', async () => {
    const { page, form } = await launchOnCheck()
    await expect
      .poll(async () => folded(await page.locator(SELECTED).innerText()))
      .toContain('Opening')
    const amount = form.locator('input[name=amount]')
    await amount.fill('1,200')
    await amount.press('Enter')
    await expect
      .poll(async () => folded(await page.locator(SELECTED).innerText()))
      .toContain('Lunch')
  })

  test('changing a check with its code cleared keeps the check in EUR', async () => {
    const home = aChequing(({ chequing }) => [aBalanceCheck(chequing.id, { currency: 'EUR' })])
    const { page } = await launch(home)
    await expect
      .poll(async () => folded((await bands(page)).join('\n')))
      .toContain('chequing 1,234.56 EUR')
    const form = await openCheck(page, 'chequing')
    const amount = form.locator('input[name=amount]')
    await amount.fill('1,200')
    await amount.press('Enter')
    await expect.poll(() => page.locator(FORM).count()).toBe(0)
    await expect
      .poll(async () => folded((await bands(page)).join('\n')))
      .toContain('chequing 1,200.00 EUR')
    await expect
      .poll(() => page.locator(`${BAND} [data-check]`, { hasText: 'chequing' }).count())
      .toBe(1)
  })

  test('Ctrl+Z takes a changed amount back to what it was', async () => {
    const { page, press, form } = await launchOnCheck()
    const amount = form.locator('input[name=amount]')
    await amount.fill('1,200')
    await amount.press('Enter')
    await expect.poll(async () => folded((await bands(page))[0] ?? '')).toContain('34.56 CAD off')
    await page.locator(LEDGER).focus()
    press('ctrl+z')
    await expect
      .poll(async () => folded((await bands(page))[0] ?? ''))
      .toContain('chequing 1,234.56 CAD matches')
  })

  test('undo and redo of a check change leave the selected row alone', async () => {
    const { page, press, form } = await launchOnCheck()
    const amount = form.locator('input[name=amount]')
    await amount.fill('1,200')
    await amount.press('Enter')
    await expect.poll(async () => folded((await bands(page))[0] ?? '')).toContain('34.56 CAD off')
    await page.locator(`${LEDGER} li`, { hasText: 'Opening' }).click()
    await expect
      .poll(async () => folded(await page.locator(SELECTED).innerText()))
      .toContain('Opening')
    press('ctrl+z')
    await expect
      .poll(async () => folded((await bands(page))[0] ?? ''))
      .toContain('chequing 1,234.56 CAD matches')
    expect(folded(await page.locator(SELECTED).innerText())).toContain('Opening')
    press('ctrl+shift+z')
    await expect.poll(async () => folded((await bands(page))[0] ?? '')).toContain('34.56 CAD off')
    expect(folded(await page.locator(SELECTED).innerText())).toContain('Opening')
  })

  test('removing a check takes it off its day and leaves the net', async () => {
    const { page, form } = await launchOnCheck()
    await form.getByRole('button', { name: copy.spends.check.remove }).click()
    await expect.poll(() => page.locator(FORM).count()).toBe(0)
    await expect
      .poll(async () => folded((await bands(page))[0] ?? ''))
      .not.toContain('chequing 1,234.56')
    expect(folded((await bands(page))[0] ?? '')).toContain('−30.00')
  })

  test('removing a check asks nothing and shows no toast', async () => {
    const { page, form } = await launchOnCheck()
    await form.getByRole('button', { name: copy.spends.check.remove }).click()
    await expect
      .poll(async () => folded((await bands(page))[0] ?? ''))
      .not.toContain('chequing 1,234.56')
    expect(await toastIn(page).innerText()).toBe('')
  })

  test('removing a check leaves the selected row where it was', async () => {
    const { page, form } = await launchOnCheck()
    await expect
      .poll(async () => folded(await page.locator(SELECTED).innerText()))
      .toContain('Opening')
    await form.getByRole('button', { name: copy.spends.check.remove }).click()
    await expect
      .poll(async () => folded((await bands(page))[0] ?? ''))
      .not.toContain('chequing 1,234.56')
    await expect
      .poll(async () => folded(await page.locator(SELECTED).innerText()))
      .toContain('Opening')
  })

  test('removing a check puts the cursor back on the list', async () => {
    const { page, form } = await launchOnCheck()
    await form.getByRole('button', { name: copy.spends.check.remove }).click()
    await expect.poll(() => focusedName(page)).toBe('OL')
  })

  test('Ctrl+Z brings a removed check back', async () => {
    const { page, press, form } = await launchOnCheck()
    await form.getByRole('button', { name: copy.spends.check.remove }).click()
    await expect
      .poll(async () => folded((await bands(page))[0] ?? ''))
      .not.toContain('chequing 1,234.56')
    await page.locator(LEDGER).focus()
    press('ctrl+z')
    await expect
      .poll(async () => folded((await bands(page))[0] ?? ''))
      .toContain('chequing 1,234.56 CAD matches')
  })

  test('undo and redo of a removal show no toast', async () => {
    const { page, press, form } = await launchOnCheck()
    await form.getByRole('button', { name: copy.spends.check.remove }).click()
    await expect
      .poll(async () => folded((await bands(page))[0] ?? ''))
      .not.toContain('chequing 1,234.56')
    await page.locator(LEDGER).focus()
    press('ctrl+z')
    await expect
      .poll(async () => folded((await bands(page))[0] ?? ''))
      .toContain('chequing 1,234.56 CAD matches')
    expect(await toastIn(page).innerText()).toBe('')
    press('ctrl+shift+z')
    await expect
      .poll(async () => folded((await bands(page))[0] ?? ''))
      .not.toContain('chequing 1,234.56')
    expect(await toastIn(page).innerText()).toBe('')
  })

  test('removing the only check on an empty day takes its band with it', async () => {
    const { page } = await launch(aChequing())
    await quietCheck(page)
    const form = await openCheck(page, 'chequing')
    await form.getByRole('button', { name: copy.spends.check.remove }).click()
    await expect
      .poll(async () => (await bands(page)).map(folded))
      .toEqual([
        expect.stringContaining(shownDay('2026-10-31')),
        expect.stringContaining(shownDay('2026-10-01')),
      ])
  })

  test('Ctrl+B opens the selected row’s checks in turn, wrapping', async () => {
    const { page, press } = await launch(aChequingWithCard())
    await checksOnCard(page)
    const form = page.locator(FORM)
    const amount = () => form.locator('input[name=amount]').inputValue()
    press('ctrl+b')
    await expect.poll(() => form.isVisible()).toBe(true)
    await expect.poll(() => chosenAccount(form)).toBe('chequing')
    await expect.poll(amount).toBe('1234.56 CAD')
    press('ctrl+b')
    await expect.poll(() => chosenAccount(form)).toBe('visa')
    await expect.poll(amount).toBe('-30.00 CAD')
    press('ctrl+b')
    await expect.poll(() => chosenAccount(form)).toBe('chequing')
  })

  test('Escape closes a check opened with Ctrl+B and returns to the list', async () => {
    const { page, press } = await launch(aChequingWithCard())
    await checksOnCard(page)
    press('ctrl+b')
    const form = page.locator(FORM)
    await expect.poll(() => form.isVisible()).toBe(true)
    await expect.poll(() => focusedName(page)).toBe('amount')
    await page.keyboard.press('Escape')
    await expect.poll(() => page.locator(FORM).count()).toBe(0)
    await expect.poll(() => focusedName(page)).toBe('OL')
  })

  test('Ctrl+B on a second row opens its day’s check', async () => {
    const { page, press } = await launch(aChequingWithCard())
    await checkFrom(page, 'chequing', '2026-10-31', '1,234.56')
    await expect
      .poll(async () => folded((await bands(page)).join('\n')))
      .toContain('chequing 1,234.56 CAD matches')
    await page.locator(`${LEDGER} [role=option]`).nth(1).click()
    press('ctrl+b')
    const form = page.locator(FORM)
    await expect.poll(() => form.isVisible()).toBe(true)
    await expect.poll(() => chosenAccount(form)).toBe('chequing')
    await expect.poll(() => form.locator('input[name=amount]').inputValue()).toBe('1234.56 CAD')
  })

  test('Ctrl+B with no check on the selected row’s days says there is none', async () => {
    const { page, press } = await launch(aChequing())
    await page.locator(`${LEDGER} li`, { hasText: 'Lunch' }).click()
    await expect
      .poll(async () => folded(await page.locator(SELECTED).innerText()))
      .toContain('Lunch')
    press('ctrl+b')
    await expect.poll(() => toastIn(page).innerText()).toContain(copy.spends.check.none)
    expect(await page.locator(FORM).count()).toBe(0)
  })

  test('Escape leaves the form, and the header button opens it afresh', async () => {
    const { page } = await launchOnCheck()
    await page.keyboard.press('Escape')
    await expect.poll(() => page.locator(FORM).count()).toBe(0)
    await page.getByRole('button', { name: copy.actions.labels.checkBalance, exact: true }).click()
    const form = page.locator(FORM)
    await expect.poll(() => form.isVisible()).toBe(true)
    await expect.poll(() => form.locator('select[name=account]').isDisabled()).toBe(false)
    await expect.poll(() => form.locator('input[name=amount]').inputValue()).toBe('')
    expect(await form.getByRole('button', { name: copy.spends.check.remove }).count()).toBe(0)
  })

  test('changing a check on an account locked since says why under Account', async () => {
    const { page } = await launch(lockedWiseHome())
    await expect
      .poll(async () => folded((await bands(page)).join('\n')))
      .toContain('wise 0.00 CAD matches')
    const form = await openCheck(page, 'wise')
    await expect.poll(() => focusedName(page)).toBe('amount')
    await page.keyboard.press('Enter')
    await expect
      .poll(() => form.locator('#check-account-error').innerText())
      .toBe(copy.errors.codes.ACCOUNT_CURRENCY_LOCKED)
    await expect
      .poll(() => form.getByRole('button', { name: copy.spends.check.remove }).isVisible())
      .toBe(true)
  })

  test('removing a check on an account locked since still works', async () => {
    const { page } = await launch(lockedWiseHome())
    await expect
      .poll(async () => folded((await bands(page)).join('\n')))
      .toContain('wise 0.00 CAD matches')
    const form = await openCheck(page, 'wise')
    await form.getByRole('button', { name: copy.spends.check.remove }).click()
    await expect.poll(async () => folded((await bands(page))[0] ?? '')).not.toContain('wise')
  })
})

describe('making a start meet a balance check in the Ledger', () => {
  test('a failing check reads Check, Remove, Make the start meet this check, Cancel, evenly apart', async () => {
    const { form } = await launchOnFailing()
    const buttons = form.getByRole('button')
    await expect
      .poll(async () => (await buttons.allInnerTexts()).map((t) => t.trim()))
      .toEqual([
        copy.spends.check.save,
        copy.spends.check.remove,
        copy.spends.check.meet,
        copy.spends.check.cancel,
      ])
    await expect
      .poll(async () => (await buttonsApart(form)).map((n) => Math.abs(n) <= 1))
      .toEqual([true, true, true])
    const last = await buttons.last().boundingBox()
    const box = await form.boundingBox()
    if (last === null || box === null) throw new Error('a box is missing')
    expect(last.x + last.width).toBeLessThanOrEqual(box.x + box.width + 1)
  })

  test('making the start meet a failing check moves it and raises it', async () => {
    const { page, form } = await launchOnFailing()
    await form.getByRole('button', { name: copy.spends.check.meet }).click()
    await expect
      .poll(async () => folded((await bands(page)).join('\n')))
      .toContain('chequing 1,234.56 CAD matches')
    const opening = page.locator(`${LEDGER} li`, { hasText: 'Opening' })
    await expect.poll(async () => folded(await opening.innerText())).toContain('1,434.56')
    await expect
      .poll(async () => folded(await opening.innerText()))
      .toContain(shownDay('2026-08-13'))
  })

  test('a met start says what it is now and what it was, and closes the form', async () => {
    const { page, form } = await launchOnFailing()
    await form.getByRole('button', { name: copy.spends.check.meet }).click()
    await expect
      .poll(() => toastIn(page).innerText())
      .toContain(
        copy.spends.check.toastMet(
          'chequing',
          '1,434.56 CAD',
          shownDay('2026-08-13'),
          '1,234.56 CAD',
          shownDay('2026-10-31'),
        ),
      )
    expect(await page.locator(FORM).count()).toBe(0)
  })

  test('a met check puts the selected row on the check’s day', async () => {
    const { page, form } = await launchOnFailing()
    await form.getByRole('button', { name: copy.spends.check.meet }).click()
    await expect
      .poll(async () => {
        const text = folded(await page.locator(SELECTED).innerText())
        return text.includes('Lunch') && text.includes(shownDay('2026-10-31'))
      })
      .toBe(true)
  })

  test('after a met check the cursor is on the list', async () => {
    const { page, form } = await launchOnFailing()
    await form.getByRole('button', { name: copy.spends.check.meet }).click()
    await expect.poll(() => focusedName(page)).toBe('OL')
  })

  test('a met check sends the check as listed, never what is typed in It held', async () => {
    const { page, form } = await launchOnFailing()
    await form.locator('input[name=amount]').fill('1,300.00')
    await form.getByRole('button', { name: copy.spends.check.meet }).click()
    await expect
      .poll(async () => folded((await bands(page)).join('\n')))
      .toContain('chequing 1,234.56 CAD matches')
    await expect
      .poll(async () =>
        folded(await page.locator(`${LEDGER} li`, { hasText: 'Opening' }).innerText()),
      )
      .toContain('1,434.56')
  })

  test('a met check opened again has Check, Remove and Cancel', async () => {
    const { page, form } = await launchOnFailing()
    await form.getByRole('button', { name: copy.spends.check.meet }).click()
    await expect
      .poll(async () => folded((await bands(page)).join('\n')))
      .toContain('chequing 1,234.56 CAD matches')
    const reopened = await openCheck(page, 'chequing')
    await expect
      .poll(async () => (await reopened.getByRole('button').allInnerTexts()).map((t) => t.trim()))
      .toEqual([copy.spends.check.save, copy.spends.check.remove, copy.spends.check.cancel])
  })

  test('Ctrl+Z puts a met start back and the check fails again', async () => {
    const { page, press, form } = await launchOnFailing()
    await form.getByRole('button', { name: copy.spends.check.meet }).click()
    await expect
      .poll(async () => folded((await bands(page)).join('\n')))
      .toContain('chequing 1,234.56 CAD matches')
    await page.locator(LEDGER).focus()
    press('ctrl+z')
    await expect
      .poll(async () => folded((await bands(page)).join('\n')))
      .toContain('200.00 CAD off')
    await expect
      .poll(async () =>
        folded(await page.locator(`${LEDGER} li`, { hasText: 'Opening' }).innerText()),
      )
      .toContain('1,234.56')
    await expect
      .poll(async () => folded((await bands(page)).join('\n')))
      .not.toContain(shownDay('2026-08-13'))
  })

  test('a start that comes to zero is removed, and the toast says so', async () => {
    const { page, form } = await launchOnFailing(
      aChequing(({ chequing }) => [aBalanceCheck(chequing.id, { amount: '-30.00' })]),
    )
    await form.getByRole('button', { name: copy.spends.check.meet }).click()
    await expect
      .poll(async () => folded((await bands(page)).join('\n')))
      .toContain('chequing −30.00 CAD matches')
    await expect.poll(() => page.locator(`${LEDGER} li`, { hasText: 'Opening' }).count()).toBe(0)
    await expect
      .poll(() => toastIn(page).innerText())
      .toContain(
        copy.spends.check.toastStartRemoved('chequing', '1,264.56 CAD', shownDay('2026-10-01')),
      )
  })

  test('a start that cost something in another currency is refused under Account', async () => {
    const home = aHome()
    const euros = anAccount({ path: 'assets:euros', kind: 'bank', currency: 'EUR' })
    const food = anAccount({ path: 'expenses:food', kind: 'category' })
    const opening = anAccount({ path: 'equity:opening', kind: 'opening' })
    const conversion = anAccount({ path: 'equity:conversion', kind: 'conversion' })
    writeInto(home, [
      euros,
      food,
      opening,
      conversion,
      {
        type: 'transaction' as const,
        id: randomUUID(),
        date: '2026-10-01',
        description: 'Opening',
        postings: [
          { accountId: euros.id, amount: '500.00', currency: 'EUR' },
          { accountId: conversion.id, amount: '-500.00', currency: 'EUR' },
          { accountId: conversion.id, amount: '730.00', currency: 'CAD' },
          { accountId: opening.id, amount: '-730.00', currency: 'CAD' },
        ],
        ruleId: null,
        deletedAt: null,
        origin: MANUAL,
      },
      aSpendIn('EUR', euros.id, food.id, '50.00', { date: '2026-10-31', description: 'Lunch' }),
      aBalanceCheck(euros.id, { currency: 'EUR' }),
    ])
    const { page } = await launch(home)
    await expect.poll(async () => folded((await bands(page)).join('\n'))).toContain('euros')
    const form = await openCheck(page, 'euros')
    await form.getByRole('button', { name: copy.spends.check.meet }).click()
    await expect
      .poll(() => form.locator('#check-account-error').innerText())
      .toBe(copy.errors.codes.START_COSTED)
    expect(await form.count()).toBe(1)
    expect(folded((await bands(page)).join('\n'))).toContain('off')
  })
})

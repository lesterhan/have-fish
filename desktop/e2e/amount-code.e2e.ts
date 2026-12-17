// The currency a bare amount is written in, shown in Amount after what's typed.

import type { Page } from 'playwright-core'
import { describe, expect, test } from 'vitest'
import {
  AMOUNT,
  addAccount,
  aHome,
  boxOf,
  focusedName,
  launch,
  openComposer,
  pickPath,
  WRITE,
} from './app'
import { paintOf } from './rates'

const AMOUNT_PART = `${WRITE} [data-part=amount]`
const CODE = `${AMOUNT_PART} [data-code]`

/** Opens the line, picks From as `from` and puts the cursor in Amount. */
async function lineFrom(page: Page, from: string): Promise<void> {
  await openComposer(page)
  await pickPath(page, `${WRITE} input[name=from]`, from)
  await page.locator(AMOUNT).focus()
}

const colourOf = (page: Page, selector: string) =>
  page.locator(selector).evaluate((element) => getComputedStyle(element).color)

describe('the currency after Amount', () => {
  test('shows EUR after Amount when From is kept to EUR, typed or empty', async () => {
    const { page } = await launch(aHome('JPY'))
    await addAccount(page, 'eur', 'bank', 'EUR')
    await lineFrom(page, 'eur')

    await expect.poll(() => page.locator(CODE).innerText()).toBe('EUR')
    await page.keyboard.type('85')
    await expect.poll(() => page.inputValue(AMOUNT)).toBe('85')
    await expect.poll(() => page.locator(CODE).innerText()).toBe('EUR')
    const input = await boxOf(page, AMOUNT)
    const code = await boxOf(page, CODE)
    expect(code.x).toBeGreaterThanOrEqual(input.x + input.width)
  })

  test('shows the window’s home in Amount, not the CAD it starts from', async () => {
    const { page } = await launch(aHome('JPY'))
    await addAccount(page, 'cash', 'cash')
    await lineFrom(page, 'cash')

    await page.keyboard.type('85')
    await expect.poll(() => page.locator(CODE).innerText()).toBe('JPY')
  })

  test('follows From’s currency when From changes', async () => {
    const { page } = await launch(aHome('JPY'))
    await addAccount(page, 'cash', 'cash')
    await addAccount(page, 'eur', 'bank', 'EUR')
    await lineFrom(page, 'cash')

    await page.keyboard.type('85')
    await expect.poll(() => page.locator(CODE).innerText()).toBe('JPY')
    await pickPath(page, `${WRITE} input[name=from]`, 'eur')
    await expect.poll(() => page.locator(CODE).innerText()).toBe('EUR')
  })

  test('hides once a code is typed and comes back when it is taken out', async () => {
    const { page } = await launch(aHome('JPY'))
    await addAccount(page, 'eur', 'bank', 'EUR')
    await lineFrom(page, 'eur')

    await page.keyboard.type('85 usd')
    await expect.poll(() => page.inputValue(AMOUNT)).toBe('85 usd')
    await expect.poll(() => page.locator(CODE).isVisible()).toBe(false)
    for (let i = 0; i < 4; i++) await page.keyboard.press('Backspace')
    await expect.poll(() => page.inputValue(AMOUNT)).toBe('85')
    await expect.poll(() => page.locator(CODE).isVisible()).toBe(true)
    await expect.poll(() => page.locator(CODE).innerText()).toBe('EUR')
  })

  test('names the code in Amount’s aria-describedby', async () => {
    const { page } = await launch(aHome('JPY'))
    await addAccount(page, 'eur', 'bank', 'EUR')
    await lineFrom(page, 'eur')

    await page.keyboard.type('85')
    const describedby = await page.getAttribute(AMOUNT, 'aria-describedby')
    expect(describedby).not.toBeNull()
    await expect.poll(() => page.locator(`#${describedby}`).textContent()).toBe('EUR')
  })

  test('is the text colour in Amount and muted beside it', async () => {
    const { page } = await launch(aHome('JPY'))
    await addAccount(page, 'eur', 'bank', 'EUR')
    await lineFrom(page, 'eur')

    await page.keyboard.type('85')
    await expect.poll(() => page.locator(CODE).isVisible()).toBe(true)
    const text = await colourOf(page, AMOUNT_PART)
    await expect.poll(() => colourOf(page, CODE)).toBe(text)
    const muted = await paintOf(page, '--color-muted')
    await page.keyboard.press('Tab')
    await expect.poll(() => focusedName(page)).toBe('description')
    await expect.poll(() => colourOf(page, CODE)).toBe(muted)
  })

  test('shows no code when there is no home and no account kept to one', async () => {
    const { page } = await launch(aHome(null))
    await addAccount(page, 'cash', 'cash')
    await lineFrom(page, 'cash')

    await page.keyboard.type('85')
    await expect.poll(() => page.inputValue(AMOUNT)).toBe('85')
    await expect.poll(() => page.locator(CODE).isVisible()).toBe(false)
  })

  test('keeps a long amount from covering the code', async () => {
    const { page } = await launch(aHome('JPY'))
    await addAccount(page, 'eur', 'bank', 'EUR')
    await lineFrom(page, 'eur')

    await page.keyboard.type('1234567890123.45')
    await expect.poll(() => page.inputValue(AMOUNT)).toBe('1234567890123.45')
    await expect
      .poll(async () => {
        const input = await boxOf(page, AMOUNT)
        const code = await boxOf(page, CODE)
        const line = await boxOf(page, WRITE)
        return {
          rightOfInput: code.x >= input.x + input.width,
          inLine:
            code.x >= line.x &&
            code.x + code.width <= line.x + line.width &&
            code.y >= line.y &&
            code.y + code.height <= line.y + line.height,
        }
      })
      .toEqual({ rightOfInput: true, inLine: true })
  })

  test('keeps the code inside the line and shrinks Amount at the narrowest window', async () => {
    const { page } = await launch(aHome('JPY'))
    await page.setViewportSize({ width: 360, height: 700 })
    await addAccount(page, 'eur', 'bank', 'EUR')
    await lineFrom(page, 'eur')

    await page.keyboard.type('1'.repeat(40))
    await expect.poll(() => page.inputValue(AMOUNT)).toBe('1'.repeat(40))
    await expect
      .poll(async () => {
        const input = await boxOf(page, AMOUNT)
        const code = await boxOf(page, CODE)
        const line = await boxOf(page, WRITE)
        return {
          rightOfInput: code.x >= input.x + input.width,
          inLine:
            code.x >= line.x &&
            code.x + code.width <= line.x + line.width &&
            code.y >= line.y &&
            code.y + code.height <= line.y + line.height,
        }
      })
      .toEqual({ rightOfInput: true, inLine: true })
    await expect
      .poll(() => page.locator(AMOUNT).evaluate((el) => el.clientWidth < el.scrollWidth))
      .toBe(true)
  })

  test('hiding the code never splits Amount’s undo', async () => {
    const { page, press } = await launch(aHome('JPY'))
    await addAccount(page, 'eur', 'bank', 'EUR')
    await lineFrom(page, 'eur')

    await page.keyboard.type('85 usd')
    await expect.poll(() => page.inputValue(AMOUNT)).toBe('85 usd')
    press('ctrl+z')
    await expect.poll(() => page.inputValue(AMOUNT)).toBe('')
  })
})

// Reports' rates popover re-reads a fixed currency's other lines, at the rate the week now guesses.

import type { Locator, Page } from 'playwright-core'
import { describe, expect, test } from 'vitest'
import { copy } from '../copy'
import { daysAgo, shownDay, treeRow } from './app'
import {
  allRates,
  aYenWeekAndTheOneBefore,
  cardsIn,
  cardText,
  nearestButton,
  openFigure,
  savedUnder,
  textsOf,
  today,
  writeRate,
} from './rates'

/** Yen seven days back and today, 0.0091 typed for last week, the popover still open. */
async function yenFixedBack(page: Page): Promise<Locator> {
  const popover = await openFigure(page, 'change')
  await writeRate(popover, '0.0091', 'JPY', daysAgo(7))
  await expect.poll(() => savedUnder(popover, 'JPY').count()).toBe(1)
  return popover
}

describe('fixing a rate re-reads a currency’s other cards', () => {
  test('saving last week’s rate turns today’s card borrowed at it', async () => {
    const page = await aYenWeekAndTheOneBefore()
    const popover = await yenFixedBack(page)
    await allRates(popover)

    await expect
      .poll(() => cardsIn(popover))
      .toEqual([
        { key: `${daysAgo(7)}-JPY`, mark: 'mine', rate: '0.0091' },
        { key: `${today()}-JPY`, mark: 'borrowed', rate: '0.0091' },
      ])
    await expect
      .poll(() => textsOf(popover.locator(`[data-card="${today()}-JPY"]`)))
      .toEqual([cardText('JPY', today(), '0.0091')])
  })

  test('today’s borrowed card still counts as uncertain', async () => {
    const page = await aYenWeekAndTheOneBefore()
    const popover = await yenFixedBack(page)
    await allRates(popover)

    await expect
      .poll(() => cardsIn(popover))
      .toEqual([
        { key: `${daysAgo(7)}-JPY`, mark: 'mine', rate: '0.0091' },
        { key: `${today()}-JPY`, mark: 'borrowed', rate: '0.0091' },
      ])
    await expect
      .poll(() => textsOf(popover.locator('[data-section=uncertain] h3 ~ span')))
      .toEqual(['1'])
  })

  test('today’s page says it uses last week’s rate, its chip named for the rate', async () => {
    const page = await aYenWeekAndTheOneBefore()
    const popover = await yenFixedBack(page)
    await allRates(popover)
    await popover.locator(`[data-card="${today()}-JPY"] button`).click()

    await expect
      .poll(() =>
        popover.getByRole('button', { name: copy.reports.guesses.page.fix('0.0091') }).count(),
      )
      .toBe(1)
    await expect
      .poll(() => popover.locator('li:not([hidden]) p').first().innerText())
      .toContain(copy.reports.guesses.page.using(shownDay(daysAgo(7))))
  })

  test('Keep this rate writes last week’s rate for today and clears the guess', async () => {
    const page = await aYenWeekAndTheOneBefore()
    const popover = await yenFixedBack(page)
    await allRates(popover)
    await popover.locator(`[data-card="${today()}-JPY"] button`).click()

    await nearestButton(popover).click()

    await expect
      .poll(() => treeRow(page, 'Unsorted').locator('[data-cell=change] [data-guessed]').count())
      .toBe(0)
    await allRates(popover)
    await expect
      .poll(() => cardsIn(popover))
      .toContainEqual({ key: `${today()}-JPY`, mark: 'mine', rate: '0.0091' })
  })

  test('Ctrl+Z puts both cards back to missing', async () => {
    const page = await aYenWeekAndTheOneBefore()
    const popover = await yenFixedBack(page)
    await allRates(popover)

    await expect
      .poll(() => cardsIn(popover))
      .toEqual([
        { key: `${daysAgo(7)}-JPY`, mark: 'mine', rate: '0.0091' },
        { key: `${today()}-JPY`, mark: 'borrowed', rate: '0.0091' },
      ])

    await page.keyboard.press('Control+z')

    await expect
      .poll(() => cardsIn(popover))
      .toEqual([
        { key: `${daysAgo(7)}-JPY`, mark: 'missing', rate: null },
        { key: `${today()}-JPY`, mark: 'missing', rate: null },
      ])
  })
})

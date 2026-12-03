// What each currency I hold cost me: the Currencies tab's acceptance, in the built app.

import { describe, expect, test } from 'vitest'
import { addAccountStarting, aHome, chooseCurrencies, launch, listedCurrencies } from './app'

describe('the Currencies tab', () => {
  test('a fresh ledger: the panel’s first line is the home currency', async () => {
    const { page, press } = await launch(aHome())

    press('ctrl+2')
    await chooseCurrencies(page)

    await expect
      .poll(() => listedCurrencies(page).first().innerText())
      .toBe('CAD is your home currency')
  })

  test('a fresh ledger: its second and last line says I hold no other currency', async () => {
    const { page, press } = await launch(aHome())

    press('ctrl+2')
    await chooseCurrencies(page)

    await expect
      .poll(() => listedCurrencies(page).allInnerTexts())
      .toEqual(['CAD is your home currency', 'You hold no other currency.'])
  })

  test('a costed euro start: its line says what it holds, and the rate', async () => {
    const { page, press } = await launch(aHome())

    press('ctrl+2')
    await addAccountStarting(page, 'cash:eur', 'cash', 'EUR', '130', '162.50')
    await chooseCurrencies(page)

    await expect
      .poll(() => listedCurrencies(page).allInnerTexts())
      .toEqual(['CAD is your home currency', 'EUR · 130.00 across 1 account · 1 CAD = 0.8 EUR'])
  })

  test('a euro start with no cost: its line ends cost unknown', async () => {
    const { page, press } = await launch(aHome())

    press('ctrl+2')
    await addAccountStarting(page, 'cash:eur', 'cash', 'EUR', '130')
    await chooseCurrencies(page)

    await expect
      .poll(async () => (await listedCurrencies(page).allInnerTexts())[1])
      .toMatch(/cost unknown$/)
  })

  test('a second euro start at another cost: the line shows the new amount and rate', async () => {
    const { page, press } = await launch(aHome())

    press('ctrl+2')
    await addAccountStarting(page, 'cash:eur', 'cash', 'EUR', '130', '162.50')
    await chooseCurrencies(page)
    await expect
      .poll(() => listedCurrencies(page).allInnerTexts())
      .toEqual(['CAD is your home currency', 'EUR · 130.00 across 1 account · 1 CAD = 0.8 EUR'])

    press('ctrl+shift+n')
    await addAccountStarting(page, 'wise:eur', 'bank', 'EUR', '70', '100.00')
    await chooseCurrencies(page)

    await expect
      .poll(() => listedCurrencies(page).allInnerTexts())
      .toEqual(['CAD is your home currency', 'EUR · 200.00 across 2 accounts · 1 CAD = 0.7619 EUR'])
  })
})

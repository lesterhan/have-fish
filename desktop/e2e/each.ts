// The three-currency file each.csv and what readies, maps and writes it on the Import place.

import type { Page } from 'playwright-core'
import { expect } from 'vitest'
import { copy } from '../copy'
import { addAccount } from './app'
import { confirm, dropFile, mapTo, onImport, pickColumn, region } from './statement'

export const EACH = [
  'Date,Amount,Currency,Description,Direction,Got,Got in,Charge',
  '2026-07-13,100.00,CAD,Gift,IN,,,',
  '2026-07-14,250.00,CZK,Bakery,OUT,,,',
  '2026-07-15,20.00,CAD,Museum,OUT,15.00,EUR,0.50',
  '2026-07-16,1000.00,CZK,Salary,IN,,,',
  '2026-07-17,12.00,EUR,Tram,OUT,,,',
  '2026-07-18,50.00,EUR,Prize,IN,,,',
].join('\n')

export const EACH_USD = [EACH, '2026-07-19,30.00,USD,Souvenirs,OUT,,,'].join('\n')

export async function threeAccounts(page: Page): Promise<void> {
  await addAccount(page, 'wise:cad', 'bank', 'CAD')
  await addAccount(page, 'wise:eur', 'bank', 'EUR')
  await onImport(page)
}

/** jar:cad and jar:eur, then Import: CAD and EUR wait beside wise:czk. */
export async function jarAccounts(page: Page): Promise<void> {
  await addAccount(page, 'jar:cad', 'bank', 'CAD')
  await addAccount(page, 'jar:eur', 'bank', 'EUR')
  await onImport(page)
}

export async function eachReady(page: Page, into = 'wise:czk', text = EACH): Promise<void> {
  await dropFile(page, 'each.csv', text)
  await mapTo(page, into, { currency: 'Currency' })
  await pickColumn(page, copy.imports.columns.direction, 'Direction')
  await pickColumn(page, copy.imports.direction.out, 'OUT')
  await pickColumn(page, copy.imports.columns.paid, 'Got')
  await pickColumn(page, copy.imports.columns.paidIn, 'Got in')
  await pickColumn(page, copy.imports.columns.fee, 'Charge')
  await pickColumn(page, copy.imports.fee.label, copy.imports.fee.top)
}

export function rowSelect(page: Page, code: string) {
  return page.getByRole('combobox', { name: copy.imports.to.row(code), exact: true })
}

export async function importEach(
  page: Page,
  names: readonly string[],
  counts: Parameters<typeof copy.imports.written>[2],
): Promise<void> {
  const words = copy.imports.written('each.csv', copy.imports.accounts(names), counts)
  await confirm(page, names).click()
  await expect
    .poll(() => region(page).getByRole('button', { name: words, exact: true }).count())
    .toBe(1)
}

export async function eachWritten(page: Page): Promise<void> {
  await pickColumn(page, copy.imports.to.row('CAD'), 'wise:cad')
  await pickColumn(page, copy.imports.to.row('EUR'), 'wise:eur')
  await importEach(page, ['wise:czk', 'wise:cad', 'wise:eur'], {
    written: 6,
    skipped: 0,
    other: 0,
    neither: 0,
    fees: 1,
  })
}

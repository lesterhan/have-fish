import type { CsvTable } from '@have-fish/core/csv'
import { describe, expect, test } from 'vitest'
import { type Draft, type Opened, openFile } from './importing'
import { previewOf } from './preview'

const MIXED =
  'Date,Amount,Description,Currency\n2026-07-14,-10.00,Coffee,CZK\n2026-07-15,-20.00,Tea,EUR'

const DRAFT: Draft = {
  date: 'Date',
  amount: 'Amount',
  description: 'Description',
}

const bytesOf = (text: string): Uint8Array<ArrayBuffer> => new TextEncoder().encode(text)
const openedOf = (text: string): Opened => openFile('mixed.csv', bytesOf(text))
const tableOf = (text: string): CsvTable => {
  const opened = openedOf(text)
  if (!('table' in opened)) throw new Error('expected a table')
  return opened.table
}

describe('previewOf', () => {
  test('is null for a refused file, with no held currency, and with a column left unmapped', () => {
    const refused = openFile(
      'statement.pdf',
      bytesOf('Date,Amount,Description\n2026-07-14,-12.50,Coffee'),
    )
    expect(previewOf(refused, DRAFT, false, 'CZK')).toBeNull()
    expect(previewOf(openedOf(MIXED), DRAFT, false, null)).toBeNull()
    expect(
      previewOf(openedOf(MIXED), { ...DRAFT, description: undefined }, false, 'CZK'),
    ).toBeNull()
  })
})

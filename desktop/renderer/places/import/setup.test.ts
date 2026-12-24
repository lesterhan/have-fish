// What the setup screen still waits on, and which picker changes a reason under the rows.

import { describe, expect, test } from 'vitest'
import { copy } from '../../../copy'
import { COLUMNS } from './fields'
import { type Draft, openFile } from './importing'
import { account, DRAFT } from './importing.fixtures'
import { previewOf, type Wait } from './preview'
import { missingOf, pickerOf } from './setup'

const CZK = account('wise:czk', 'CZK')
const bytesOf = (text: string): Uint8Array<ArrayBuffer> => new TextEncoder().encode(text)
const JULY = 'Date,Amount,Description\n2026-07-14,-12.50,Coffee\n2026-07-15,1500,Salary'

const column = (role: string) => {
  const found = COLUMNS.find((one) => one.role === role)
  if (found === undefined) throw new Error(`no ${role} column`)
  return found
}

const reason = (
  given: NonNullable<Wait['answer']>['given'],
  group: Wait['group'] = 'currencies',
): Wait => ({ words: 'wait', answer: { label: 'yes', given }, group })

const cases: { draft: Draft; account: typeof CZK | null }[] = [
  { draft: {}, account: null },
  { draft: { ...DRAFT, fee: 'Charge' }, account: CZK },
  { draft: { ...DRAFT, direction: 'Type' }, account: CZK },
  { draft: { ...DRAFT, direction: 'Type', outWord: 'OUT' }, account: CZK },
  {
    draft: {
      ...DRAFT,
      status: 'State',
      sorts: [
        { word: 'PENDING', went: null },
        { word: 'DONE', went: true },
      ],
    },
    account: CZK,
  },
  { draft: { ...DRAFT, status: 'State' }, account: CZK },
  { draft: DRAFT, account: CZK },
]

describe('missingOf', () => {
  test('names Into, Date, Amount and Description when nothing is picked', () => {
    expect(missingOf({}, null)).toEqual([
      { id: 'import-account', label: copy.imports.account.label },
      { id: 'import-date', label: copy.imports.columns.date },
      { id: 'import-amount', label: copy.imports.columns.amount },
      { id: 'import-description', label: copy.imports.columns.description },
    ])
  })

  test('names The fee is when Fee is set and its answer is not', () => {
    expect(missingOf({ ...DRAFT, fee: 'Charge' }, CZK)).toEqual([
      { id: 'import-fee-on', label: copy.imports.fee.label },
    ])
  })

  test('names Money out is when In or out is set and has no out word', () => {
    expect(missingOf({ ...DRAFT, direction: 'Type' }, CZK)).toEqual([
      { id: 'import-out', label: copy.imports.direction.out },
    ])
  })

  test('names Money in is when In or out has an out word and no in word', () => {
    expect(missingOf({ ...DRAFT, direction: 'Type', outWord: 'OUT' }, CZK)).toEqual([
      { id: 'import-in', label: copy.imports.direction.in },
    ])
  })

  test('names each status word still at Choose, in quotes', () => {
    expect(
      missingOf(
        {
          ...DRAFT,
          status: 'State',
          sorts: [
            { word: 'PENDING', went: null },
            { word: 'DONE', went: true },
          ],
        },
        CZK,
      ),
    ).toEqual([{ id: 'import-status-0', label: copy.imports.setup.word('PENDING') }])
  })

  test('names Status when its column holds too many words to sort', () => {
    expect(missingOf({ ...DRAFT, status: 'State' }, CZK)).toEqual([
      { id: 'import-status', label: copy.imports.columns.status },
    ])
  })

  test('is empty exactly when previewOf can read the file', () => {
    const opened = openFile('july.csv', bytesOf(JULY))
    if (!('table' in opened)) throw new Error('expected a table')
    for (const { draft, account: listed } of cases) {
      const preview = previewOf(opened, draft, false, listed?.currency ?? null)
      expect(missingOf(draft, listed).length === 0, JSON.stringify(draft)).toBe(preview !== null)
    }
  })
})

describe('pickerOf', () => {
  test('names Currency for the Keep None question', () => {
    const picker = column('currency')
    expect(pickerOf(reason({ kind: 'keepNone' }), [])).toEqual({
      id: picker.id,
      label: picker.label,
    })
  })

  test('names Fee in for the fee codes question', () => {
    const picker = column('feeIn')
    expect(pickerOf(reason({ kind: 'mixedFees', column: 'Charge in' }), [])).toEqual({
      id: picker.id,
      label: picker.label,
    })
  })

  test('names In or out for the all-one-side question', () => {
    const picker = column('direction')
    expect(
      pickerOf(reason({ kind: 'side', amount: 'Amount', out: false }, 'direction'), []),
    ).toEqual({ id: picker.id, label: picker.label })
  })

  test('names Money out is for a word with no meaning', () => {
    expect(reason({ kind: 'noMoney', word: 'NEUTRAL' }, 'direction')).toBeDefined()
    expect(pickerOf(reason({ kind: 'noMoney', word: 'NEUTRAL' }, 'direction'), [])).toEqual({
      id: 'import-out',
      label: copy.imports.direction.out,
    })
  })

  test('names CAD into for the accounts line', () => {
    const wait: Wait = {
      words: copy.imports.waits.accounts(['CAD', 'EUR']),
      answer: null,
      group: null,
    }
    expect(pickerOf(wait, ['CAD', 'EUR'])).toEqual({
      id: 'import-to-cad',
      label: copy.imports.to.row('CAD'),
    })
  })
})

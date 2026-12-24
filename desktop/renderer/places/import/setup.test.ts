// What the setup screen still waits on, and which picker changes a reason under the rows.

import { describe, expect, test } from 'vitest'
import { copy } from '../../../copy'
import { COLUMNS } from './fields'
import { type Draft, openFile } from './importing'
import { account, DRAFT } from './importing.fixtures'
import { previewOf, type Wait } from './preview'
import { missingOf, type PickerName, pickerOf } from './setup'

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

type MissingCase = {
  name: 'nothing' | 'fee' | 'out' | 'in' | 'statusWord' | 'statusTooMany' | 'four'
  draft: Draft
  account: typeof CZK | null
  missing: PickerName[]
}

const CASES: readonly MissingCase[] = [
  {
    name: 'nothing',
    draft: {},
    account: null,
    missing: [
      { id: 'import-account', label: copy.imports.account.label },
      { id: 'import-date', label: copy.imports.columns.date },
      { id: 'import-amount', label: copy.imports.columns.amount },
      { id: 'import-description', label: copy.imports.columns.description },
    ],
  },
  {
    name: 'fee',
    draft: { ...DRAFT, fee: 'Charge' },
    account: CZK,
    missing: [{ id: 'import-fee-on', label: copy.imports.fee.label }],
  },
  {
    name: 'out',
    draft: { ...DRAFT, direction: 'Type' },
    account: CZK,
    missing: [{ id: 'import-out', label: copy.imports.direction.out }],
  },
  {
    name: 'in',
    draft: { ...DRAFT, direction: 'Type', outWord: 'OUT' },
    account: CZK,
    missing: [{ id: 'import-in', label: copy.imports.direction.in }],
  },
  {
    name: 'statusWord',
    draft: {
      ...DRAFT,
      status: 'State',
      sorts: [
        { word: 'PENDING', went: null },
        { word: 'DONE', went: true },
      ],
    },
    account: CZK,
    missing: [{ id: 'import-status-0', label: copy.imports.setup.word('PENDING') }],
  },
  {
    name: 'statusTooMany',
    draft: { ...DRAFT, status: 'State' },
    account: CZK,
    missing: [{ id: 'import-status', label: copy.imports.columns.status }],
  },
  { name: 'four', draft: DRAFT, account: CZK, missing: [] },
]

const missingCase = (name: MissingCase['name']): MissingCase => {
  const found = CASES.find((one) => one.name === name)
  if (found === undefined) throw new Error(`no case ${name}`)
  return found
}

describe('missingOf', () => {
  test('names Into, Date, Amount and Description when nothing is picked', () => {
    const { draft, account: listed, missing } = missingCase('nothing')
    expect(missingOf(draft, listed)).toEqual(missing)
  })

  test('names The fee is when Fee is set and its answer is not', () => {
    const { draft, account: listed, missing } = missingCase('fee')
    expect(missingOf(draft, listed)).toEqual(missing)
  })

  test('names Money out is when In or out is set and has no out word', () => {
    const { draft, account: listed, missing } = missingCase('out')
    expect(missingOf(draft, listed)).toEqual(missing)
  })

  test('names Money in is when In or out has an out word and no in word', () => {
    const { draft, account: listed, missing } = missingCase('in')
    expect(missingOf(draft, listed)).toEqual(missing)
  })

  test('names each status word still at Choose, in quotes', () => {
    const { draft, account: listed, missing } = missingCase('statusWord')
    expect(missingOf(draft, listed)).toEqual(missing)
  })

  test('names Status when its column holds too many words to sort', () => {
    const { draft, account: listed, missing } = missingCase('statusTooMany')
    expect(missingOf(draft, listed)).toEqual(missing)
  })

  test('is empty exactly when previewOf can read the file', () => {
    const opened = openFile('july.csv', bytesOf(JULY))
    if (!('table' in opened)) throw new Error('expected a table')
    for (const { draft, account: listed } of CASES) {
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

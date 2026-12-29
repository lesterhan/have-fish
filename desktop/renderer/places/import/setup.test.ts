// What the setup screen waits on, which step holds each picker, and which picker changes a reason
// under the rows.

import { describe, expect, test } from 'vitest'
import { copy } from '../../../copy'
import { COLUMNS, SETUP_STEPS } from './fields'
import { type Draft, openFile } from './importing'
import { account, DRAFT } from './importing.fixtures'
import { type Mixed, previewOf, type Wait } from './preview'
import {
  holderOf,
  missingOf,
  missingTo,
  offerOf,
  type PickerName,
  pickerOf,
  pressOffer,
  stepOf,
  stepsFor,
  unansweredOf,
} from './setup'

const CZK = account('wise:czk', 'CZK')
const bytesOf = (text: string): Uint8Array<ArrayBuffer> => new TextEncoder().encode(text)
const JULY = 'Date,Amount,Description\n2026-07-14,-12.50,Coffee\n2026-07-15,1500,Salary'

const column = (role: string) => {
  const found = COLUMNS.find((one) => one.role === role)
  if (found === undefined) throw new Error(`no ${role} column`)
  return found
}

const reason = (given: NonNullable<Wait['answer']>['given']): Wait => ({
  words: 'wait',
  answer: { label: 'yes', given },
})

type MissingCase = {
  draft: Draft
  account: typeof CZK | null
  missing: PickerName[]
}

const CASES = {
  nothing: {
    draft: {},
    account: null,
    missing: [
      { id: 'import-account', label: copy.imports.account.label },
      { id: 'import-date', label: copy.imports.columns.date },
      { id: 'import-amount', label: copy.imports.columns.amount },
      { id: 'import-description', label: copy.imports.columns.description },
    ],
  },
  fee: {
    draft: { ...DRAFT, fee: 'Charge' },
    account: CZK,
    missing: [{ id: 'import-fee-on', label: copy.imports.fee.label }],
  },
  out: {
    draft: { ...DRAFT, direction: 'Type' },
    account: CZK,
    missing: [{ id: 'import-out', label: copy.imports.direction.out }],
  },
  in: {
    draft: { ...DRAFT, direction: 'Type', outWord: 'OUT' },
    account: CZK,
    missing: [{ id: 'import-in', label: copy.imports.direction.in }],
  },
  statusWord: {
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
  statusTooMany: {
    draft: { ...DRAFT, status: 'State' },
    account: CZK,
    missing: [{ id: 'import-status', label: copy.imports.columns.status }],
  },
  four: { draft: DRAFT, account: CZK, missing: [] },
} satisfies Record<string, MissingCase>

describe('missingOf', () => {
  test('names Into, Date, Amount and Description when nothing is picked', () => {
    const { draft, account: listed, missing } = CASES.nothing
    expect(missingOf(draft, listed)).toEqual(missing)
  })

  test('names The fee is when Fee is set and its answer is not', () => {
    const { draft, account: listed, missing } = CASES.fee
    expect(missingOf(draft, listed)).toEqual(missing)
  })

  test('names Money out is when In or out is set and has no out word', () => {
    const { draft, account: listed, missing } = CASES.out
    expect(missingOf(draft, listed)).toEqual(missing)
  })

  test('names Money in is when In or out has an out word and no in word', () => {
    const { draft, account: listed, missing } = CASES.in
    expect(missingOf(draft, listed)).toEqual(missing)
  })

  test('names each status word still at Choose, in quotes', () => {
    const { draft, account: listed, missing } = CASES.statusWord
    expect(missingOf(draft, listed)).toEqual(missing)
  })

  test('names Status when its column holds too many words to sort', () => {
    const { draft, account: listed, missing } = CASES.statusTooMany
    expect(missingOf(draft, listed)).toEqual(missing)
  })

  test('is empty exactly when previewOf can read the file', () => {
    const opened = openFile('july.csv', bytesOf(JULY))
    if (!('table' in opened)) throw new Error('expected a table')
    for (const { draft, account: listed } of Object.values(CASES)) {
      const preview = previewOf(opened, draft, false, listed?.currency ?? null)
      expect(missingOf(draft, listed).length === 0, JSON.stringify(draft)).toBe(preview !== null)
    }
  })
})

describe('pickerOf', () => {
  test('names Currency for the Keep None question', () => {
    const picker = column('currency')
    expect(pickerOf(reason({ kind: 'keepNone', held: 'CZK' }), [])).toEqual({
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
    expect(pickerOf(reason({ kind: 'side', amount: 'Amount', out: false }), [])).toEqual({
      id: picker.id,
      label: picker.label,
    })
  })

  test('names the switch for the card question', () => {
    expect(pickerOf(reason({ kind: 'mostlyIn', amount: 'Amount', liability: true }), [])).toEqual({
      id: 'import-liability',
      label: copy.imports.liability.label,
    })
  })

  test('names Money out is for a word with no meaning', () => {
    expect(pickerOf(reason({ kind: 'noMoney', word: 'NEUTRAL' }), [])).toEqual({
      id: 'import-out',
      label: copy.imports.direction.out,
    })
  })

  test('names CAD into for the accounts line', () => {
    const wait: Wait = {
      words: copy.imports.waits.accounts(['CAD', 'EUR']),
      answer: null,
    }
    expect(pickerOf(wait, ['CAD', 'EUR'])).toEqual({
      id: 'import-to-cad',
      label: copy.imports.to.row('CAD'),
    })
  })

  test('answers no picker for a stop line', () => {
    const stop: Wait = {
      words: copy.imports.stops([[9], [7], [4]]),
      answer: null,
      inFile: true,
    }
    expect(pickerOf(stop, ['CAD'])).toBeNull()
    const accounts: Wait = {
      words: copy.imports.waits.accounts(['CAD']),
      answer: null,
    }
    expect(pickerOf(accounts, ['CAD'])).toEqual({
      id: 'import-to-cad',
      label: copy.imports.to.row('CAD'),
    })
  })
})

describe('the steps', () => {
  test('puts each control on its step', () => {
    expect(stepOf('import-account')).toBe('basics')
    expect(stepOf('import-description')).toBe('basics')
    expect(stepOf('import-liability')).toBe('direction')
    expect(stepOf('import-direction')).toBe('direction')
    expect(stepOf('import-out')).toBe('direction')
    expect(stepOf('import-in')).toBe('direction')
    expect(stepOf('import-move')).toBe('direction')
    expect(stepOf('import-currency')).toBe('currencies')
    expect(stepOf('import-paid-in')).toBe('currencies')
    expect(stepOf('import-fee-on')).toBe('currencies')
    expect(stepOf('import-status')).toBe('status')
    expect(stepOf('import-status-2')).toBe('status')
    expect(stepOf('import-to-eur')).toBe('accounts')
    expect(() => stepOf('import-nope')).toThrow()
  })

  test('lists the steps, with accounts only for another currency', () => {
    expect(stepsFor([])).toEqual(['basics', 'direction', 'currencies', 'status'])
    expect(stepsFor(['EUR'])).toEqual(SETUP_STEPS)
  })

  test('names the picks missing on this step or an earlier one', () => {
    const pick = (id: string, label: string) => ({ id, label })
    expect(missingTo('basics', {}, null)).toEqual([
      pick('import-account', copy.imports.account.label),
      pick('import-date', copy.imports.columns.date),
      pick('import-amount', copy.imports.columns.amount),
      pick('import-description', copy.imports.columns.description),
    ])
    const draft: Draft = {
      date: 'Date',
      amount: 'Amount',
      description: 'Description',
      direction: 'D',
    }
    expect(missingTo('basics', draft, CZK)).toEqual([])
    expect(missingTo('direction', draft, CZK)).toEqual([
      pick('import-out', copy.imports.direction.out),
    ])
  })

  test('names an earlier step’s missing pick on a later step', () => {
    const draft: Draft = { amount: 'A', description: 'D', fee: 'F' }
    expect(missingTo('status', draft, CZK)).toEqual([
      { id: 'import-date', label: copy.imports.columns.date },
      { id: 'import-currency', label: copy.imports.columns.currency },
      { id: 'import-paid', label: copy.imports.columns.paid },
      { id: 'import-fee-in', label: copy.imports.columns.feeIn },
      { id: 'import-fee-on', label: copy.imports.fee.label },
      { id: 'import-status', label: copy.imports.columns.status },
    ])
    expect(missingTo('direction', DRAFT, CZK)).toEqual([])
  })

  test('names the asking pickers unanswered and skips those hidden or answered None', () => {
    const pick = (role: string): PickerName => {
      const { id, label } = column(role)
      return { id, label }
    }
    expect(unansweredOf({})).toEqual([pick('currency'), pick('paid'), pick('fee'), pick('status')])
    expect(unansweredOf({ paid: 'Got' })).toEqual([
      pick('currency'),
      pick('paidIn'),
      pick('fee'),
      pick('status'),
    ])
    expect(unansweredOf({ fee: 'F' })).toEqual([
      pick('currency'),
      pick('paid'),
      pick('feeIn'),
      pick('status'),
    ])
    expect(unansweredOf({ answeredNone: ['currency', 'paid', 'fee', 'status'] })).toEqual([])
    expect(unansweredOf({ currency: null })[0]).toEqual(pick('currency'))
  })

  test('names no kept picker while its column is hidden or None is answered', () => {
    const kept: Draft = {
      paidIn: 'Got in',
      feeIn: 'Got in',
      answeredNone: ['currency', 'paid', 'fee', 'status'],
    }
    expect(unansweredOf(kept)).toEqual([])
    expect(
      unansweredOf({ ...kept, paid: 'Got', answeredNone: ['currency', 'fee', 'status'] }),
    ).toEqual([])
  })

  test('offers the press step 3 shows, or says why, from the draft, the stop and Into', () => {
    const mixed: Mixed = { column: 'Currency', codes: ['CAD', 'EUR'], fees: false }
    const feeMixed: Mixed = { column: 'Charge in', codes: ['CZK', 'EUR'], fees: true }
    expect(offerOf({}, null, 'CZK')).toEqual({ kind: 'held', held: 'CZK' })
    expect(offerOf({}, mixed, 'CZK')).toEqual({ kind: 'mixed', mixed, held: 'CZK' })
    expect(offerOf({ currency: 'Currency' }, null, 'CZK')).toEqual({ kind: 'rest' })
    expect(offerOf({ paid: 'Got' }, mixed, 'CZK')).toEqual({ kind: 'mixed', mixed, held: 'CZK' })
    expect(offerOf({ fee: 'Charge', feeIn: 'Charge in' }, feeMixed, 'CZK')).toBeNull()
    expect(offerOf({ fee: 'Charge' }, null, 'CZK')).toBeNull()
    expect(offerOf({ currency: 'Currency', paid: 'Got' }, null, 'CZK')).toBeNull()
    expect(offerOf({}, null, null)).toBeNull()
    expect(offerOf({ currency: null, answeredNone: ['currency'] }, mixed, 'CZK')).toEqual({
      kind: 'mixed',
      mixed,
      held: 'CZK',
    })
    const kept: Mixed = { column: 'Got in', codes: ['EUR'], fees: false }
    expect(offerOf({ paidIn: 'Got in' }, kept, 'CZK')).toEqual({
      kind: 'mixed',
      mixed: kept,
      held: 'CZK',
    })
    expect(
      offerOf(
        { currency: null, answeredNone: ['currency', 'paid', 'fee'], keepNone: 'CZK' },
        null,
        'CZK',
      ),
    ).toBeNull()
    expect(offerOf({ keepNone: 'CZK' }, null, 'EUR')).toEqual({ kind: 'held', held: 'EUR' })
    expect(offerOf({ currency: 'Currency', keepNone: 'CZK' }, null, 'CZK')).toEqual({
      kind: 'rest',
    })
  })

  test('answers None for the pickers a press covers and leaves the rest to the picker', () => {
    const status = column('status')
    expect(unansweredOf(pressOffer({}, 'held'))).toEqual([{ id: status.id, label: status.label }])
    const rest = pressOffer({ currency: 'Currency' }, 'rest')
    expect(rest.currency).toBe('Currency')
    expect(unansweredOf(rest)).toEqual([{ id: status.id, label: status.label }])
  })

  test('orders the picks by step, direction before The fee is', () => {
    const draft: Draft = {
      date: 'Date',
      amount: 'Amount',
      description: 'Description',
      direction: 'D',
      fee: 'F',
    }
    expect(missingOf(draft, CZK)).toEqual([
      { id: 'import-out', label: copy.imports.direction.out },
      { id: 'import-fee-on', label: copy.imports.fee.label },
    ])
  })

  test('names the picker that already holds a column', () => {
    expect(holderOf({ fee: 'Charge' }, 'amount', 'Charge')).toBe('Fee')
    expect(holderOf({ fee: 'Charge' }, 'fee', 'Charge')).toBeNull()
    expect(holderOf({ currency: null }, 'date', 'Currency')).toBeNull()
    expect(holderOf({ status: 'State' }, 'date', 'State')).toBe('Status')
  })
})

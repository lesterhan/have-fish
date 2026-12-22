import { describe, expect, it } from 'vitest'
import { type BankFormatDoc, DOCUMENT_TYPES, readDocument } from './documents'
import { failure } from './outcome'

const A = '328e988b-cc8e-4a4d-98be-c0fddad78b20'
const C = 'e795ff15-ce02-4abb-9642-928b57bca6f3'
const UUID = '8a7283de-26e1-485d-8aef-414f2e2bfdf1'

const MADE = { createdAt: Date.UTC(2026, 9, 28, 9), deviceId: 'a1b2c3d4e5f60718' }
const MANUAL = { source: 'manual', ...MADE } as const
const SYSTEM = { source: 'system', ...MADE } as const
const IMPORTED = {
  source: 'import',
  ...MADE,
  file: 'td-oct.csv',
  line: 15,
  text: 'Alp**Mannerswudaokou',
  importId: C,
} as const

const BANK_FORMAT: BankFormatDoc = {
  type: 'bankFormat',
  id: UUID,
  accountId: A,
  header: ['Date', 'Amount', 'Description', 'Currency'],
  date: { kind: 'iso', column: 'Date' },
  amount: { kind: 'signed', column: 'Amount' },
  description: 'Description',
  currency: null,
  deletedAt: null,
  origin: MANUAL,
}

const MALFORMED = (path: string, issue: string) => ({
  ok: false,
  failure: { code: 'DOCUMENT_MALFORMED', details: { path, issue } },
})

describe('readDocument of a bank format', () => {
  it('reads a bank format as it came, with or without a currency column', () => {
    expect(readDocument(BANK_FORMAT)).toStrictEqual({ ok: true, value: BANK_FORMAT })
    expect(readDocument({ ...BANK_FORMAT, currency: 'Currency' })).toStrictEqual({
      ok: true,
      value: { ...BANK_FORMAT, currency: 'Currency' },
    })
  })

  it('reads a system origin and refuses an imported one', () => {
    expect(readDocument({ ...BANK_FORMAT, origin: SYSTEM })).toStrictEqual({
      ok: true,
      value: { ...BANK_FORMAT, origin: SYSTEM },
    })
    expect(readDocument({ ...BANK_FORMAT, origin: IMPORTED })).toStrictEqual(
      MALFORMED('origin.source', 'invalid_union'),
    )
  })

  it('refuses an amount layout it does not know', () => {
    expect(
      readDocument({ ...BANK_FORMAT, amount: { kind: 'debitCredit', column: 'Amount' } }),
    ).toStrictEqual(MALFORMED('amount.kind', 'invalid_union'))
  })

  it('refuses a date layout it does not know', () => {
    expect(
      readDocument({ ...BANK_FORMAT, date: { kind: 'dayFirst', column: 'Date' } }),
    ).toStrictEqual(MALFORMED('date.kind', 'invalid_union'))
  })

  it('refuses an extra field on the format or its amount layout', () => {
    expect(readDocument({ ...BANK_FORMAT, name: 'TD chequing' })).toStrictEqual(
      MALFORMED('name', 'unrecognized_keys'),
    )
    expect(
      readDocument({ ...BANK_FORMAT, amount: { kind: 'signed', column: 'Amount', sign: 'out' } }),
    ).toStrictEqual(MALFORMED('amount.sign', 'unrecognized_keys'))
  })

  it('refuses a mapped column with no name', () => {
    expect(readDocument({ ...BANK_FORMAT, amount: { kind: 'signed', column: '' } })).toStrictEqual(
      MALFORMED('amount.column', 'too_small'),
    )
  })

  it('refuses a header name that is not well-formed text', () => {
    expect(
      readDocument({ ...BANK_FORMAT, header: ['Date', 'Amount', 'Description', '\uD83D'] }),
    ).toStrictEqual(MALFORMED('header.3', 'invalid_format'))
  })

  it.each([
    ['date', { date: { kind: 'iso', column: 'When' } }, 'When'],
    ['amount', { amount: { kind: 'signed', column: 'Total' } }, 'Total'],
    ['description', { description: 'Memo' }, 'Memo'],
    ['currency', { currency: 'CCY' }, 'CCY'],
  ])('refuses a mapped %s column its header lacks', (_role, fields, column) => {
    expect(readDocument({ ...BANK_FORMAT, ...fields })).toStrictEqual(
      failure('BANK_FORMAT_COLUMN_MISSING', { column }),
    )
  })

  it('compares a mapped column with its header as written', () => {
    const lower = { ...BANK_FORMAT, header: ['date', 'Amount', 'Description'] }
    expect(readDocument(lower)).toStrictEqual(
      failure('BANK_FORMAT_COLUMN_MISSING', { column: 'Date' }),
    )
  })

  it('refuses a header name written twice, before checking columns', () => {
    const repeated = { ...BANK_FORMAT, header: ['Date', 'Amount', 'Amount', 'Description'] }
    expect(readDocument(repeated)).toStrictEqual(
      failure('BANK_FORMAT_HEADER_REPEATED', { name: 'Amount' }),
    )
  })

  it('keeps blank header names and never counts them as repeated', () => {
    const blanks = { ...BANK_FORMAT, header: ['Date', 'Amount', 'Description', '', ''] }
    expect(readDocument(blanks)).toStrictEqual({ ok: true, value: blanks })
  })

  it("a bank format's tombstone sets deletedAt, keeps all else, and reads", () => {
    const tombstoned = DOCUMENT_TYPES.bankFormat.tombstone(BANK_FORMAT, 1700)
    expect(tombstoned).toStrictEqual({ ...BANK_FORMAT, deletedAt: 1700 })
    expect(readDocument(tombstoned)).toStrictEqual({ ok: true, value: tombstoned })
  })

  it('a bank format is read back without change from its JSON text', () => {
    const withCurrency = { ...BANK_FORMAT, currency: 'Currency' }
    expect(readDocument(JSON.parse(JSON.stringify(withCurrency)))).toStrictEqual({
      ok: true,
      value: withCurrency,
    })
  })
})

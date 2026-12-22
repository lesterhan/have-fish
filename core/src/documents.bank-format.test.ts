import { describe, expect, it } from 'vitest'
import { type BankFormatDoc, DOCUMENT_TYPES, readDocument } from './documents'
import { A, IMPORTED, MANUAL, SYSTEM, UUID } from './documents.fixtures'
import { failure } from './outcome'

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

  it.each([
    ['amount', { amount: { kind: 'signed', column: '' } }, 'amount.column'],
    ['date', { date: { kind: 'iso', column: '' } }, 'date.column'],
    ['description', { description: '' }, 'description'],
    ['currency', { currency: '' }, 'currency'],
  ])('refuses a mapped %s column with no name', (_role, fields, path) => {
    const header = ['Date', 'Amount', 'Description', '']
    expect(readDocument({ ...BANK_FORMAT, header, ...fields })).toStrictEqual(
      MALFORMED(path, 'too_small'),
    )
  })

  it.each([
    [
      'date',
      { date: { kind: 'iso', column: 'Date', order: 'ymd' } },
      'date.order',
      'unrecognized_keys',
    ],
    ['accountId', { accountId: 'cash' }, 'accountId', 'invalid_format'],
    ['id', { id: 'x' }, 'id', 'invalid_format'],
    ['description', { description: '\uD83D' }, 'description', 'invalid_format'],
    ['currency', { currency: '\uD83D' }, 'currency', 'invalid_format'],
    ['deletedAt', { deletedAt: -1 }, 'deletedAt', 'too_small'],
  ])('refuses a value outside its %s bound', (_name, fields, path, issue) => {
    expect(readDocument({ ...BANK_FORMAT, ...fields })).toStrictEqual(MALFORMED(path, issue))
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
    ['date and currency', { date: { kind: 'iso', column: 'When' }, currency: 'CCY' }, 'When'],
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
    const repeated = { ...BANK_FORMAT, header: ['Date', 'Amount', 'Amount'] }
    expect(readDocument(repeated)).toStrictEqual(
      failure('BANK_FORMAT_HEADER_REPEATED', { name: 'Amount' }),
    )
  })

  it.each([
    ['amount', { amount: { kind: 'signed', column: 'Date' } }, 'Date'],
    ['description', { description: 'Amount' }, 'Amount'],
    ['currency', { currency: 'Description' }, 'Description'],
  ])('refuses a column a later role maps again: %s', (_role, fields, column) => {
    expect(readDocument({ ...BANK_FORMAT, ...fields })).toStrictEqual(
      failure('BANK_FORMAT_COLUMN_REPEATED', { column }),
    )
  })

  it('refuses a reused column before a later role is missing', () => {
    const reused = {
      ...BANK_FORMAT,
      header: ['Date', 'Amount', 'Description'],
      amount: { kind: 'signed' as const, column: 'Date' },
      currency: 'CCY',
    }
    expect(readDocument(reused)).toStrictEqual(
      failure('BANK_FORMAT_COLUMN_REPEATED', { column: 'Date' }),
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

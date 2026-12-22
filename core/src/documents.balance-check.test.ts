import { describe, expect, it } from 'vitest'
import { type BalanceCheckDoc, DOCUMENT_TYPES, readDocument } from './documents'
import { A, IMPORTED, MANUAL, SYSTEM, UUID } from './documents.fixtures'
import { failure } from './outcome'

const CHECK: BalanceCheckDoc = {
  type: 'balanceCheck',
  id: UUID,
  accountId: A,
  date: '2026-10-31',
  amount: '1234.56',
  currency: 'CAD',
  deletedAt: null,
  origin: MANUAL,
}

const MALFORMED = (path: string, issue: string) => ({
  ok: false,
  failure: { code: 'DOCUMENT_MALFORMED', details: { path, issue } },
})

describe('readDocument of a balance check', () => {
  it('reads a balance check as it came', () => {
    expect(readDocument(CHECK)).toStrictEqual({ ok: true, value: CHECK })
  })

  it('reads a system origin and refuses an imported one', () => {
    expect(readDocument({ ...CHECK, origin: SYSTEM })).toStrictEqual({
      ok: true,
      value: { ...CHECK, origin: SYSTEM },
    })
    expect(readDocument({ ...CHECK, origin: IMPORTED })).toStrictEqual(
      MALFORMED('origin.source', 'invalid_union'),
    )
  })

  it('writes an amount with one place in two-place form', () => {
    expect(readDocument({ ...CHECK, amount: '1234.5' })).toStrictEqual({
      ok: true,
      value: { ...CHECK, amount: '1234.50' },
    })
  })

  it('keeps the sign of a card owing', () => {
    expect(readDocument({ ...CHECK, amount: '-30' })).toStrictEqual({
      ok: true,
      value: { ...CHECK, amount: '-30.00' },
    })
  })

  it('writes zero in two-place form', () => {
    expect(readDocument({ ...CHECK, amount: '0' })).toStrictEqual({
      ok: true,
      value: { ...CHECK, amount: '0.00' },
    })
  })

  it('refuses an amount with a part past the cent', () => {
    expect(readDocument({ ...CHECK, amount: '10.004' })).toStrictEqual(
      failure('AMOUNT_INVALID', { amount: '10.004' }),
    )
  })

  it('refuses an amount that is not a number', () => {
    expect(readDocument({ ...CHECK, amount: 'lots' })).toStrictEqual(
      failure('AMOUNT_INVALID', { amount: 'lots' }),
    )
  })

  it('refuses a day the calendar lacks', () => {
    expect(readDocument({ ...CHECK, date: '2026-02-30' })).toStrictEqual(
      failure('DATE_INVALID', { date: '2026-02-30' }),
    )
  })

  it('refuses a currency it does not know', () => {
    expect(readDocument({ ...CHECK, currency: 'XYZ' })).toStrictEqual(
      failure('UNSUPPORTED_CURRENCY', { currency: 'XYZ' }),
    )
  })

  it('refuses a field beyond the six', () => {
    expect(readDocument({ ...CHECK, note: 'x' })).toStrictEqual(
      MALFORMED('note', 'unrecognized_keys'),
    )
  })

  it("a balance check's tombstone sets deletedAt, keeps all else, and reads", () => {
    const tombstoned = DOCUMENT_TYPES.balanceCheck.tombstone(CHECK, 1700)
    expect(tombstoned).toStrictEqual({ ...CHECK, deletedAt: 1700 })
    expect(readDocument(tombstoned)).toStrictEqual({ ok: true, value: tombstoned })
  })

  it('ranks a balance check after a bank format', () => {
    expect(DOCUMENT_TYPES.balanceCheck.rank).toBe(6)
    expect(DOCUMENT_TYPES.bankFormat.rank).toBe(5)
    expect(DOCUMENT_TYPES.account.rank).toBe(0)
  })

  it('reads a negative check back without change from its JSON text', () => {
    const negative = { ...CHECK, amount: '-30.00' }
    expect(readDocument(JSON.parse(JSON.stringify(negative)))).toStrictEqual({
      ok: true,
      value: negative,
    })
  })
})

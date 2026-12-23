// Mostly a type test: `bun run check` is what holds most of it. Each `@ts-expect-error` line
// must fail to compile, and tsc reports the directive as unused if one starts compiling.

import { expect, expectTypeOf, test } from 'vitest'
import { failure, type Outcome } from './outcome'

test('a refusal is not ok, and fits an Outcome of any value', () => {
  const refused: Outcome<string> = failure('TOO_FEW_POSTINGS')
  expect(refused.ok).toBe(false)
})

test('ok narrows to the value', () => {
  const outcome = failure('TOO_FEW_POSTINGS') as Outcome<number>
  if (outcome.ok) expectTypeOf(outcome.value).toEqualTypeOf<number>()
})

test('every code takes the detail the table gives it', () => {
  failure('DOCUMENT_MALFORMED', { path: 'postings.1.amount', issue: 'invalid_type' })
  failure('DATE_INVALID', { date: '2026-02-30' })
  failure('TOO_FEW_POSTINGS')
  failure('UNSUPPORTED_CURRENCY', { currency: 'XYZ' })
  failure('AMOUNT_INVALID', { amount: 'twelve' })
  failure('POSTINGS_DO_NOT_BALANCE', { currency: 'CAD', cents: 1 })
  failure('TOMBSTONE_HAS_POSTINGS')
  failure('PATH_INVALID', { path: 'assets::cash' })
  failure('PATH_ROOT_MISMATCH', { path: 'expenses:food', kind: 'card', expected: 'liabilities' })
  failure('VERSION_MALFORMED', { path: 'version.counter', issue: 'too_big' })
  failure('CLOCK_DRIFT', { remoteWallMs: 1_900_000_000_000, now: 1_760_000_000_000 })
  failure('LEDGER_UNREADABLE', { path: '/tmp/ledger/ledger.sqlite' })
  failure('LEDGER_TOO_NEW', { path: '/tmp/ledger/ledger.sqlite', unknown: ['0009_later'] })
  failure('ACCOUNT_NOT_FOUND', { accountId: '00000000-0000-4000-8000-0000000000a1' })
  failure('ACCOUNT_DELETED', { accountId: '00000000-0000-4000-8000-0000000000a1' })
  failure('ACCOUNT_NOT_LOCKED', { accountId: '00000000-0000-4000-8000-0000000000a1' })
  failure('ACCOUNT_IN_USE', { accountId: '00000000-0000-4000-8000-0000000000a1', transactions: 2 })
  failure('ACCOUNT_CURRENCY_LOCKED', {
    accountId: '00000000-0000-4000-8000-0000000000a1',
    currency: 'JPY',
    locked: 'CAD',
  })
  failure('ACCOUNT_HOLDS_OTHER_CURRENCIES', {
    accountId: '00000000-0000-4000-8000-0000000000a1',
    currencies: ['JPY'],
  })
  failure('START_NOT_COSTABLE', { accountId: '00000000-0000-4000-8000-0000000000a1' })
  failure('ORIGIN_CHANGED', { id: '00000000-0000-4000-8000-000000000001' })
  failure('AMOUNT_NOT_POSITIVE', { amount: '-4.50' })
  failure('CHARGED_INVALID', { charged: '' })
  failure('ARRIVED_INVALID', { arrived: '' })
  failure('COST_INVALID', { cost: '' })
  failure('INPUT_MALFORMED', { path: 'amount', issue: 'invalid_type' })
  failure('COMMAND_UNKNOWN', { name: 'spend.burn' })
  failure('UNEXPECTED')
  failure('TRANSACTION_NOT_FOUND', { id: '00000000-0000-4000-8000-000000000001' })
  failure('TRANSACTION_DELETED', { id: '00000000-0000-4000-8000-000000000001' })
  failure('TRANSACTION_NOT_SIMPLE', { id: '00000000-0000-4000-8000-000000000001' })
  failure('RATE_SAME_CURRENCY', { currency: 'CAD' })
  failure('RATE_ID_MISMATCH', { id: '00000000-0000-4000-8000-000000000001' })
  failure('SETTING_ID_MISMATCH', { id: '00000000-0000-4000-8000-000000000001' })
  failure('RATE_PUBLISHED_TYPED', { published: '2026-11-04' })
  failure('RATE_PUBLISHED_MISSING', { date: '2026-11-05' })
  failure('RATE_NOT_FOUND', { id: '00000000-0000-4000-8000-000000000001' })
  failure('RATES_NOT_FETCHED')
  failure('RATES_UNREADABLE')
  failure('BACKUP_NOT_WRITTEN')
  failure('BANK_FORMAT_HEADER_REPEATED', { name: 'Amount' })
  failure('BANK_FORMAT_COLUMN_MISSING', { column: 'Memo' })
  failure('BANK_FORMAT_COLUMN_REPEATED', { column: 'Date' })
  failure('BALANCE_CHECK_ID_MISMATCH', { id: '00000000-0000-4000-8000-000000000001' })
  failure('BALANCE_CHECK_PARENT_EMPTY', { accountId: '00000000-0000-4000-8000-0000000000a1' })
  failure('BALANCE_CHECK_CHANGED', { id: '00000000-0000-4000-8000-000000000001' })
  failure('START_MISSING', {
    accountId: '00000000-0000-4000-8000-0000000000a1',
    currency: 'CAD',
  })
  failure('START_COSTED', { accountId: '00000000-0000-4000-8000-0000000000a1' })
  failure('STATEMENT_UNREADABLE', { file: 'july.csv' })
  failure('IMPORT_NOT_FOUND', { id: '00000000-0000-4000-8000-000000000001' })
  failure('IMPORT_ROWS_CHANGED', { changed: 3, accounts: ['wise:czk'] })
})

test('a code with detail refuses to compile without it', () => {
  // @ts-expect-error PATH_INVALID needs its path
  failure('PATH_INVALID')
  // @ts-expect-error a field the code doesn't carry
  failure('PATH_INVALID', { currency: 'CAD' })
  // @ts-expect-error half the detail is not the detail
  failure('POSTINGS_DO_NOT_BALANCE', { currency: 'CAD' })
  // @ts-expect-error RATE_NOT_FOUND needs its id
  failure('RATE_NOT_FOUND')
})

test('a code without detail refuses one', () => {
  // @ts-expect-error TOO_FEW_POSTINGS carries nothing
  failure('TOO_FEW_POSTINGS', { path: 'postings' })
})

test('only the codes in the table exist', () => {
  // @ts-expect-error not a code
  failure('NOT_A_CODE')
})

test('checking the code narrows the details to that code’s', () => {
  const outcome = failure('ACCOUNT_IN_USE', { accountId: 'a', transactions: 2 })
  if (outcome.ok) return
  const f = outcome.failure
  if (f.code === 'ACCOUNT_IN_USE') expectTypeOf(f.details.transactions).toEqualTypeOf<number>()
  // @ts-expect-error without the check, details could be any code's
  f.details.transactions
})

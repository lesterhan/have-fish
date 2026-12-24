import type { FailureCode, FailureDetails } from '@have-fish/core/outcome'
import { describe, expect, test } from 'vitest'
import { copy } from '../../../copy'
import type { ListedCheck, WireFailure } from '../../../shared/commands'
import { checkFieldOf, checkInputOf, checkToastOf, meetToastOf } from './checkForm'

const refused = <C extends FailureCode>(error: C, detail: FailureDetails[C]) =>
  ({ ok: false, error, detail }) as WireFailure

describe('which field shows a refusal', () => {
  test('a day that is not one is Day', () => {
    expect(checkFieldOf(refused('DATE_INVALID', { date: '2026-02-30' }))).toBe('day')
  })

  test('an amount failure is Amount', () => {
    expect(checkFieldOf(refused('AMOUNT_INVALID', { amount: 'abc' }))).toBe('amount')
    expect(
      checkFieldOf(refused('AMOUNT_TOO_PRECISE', { amount: '1500.5 JPY', currency: 'JPY' })),
    ).toBe('amount')
    expect(checkFieldOf(refused('UNSUPPORTED_CURRENCY', { currency: 'XYZ' }))).toBe('amount')
    expect(checkFieldOf(refused('CURRENCY_MISSING', undefined))).toBe('amount')
  })

  test('an account failure is Account', () => {
    expect(checkFieldOf(refused('ACCOUNT_NOT_FOUND', { accountId: 'a' }))).toBe('account')
    expect(checkFieldOf(refused('ACCOUNT_DELETED', { accountId: 'a' }))).toBe('account')
    expect(
      checkFieldOf(
        refused('ACCOUNT_CURRENCY_LOCKED', { accountId: 'a', currency: 'CAD', locked: 'USD' }),
      ),
    ).toBe('account')
    expect(checkFieldOf(refused('BALANCE_CHECK_PARENT_EMPTY', { accountId: 'a' }))).toBe('account')
    expect(checkFieldOf(refused('BALANCE_CHECK_NOT_FOUND', { id: 'c' }))).toBe('account')
  })

  test('a malformed input reads its path onto the form', () => {
    const malformed = (path: string) =>
      checkFieldOf(refused('INPUT_MALFORMED', { path, issue: 'too_big' }))
    expect(malformed('date')).toBe('day')
    expect(malformed('amount')).toBe('amount')
    expect(malformed('accountId')).toBe('account')
  })
})

describe('what Check sends', () => {
  test('the account, the day read from today, and the amount as typed', () => {
    expect(
      checkInputOf({ accountId: 'a', day: '10-31', amount: '1,234.56' }, '2026-12-22'),
    ).toEqual({
      ok: true,
      input: { accountId: 'a', date: '2026-10-31', amount: '1,234.56' },
    })
  })

  test('an empty day stays empty for main to date today', () => {
    expect(checkInputOf({ accountId: 'a', day: '', amount: '0' }, '2026-12-22')).toEqual({
      ok: true,
      input: { accountId: 'a', date: '', amount: '0' },
    })
  })

  test('a day it cannot read goes as typed for main to refuse', () => {
    expect(checkInputOf({ accountId: 'a', day: 'blue', amount: '0' }, '2026-12-22')).toEqual({
      ok: true,
      input: { accountId: 'a', date: 'blue', amount: '0' },
    })
  })

  test('no account is a refusal under Account', () => {
    expect(checkInputOf({ accountId: '', day: '10-31', amount: '0' }, '2026-12-22')).toEqual({
      ok: false,
      field: 'account',
      words: copy.spends.check.noAccounts,
    })
  })

  test('a change with no code adds the check’s code', () => {
    expect(
      checkInputOf({ accountId: 'a', day: '2026-10-31', amount: '1,200' }, '2026-12-22', 'EUR'),
    ).toEqual({
      ok: true,
      input: { accountId: 'a', date: '2026-10-31', amount: '1,200 EUR' },
    })
  })

  test('a change typed with the same code sends it as typed', () => {
    expect(
      checkInputOf({ accountId: 'a', day: '2026-10-31', amount: '1,200 eur' }, '2026-12-22', 'EUR'),
    ).toEqual({
      ok: true,
      input: { accountId: 'a', date: '2026-10-31', amount: '1,200 eur' },
    })
  })

  test('a change typed with another code is refused under Amount', () => {
    expect(
      checkInputOf({ accountId: 'a', day: '2026-10-31', amount: '1,200 usd' }, '2026-12-22', 'EUR'),
    ).toEqual({
      ok: false,
      field: 'amount',
      words: copy.spends.check.otherCurrency('EUR'),
    })
  })
})

describe('what the toast says', () => {
  const matched: ListedCheck = {
    id: 'c',
    accountId: 'a',
    date: '2026-10-31',
    path: 'assets:chequing',
    amount: '1234.56',
    currency: 'CAD',
    held: '1234.56',
    off: null,
  }

  test('a matching check says the account matches at the end of the day', () => {
    expect(checkToastOf(matched, '2026-12-22')).toBe(
      'chequing matches your statement at the end of Sat 31 Oct.',
    )
  })

  test('a check off says how far, in its code, at the end of the day', () => {
    expect(checkToastOf({ ...matched, off: '30.00' }, '2026-12-22')).toBe(
      'chequing is 30.00 CAD off your statement at the end of Sat 31 Oct.',
    )
  })
})

describe('what a met start’s toast says', () => {
  test('says where the start is now and where it was', () => {
    expect(
      meetToastOf(
        {
          path: 'assets:chequing',
          currency: 'CAD',
          before: { amount: '1234.56', date: '2026-10-31' },
          after: { amount: '1434.56', date: '2026-08-13' },
        },
        '2026-12-22',
      ),
    ).toBe("chequing's start is now 1,434.56 CAD on Thu 13 Aug, was 1,234.56 CAD on Sat 31 Oct.")
  })

  test('shows what a card owed with money’s minus sign', () => {
    expect(
      meetToastOf(
        {
          path: 'liabilities:visa',
          currency: 'CAD',
          before: { amount: '-500.00', date: '2026-10-31' },
          after: { amount: '-380.00', date: '2026-08-13' },
        },
        '2026-12-22',
      ),
    ).toBe("visa's start is now −380.00 CAD on Thu 13 Aug, was −500.00 CAD on Sat 31 Oct.")
  })

  test('says a start that came to zero is removed', () => {
    expect(
      meetToastOf(
        {
          path: 'assets:chequing',
          currency: 'CAD',
          before: { amount: '1264.56', date: '2026-10-01' },
          after: null,
        },
        '2026-12-22',
      ),
    ).toBe("chequing's start of 1,264.56 CAD on Thu 1 Oct came to zero, so it is removed.")
  })
})

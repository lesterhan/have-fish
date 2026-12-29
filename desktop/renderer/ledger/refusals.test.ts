import type { FailureCode, FailureDetails } from '@have-fish/core/outcome'
import { describe, expect, test } from 'vitest'
import { copy } from '../../copy'
import type { WireFailure } from '../../shared/commands'
import { composerWordsFor, fieldOf, spendWordsFor, wordsFor } from './refusals'

const refused = <C extends FailureCode>(error: C, detail: FailureDetails[C]) =>
  ({ ok: false, error, detail }) as WireFailure

describe('fieldOf', () => {
  test('an amount that isn’t one, or isn’t more than zero, is the amount field’s', () => {
    expect(fieldOf(refused('AMOUNT_INVALID', { amount: 'abc' }))).toBe('amount')
    expect(fieldOf(refused('AMOUNT_NOT_POSITIVE', { amount: '0' }))).toBe('amount')
    const yen = { amount: '1500.50', currency: 'JPY' }
    expect(fieldOf(refused('AMOUNT_TOO_PRECISE', yen))).toBe('amount')
  })

  test('a code that is no currency is the amount field’s', () => {
    expect(fieldOf(refused('UNSUPPORTED_CURRENCY', { currency: 'YEN' }))).toBe('amount')
  })

  test('a malformed input belongs to the field it names', () => {
    expect(fieldOf(refused('INPUT_MALFORMED', { path: 'amount', issue: 'too_big' }))).toBe('amount')
    expect(fieldOf(refused('INPUT_MALFORMED', { path: 'description', issue: 'too_big' }))).toBe(
      'description',
    )
    expect(
      fieldOf(refused('DOCUMENT_MALFORMED', { path: 'description', issue: 'invalid_format' })),
    ).toBe('description')
  })

  test('a day that isn’t one is the date field’s', () => {
    expect(fieldOf(refused('DATE_INVALID', { date: '2026-02-30' }))).toBe('date')
    expect(spendWordsFor(refused('DATE_INVALID', { date: 'soon' }))).toBe(
      "That isn't a day it can read. Try y, -3, mon or 10-31.",
    )
    expect(fieldOf(refused('INPUT_MALFORMED', { path: 'date', issue: 'too_big' }))).toBe('date')
  })

  test('anything else is the whole form’s', () => {
    expect(fieldOf(refused('UNEXPECTED', undefined))).toBe('form')
    expect(fieldOf(refused('INPUT_MALFORMED', { path: '', issue: 'invalid_type' }))).toBe('form')
  })

  test('a joined transfer’s refusal is the whole form’s, and says both banks have it', () => {
    const bad = refused('TRANSFER_JOINED', { id: '6f1d4b2e-3a71-4e8c-9da6-2b5a7c3f0e66' })
    expect(fieldOf(bad)).toBe('form')
    expect(spendWordsFor(bad)).toBe(
      "Both banks' files have this transfer, so its amount stays as they wrote it.",
    )
  })

  test('an income source that can’t be a name is the From field’s, and says so', () => {
    const bad = refused('PATH_INVALID', { path: 'income:pay::day' })
    expect(fieldOf(bad)).toBe('from')
    expect(spendWordsFor(bad)).toBe("That isn't a name an income source can have.")
  })

  test('income sent anywhere but an account of mine is the To field’s', () => {
    const into = refused('INCOME_NOT_TO_ACCOUNT', { accountId: 's' })
    expect(fieldOf(into)).toBe('to')
    expect(spendWordsFor(into)).toBe(
      'Money coming in goes into one of your accounts. Pick one in To.',
    )
  })

  test('a category that can’t be a name is the To field’s, and says so as a category', () => {
    const bad = refused('PATH_INVALID', { path: 'expenses:a::b' })
    expect(fieldOf(bad)).toBe('to')
    expect(spendWordsFor(bad)).toBe("That isn't a name a category can have.")
    expect(wordsFor(bad)).toBe("That isn't a name an account can have.")
    expect(spendWordsFor(refused('AMOUNT_INVALID', { amount: 'x' }))).toBe(
      wordsFor(refused('AMOUNT_INVALID', { amount: 'x' })),
    )
  })

  test('an account that can’t pay is the From field’s', () => {
    expect(fieldOf(refused('ACCOUNT_NOT_FOUND', { accountId: 'a' }))).toBe('from')
    expect(fieldOf(refused('ACCOUNT_DELETED', { accountId: 'a' }))).toBe('from')
    const locked = { accountId: 'a', currency: 'CAD', locked: 'USD' }
    expect(fieldOf(refused('ACCOUNT_CURRENCY_LOCKED', locked))).toBe('from')
    expect(fieldOf(refused('INPUT_MALFORMED', { path: 'from', issue: 'invalid_format' }))).toBe(
      'from',
    )
  })

  test('the account To named, refused, is the To field’s; so is To naming From’s account', () => {
    const to = { account: 'b' }
    expect(fieldOf(refused('ACCOUNT_DELETED', { accountId: 'b' }), to)).toBe('to')
    const locked = { accountId: 'b', currency: 'CAD', locked: 'EUR' }
    expect(fieldOf(refused('ACCOUNT_CURRENCY_LOCKED', locked), to)).toBe('to')
    expect(fieldOf(refused('ACCOUNT_DELETED', { accountId: 'a' }), to)).toBe('from')
    expect(fieldOf(refused('ACCOUNT_NOT_FOUND', { accountId: 'b' }), { category: 'b' })).toBe(
      'from',
    )
    expect(fieldOf(refused('TRANSFER_TO_ITSELF', { accountId: 'a' }))).toBe('to')
    expect(fieldOf(refused('INPUT_MALFORMED', { path: 'to', issue: 'invalid_union' }))).toBe('to')
  })
})

describe('a charge refused', () => {
  test('is the charged part’s', () => {
    expect(fieldOf(refused('CHARGED_INVALID', { charged: '' }))).toBe('charged')
  })

  test('too long for its field is the charged part’s', () => {
    expect(fieldOf(refused('INPUT_MALFORMED', { path: 'charged', issue: 'too_big' }))).toBe(
      'charged',
    )
  })

  test('says it is not an amount', () => {
    expect(composerWordsFor(refused('CHARGED_INVALID', { charged: '' }))).toBe('not an amount')
  })
})

describe('an arrival refused', () => {
  test('is the arrived part’s', () => {
    expect(fieldOf(refused('ARRIVED_INVALID', { arrived: '' }))).toBe('arrived')
  })

  test('says what arrived is not an amount', () => {
    expect(composerWordsFor(refused('ARRIVED_INVALID', { arrived: '' }))).toBe('not an amount')
  })
})

describe('the composer’s two words', () => {
  test('say which part, in the words the line has room for', () => {
    expect(composerWordsFor(refused('AMOUNT_INVALID', { amount: 'abc' }))).toBe('not an amount')
    expect(composerWordsFor(refused('AMOUNT_NOT_POSITIVE', { amount: '0' }))).toBe('not positive')
    const yen = { amount: '1500.50', currency: 'JPY' }
    expect(composerWordsFor(refused('AMOUNT_TOO_PRECISE', yen))).toBe('too precise')
    expect(composerWordsFor(refused('DATE_INVALID', { date: 'soon' }))).toBe('not a day')
    expect(composerWordsFor(refused('PATH_INVALID', { path: 'income:a::b' }))).toBe('not an income')
    expect(composerWordsFor(refused('PATH_INVALID', { path: 'expenses:a::b' }))).toBe(
      'not a category',
    )
    expect(composerWordsFor(refused('TRANSFER_TO_ITSELF', { accountId: 'a' }))).toBe('same account')
    expect(composerWordsFor(refused('ACCOUNT_DELETED', { accountId: 'a' }))).toBe('not an account')
    expect(composerWordsFor(refused('UNEXPECTED', undefined))).toBe('not saved')
  })

  test('a code that is no currency says so', () => {
    expect(composerWordsFor(refused('UNSUPPORTED_CURRENCY', { currency: 'YEN' }))).toBe(
      'not a currency',
    )
  })

  test('a currency the account is locked out of says so', () => {
    const locked = { accountId: 'a', currency: 'JPY', locked: 'CAD' }
    expect(composerWordsFor(refused('ACCOUNT_CURRENCY_LOCKED', locked))).toBe('currency locked')
  })
})

describe('no currency to write it in', () => {
  test('is the amount field’s', () => {
    expect(fieldOf(refused('CURRENCY_MISSING', undefined))).toBe('amount')
  })

  test('says where to choose one, in a sentence', () => {
    expect(composerWordsFor(refused('CURRENCY_MISSING', undefined))).toBe(
      'Need a currency code (eg. CAD), or choose home currency in Settings',
    )
  })
})

describe('wordsFor', () => {
  test('says what an amount looks like', () => {
    expect(wordsFor(refused('AMOUNT_INVALID', { amount: 'abc' }))).toMatch(/4\.50/)
  })

  test('too long says so', () => {
    expect(wordsFor(refused('INPUT_MALFORMED', { path: 'description', issue: 'too_big' }))).toMatch(
      /long/,
    )
  })

  test('an edit of a spend that has gone, been removed, or has no one amount says so', () => {
    const id = '00000000-0000-4000-8000-000000000001'
    expect(wordsFor(refused('TRANSACTION_NOT_FOUND', { id }))).toMatch(/isn't in your ledger/)
    expect(wordsFor(refused('TRANSACTION_DELETED', { id }))).toMatch(/taken back/)
    expect(wordsFor(refused('TRANSACTION_NOT_SIMPLE', { id }))).toMatch(/more than one amount/)
    expect(fieldOf(refused('TRANSACTION_NOT_SIMPLE', { id }))).toBe('form')
  })

  test('every code says something in words, never its own name', () => {
    for (const [code, words] of Object.entries(copy.errors.codes)) {
      expect(words, code).toMatch(/^\S.*\.$/)
      expect(words, code).not.toMatch(/[A-Z]{2,}_[A-Z]/)
    }
  })

  test('a refusal only a bug reaches still says what to do', () => {
    expect(wordsFor(refused('ORIGIN_CHANGED', { id: 'a' }))).toMatch(/Try again/)
  })
})

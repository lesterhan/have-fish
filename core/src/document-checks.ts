// Each type's checks: the rules a document's fields meet, beyond the shape its schema reads.

import { rootOf } from './account-kind'
import { isValidPath } from './account-path'
import { isCalendarDate } from './calendar-date'
import { isValidCurrency } from './currencies'
import type {
  AccountDoc,
  BalanceCheckDoc,
  BankFormatDoc,
  ImportDoc,
  RateDoc,
  SettingDoc,
  TransactionDoc,
} from './documents'
import { cents, format, parseExact } from './money'
import type { Outcome } from './outcome'
import { failure } from './outcome'
import { validatePostings } from './postings'
import { readRate } from './rates'

export function canonicalize(doc: TransactionDoc): TransactionDoc {
  const canonicalPostings = doc.postings.map((p) => {
    const { date, ...rest } = p
    return {
      ...rest,
      amount: format(cents(p.amount)),
      ...(date !== undefined && date !== doc.date ? { date } : {}),
    }
  })
  return { ...doc, postings: canonicalPostings }
}

export function canonicalizeBalanceCheck(doc: BalanceCheckDoc): BalanceCheckDoc {
  return { ...doc, amount: format(cents(doc.amount)) }
}

/*
 * A transaction must:
 * - have a valid date
 * - name a transfer only if deleted
 * - have no postings, if deletedAt is set
 * - if not deleted, must have a set of valid postings
 * - give a posting its own day only as a valid date
 */
export function checkTransaction(doc: TransactionDoc): Outcome<void> {
  if (!isCalendarDate(doc.date)) {
    return failure('DATE_INVALID', { date: doc.date })
  }
  if (doc.deletedAt === null && doc.joinedInto !== undefined) {
    return failure('JOINED_NOT_DELETED', { id: doc.id })
  }

  if (doc.deletedAt !== null) {
    if (doc.postings.length > 0) {
      return failure('TOMBSTONE_HAS_POSTINGS')
    }
  } else {
    const postingsCheck = validatePostings(doc.postings)
    if (!postingsCheck.ok) return postingsCheck
    for (const posting of doc.postings) {
      if (posting.date !== undefined && !isCalendarDate(posting.date)) {
        return failure('DATE_INVALID', { date: posting.date })
      }
    }
  }
  return { ok: true, value: undefined }
}

/*
 * An account must:
 * - have a valid path
 * - have path root matched with the kind of account
 * - be locked to a supported currency, if locked at all
 */
export function checkAccount(doc: AccountDoc): Outcome<void> {
  if (!isValidPath(doc.path)) {
    return failure('PATH_INVALID', { path: doc.path })
  }

  const [root] = doc.path.split(':')
  const expected = rootOf(doc.kind)

  if (expected !== root) {
    return failure('PATH_ROOT_MISMATCH', {
      path: doc.path,
      kind: doc.kind,
      expected,
    })
  }

  if (doc.currency !== null && !isValidCurrency(doc.currency)) {
    return failure('UNSUPPORTED_CURRENCY', { currency: doc.currency })
  }
  return { ok: true, value: undefined }
}

/** Plain digits with an optional point: `readRate` alone takes a sign and an exponent too. */
export const PLAIN_RATE = /^\d+(\.\d+)?$/

/** A rate as typed, in the form a document holds: trimmed, and `.08` given its 0 as `0.08`. */
export function rateFromTyped(typed: string): string {
  return typed.trim().replace(/^\.(?=\d)/, '0.')
}

/*
 * A rate must:
 * - be on a valid date
 * - be between two different supported currencies
 * - be plain decimal text that readRate takes
 * - have a published day exactly when fetched, a valid date no later than its own
 */
export function checkRate(doc: RateDoc): Outcome<void> {
  if (!isCalendarDate(doc.date)) {
    return failure('DATE_INVALID', { date: doc.date })
  }

  for (const currency of [doc.from, doc.to]) {
    if (!isValidCurrency(currency)) return failure('UNSUPPORTED_CURRENCY', { currency })
  }
  if (doc.from === doc.to) {
    return failure('RATE_SAME_CURRENCY', { currency: doc.from })
  }

  if (!PLAIN_RATE.test(doc.rate) || !readRate(doc.rate).ok) {
    return failure('RATE_INVALID', { rate: doc.rate })
  }

  const { published } = doc
  if (published !== null && doc.origin.source === 'manual') {
    return failure('RATE_PUBLISHED_TYPED', { published })
  }
  if (published === null && doc.origin.source === 'system') {
    return failure('RATE_PUBLISHED_MISSING', { date: doc.date })
  }
  if (published !== null && (!isCalendarDate(published) || published > doc.date)) {
    return failure('DATE_INVALID', { date: published })
  }
  return { ok: true, value: undefined }
}

/*
 * A setting must carry a value its name holds:
 * - a home currency that is a code the app knows
 */
export function checkSetting(doc: SettingDoc): Outcome<void> {
  switch (doc.name) {
    case 'homeCurrency': {
      if (!isValidCurrency(doc.chosen)) {
        return failure('UNSUPPORTED_CURRENCY', { currency: doc.chosen })
      }
      return { ok: true, value: undefined }
    }
  }
}

/*
 * An import must:
 * - cover calendar days, its last no earlier than its first
 */
export function checkImport(doc: ImportDoc): Outcome<void> {
  if (!isCalendarDate(doc.from)) {
    return failure('DATE_INVALID', { date: doc.from })
  }
  if (!isCalendarDate(doc.to)) {
    return failure('DATE_INVALID', { date: doc.to })
  }
  if (doc.to < doc.from) {
    return failure('DATE_INVALID', { date: doc.to })
  }
  return { ok: true, value: undefined }
}

/*
 * A bank format must:
 * - name each header column once, blank ones aside
 * - map only columns its header names, as written
 * - map each column to one role
 * - give a layout's words one role each, ignoring case
 * - list supported currencies, each once
 * - name each account once, never Into itself
 */
export function checkBankFormat(doc: BankFormatDoc): Outcome<void> {
  const seen = new Set<string>()
  for (const name of doc.header) {
    if (name === '') continue
    if (seen.has(name)) return failure('BANK_FORMAT_HEADER_REPEATED', { name })
    seen.add(name)
  }
  const amount = doc.amount
  const columns = [doc.date.column, amount.column]
  if (amount.kind === 'direction') columns.push(amount.direction)
  columns.push(doc.description)
  if (doc.currency !== null) columns.push(doc.currency)
  if (doc.status !== null) columns.push(doc.status.column)
  if (doc.paid !== null) columns.push(doc.paid.amount, doc.paid.currency)
  if (doc.fee !== null) {
    columns.push(doc.fee.amount)
    if (doc.fee.currency !== null) columns.push(doc.fee.currency)
  }
  const mapped = new Set<string>()
  for (const column of columns) {
    if (!doc.header.includes(column)) {
      return failure('BANK_FORMAT_COLUMN_MISSING', { column })
    }
    if (mapped.has(column)) return failure('BANK_FORMAT_COLUMN_REPEATED', { column })
    mapped.add(column)
  }
  const repeatedWord = (words: readonly string[]): string | null => {
    const spoken = new Set<string>()
    for (const word of words) {
      const key = word.toLowerCase()
      if (spoken.has(key)) return word
      spoken.add(key)
    }
    return null
  }
  if (amount.kind === 'direction') {
    const word = repeatedWord([
      amount.outWord,
      ...(amount.inWord === null ? [] : [amount.inWord]),
      ...(amount.moveWord === null ? [] : [amount.moveWord]),
      ...amount.leftOut,
    ])
    if (word !== null) return failure('BANK_FORMAT_WORD_REPEATED', { word })
  }
  if (doc.status !== null) {
    const word = repeatedWord([...doc.status.through, ...doc.status.leftOut])
    if (word !== null) return failure('BANK_FORMAT_WORD_REPEATED', { word })
  }
  const currencies = new Set<string>()
  const accounts = new Set<string>()
  for (const entry of doc.byCurrency) {
    if (!isValidCurrency(entry.currency)) {
      return failure('UNSUPPORTED_CURRENCY', { currency: entry.currency })
    }
    const repeated =
      currencies.has(entry.currency) ||
      accounts.has(entry.accountId) ||
      entry.accountId === doc.accountId
    if (repeated) return failure('BANK_FORMAT_ACCOUNT_REPEATED', { accountId: entry.accountId })
    currencies.add(entry.currency)
    accounts.add(entry.accountId)
  }
  return { ok: true, value: undefined }
}

/*
 * A balance check must:
 * - be on a calendar day
 * - have an amount with nothing past the cent
 * - be in a supported currency
 */
export function checkBalanceCheck(doc: BalanceCheckDoc): Outcome<void> {
  if (!isCalendarDate(doc.date)) {
    return failure('DATE_INVALID', { date: doc.date })
  }
  if (parseExact(doc.amount) === null) {
    return failure('AMOUNT_INVALID', { amount: doc.amount })
  }
  if (!isValidCurrency(doc.currency)) {
    return failure('UNSUPPORTED_CURRENCY', { currency: doc.currency })
  }
  return { ok: true, value: undefined }
}

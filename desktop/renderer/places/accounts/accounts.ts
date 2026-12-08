// The add-account pane's rules: the currency a kind starts at, and which field shows a refusal.

import { type AddableKind, classOf } from '@have-fish/core/account-kind'
import { isValidCurrency } from '@have-fish/core/currencies'
import { parseTyped, splitCode } from '@have-fish/core/money'
import type { WireFailure } from '../../../shared/commands'

/**
 * What the pane's fields hold. `currency` is `ANY`, `CHOOSE` or a currency code; `start` is what's
 * in it today as typed, empty unless "How much is in it today?" is open; `cost` is what the start
 * cost, as typed, empty unless asked.
 */
export type Adding = {
  name: string
  kind: AddableKind
  currency: string
  start: string
  cost: string
}

/** The currency field's value for "Any currency". */
export const ANY = ''

/** The currency field's value for "Choose a currency": with no home, none is picked yet. */
export const CHOOSE = '?'

/** What the currency field starts at: cash holds any, the rest the home currency, if any. */
export function startingCurrency(kind: AddableKind, home: string | null): string {
  return kind === 'cash' ? ANY : (home ?? CHOOSE)
}

/** The field's value as `account.add` takes it: null for any. */
export const lockOf = (currency: string): string | null => (currency === ANY ? null : currency)

/**
 * The currency a starting balance is in: the code typed after its amount, else the account's, else
 * the home currency; null with none. Letters that are no currency yet are no code.
 */
export function startCurrency(
  currency: string | null,
  start: string,
  home: string | null,
): string | null {
  const code = splitCode(start).currency
  if (code !== undefined && isValidCurrency(code)) return code
  return currency === null || currency === ANY || currency === CHOOSE ? home : currency
}

/** Whether a start asks what it cost: one in another currency than the home one, if any. */
export const costAsked = (start: string | null, home: string | null): boolean =>
  start !== null && home !== null && start !== home

/**
 * The cost a start says: what was typed where it is asked and the start isn't empty or zero.
 * A start that isn't an amount says no cost either: its own refusal is what to fix.
 */
export const costSaid = (
  currency: string | null,
  start: string,
  cost: string,
  home: string | null,
): string =>
  costAsked(startCurrency(currency, start, home), home) &&
  (parseTyped(splitCode(start).amount) ?? 0) !== 0
    ? cost
    : ''

/** What the form sends: the start only while its question is open; its cost only where asked. */
export const sentOf = (typed: Adding, asked: boolean, home: string | null): Adding =>
  asked
    ? { ...typed, cost: costSaid(typed.currency, typed.start, typed.cost, home) }
    : { ...typed, start: '', cost: '' }

/** A card or a loan: its starting balance is what I owe. */
export const owes = (kind: AddableKind): boolean => classOf(kind) === 'liability'

export type AccountField = 'name' | 'currency' | 'start' | 'cost' | 'form'

/** Why it was refused, if it was about `field`; a refusal of the whole form shows on `whole`. */
export const refusalOn = (
  error: { field: AccountField; words: string } | null,
  field: AccountField,
  whole = false,
): string | null =>
  error?.field === field || (whole && error?.field === 'form') ? error.words : null

/**
 * A refusal about the name, the starting balance or the cost shows under it; anything else under
 * the button.
 */
export function accountFieldOf(failure: WireFailure): AccountField {
  switch (failure.error) {
    case 'ACCOUNT_NAME_EMPTY':
    case 'ACCOUNT_NAME_TAKEN':
    case 'PATH_INVALID':
      return 'name'
    case 'AMOUNT_INVALID':
    case 'AMOUNT_TOO_PRECISE':
    case 'ACCOUNT_ALREADY_STARTED':
    case 'CURRENCY_MISSING':
    case 'UNSUPPORTED_CURRENCY':
    case 'ACCOUNT_CURRENCY_LOCKED':
      return 'start'
    case 'COST_INVALID':
      return 'cost'
    // The name is the account's path, once main has made it.
    case 'INPUT_MALFORMED':
    case 'DOCUMENT_MALFORMED':
      if (failure.detail.path === 'name' || failure.detail.path === 'path') return 'name'
      if (failure.detail.path === 'start' || failure.detail.path === 'amount') return 'start'
      return failure.detail.path === 'cost' ? 'cost' : 'form'
    default:
      return 'form'
  }
}

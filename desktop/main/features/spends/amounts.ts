// A spend's typed amounts: the amount itself, what a card was charged, and what arrived.

import { fitsCurrency, isValidCurrency } from '@have-fish/core/currencies'
import { parseTyped, splitCode } from '@have-fish/core/money'
import { failure, type Outcome } from '@have-fish/core/outcome'

/** What the account paying was charged, as typed, in cents of the one currency it holds. */
export function chargedOf(typed: string | undefined, currency: string): Outcome<number> {
  if (typed === undefined) return failure('CHARGED_INVALID', { charged: '' })
  const cents = spendAmount(typed)
  if (!cents.ok || !fitsCurrency(cents.value, currency)) {
    return failure('CHARGED_INVALID', { charged: typed })
  }
  return cents
}

/** A charge left empty: the spend waits for the one the bank posts. */
export const waits = (typed: string | undefined) => typed === undefined || typed.trim() === ''

/** What arrived, as typed: in its code, else its account's lock, and never the one sent. */
export function arrivedOf(
  typed: string | undefined,
  keptTo: string | null,
  sent: string,
): Outcome<{ cents: number; currency: string }> {
  if (typed === undefined) return failure('ARRIVED_INVALID', { arrived: '' })
  const { amount, currency: code } = splitCode(typed)
  const currency = code ?? keptTo
  if (
    currency === null ||
    !isValidCurrency(currency) ||
    currency === sent ||
    (keptTo !== null && currency !== keptTo)
  ) {
    return failure('ARRIVED_INVALID', { arrived: typed })
  }
  const cents = spendAmount(amount)
  if (!cents.ok || !fitsCurrency(cents.value, currency)) {
    return failure('ARRIVED_INVALID', { arrived: typed })
  }
  return { ok: true, value: { cents: cents.value, currency } }
}

/** A spend's amount as typed, in cents: a number, and more than zero. */
export function spendAmount(typed: string): Outcome<number> {
  const cents = parseTyped(typed)
  if (cents === null) return failure('AMOUNT_INVALID', { amount: typed })
  if (cents <= 0) return failure('AMOUNT_NOT_POSITIVE', { amount: typed })
  return { ok: true, value: cents }
}

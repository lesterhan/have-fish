// A spend's details as the sentence they read as: its parts, the values a chip changes, and what
// changing one sends. No DOM.

import { splitCode } from '@have-fish/core/money'
import type { InputOf, ListedLeg, ListedTransaction, Money, To } from '../../shared/commands'
import { asTyped, dayOf, figureAsTyped, todayIn } from '../format'

/**
 * The parts of the sentence, in the order they read. From changes only on income: its source.
 */
type Part = 'amount' | 'description' | 'from' | 'date' | 'to' | 'charged'

/** The parts a chip changes. */
export type Changable = Part

/** What a simple transaction holds: the values its chips start from and edit. */
export type Values = {
  description: string
  amount: string
  /**
   * What the account paying was charged, its code left out: empty while it waits; null when
   * nothing converted.
   */
  charged: string | null
  from: string | null
  to: string | null
  date: string
}

/** The values a chip starts from; null for a transaction the card can't change here. */
export function savedValues(t: ListedTransaction): Values | null {
  return t.simple === null
    ? null
    : {
        description: t.description,
        amount: asTyped(t.simple.amount, t.simple.currency),
        charged:
          t.charged === undefined
            ? null
            : t.shape === 'awaiting'
              ? ''
              : figureAsTyped(t.charged.amount, t.charged.currency),
        from: t.from,
        to: t.to,
        date: t.date,
      }
}

/**
 * What saving `part` as `value` sends, or null when it holds what's saved. Amount and description
 * go as they are, To and the day only when they changed, so a spend left alone keeps them: a name
 * both a category and an account have mustn't move a spend that was left alone. The amount goes
 * without its code, and the code only when one typed differs: none typed keeps the spend's own.
 * The charge goes only from its own chip, as typed: sent with a new amount that makes it plain,
 * it is refused.
 * From goes only from its own chip, as an income source by name; emptied, it sends nothing.
 */
export function changeOf(
  t: ListedTransaction,
  saved: Values,
  part: Changable,
  value: string,
  toOf: (typed: string) => To,
  today = todayIn(),
): InputOf<'spend.edit'> | null {
  if (unchanged(t, saved, part, value, today)) return null
  const next = { ...saved, [part]: value }
  const typed = splitCode(next.amount)
  const date = dayOf(next.date, today)
  return {
    id: t.id,
    amount: typed.amount,
    description: next.description,
    ...(typed.currency === undefined || typed.currency === t.simple?.currency
      ? {}
      : { currency: typed.currency }),
    ...(part === 'charged' ? { charged: value } : {}),
    ...(part === 'from' ? { from: { income: value } } : {}),
    ...(next.to === null || next.to === t.to ? {} : { to: toOf(next.to) }),
    ...(date === t.date ? {} : { date }),
  }
}

/**
 * Whether `value` is what `part` holds already: To without its spaces, the day as it reads, the
 * amount with its code or without it, since a bare figure is in the spend's own currency.
 */
function unchanged(
  t: ListedTransaction,
  saved: Values,
  part: Changable,
  value: string,
  today: string,
): boolean {
  if (part === 'to') return value.trim() === (t.to ?? '')
  if (part === 'date') return dayOf(value, today) === t.date
  if (part === 'amount') return [saved.amount, splitCode(saved.amount).amount].includes(value)
  if (part === 'from') return value.trim() === '' || value.trim() === t.from
  return value === saved[part]
}

/** Each account a spend paid from more than one came out of, and how much, unsigned. */
export function paymentsOf(legs: readonly ListedLeg[]): { path: string; money: Money }[] {
  return legs.flatMap((leg) =>
    leg.path !== null && leg.amount.startsWith('-')
      ? [{ path: leg.path, money: { amount: leg.amount.slice(1), currency: leg.currency } }]
      : [],
  )
}

/** Where the money arrived, for a spend paid from more than one account. */
export const destinationOf = (legs: readonly ListedLeg[]): string | null =>
  legs.find((leg) => !leg.amount.startsWith('-') && leg.path !== null)?.path ?? null

/** A chip's element id, so focus finds it again: the card's and the sentence's. */
export const chipIdOf = (idPrefix: string, part: string): string => `${idPrefix}-chip-${part}`

/** The parts that read in figures: an amount, a day. */
export const IN_FIGURES: ReadonlySet<Changable> = new Set(['amount', 'date', 'charged'])

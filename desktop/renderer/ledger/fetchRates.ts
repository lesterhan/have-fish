// The rules of fetching rates that every place shares: what a fetch's missed days say.

import { copy } from '../../copy'
import type { Missed } from '../../shared/commands'
import { day } from '../format'

/** What a fetch's missed days say: a code on any, else the last rate before them, else none. */
export function missedWords(missed: readonly Missed[], today: string): string {
  for (const one of missed) {
    if (one.why === 'RATES_NOT_FETCHED' || one.why === 'RATES_UNREADABLE') {
      return copy.errors.codes[one.why]
    }
  }
  const first = missed[0]
  if (first === undefined) return ''
  const days = missed.map((one) => day(one.date, today))
  const offers = missed.filter((one) => one.offer !== null)
  const offer = offers[0]?.offer
  if (offer === undefined || offer === null) return copy.reports.fetch.none(first.currency, days)
  return copy.reports.fetch.older(first.currency, day(offer.date, today), offer.rate)
}

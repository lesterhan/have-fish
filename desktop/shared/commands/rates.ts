// What writing, fetching or removing a rate asks of main: its input, and what it answers.

import { z } from 'zod'
import { date, typed } from './wire'

// One rate I typed: its day, its currency, and one of it in the home currency.
const aRate = z.strictObject({ date, currency: typed(8), rate: typed(64) })

// One day and currency a fetch asks the published rate of: one of it in the home currency.
const aDay = z.strictObject({ date, currency: typed(8) })

/** Whether each day and currency is in `rates` once. */
function eachOnce(rates: readonly { date: string; currency: string }[]): boolean {
  return new Set(rates.map((one) => `${one.date} ${one.currency}`)).size === rates.length
}

export const rateInputs = {
  /**
   * A rate I typed for a day: one of `currency` is `rate` of home, or with `fromHome`, one of home
   * is `rate` of `currency`, as the Currencies tab reads it.
   */
  'rate.write': z.strictObject({ ...aRate.shape, fromHome: z.literal(true).optional() }),
  /** Several rates I typed, written as one step: each day and currency once. */
  'rate.writeAll': z.strictObject({ rates: z.array(aRate).min(1).max(100).refine(eachOnce) }),
  /** Each day's published rate, as one step; last: a day with none in its week takes the last. */
  'rate.fetch': z.strictObject({
    days: z.array(aDay).min(1).max(200).refine(eachOnce),
    last: z.literal(true).optional(),
  }),
  /** A day's rate document taken out, typed or fetched, by its id. */
  'rate.remove': z.strictObject({ id: z.uuid() }),
}

/** A day a fetch wrote nothing for: its currency's refusal, or none published in its week. */
export type Missed = {
  date: string
  currency: string
  why: 'RATES_NOT_FETCHED' | 'RATES_UNREADABLE' | 'none'
  /** With none, the service's last rate before the day, which Use it fetches; else null. */
  offer: { date: string; rate: string } | null
}

/** A day a fetch wrote: its rate, one of its currency in home, and the day it was published. */
export type Fetched = { date: string; currency: string; rate: string; published: string }

export interface RateValues {
  /** The rate document, new or a new version of the day's. */
  'rate.write': { id: string }
  /** Each rate document, in the order the rates were given. */
  'rate.writeAll': { ids: string[] }
  /** Each rate fetched, by id and as written, then each day that got none, in the days' order. */
  'rate.fetch': { ids: string[]; fetched: Fetched[]; missed: Missed[] }
  /** The rate document removed. */
  'rate.remove': { id: string }
}

/** What an undo step of a rate is called. */
export type RateStep =
  | { action: 'writeRate'; currency: string; date: string }
  | { action: 'writeAllRates'; count: number }
  | { action: 'fetchRates'; count: number }
  | { action: 'removeRate'; currency: string; date: string }

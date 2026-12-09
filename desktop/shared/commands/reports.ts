// What a report asks of main: what went where over some days, what each currency cost me, and the
// rates it holds for a day.

import type { Mark } from '@have-fish/core/rate-for'
import { z } from 'zod'
import type { Money } from '../currency'
import { date } from './wire'

export const reportInputs = {
  /** What went to each category from `start` to `end`, both days in it. */
  'report.spending': z.strictObject({ start: date, end: date }),
  /** What each currency I hold cost me on `date`, as how much of it one of home bought. */
  'report.costs': z.strictObject({ date }),
  /** The arrivals `currency`'s cost on `date` comes from, oldest first. */
  'report.costRows': z.strictObject({ currency: z.string(), date }),
  /**
   * The rates the ledger holds for `currency` against home, and each day a spend, or money I
   * didn't buy held on `date`, needed one and had none: newest day first.
   */
  'report.dayRates': z.strictObject({ currency: z.string(), date }),
}

/** Why a spend's rate is a guess: its day and currency, and the day it borrowed from. */
export type Guess = {
  date: string
  currency: string
  /** The day borrowed from and its rate to four figures; null when there was none. */
  from: { date: string; rate: string } | null
  /** Its day is the one the money came: money I didn't buy takes that day's rate. */
  came?: true
}

/** The sure rate a spend took: its day, its currency, and one of it in home, to four figures. */
export type Used = { date: string; currency: string; rate: string }

/** One spend's money in one category, as a report sums it. */
export type ReportedSpend = {
  /** The transaction's id. */
  id: string
  /** Its name without the root (`food:coffee`); `''` for unsorted. */
  category: string
  amount: string
  /**
   * How good the rate it was converted at is: `exact` when it was in `currency`, or with no home.
   */
  mark: Mark
  /** Its day and currency when `mark` is borrowed or missing, and never else. */
  guess?: Guess
  /** Its day, currency and rate when `mark` is cost, mine or estimate, and never else. */
  used?: Used
  /**
   * Its own amount when `mark` is missing, or with no home, which `amount` couldn't count; never
   * else.
   */
  uncounted?: Money
}

/** One arrival the pane lists: what came, what it cost as written, and whether it weighs. */
export type CostRowWire = {
  /** The transaction it arrived in. */
  id: string
  date: string
  /** What arrived of the currency asked. */
  got: Money
  /** What it cost, as the transaction wrote it; null for money I didn't buy. */
  paid: Money | null
  /** What money I didn't buy was worth in home; absent for any other arrival. */
  worth?: Money & {
    /** The day whose rate it took, where not its own; null where it was. */
    from: string | null
  }
  /** A starting balance's. */
  start: boolean
  /** Whether it arrived at a known cost, so it weighs the rate. */
  costed: boolean
}

/** What a currency I hold cost me, as one of home in it, to four figures; null with no rate. */
export type HeldCostWire = {
  currency: string
  rate: string | null
  /** Its average holds money worth another day's rate; absent otherwise. */
  borrowed?: true
}

/** A rate the pane lists: its day, one of home in the currency asked, and where it came from. */
export type DayRateWire = {
  /** The rate document's. */
  id: string
  date: string
  /** One of home in the currency asked, to four figures: `0.6897`. */
  rate: string
  /** I typed it; else it was fetched. */
  typed: boolean
}

/** A day the pane's currency needed a rate and had none: what its Fetch asks for. */
export type DayGapWire = {
  /** `gap-` and its day: never a rate document's id. */
  id: string
  date: string
  /** The day whose rate it borrowed; null where no day has one. */
  from: string | null
}

export interface ReportValues {
  /**
   * In the home currency, `currency`, oldest day first: each spend in another currency at the best
   * rate there is, with its mark; one with none counts 0.00, marked `missing`, and says its own
   * amount. With no home, `currency` is null and every spend counts 0.00, exact, saying its own.
   */
  'report.spending': { currency: string | null; spent: ReportedSpend[] }
  /** What each currency I hold cost me on `date`, as how much of it one of home bought. */
  'report.costs': { costs: HeldCostWire[] }
  /** The arrivals `currency`'s cost on `date` comes from, oldest first. */
  'report.costRows': { rows: CostRowWire[] }
  /** The rates the ledger holds for `currency`, and the days it had none: newest first. */
  'report.dayRates': { rates: (DayRateWire | DayGapWire)[] }
}

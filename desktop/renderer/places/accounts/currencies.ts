// The Currencies tab's lines: what each currency I hold comes to, and what it cost me.

import { cents, format } from '@have-fish/core/money'
import { copy } from '../../../copy'
import type {
  Bridge,
  DayGapWire,
  DayRateWire,
  HeldCostWire,
  InputOf,
  ListedAccount,
} from '../../../shared/commands'
import { moneyParts, rateWords, todayIn } from '../../format'
import type { Ask } from '../../ledger/query'
import { wordsFor } from '../../ledger/refusals'
import { afterRemoving } from '../../ledger/selection'

/** One currency's line on the Currencies tab: its net, how many accounts hold it, and its rate. */
export type CurrencyLine = {
  currency: string
  /** The net across my accounts, above zero; `owed` says it was below. */
  cents: number
  owed: boolean
  /** How many accounts hold it. */
  count: number
  /** `report.costs`' text for it, or null where it has no rate. */
  rate: string | null
  /** Its rate takes another day's for money I didn't buy, so it is a guess; absent otherwise. */
  borrowed?: true
}

/**
 * Each currency but home my accounts hold, netted across them, by code, with its rate; every one
 * with no home.
 */
export function currencyLines(
  accounts: readonly ListedAccount[],
  home: string | null,
  costs: readonly HeldCostWire[],
): CurrencyLine[] {
  const nets = new Map<string, { cents: number; count: number }>()
  for (const account of accounts) {
    for (const held of account.balance) {
      if (held.currency === home) continue
      const net = nets.get(held.currency) ?? { cents: 0, count: 0 }
      net.cents += cents(held.amount)
      net.count += 1
      nets.set(held.currency, net)
    }
  }
  return [...nets]
    .filter(([, net]) => net.cents !== 0)
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([currency, net]) => {
      const cost = costs.find((one) => one.currency === currency)
      return {
        currency,
        cents: Math.abs(net.cents),
        owed: net.cents < 0,
        count: net.count,
        rate: cost?.rate ?? null,
        ...(cost?.borrowed ? { borrowed: cost.borrowed } : {}),
      }
    })
}

/** What a line holds, before its rate: `EUR · 130.00 across 2 accounts`. */
export function heldWords(line: CurrencyLine): string {
  const { figure } = moneyParts(format(line.cents), line.currency)
  return line.owed
    ? copy.accounts.currencies.owed(line.currency, figure, line.count)
    : copy.accounts.currencies.held(line.currency, figure, line.count)
}

/** The rate a line and its pane's title end with: `1 CAD = 0.8 EUR`, or `cost unknown`. */
export function costWords(line: CurrencyLine, home: string): string {
  return line.rate === null
    ? copy.accounts.currencies.unknown
    : rateWords(home, line.rate, line.currency)
}

/** What Currencies.svelte's query loads: what each currency cost me on `date`. */
export function loadCosts(ask: Ask<'report.costs'>, date: string) {
  return ask('report.costs', { date })
}

/** What CurrencyPane's query loads: the arrivals the picked currency's cost comes from. */
export function loadCostRows(
  ask: Ask<'report.costRows'>,
  input: { currency: string; date: string },
) {
  return ask('report.costRows', input)
}

/** A day rate as its row reads after its day: `1 CAD = 0.6897 EUR · fetched`. */
export function dayRateWords(entry: DayRateWire, home: string, currency: string): string {
  const words = copy.accounts.currencies.rates
  return `${rateWords(home, entry.rate, currency)} · ${entry.typed ? words.typed : words.fetched}`
}

/** What DayRates' query loads: the picked currency's rates, and its days with none, to today. */
export function loadDayRates(ask: Ask<'report.dayRates'>, currency: string) {
  return ask('report.dayRates', { currency, date: todayIn() })
}

/** What a day rate's field opens holding: its rate, or nothing on a day that has none. */
export const fieldValueOf = (entry: DayRateWire | DayGapWire): string =>
  'rate' in entry ? entry.rate : ''

/** Delete on a day rate: its rate removed and the row to make active next, or why it wasn't. */
export async function removeDayRate(
  bridge: Pick<Bridge, 'invoke'>,
  rates: readonly (DayRateWire | DayGapWire)[],
  id: string,
): Promise<{ ok: true; next: string | null } | { ok: false; words: string }> {
  // A day with no rate has none to take out: nothing is asked, and its row stays active.
  if (rates.some((row) => row.id === id && 'from' in row)) return { ok: true, next: id }
  const next = afterRemoving(rates, id)
  const removed = await bridge.invoke('rate.remove', { id })
  return removed.ok ? { ok: true, next } : { ok: false, words: wordsFor(removed) }
}

/**
 * Enter in a day rate's field: what's typed written as my rate for its day, one of home in
 * `currency`, and the id of the rate written, null where nothing was; or why it was refused.
 */
export async function saveDayRate(
  bridge: Pick<Bridge, 'invoke'>,
  entry: DayRateWire | DayGapWire,
  currency: string,
  value: string,
): Promise<{ ok: true; id: string | null } | { ok: false; words: string }> {
  // The shown rate is rounded and turned round, so writing it unchanged would change it; a day
  // with none shows nothing, so nothing typed writes nothing.
  if (value === fieldValueOf(entry)) return { ok: true, id: null }
  const answer = await bridge.invoke('rate.write', {
    date: entry.date,
    currency,
    rate: value,
    fromHome: true,
  })
  return answer.ok ? { ok: true, id: answer.value.id } : { ok: false, words: wordsFor(answer) }
}

/** The most days one rate.fetch takes: its schema's bound, which the window can't import. */
export const FETCH_MOST = 200

/** What the day rates' Fetch asks for: each day listed with none, newest first, as many as fit. */
export function daysToFetch(
  rows: readonly (DayRateWire | DayGapWire)[],
  currency: string,
): InputOf<'rate.fetch'>['days'] {
  return rows
    .flatMap((row) => ('from' in row ? [{ date: row.date, currency }] : []))
    .slice(0, FETCH_MOST)
}

/**
 * The day rates' notice: a load failure not yet dismissed, else a refused removal while no field is
 * open.
 */
export function dayRatesNotice(
  unloaded: string | null,
  dismissed: string | null,
  refused: string | null,
  open: boolean,
): string | null {
  if (unloaded !== null && unloaded !== dismissed) return unloaded
  return open ? null : refused
}

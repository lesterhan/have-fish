// The Currencies tab's lines: what each currency I hold comes to, and what it cost me.

import { cents, format } from '@have-fish/core/money'
import { copy } from '../../../copy'
import type { Bridge, DayRateWire, ListedAccount } from '../../../shared/commands'
import { moneyParts, rateWords } from '../../format'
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
}

/** Each currency but home my accounts hold, netted across them, by code, with its rate. */
export function currencyLines(
  accounts: readonly ListedAccount[],
  home: string,
  costs: readonly { currency: string; rate: string | null }[],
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
    .map(([currency, net]) => ({
      currency,
      cents: Math.abs(net.cents),
      owed: net.cents < 0,
      count: net.count,
      rate: costs.find((cost) => cost.currency === currency)?.rate ?? null,
    }))
}

/** A line as it reads: `EUR · 130.00 across 2 accounts · 1 CAD = 0.8 EUR`. */
export function lineWords(line: CurrencyLine, home: string): string {
  const { figure } = moneyParts(format(line.cents), line.currency)
  const held = line.owed
    ? copy.accounts.currencies.owed(line.currency, figure, line.count)
    : copy.accounts.currencies.held(line.currency, figure, line.count)
  const rate =
    line.rate === null
      ? copy.accounts.currencies.unknown
      : rateWords(home, line.rate, line.currency)
  return `${held} · ${rate}`
}

/** A line as its pane's title: `EUR · 1 CAD = 0.7619 EUR`, or `EUR · cost unknown`. */
export function titleWords(line: CurrencyLine, home: string): string {
  const rate =
    line.rate === null
      ? copy.accounts.currencies.unknown
      : rateWords(home, line.rate, line.currency)
  return copy.accounts.currencies.title(line.currency, rate)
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

/** What DayRates' query loads: the rates the ledger holds for the picked currency. */
export function loadDayRates(ask: Ask<'report.dayRates'>, currency: string) {
  return ask('report.dayRates', { currency })
}

/** Delete on a day rate: its rate removed and the row to make active next, or why it wasn't. */
export async function removeDayRate(
  bridge: Pick<Bridge, 'invoke'>,
  rates: readonly DayRateWire[],
  id: string,
): Promise<{ ok: true; next: string | null } | { ok: false; words: string }> {
  const next = afterRemoving(rates, id)
  const removed = await bridge.invoke('rate.remove', { id })
  return removed.ok ? { ok: true, next } : { ok: false, words: wordsFor(removed) }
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

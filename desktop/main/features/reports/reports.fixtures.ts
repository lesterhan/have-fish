// The shared builder the reports tests use: a ledger with a clock, and the writers and readers over it.

import { randomUUID } from 'node:crypto'
import type { RateDoc, TransactionDoc } from '@have-fish/core/documents'
import type { InputOf } from '../../../shared/commands'
import { contextFor, type Time } from '../../context'
import { applyLocal } from '../../ledger/apply'
import { anAccount, aRate, MANUAL, NOW, ok, tempLedger, withHome } from '../../ledger/fixtures'
import { addAccount } from '../accounts/accounts'
import { chooseHome } from '../home/home'
import { writeSpend } from '../spends/spends'
import { dayRatesIn, heldCostRowsIn, heldCostsIn, spendingIn } from './reports'

export function setup() {
  const ledger = withHome(tempLedger())
  let now = NOW
  const clock: Time = { now: () => now, timeZone: () => 'UTC' }
  const ctx = contextFor({ ledger, announce: () => {}, time: clock })
  /** The clock stands at `date` for what the app writes next. */
  const on = (date: string) => {
    now = Date.parse(`${date}T12:00:00Z`)
  }
  /** A spend from `from` (the wallet when left out) to a category, or to an account of mine. */
  const spend = (
    amount: string,
    to: string | { account: string },
    date = '2026-10-29',
    from: string | null = null,
  ) =>
    ok(
      writeSpend(ctx, {
        amount,
        description: '',
        to: typeof to === 'string' ? { category: to } : to,
        from,
        date,
      }),
    ).id
  const week = (start = '2026-10-26', end = '2026-11-01') =>
    ok(spendingIn(ledger.db, { start, end }))
  /** Each spend as `category amount`, and `''` for unsorted. */
  const lines = (start?: string, end?: string) =>
    week(start, end).spent.map((s) => `${s.category} ${s.amount}`)
  /** An account the app makes, kept to `currency`, with `start` and its `cost` when given. */
  const account = (
    name: string,
    kind: InputOf<'account.add'>['kind'],
    currency: string,
    start = '',
    cost = '',
  ) => ({ id: ok(addAccount(ctx, { name, kind, currency, start, cost })).id, currency })
  /** The account every exchange here goes through, as the app writes one. */
  const via = anAccount({ path: 'equity:conversion', kind: 'conversion' })
  ok(applyLocal(ledger, [via], NOW))
  /** `paid` from `from` into `got` in `to` on `date`: the four postings an exchange has. */
  const exchange = (
    date: string,
    from: { id: string; currency: string },
    paid: string,
    to: { id: string; currency: string },
    got: string,
  ) => {
    const doc: TransactionDoc = {
      type: 'transaction',
      id: randomUUID(),
      date,
      description: 'Exchange',
      postings: [
        { accountId: from.id, amount: `-${paid}`, currency: from.currency },
        { accountId: via.id, amount: paid, currency: from.currency },
        { accountId: via.id, amount: `-${got}`, currency: to.currency },
        { accountId: to.id, amount: got, currency: to.currency },
      ],
      ruleId: null,
      deletedAt: null,
      origin: MANUAL,
    }
    ok(applyLocal(ledger, [doc], NOW))
    return doc.id
  }
  /** A rate document: typed, unless it says it was fetched. */
  const rate = (fields: Partial<RateDoc>) => ok(applyLocal(ledger, [aRate(fields)], NOW))
  /** The home currency the ledger reads, chosen as Settings chooses it. */
  const home = (currency: string | null) => ok(chooseHome(ctx, { currency }))
  /** Income of `amount` into `to` on `date`: money I didn't buy. */
  const earn = (amount: string, to: { id: string }, date: string) =>
    ok(
      writeSpend(ctx, {
        amount,
        description: '',
        from: { income: 'gifts' },
        to: { account: to.id },
        date,
      }),
    ).id
  /** What each currency cost me on `date`. */
  const costs = (date: string) => ok(heldCostsIn(ledger.db, { date }))
  /** The arrivals `currency`'s cost on `date` comes from. */
  const costRows = (currency: string, date: string) =>
    ok(heldCostRowsIn(ledger.db, { currency, date }))
  /** The day rates on a day after every one these tests write. */
  const dayRates = (currency: string, date = '2026-12-31') =>
    ok(dayRatesIn(ledger.db, { currency, date }))
  return {
    ledger,
    ctx,
    spend,
    week,
    lines,
    account,
    exchange,
    rate,
    home,
    earn,
    costs,
    costRows,
    dayRates,
    on,
  }
}

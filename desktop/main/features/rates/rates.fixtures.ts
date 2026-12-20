// The shared builders the rates tests use: a ledger with a clock, and the helpers the tests hold over it.

import { failure } from '@have-fish/core/outcome'
import type { Log } from '../../commands/run'
import { contextFor, type Time } from '../../context'
import { NOW, ok, tempLedger, withHome } from '../../ledger/fixtures'
import { getDocument } from '../../ledger/store'
import type { PublishedRate, RateAsk, RatePair, RateSource } from '../../rate-source'
import { addAccount } from '../accounts/accounts'
import { spendingIn } from '../reports/reports'
import { writeSpend } from '../spends/spends'

const HOUR = 3_600_000

export const refusal = (outcome: { ok: boolean; failure?: unknown }) =>
  outcome.ok ? null : outcome.failure

/** A day and currency a fetch asks the published rate of. */
export const day = (date: string, currency = 'JPY') => ({ date, currency })

/** The edge's log, its lines kept as main writes them. */
export function aLog() {
  const info: string[] = []
  const error: string[] = []
  const log: Log = {
    info: (line) => info.push(line),
    error: (line) => error.push(line),
  }
  return { log, info, error }
}

export function setup(
  book: Record<string, readonly PublishedRate[] | null | 'unread'> = {},
  ends: Record<string, string | null | 'refused'> = {},
) {
  const ledger = withHome(tempLedger())
  let now = NOW
  const clock: Time = { now: () => now, timeZone: () => 'UTC' }
  const asks: RateAsk[] = []
  const lastDays: RatePair[] = []
  let held: Promise<void> | null = null
  let heldFor: 'rates' | 'lastDay' | null = null
  /** Waits for the hold, where it holds this kind of ask: every kind with none, as on main. */
  const heldHere = async (kind: 'rates' | 'lastDay') => {
    if (held !== null && (heldFor === null || heldFor === kind)) await held
  }
  /** What it published, by currency: null and 'unread' refuse, a code it lacks has none. */
  const rateSource: RateSource = {
    async rates(ask) {
      asks.push(ask)
      await heldHere('rates')
      const rates = book[ask.from]
      if (rates === undefined) return { ok: true, value: [] }
      if (rates === null) return failure('RATES_NOT_FETCHED')
      if (rates === 'unread') return failure('RATES_UNREADABLE')
      return {
        ok: true,
        value: rates.filter((one) => one.date >= ask.start && one.date <= ask.end),
      }
    },
    async lastDay(pair) {
      lastDays.push(pair)
      await heldHere('lastDay')
      const end = ends[pair.from]
      if (end === 'refused') return failure('RATES_NOT_FETCHED')
      return { ok: true, value: end ?? null }
    },
  }
  /** Holds the stand-in's answers until the function it returns is called: `which` kind, or all. */
  const hold = (which?: 'rates' | 'lastDay') => {
    const gate = Promise.withResolvers<void>()
    held = gate.promise
    heldFor = which ?? null
    return () => gate.resolve()
  }
  const ctx = contextFor({ ledger, announce: () => {}, time: clock, rateSource })
  /** The rate document stored under `id`, as the ledger holds it. */
  const stored = (id: string) => {
    const found = getDocument(ledger.db, 'rate', id)
    if (found === null) throw new Error(`no rate ${id}`)
    return found.doc
  }
  /** How many rows a table holds. */
  const count = (table: string) => ledger.db.prepare(`SELECT count(*) FROM ${table}`).pluck().get()
  /** The 4.20 GBP spend from a wallet kept to GBP, on `date`: 5 November unless given. */
  const gbpSpend = (date = '2026-11-05') => {
    const wallet = ok(addAccount(ctx, { name: 'cash:gbp', kind: 'cash', currency: 'GBP' })).id
    return ok(
      writeSpend(ctx, {
        amount: '4.20',
        description: '',
        to: { category: 'food' },
        from: wallet,
        date,
      }),
    ).id
  }
  /** The week's spending, Tuesday the 3rd of November to Monday the 9th. */
  const week = () => ok(spendingIn(ledger.db, { start: '2026-11-03', end: '2026-11-09' }))
  /** An hour on, so the next write is a later version. */
  const later = () => {
    now += HOUR
  }
  return { ctx, stored, count, gbpSpend, week, later, asks, lastDays, hold }
}

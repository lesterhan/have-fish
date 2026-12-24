// The reports feature at ten years: the week shown and the week before, and a traveller’s two weeks.

import { afterAll, describe, expect, test } from 'vitest'
import { applyLocal } from '../../ledger/apply'
import { aLedgerOf, aRate, NOW, ok, openTempLedger, recorded } from '../../ledger/fixtures'
import { timedUnder } from '../../ledger/timed.fixtures'
import { dayRatesIn, spendingIn } from './reports'

describe('the week shown and the week before, at ten years', { timeout: 120_000 }, () => {
  const temp = openTempLedger()
  afterAll(temp.dispose)
  const ledger = aLedgerOf(50_000, temp.ledger)
  /** Reports asks for both weeks after each load or change, together. */
  const weeks = [
    { start: '2026-10-26', end: '2026-11-01' },
    { start: '2026-10-19', end: '2026-10-25' },
  ]
  const week = (start: string, end: string) => ok(spendingIn(ledger.db, { start, end }))

  /** The home currency's one read, by its primary key, that each week's statement now follows. */
  const HOME = ['SEARCH settings USING INDEX sqlite_autoindex_settings_1 (id=?)']
  /** What a week's postings read, and the order it puts them in. */
  const WEEK = [
    'SEARCH transactions USING COVERING INDEX transactions_listed (date>? AND date<?)',
    'SEARCH postings USING INDEX sqlite_autoindex_postings_1 (transactionId=?)',
    'SEARCH accounts USING INDEX sqlite_autoindex_accounts_1 (id=?)',
    'USE TEMP B-TREE FOR LAST 2 TERMS OF ORDER BY',
  ]

  test('both weeks together take under 20 ms, and each reads the date index', () => {
    let ran: ReturnType<typeof recorded> = []
    // Measured at about 1.2 ms together. Loose for a slow runner.
    timedUnder(20, () => {
      ran = recorded(() => {
        for (const { start, end } of weeks) expect(week(start, end).spent.length).toBeGreaterThan(0)
      })
      return ran.reduce((sum, r) => sum + r.ms, 0)
    })

    const plans = ran.map(({ sql, args }) =>
      ledger.db
        .prepare<unknown[], { detail: string }>(`EXPLAIN QUERY PLAN ${sql}`)
        .all(...args)
        .map((row) => row.detail),
    )
    expect(plans).toEqual([HOME, WEEK, HOME, WEEK])
  })
})

describe('a traveller’s two weeks, at ten years', { timeout: 120_000 }, () => {
  const temp = openTempLedger()
  afterAll(temp.dispose)
  const ledger = aLedgerOf(50_000, temp.ledger, 'traveller')
  /** Both weeks are in a trip, so each holds spends the week has to convert. */
  const weeks = [
    { start: '2026-10-26', end: '2026-11-01' },
    { start: '2026-10-19', end: '2026-10-25' },
  ]
  const week = (start: string, end: string) => ok(spendingIn(ledger.db, { start, end }))
  /** Both weeks, as the window's load asks them, each holding a spend in another currency. */
  const both = () => {
    for (const { start, end } of weeks) {
      expect(week(start, end).spent.some((s) => s.mark !== 'exact')).toBe(true)
    }
  }
  /** How long `run` takes in ms, all of it: recorded() would time only its SQL. */
  const msOf = (run: () => unknown) => {
    const began = performance.now()
    run()
    return performance.now() - began
  }
  const today = new Date(NOW).toISOString().slice(0, 10)
  /** Asks the day rates of `currency` on NOW's day, and checks that call answered some. */
  const hasRates = (currency: string) =>
    expect(ok(dayRatesIn(ledger.db, { currency, date: today })).rates.length).toBeGreaterThan(0)

  test('both weeks after a write take under 2,000 ms', () => {
    // Measured on a quiet laptop at about 180 ms after a write. Loose for a slow runner.
    timedUnder(2_000, () => {
      ok(applyLocal(ledger, [aRate()], NOW))
      return msOf(both)
    })
  })

  test('both weeks with the reading kept take under half the read that made it', () => {
    ok(applyLocal(ledger, [aRate()], NOW))
    const read = msOf(both)
    const reused = msOf(both)

    // About 1 ms against 170 on a quiet laptop. Half the read, so a slow runner slows both sides.
    expect(reused).toBeLessThan(read / 2)
  })

  test('the day rates after a write take under 2,000 ms', () => {
    // Measured on a quiet laptop at about 210 ms after a write. Loose for a slow runner.
    timedUnder(2_000, () => {
      ok(applyLocal(ledger, [aRate()], NOW))
      return msOf(() => hasRates('USD'))
    })
  })

  test('the day rates with the reading kept take under half the read that made it', () => {
    ok(applyLocal(ledger, [aRate()], NOW))
    const read = msOf(() => hasRates('USD'))
    const reused = msOf(() => hasRates('EUR'))

    // About 13 ms against 180 on a quiet laptop, 62 against 600 on CI's runner: the share holds.
    expect(reused).toBeLessThan(read / 2)
  })
})

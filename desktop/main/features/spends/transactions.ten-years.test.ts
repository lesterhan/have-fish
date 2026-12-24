import { addDays } from '@have-fish/core/calendar-date'
import { describe, expect, test } from 'vitest'
import { applyLocal } from '../../ledger/apply'
import { aBalanceCheck } from '../../ledger/balance-checks.fixtures'
import { aLedgerOf, NOW, ok } from '../../ledger/fixtures'
import { liveAccountAt } from '../../ledger/store'
import { timedUnder } from '../../ledger/timed.fixtures'
import { checksAtTenYears, joinedPairsAtTenYears } from './checks.fixtures'
import {
  daysOfTransactions,
  listTransactions,
  pageOfTransactions,
  positionOf,
} from './transactions'

describe('at ten years', { timeout: 60_000 }, () => {
  test('the last page and a far position, quickly, over 50,000', () => {
    // Two starting balances, as well as the spends.
    const ledger = aLedgerOf(49_998)
    const last = listTransactions(ledger.db).at(-1)
    pageOfTransactions(ledger.db, { from: 49_900, limit: 100 })
    positionOf(ledger.db, last?.id as string)
    // Measured at about 15 ms; the bound is loose so a slow runner doesn't fail it.
    timedUnder(250, () => {
      const started = performance.now()
      const page = pageOfTransactions(ledger.db, { from: 49_900, limit: 100 })
      const at = positionOf(ledger.db, last?.id as string)
      const took = performance.now() - started
      expect(page.total).toBe(50_000)
      expect(page.rows.at(-1)).toEqual(last)
      expect(at).toBe(49_999)
      return took
    })
  })

  test('a page with 1,200 checks at ten years reads them on its days, quickly', () => {
    const ledger = aLedgerOf(49_998)
    const newest = checksAtTenYears(ledger)

    // Warm the statements before timing the three pages.
    pageOfTransactions(ledger.db, { from: 0, limit: 100 })
    pageOfTransactions(ledger.db, { from: 25_000, limit: 100 })
    pageOfTransactions(ledger.db, { from: 49_900, limit: 100 })
    // Measured at about 37 ms warm, most of it the middle page; the bound is loose so a slow
    // runner doesn't fail it.
    timedUnder(250, () => {
      const started = performance.now()
      const first = pageOfTransactions(ledger.db, { from: 0, limit: 100 })
      const middle = pageOfTransactions(ledger.db, { from: 25_000, limit: 100 })
      const last = pageOfTransactions(ledger.db, { from: 49_900, limit: 100 })
      const took = performance.now() - started
      const onPage = (page: typeof first) => page.nets.flatMap((d) => d.checks)
      expect(onPage(first)).toHaveLength(4)
      expect(onPage(middle)).toHaveLength(2)
      expect(onPage(last)).toHaveLength(4)
      expect(onPage(first).every((c) => c.date === newest || c.date === addDays(newest, -6))).toBe(
        true,
      )
      return took
    })
  })

  test('a day with only a check reads on the days and the first page, at ten years', () => {
    const ledger = aLedgerOf(49_998)
    const newest = checksAtTenYears(ledger)
    const chequing = liveAccountAt(ledger.db, 'assets:chequing')
    if (chequing === undefined) throw new Error('no accounts')
    const quiet = Array.from({ length: 30 }, (_, i) =>
      aBalanceCheck(chequing, { date: addDays(newest, i + 1), amount: '0' }),
    )
    ok(applyLocal(ledger, quiet, NOW))
    // Warm the statements before timing the two reads.
    daysOfTransactions(ledger.db)
    pageOfTransactions(ledger.db, { from: 0, limit: 100 })
    // Measured at about 24 ms warm; the bound is loose so a slow runner doesn't fail it.
    timedUnder(100, () => {
      const started = performance.now()
      const days = daysOfTransactions(ledger.db)
      const page = pageOfTransactions(ledger.db, { from: 0, limit: 100 })
      const took = performance.now() - started
      expect(days.slice(0, 30).map((d) => d.count)).toEqual(Array.from({ length: 30 }, () => 0))
      expect(days.filter((d) => d.count === 0)).toHaveLength(30)
      expect(days.at(-1)?.count).toBeGreaterThan(0)
      const quietDates = new Set(quiet.map((c) => c.date))
      expect(page.nets.filter((d) => quietDates.has(d.date))).toHaveLength(30)
      expect(page.nets.filter((d) => quietDates.has(d.date)).every((d) => d.net.length === 0)).toBe(
        true,
      )
      return took
    })
  })

  test('a page with 1,200 checks and 600 joined pairs at ten years reads quickly', () => {
    const ledger = aLedgerOf(49_998)
    const newest = checksAtTenYears(ledger)
    joinedPairsAtTenYears(ledger, newest)

    pageOfTransactions(ledger.db, { from: 0, limit: 100 })
    pageOfTransactions(ledger.db, { from: 25_000, limit: 100 })
    pageOfTransactions(ledger.db, { from: 49_900, limit: 100 })
    // Measured at review: about 66 ms warm, about 61 ms with main's statement on the same
    // ledger, and 37 on the neighbour's ledger with no dated postings; the joined pairs move
    // checks onto the middle page, which costs more than the correction does. The 250 ms bound
    // is loose so a slow runner doesn't fail it.
    timedUnder(250, () => {
      const started = performance.now()
      const first = pageOfTransactions(ledger.db, { from: 0, limit: 100 })
      const middle = pageOfTransactions(ledger.db, { from: 25_000, limit: 100 })
      const last = pageOfTransactions(ledger.db, { from: 49_900, limit: 100 })
      const took = performance.now() - started
      expect(first.total).toBe(50_600)
      expect(middle.rows.length).toBeGreaterThan(0)
      expect(last.rows.length).toBeGreaterThan(0)
      return took
    })
  })
})

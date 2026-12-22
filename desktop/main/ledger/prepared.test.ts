// Once each query has run, the ledger's work prepares no more SQL: every statement is built once
// per open file and reused.

import { describe, expect, test, vi } from 'vitest'
import { contextFor } from '../context'
import { loadClock, saveClock } from '../db/clock'
import type { Ledger } from '../db/ledger'
import { checksOn, writeCheck } from '../features/spends/checks'
import { editSpend, writeSpend } from '../features/spends/spends'
import { listTransactions } from '../features/spends/transactions'
import { countTransactionsUsing, currenciesPostedTo } from './account-checks'
import { applyLocal, applyReceived } from './apply'
import { aBalanceCheck } from './balance-checks.fixtures'
import { anAccount, aSpend, NOW, ok, tempLedger, tombstoneOf, withHome } from './fixtures'
import { acknowledge, enqueue, queued, supersede } from './outbox'
import { getDocument, heldIds, liveAccountAt, pendingReferences, putDocument } from './store'

/** How many statements `work` prepares, the second time it runs. */
function preparedOnSecondRun(ledger: Ledger, work: () => void): number {
  work()
  const prepare = vi.spyOn(ledger.db, 'prepare')
  try {
    work()
    return prepare.mock.calls.length
  } finally {
    prepare.mockRestore()
  }
}

const VERSION = { wallMs: NOW, counter: 0, deviceId: '0123456789abcdef' }

describe('a warmed ledger prepares no SQL', () => {
  test('in the store', () => {
    const ledger = tempLedger()
    const cash = anAccount()
    const food = anAccount({ path: 'expenses:food', kind: 'category' })
    const spend = aSpend(cash.id, food.id)

    const prepared = preparedOnSecondRun(ledger, () => {
      putDocument(ledger.db, { doc: cash, version: VERSION })
      putDocument(ledger.db, { doc: spend, version: VERSION })
      putDocument(ledger.db, { doc: tombstoneOf(spend), version: VERSION })
      getDocument(ledger.db, 'account', cash.id)
      getDocument(ledger.db, 'transaction', spend.id)
      heldIds(ledger.db, [spend.id])
      countTransactionsUsing(ledger.db, cash.id)
      currenciesPostedTo(ledger.db, cash.id)
      pendingReferences(ledger.db)
      liveAccountAt(ledger.db, 'assets:cash')
    })

    expect(prepared).toBe(0)
  })

  test('in the outbox and the clock', () => {
    const ledger = tempLedger()
    const cash = anAccount()

    const prepared = preparedOnSecondRun(ledger, () => {
      enqueue(ledger.db, { doc: cash, version: VERSION })
      acknowledge(
        ledger.db,
        queued(ledger.db, 10).map((r) => r.rowId),
      )
      enqueue(ledger.db, { doc: cash, version: VERSION })
      supersede(ledger.db, 'account', cash.id)
      saveClock(ledger.db, loadClock(ledger.db))
    })

    expect(prepared).toBe(0)
  })

  // Every query a save or a receive makes: the checks on accounts, a lock, a deletion, a check.
  test('in a save and a receive', () => {
    const ledger = tempLedger()
    const cash = anAccount({ currency: 'CAD' })
    const food = anAccount({ path: 'expenses:food', kind: 'category' })
    const spare = anAccount({ path: 'expenses:spare', kind: 'category' })
    const bank = anAccount({ path: 'assets:bank' })
    const child = anAccount({ path: 'assets:bank:cad' })
    ok(applyLocal(ledger, [cash, food, spare, bank, child], NOW))
    let wallMs = NOW
    let day = 0

    const prepared = preparedOnSecondRun(ledger, () => {
      const spend = aSpend(cash.id, food.id)
      const ownSpend = aSpend(bank.id, food.id)
      // Unlocked, then locked again, so the lock is checked on every run, not just the first.
      const relock = [
        { ...food, currency: null },
        { ...food, currency: 'CAD' },
      ]
      // A new check each run, on a parent with a live child and a spend of its own, so its put,
      // get and the child query are prepared once.
      day += 1
      const date = new Date(NOW + day * 86_400_000).toISOString().slice(0, 10)
      const check = aBalanceCheck(bank.id, { date })
      ok(applyLocal(ledger, [spend, ownSpend, ...relock, { ...spare, deletedAt: NOW }, check], NOW))
      wallMs += 1000
      const edit = { ...spend, description: 'Edited there' }
      const there = { wallMs, counter: 0, deviceId: 'f0e1d2c3b4a59687' }
      expect(applyReceived(ledger, [{ doc: edit, version: there }], wallMs).refused).toEqual([])
    })

    expect(prepared).toBe(0)
  })

  test('in writing down a spend, editing it, and listing them', () => {
    const ledger = withHome(tempLedger())
    const ctx = contextFor({
      ledger,
      announce: () => {},
      time: { now: () => NOW, timeZone: () => 'UTC' },
    })
    let n = 0

    const prepared = preparedOnSecondRun(ledger, () => {
      const { id } = ok(writeSpend(ctx, { amount: '4.50', description: 'Coffee' }))
      n += 1
      ok(editSpend(ctx, { id, amount: String(n), description: 'Tea' }))
      listTransactions(ledger.db)
    })

    expect(prepared).toBe(0)
  })

  test('in writing a balance check and reading the checks', () => {
    const ledger = withHome(tempLedger())
    const ctx = contextFor({
      ledger,
      announce: () => {},
      time: { now: () => NOW, timeZone: () => 'UTC' },
    })
    const chequing = anAccount({ path: 'assets:chequing', kind: 'bank' })
    ok(applyLocal(ledger, [chequing], NOW))
    let day = 0

    const prepared = preparedOnSecondRun(ledger, () => {
      day += 1
      const date = `2026-10-0${day}`
      ok(writeCheck(ctx, { accountId: chequing.id, date, amount: '0' }))
      checksOn(ledger.db, [date])
      listTransactions(ledger.db)
    })

    expect(prepared).toBe(0)
  })
})

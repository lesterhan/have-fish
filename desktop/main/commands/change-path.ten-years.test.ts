// Every query the window's load runs after a change, at ten years: its plan, pinned, and the time
// the load takes. A new index can change the plan of a query nobody touched (see #608).

import { afterAll, describe, expect, test } from 'vitest'
import type { CommandName } from '../../shared/commands'
import { contextFor } from '../context'
import { aLedgerOf, NOW, openTempLedger, recorded } from '../ledger/fixtures'
import { timedUnder } from '../ledger/timed.fixtures'
import { runCommand } from './run'

/** What the window asks for after each change: `renderer/ledger/ledger.ts`'s load. */
const LOAD: [CommandName, unknown][] = [
  ['account.list', {}],
  ['spend.assumedFrom', {}],
  ['transaction.days', {}],
  ['transaction.page', { from: 0, limit: 100 }],
  ['transaction.get', { ids: ['00000000-0000-4000-8000-000000000000'] }],
]

describe('the load after a change, at ten years', { timeout: 120_000 }, () => {
  const temp = openTempLedger()
  afterAll(temp.dispose)
  const ledger = aLedgerOf(50_000, temp.ledger)
  const ctx = contextFor({
    ledger,
    announce: () => {},
    time: { now: () => NOW, timeZone: () => 'UTC' },
  })
  const log = { info() {}, error() {} }
  const load = () =>
    recorded(() => {
      for (const [name, input] of LOAD) expect(runCommand(ctx, name, input, log).ok).toBe(true)
    })
  load()

  test('each query reads an index, and only the one-row meta, the counts, the days, the balances and the checks read one whole', () => {
    const plans = load().map(({ sql, args }) =>
      ledger.db
        .prepare<unknown[], { detail: string }>(`EXPLAIN QUERY PLAN ${sql}`)
        .all(...args)
        .map((row) => row.detail),
    )
    expect(plans).toEqual([
      // account.list: the starting balances, from the opening account out. The sort is of those.
      // The opening leg's row is read for what a start cost: one row a start, never one a spend.
      [
        'SCAN opening_account',
        'SEARCH opening_leg USING INDEX postings_account_transaction (accountId=?)',
        'SEARCH transactions USING INDEX sqlite_autoindex_transactions_1 (id=?)',
        'SEARCH postings USING INDEX sqlite_autoindex_postings_1 (transactionId=?)',
        'USE TEMP B-TREE FOR ORDER BY',
      ],
      // Each account's balance: the one index that covers it, whole.
      ['SCAN postings USING COVERING INDEX postings_account_balance'],
      // What waits for its charge: each account kept to a currency, then its zero legs by index.
      [
        'SCAN accounts',
        'SEARCH zero_leg USING INDEX postings_account_balance (accountId=? AND currency=? AND amountCents=?)',
        'SEARCH transactions USING INDEX sqlite_autoindex_transactions_1 (id=?)',
        'SEARCH postings USING INDEX sqlite_autoindex_postings_1 (transactionId=?)',
        'SEARCH leg_account USING INDEX sqlite_autoindex_accounts_1 (id=?)',
      ],
      // The accounts I have: a few dozen rows.
      ['SCAN accounts'],
      // spend.assumedFrom: the wallet, by its path.
      ['SEARCH accounts USING INDEX accounts_path_key (pathKey=?)', 'USE TEMP B-TREE FOR ORDER BY'],
      // transaction.days: each day's count, along the list's index, whose first column is the day.
      ['SCAN transactions USING COVERING INDEX transactions_listed'],
      // The empty days it brings: each day with a live check on a live account, the checks read
      // whole (no index there, as the checks read is), joined to the accounts by their key.
      [
        'SCAN c',
        'SEARCH a USING INDEX sqlite_autoindex_accounts_1 (id=?)',
        'USE TEMP B-TREE FOR DISTINCT',
      ],
      // transaction.page: a page along the list's index, its total, its postings, and its days'
      // nets. Their sort is of the page's days' rows.
      ['SCAN transactions USING INDEX transactions_listed'],
      ['SCAN transactions USING COVERING INDEX transactions_listed'],
      // This ledger's device id, to say whether each row was made here: one row.
      ['SCAN meta'],
      [
        'SEARCH p USING INDEX sqlite_autoindex_postings_1 (transactionId=?)',
        'LIST SUBQUERY 1',
        'SCAN json_each VIRTUAL TABLE INDEX 1:',
        'SEARCH a USING INDEX sqlite_autoindex_accounts_1 (id=?) LEFT-JOIN',
      ],
      // The page's joined bank rows: by the joined index, each one's import and account by key.
      [
        'SEARCH r USING INDEX transactions_joined_into (joinedInto=?)',
        'LIST SUBQUERY 1',
        'SCAN json_each VIRTUAL TABLE INDEX 1:',
        'SEARCH i USING INDEX sqlite_autoindex_imports_1 (id=?)',
        'SEARCH a USING INDEX sqlite_autoindex_accounts_1 (id=?)',
      ],
      // The empty days its rows carry: the same check days read whole, by account's key.
      [
        'SCAN c',
        'SEARCH a USING INDEX sqlite_autoindex_accounts_1 (id=?)',
        'USE TEMP B-TREE FOR DISTINCT',
      ],
      [
        'SEARCH t USING COVERING INDEX transactions_listed (date=?)',
        'LIST SUBQUERY 1',
        'SCAN json_each VIRTUAL TABLE INDEX 1:',
        'SEARCH p USING INDEX sqlite_autoindex_postings_1 (transactionId=?)',
        'SEARCH a USING INDEX sqlite_autoindex_accounts_1 (id=?)',
        'USE TEMP B-TREE FOR GROUP BY',
      ],
      // A day's balance checks: the checks read whole (no index, about 1,200 rows at ten years);
      // each one counts the transactions after its day and the ledger's (read whole, once), then
      // sums the fewer: its account's balance less what came after, or what came on or before,
      // plus what the dated postings' sums read through postings_dated.
      [
        'SCAN c',
        'LIST SUBQUERY 7',
        'SCAN json_each VIRTUAL TABLE INDEX 1:',
        'CREATE BLOOM FILTER',
        'SEARCH a USING INDEX sqlite_autoindex_accounts_1 (id=?)',
        'CORRELATED SCALAR SUBQUERY 1',
        'SEARCH transactions USING COVERING INDEX transactions_listed (date>?)',
        'SCALAR SUBQUERY 2',
        'SCAN transactions USING COVERING INDEX transactions_listed',
        'CORRELATED SCALAR SUBQUERY 3',
        'SEARCH postings USING COVERING INDEX postings_account_balance (accountId=? AND currency=?)',
        'CORRELATED SCALAR SUBQUERY 4',
        'SEARCH t USING COVERING INDEX transactions_listed (date>?)',
        'SEARCH p USING INDEX postings_account_transaction (accountId=? AND transactionId=?)',
        'CORRELATED SCALAR SUBQUERY 5',
        'SEARCH t USING COVERING INDEX transactions_listed (date<?)',
        'SEARCH p USING INDEX postings_account_transaction (accountId=? AND transactionId=?)',
        'CORRELATED SCALAR SUBQUERY 6',
        'SEARCH p USING INDEX postings_dated (accountId=? AND currency=? AND date>?)',
        'SEARCH t USING INDEX sqlite_autoindex_transactions_1 (id=?)',
        'USE TEMP B-TREE FOR ORDER BY',
      ],
      // transaction.get: the kept rows, by id.
      [
        'SEARCH transactions USING INDEX sqlite_autoindex_transactions_1 (id=?)',
        'LIST SUBQUERY 1',
        'SCAN json_each VIRTUAL TABLE INDEX 1:',
      ],
    ])
  })

  test('the whole load is quick', () => {
    // Measured at about 9 ms warm, with no check in its ledger so the two check reads scan an empty
    // table; loose for a slow runner.
    timedUnder(80, () => load().reduce((sum, r) => sum + r.ms, 0))
  })
})

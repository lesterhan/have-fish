import { describe, expect, test } from 'vitest'
import type { Ledger } from '../../db/ledger'
import { aLedgerOf, recorded } from '../../ledger/fixtures'
import { timedUnder } from '../../ledger/timed.fixtures'
import { listPaths } from './paths'

describe('at ten years', { timeout: 120_000 }, () => {
  test('every path comes from an index read, in one pass, quickly', () => {
    const ledger: Ledger = aLedgerOf(50_000)
    listPaths(ledger.db)
    // About 70 ms warm; loose for a cold or busy runner. It is paid once per change, not once
    // per focus.
    timedUnder(500, () => {
      const started = performance.now()
      const paths = listPaths(ledger.db)
      const took = performance.now() - started
      expect(paths.length).toBeGreaterThan(5)
      expect(paths.every((p) => p.lastUsed !== null)).toBe(true)
      return took
    })

    // The statement that ran, so the pinned plan is of the query that ships.
    const plan = recorded(() => listPaths(ledger.db)).map(({ sql }) =>
      ledger.db
        .prepare<[], { detail: string }>(`EXPLAIN QUERY PLAN ${sql}`)
        .all()
        .map((row) => row.detail),
    )
    expect(plan).toEqual([
      // A few dozen accounts, each by its primary key, out to its postings and their transactions.
      // The sort is of those accounts' paths.
      [
        'SCAN a USING INDEX sqlite_autoindex_accounts_1',
        'SEARCH p USING COVERING INDEX postings_account_transaction (accountId=?) LEFT-JOIN',
        'SEARCH t USING INDEX sqlite_autoindex_transactions_1 (id=?) LEFT-JOIN',
        'USE TEMP B-TREE FOR ORDER BY',
      ],
    ])
  })
})

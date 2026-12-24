import { afterAll, describe, expect, test } from 'vitest'
import { checkLedger } from './check'
import { aLedgerOf, openTempLedger } from './fixtures'
import { timedUnder } from './timed.fixtures'

describe('checkLedger at ten years', { timeout: 120_000 }, () => {
  const temp = openTempLedger()
  afterAll(temp.dispose)
  const ledger = aLedgerOf(50_000, temp.ledger)

  test('finds nothing', () => {
    expect(checkLedger(ledger.db)).toEqual({ faults: [], pending: 0 })
  })

  test('takes under 5,000 ms', () => {
    // Measured at about 1.1 s. Loose for a slow runner.
    timedUnder(5_000, () => {
      const started = performance.now()
      checkLedger(ledger.db)
      return performance.now() - started
    })
  })
})

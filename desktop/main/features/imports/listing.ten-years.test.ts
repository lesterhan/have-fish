import { describe, expect, test } from 'vitest'
import { timedUnder } from '../../ledger/timed.fixtures'
import { listImports, rowIdsLeft } from './listing'
import { ledgerWithThree, ledgerWithYear } from './statement.fixtures'

describe('at ten years', { timeout: 120_000 }, () => {
  function warm<T>(run: () => T): { value: T; took: number } {
    run()
    const started = performance.now()
    const value = run()
    return { value, took: performance.now() - started }
  }

  test('lists a three-row import quickly on a fifty-thousand-spend ledger', () => {
    const { ledger } = ledgerWithThree()
    expect(listImports(ledger.db)[0]?.left).toBe(3)

    // About 0.02 ms warm; bounded at 100 ms, seven times that rounded up to the next 100 ms,
    // for a cold or busy runner.
    const { took } = warm(() => listImports(ledger.db))
    expect(took).toBeLessThan(100)
  })

  test('a year of 3,000 unsorted rows answers its ids at ten years', () => {
    const { ledger, importId } = ledgerWithYear()

    // Bounded as listImports is: a cold or busy runner slows both sides.
    timedUnder(100, () => {
      const { value: ids, took } = warm(() => rowIdsLeft(ledger.db, importId))
      expect(ids).toHaveLength(3000)
      return took
    })
  })
})

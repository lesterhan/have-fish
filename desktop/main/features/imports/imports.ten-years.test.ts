import { describe, expect, test } from 'vitest'
import { applyLocal } from '../../ledger/apply'
import { aLedgerOf, anAccount, NOW, ok } from '../../ledger/fixtures'
import { timedUnder } from '../../ledger/timed.fixtures'
import { undoLast } from '../../undo/steps'
import { setup } from '../spends/spends.fixtures'
import { call, inputOf, knownOf, WARM, written, yearOf } from './statement.fixtures'

describe('at ten years', { timeout: 120_000 }, () => {
  function czkAtTenYears() {
    const set = setup(aLedgerOf(50_000))
    const czk = anAccount({ path: 'assets:wise:czk', kind: 'bank', currency: 'CZK' })
    ok(applyLocal(set.ledger, [czk], NOW))
    return { ...set, czk }
  }

  test('writes 3,000 rows into a ledger of 50,000, timed warm', () => {
    // About 255 ms warm, bounded about seven times over for a cold or busy runner.
    timedUnder(1800, () => {
      const { ctx, czk } = czkAtTenYears()
      expect(written(ctx, inputOf(czk.id, { file: 'warm.csv', bytes: WARM })).written).toBe(1)
      const year = yearOf(3000)

      const started = performance.now()
      const answer = call(ctx, inputOf(czk.id, { file: 'year.csv', bytes: year }))
      const took = performance.now() - started

      expect(answer).toMatchObject({ ok: true, value: { written: 3000, skipped: 0, other: 0 } })
      return took
    })
  })

  test('answers 1,500 held rows in a year of 3,000, timed warm', () => {
    const { ctx, czk } = czkAtTenYears()
    const year = yearOf(3000)
    const firstHalf = yearOf(1500)
    written(ctx, inputOf(czk.id, { file: 'first.csv', bytes: firstHalf }))
    knownOf(ctx, inputOf(czk.id, { file: 'warm.csv', bytes: WARM }))

    const started = performance.now()
    const lines = knownOf(ctx, inputOf(czk.id, { file: 'year.csv', bytes: year }))
    const took = performance.now() - started

    expect(lines).toEqual(Array.from({ length: 1500 }, (_, i) => i + 2))
    // About 24 ms warm, bounded about twenty-five times over for a cold or busy runner.
    expect(took).toBeLessThan(600)
  })

  test('answers an undone year of 3,000 as new, timed warm', () => {
    const { ctx, czk } = czkAtTenYears()
    const year = yearOf(3000)
    written(ctx, inputOf(czk.id, { file: 'year.csv', bytes: year }))
    ok(undoLast(ctx))
    knownOf(ctx, inputOf(czk.id, { file: 'warm.csv', bytes: WARM }))

    const started = performance.now()
    const lines = knownOf(ctx, inputOf(czk.id, { file: 'year.csv', bytes: year }))
    const took = performance.now() - started

    expect(lines).toEqual([])
    // About 54 ms warm, bounded about twenty-five times over for a cold or busy runner.
    expect(took).toBeLessThan(1400)
  })

  test('writes an undone year of 3,000 again, timed warm', () => {
    // About 312 ms warm, bounded about seven times over for a cold or busy runner.
    timedUnder(2200, () => {
      const { ctx, czk } = czkAtTenYears()
      const year = yearOf(3000)
      expect(written(ctx, inputOf(czk.id, { file: 'year.csv', bytes: year })).written).toBe(3000)
      ok(undoLast(ctx))
      written(ctx, inputOf(czk.id, { file: 'warm.csv', bytes: WARM }))

      const started = performance.now()
      const answer = call(ctx, inputOf(czk.id, { file: 'year.csv', bytes: year }))
      const took = performance.now() - started

      expect(answer).toMatchObject({ ok: true, value: { written: 3000, skipped: 0 } })
      return took
    })
  })
})

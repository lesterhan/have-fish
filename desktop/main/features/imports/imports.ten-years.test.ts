import { addDays } from '@have-fish/core/calendar-date'
import type { ImportDoc, TransactionDoc } from '@have-fish/core/documents'
import { describe, expect, test } from 'vitest'
import { applyLocal } from '../../ledger/apply'
import { aLedgerOf, anAccount, aSpendIn, NOW, ok, recorded } from '../../ledger/fixtures'
import { anImport, importedFrom } from '../../ledger/imports.fixtures'
import { timedUnder } from '../../ledger/timed.fixtures'
import { joinedRowsOf } from '../../ledger/transaction-rules'
import { undoLast } from '../../undo/steps'
import { accountAt, setup } from '../spends/spends.fixtures'
import {
  addBank,
  askKnown,
  bytesOf,
  call,
  inputOf,
  knownOf,
  transfersOf,
  WARM,
  written,
  yearOf,
} from './statement.fixtures'
import { wiseToJar } from './transfers.fixtures'

describe('at ten years', { timeout: 120_000 }, () => {
  function czkAtTenYears() {
    const set = setup(aLedgerOf(50_000))
    const czk = anAccount({ path: 'assets:wise:czk', kind: 'bank', currency: 'CZK' })
    ok(applyLocal(set.ledger, [czk], NOW))
    return { ...set, czk }
  }

  /** The 3,000 transfers one import wrote from one account to another, a year of days. */
  function yearOfTransfers(
    fromId: string,
    toId: string,
    imp: ImportDoc,
    words: (n: number) => string,
  ): TransactionDoc[] {
    return Array.from({ length: 3000 }, (_, index) => {
      const n = index + 1
      return aSpendIn('CAD', fromId, toId, `${n}.00`, {
        date: addDays('2025-10-29', Math.floor(((n - 1) * 365) / 3000)),
        description: words(n),
        origin: importedFrom(imp, n + 1),
      })
    })
  }

  /** A year of rows at each transfer's day plus two, at `${n}.${cents}`. */
  function yearOfRows(transfers: readonly TransactionDoc[], cents: string): Uint8Array {
    const lines = ['Date,Amount,Description']
    for (const [index, transfer] of transfers.entries()) {
      const n = index + 1
      lines.push(`${addDays(transfer.date, 2)},${n}.${cents},Wise payments`)
    }
    return bytesOf(lines.join('\n'))
  }

  function chequingAtTenYears() {
    const set = setup(aLedgerOf(50_000))
    const chequing = { ...accountAt(set.ledger, 'assets:chequing'), currency: 'CAD' }
    ok(applyLocal(set.ledger, [chequing], NOW))
    const wise = addBank(set.ledger, 'assets:wise:cad', 'CAD')
    const impWise = anImport({ accountId: wise.id })
    const transfers = yearOfTransfers(wise.id, chequing.id, impWise, (n) => `To chequing ${n}`)
    ok(applyLocal(set.ledger, [impWise, ...transfers], NOW))
    return { ...set, chequing, wise, impWise, transfers, year: yearOfRows(transfers, '00') }
  }

  test('answers a year of rows that match no transfer, timed warm', () => {
    // About 100 ms warm, bounded at 700 ms, seven times that rounded up to 100 ms.
    timedUnder(700, () => {
      const { ctx, chequing, transfers } = chequingAtTenYears()
      const days = transfers.map((transfer) => addDays(transfer.date, 2))
      const first = days[0] ?? ''
      const last = days.at(-1) ?? ''
      const expected = transfers
        .filter(
          (transfer) => addDays(transfer.date, -1) >= first && addDays(transfer.date, 7) <= last,
        )
        .sort((a, b) => (a.date === b.date ? (a.id < b.id ? -1 : 1) : a.date < b.date ? -1 : 1))
      askKnown(ctx, inputOf(chequing.id, { file: 'warm.csv', bytes: WARM }))
      const started = performance.now()
      const known = askKnown(
        ctx,
        inputOf(chequing.id, { file: 'due-year.csv', bytes: yearOfRows(transfers, '01') }),
      )
      const took = performance.now() - started

      expect(known.transfers).toEqual([])
      expect(known.due.map((entry) => entry.id)).toEqual(expected.map((transfer) => transfer.id))
      return took
    })
  })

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

  test('writes a year of 3,000 joined rows into an account ten years deep, timed warm', () => {
    // About 580 ms warm, bounded about seven times over for a cold or busy runner.
    timedUnder(4200, () => {
      const { ctx, chequing, year, transfers } = chequingAtTenYears()
      const joins = transfers.map((transfer, index) => ({ line: index + 2, id: transfer.id }))
      transfersOf(ctx, inputOf(chequing.id, { file: 'warm.csv', bytes: WARM }))

      const started = performance.now()
      const answer = written(
        ctx,
        inputOf(chequing.id, { file: 'joined-year.csv', bytes: year, joins }),
      )
      const took = performance.now() - started

      expect(answer).toMatchObject({ written: 3000, skipped: 0, other: 0 })
      const joined = transfers.map((transfer) => joinedRowsOf(ctx.ledger.db, transfer.id).length)
      expect(joined.every((count) => count === 1)).toBe(true)
      return took
    })
  })

  test('answers the transfers of a year of 3,000 rows on an account ten years deep, timed warm', () => {
    // About 97 ms warm, bounded at 700 ms, seven times that rounded up to 100 ms.
    timedUnder(700, () => {
      const { ctx, chequing, wise, year, transfers } = chequingAtTenYears()
      transfersOf(ctx, inputOf(chequing.id, { file: 'warm.csv', bytes: WARM }))
      const started = performance.now()
      const found = transfersOf(ctx, inputOf(chequing.id, { file: 'year.csv', bytes: year }))
      const took = performance.now() - started

      expect(found).toHaveLength(3000)
      expect(found[0]).toEqual({
        line: 2,
        candidates: [
          {
            id: transfers[0]?.id,
            accountId: wise.id,
            date: '2025-10-29',
            description: 'To chequing 1',
          },
        ],
      })
      return took
    })
  })

  test('answers the transfers of a year of 3,000 moves in a ledger of 50,000, timed warm', () => {
    // About 110 ms warm, bounded at 800 ms, seven times that rounded up to 100 ms.
    timedUnder(800, () => {
      const set = setup(aLedgerOf(50_000))
      const wise = addBank(set.ledger, 'assets:wise:cad', 'CAD')
      const jar = addBank(set.ledger, 'assets:wise:jar', 'CAD')
      const imp = anImport({ accountId: jar.id })
      const transfers = yearOfTransfers(wise.id, jar.id, imp, (n) => `To my jar ${n}`)
      ok(applyLocal(set.ledger, [imp, ...transfers], NOW))
      const rows = transfers.map(
        (transfer, index) =>
          `${transfer.date},${index + 1}.00,CAD,To my jar ${index + 1},NEUTRAL,,,`,
      )
      const { ctx } = set
      transfersOf(ctx, inputOf(wise.id, { file: 'warm.csv', bytes: WARM }))

      const started = performance.now()
      const found = transfersOf(ctx, wiseToJar(wise.id, jar.id, rows))
      const took = performance.now() - started

      expect(found).toHaveLength(3000)
      expect(found[0]).toEqual({
        line: 2,
        candidates: [
          {
            id: transfers[0]?.id,
            accountId: jar.id,
            date: '2025-10-29',
            description: 'To my jar 1',
          },
        ],
      })
      return took
    })
  })

  test('reads the transfers by the file’s days, not the account’s history', () => {
    const { ctx, chequing, year } = chequingAtTenYears()
    let found: ReturnType<typeof transfersOf> | undefined
    const ran = recorded(() => {
      found = transfersOf(ctx, inputOf(chequing.id, { file: 'year.csv', bytes: year }))
    })
    expect(found).toHaveLength(3000)
    const selects = ran.filter(({ sql }) => sql.includes('JOIN imports'))
    expect(selects).toHaveLength(1)
    const read = selects[0]
    if (read === undefined) throw new Error('expected the read')
    const lines = ctx.ledger.db
      .prepare<unknown[], { detail: string }>(`EXPLAIN QUERY PLAN ${read.sql}`)
      .all(...read.args)
      .map((row) => row.detail)
    expect(lines[0]).toBe('SEARCH t USING INDEX transactions_listed (date>? AND date<?)')
    for (const line of lines) expect(line.startsWith('SEARCH')).toBe(true)
  })
})

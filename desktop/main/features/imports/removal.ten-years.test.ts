// The import removal's ten-year tests: removing a year of rows from a fifty-thousand-spend ledger.

import { describe, expect, test } from 'vitest'
import { applyLocal } from '../../ledger/apply'
import { aLedgerOf, anAccount, NOW, ok, recorded } from '../../ledger/fixtures'
import { timedUnder } from '../../ledger/timed.fixtures'
import { editSpend } from '../spends/spends'
import { setup, spendOf } from '../spends/spends.fixtures'
import { listTransactions } from '../spends/transactions'
import { inputOf, removal, WARM, written, yearOf } from './statement.fixtures'

function withYear() {
  const set = setup(aLedgerOf(50_000))
  const czk = anAccount({ path: 'assets:wise:czk', kind: 'bank', currency: 'CZK' })
  ok(applyLocal(set.ledger, [czk], NOW))
  const warm = written(set.ctx, inputOf(czk.id, { file: 'warm.csv', bytes: WARM }))
  if (warm.id === null) throw new Error('expected an import id')
  expect(removal(set.ctx, { id: warm.id, changed: 0 }).ok).toBe(true)
  const year = written(set.ctx, inputOf(czk.id, { file: 'year.csv', bytes: yearOf(3000) }))
  if (year.id === null) throw new Error('expected an import id')
  for (const listed of listTransactions(set.ledger.db)
    .filter((row) => row.origin.file === 'year.csv')
    .slice(0, 10)) {
    const row = spendOf(set.ledger, listed.id)
    const amount = row.postings.find((posting) => posting.accountId !== czk.id)?.amount ?? ''
    ok(
      editSpend(set.ctx, {
        id: row.id,
        amount,
        description: row.description,
        to: { category: 'food' },
      }),
    )
  }
  return { set, czk, id: year.id }
}

describe('at ten years', { timeout: 120_000 }, () => {
  test('removes a year of rows from a ledger of fifty thousand, timed warm', () => {
    const first = withYear()

    // About 39 ms warm refused; bounded at 300 ms, seven times that rounded up to 100 ms.
    timedUnder(300, () => {
      const { set, id } = first
      const started = performance.now()
      const refused = removal(set.ctx, { id, changed: 0 })
      const elapsed = performance.now() - started
      expect(refused).toMatchObject({
        ok: false,
        error: 'IMPORT_ROWS_CHANGED',
        detail: { changed: 10 },
      })
      return elapsed
    })

    // About 248 ms warm removed; bounded at 1,800 ms, seven times that rounded up, as the write.
    timedUnder(1800, (attempt) => {
      const { set, id } = attempt === 0 ? first : withYear()
      const started = performance.now()
      const answer = removal(set.ctx, { id, changed: 10 })
      const elapsed = performance.now() - started
      expect(answer.ok).toBe(true)
      return elapsed
    })
  })

  test('keeps the undo step under a size bound', () => {
    const { set, id } = withYear()
    expect(removal(set.ctx, { id, changed: 10 }).ok).toBe(true)
    const size = JSON.stringify(set.ctx.history.nextUndo()).length
    // About 3,372,225 characters, bounded at twice that, under the plan's 8,000,000.
    expect(size).toBeLessThan(6_744_450)
  })

  test('scans transactions once to find the rows of the file', () => {
    const { set, id } = withYear()
    let answer: ReturnType<typeof removal> | undefined
    const ran = recorded(() => {
      answer = removal(set.ctx, { id, changed: 10 })
    })
    expect(answer).toMatchObject({ ok: true })
    const selects = ran.filter(({ sql }) => /^\s*select/i.test(sql))
    const plans = selects.map(({ sql, args }) => ({
      sql,
      lines: set.ledger.db
        .prepare<unknown[], { detail: string }>(`EXPLAIN QUERY PLAN ${sql}`)
        .all(...args)
        .map((row) => row.detail),
    }))
    const scans = plans.filter(({ lines }) =>
      lines.some((line) => line.startsWith('SCAN transactions')),
    )
    expect(plans.length).toBeGreaterThan(0)
    expect(scans).toHaveLength(1)
    expect(scans[0]?.sql).toContain('originImportId')
  })
})

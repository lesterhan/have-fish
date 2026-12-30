import { addDays } from '@have-fish/core/calendar-date'
import { describe, expect, test } from 'vitest'
import { applyLocal } from '../../ledger/apply'
import { aLedgerOf, anAccount, aSpendIn, NOW, ok } from '../../ledger/fixtures'
import { anImport, importedFrom } from '../../ledger/imports.fixtures'
import { timedUnder } from '../../ledger/timed.fixtures'
import { editSpend } from './spends'
import { accountAt, setup } from './spends.fixtures'

describe('sorting a bank row at ten years', { timeout: 120_000 }, () => {
  test('asks and saves a sort onto an account of 3,000 rows at ten years, timed warm', () => {
    const made = setup(aLedgerOf(50_000))
    const chequing = { ...accountAt(made.ledger, 'assets:chequing'), currency: 'CAD' }
    const food = accountAt(made.ledger, 'expenses:food')
    const income = anAccount({ path: 'income:unsorted', kind: 'income' })
    const wise = anAccount({ path: 'assets:wise:cad', kind: 'bank', currency: 'CAD' })
    ok(applyLocal(made.ledger, [chequing, income, wise], NOW))
    const impC = anImport({ accountId: chequing.id })
    const year = Array.from({ length: 3000 }, (_, index) => {
      const n = index + 1
      const date = addDays('2025-10-29', Math.floor(((n - 1) * 365) / 3000))
      return aSpendIn('CAD', income.id, chequing.id, '500.00', {
        date,
        description: `Row ${n}`,
        origin: importedFrom(impC, n + 1),
      })
    })
    const impW = anImport({ accountId: wise.id })
    const W1 = aSpendIn('CAD', wise.id, food.id, '500.00', {
      date: '2026-04-01',
      description: 'To L. Example chequing',
      origin: importedFrom(impW, 14),
    })
    const W2 = aSpendIn('CAD', wise.id, food.id, '500.00', {
      date: '2026-04-02',
      description: 'To L. Example chequing',
      origin: importedFrom(impW, 15),
    })
    ok(applyLocal(made.ledger, [impC, ...year, impW, W1, W2], NOW))

    const sortTo = (row: typeof W1, join?: null) => {
      made.clock.at += 60_000
      return editSpend(made.ctx, {
        id: row.id,
        amount: '500.00',
        description: row.description,
        to: { account: chequing.id },
        ...(join === undefined ? {} : { join }),
      })
    }

    // About 1.3 ms asked and 1.9 ms saved warm; seven times 1.9 ms is 13.3, rounded up to 100 ms.
    sortTo(W1)
    let asked: ReturnType<typeof editSpend> | undefined
    timedUnder(100, () => {
      const started = performance.now()
      asked = sortTo(W2)
      return performance.now() - started
    })
    if (asked === undefined || asked.ok) throw new Error('expected a question')
    if (asked.failure.code !== 'SAME_MONEY_UNANSWERED') throw new Error('expected a question')
    expect(asked.failure.details.rows).toHaveLength(74)

    let saved: ReturnType<typeof editSpend> | undefined
    timedUnder(100, () => {
      const started = performance.now()
      saved = sortTo(W2, null)
      return performance.now() - started
    })
    expect(saved?.ok).toBe(true)
  })
})

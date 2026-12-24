import { describe, expect, test } from 'vitest'
import { contextFor } from '../../context'
import { ok, tempLedger, withHome } from '../../ledger/fixtures'
import { addAccount } from '../accounts/accounts'
import { removeSpend, writeSpend } from '../spends/spends'
import { listPaths } from './paths'

const LATE = Date.UTC(2026, 9, 29, 12)

function setup() {
  const ledger = withHome(tempLedger())
  const clock = { at: LATE, now: () => clock.at, timeZone: () => 'UTC' }
  const ctx = contextFor({ ledger, announce: () => {}, time: clock })
  return { ledger, ctx, clock }
}

const at = (paths: ReturnType<typeof listPaths>, path: string) => paths.find((p) => p.path === path)

describe('every path', () => {
  test('its whole path, kind, and when it was last used', () => {
    const { ledger, ctx } = setup()
    ok(writeSpend(ctx, { amount: '4.50', description: 'Coffee', to: { category: 'food' } }))
    const paths = listPaths(ledger.db)
    expect(at(paths, 'assets:cash')).toMatchObject({ kind: 'cash', lastUsed: LATE })
    expect(at(paths, 'expenses:food')).toMatchObject({ kind: 'category', lastUsed: LATE })
  })

  test('the latest live transaction that used it wins', () => {
    const { ledger, ctx, clock } = setup()
    const first = ok(
      writeSpend(ctx, { amount: '4.50', description: 'Coffee', to: { category: 'food' } }),
    )
    clock.at += 60_000
    const second = ok(
      writeSpend(ctx, { amount: '6', description: 'Lunch', to: { category: 'food' } }),
    )
    expect(at(listPaths(ledger.db), 'expenses:food')?.lastUsed).toBe(LATE + 60_000)

    ok(removeSpend(ctx, { id: second.id }))
    expect(at(listPaths(ledger.db), 'expenses:food')?.lastUsed).toBe(LATE)
    expect(first.id).not.toBe(second.id)
  })

  test('an account nothing has used has no last use', () => {
    const { ledger, ctx } = setup()
    ok(addAccount(ctx, { name: 'savings', kind: 'bank', currency: 'CAD' }))
    expect(at(listPaths(ledger.db), 'assets:savings')?.lastUsed).toBeNull()
  })
})

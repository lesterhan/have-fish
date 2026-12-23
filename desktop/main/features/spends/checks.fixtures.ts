// Test-only: the balance check tests' setup and builders.

import type { ListedCheck } from '../../../shared/commands'
import { type Context, contextFor } from '../../context'
import { applyLocal } from '../../ledger/apply'
import { anAccount, aSpend, NOW, ok, tempLedger, withHome } from '../../ledger/fixtures'
import { writeCheck } from './checks'

/** A clock whose zone can be moved, as `(today)` needs. */
export type Clock = { at: number; zone: string; now: () => number; timeZone: () => string }

export function setup(options: { start?: string; lunch?: string } = {}) {
  const ledger = withHome(tempLedger())
  const clock: Clock = {
    at: NOW,
    zone: 'UTC',
    now: () => clock.at,
    timeZone: () => clock.zone,
  }
  const ctx = contextFor({ ledger, announce: () => {}, time: clock })
  const chequing = anAccount({ path: 'assets:chequing', kind: 'bank' })
  const visa = anAccount({ path: 'liabilities:visa', kind: 'card' })
  const food = anAccount({ path: 'expenses:food', kind: 'category' })
  const opening = anAccount({ path: 'equity:opening', kind: 'opening' })
  ok(applyLocal(ledger, [chequing, visa, food, opening], NOW))

  /** Applies one spend on `date`, in `currency` (aSpend's own is CAD). */
  const spendOn = (from: string, to: string, amount: string, date: string, currency = 'CAD') => {
    const doc = aSpend(from, to, amount, {
      date,
      ...(currency === 'CAD'
        ? {}
        : {
            postings: [
              { accountId: from, amount: `-${amount}`, currency },
              { accountId: to, amount, currency },
            ],
          }),
    })
    ok(applyLocal(ledger, [doc], clock.at))
    return doc.id
  }

  const start = options.start ?? '1264.56'
  if (start !== '') spendOn(opening.id, chequing.id, start, '2026-10-01')
  const lunch = options.lunch ?? '30.00'
  if (lunch !== '') spendOn(chequing.id, food.id, lunch, '2026-10-31')
  return { ledger, ctx, clock, chequing, visa, food, opening, spendOn }
}

/** A check of amount on date (2026-10-31 unless given), written through writeCheck. */
export function checkOn(
  ctx: Context,
  accountId: string,
  amount = '1,234.56',
  date = '2026-10-31',
): ListedCheck {
  return ok(writeCheck(ctx, { accountId, date, amount }))
}

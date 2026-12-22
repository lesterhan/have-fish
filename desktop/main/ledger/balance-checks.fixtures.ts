// Test-only: the builder of a balance check, beside fixtures.ts.

import type { BalanceCheckDoc } from '@have-fish/core/documents'
import { balanceCheckId } from './balance-check-id'
import { MANUAL } from './fixtures'

/**
 * A live manual check of 1234.56 CAD on 2026-10-31, on `accountId`, its id derived unless given.
 */
export function aBalanceCheck(
  accountId: string,
  fields: Partial<BalanceCheckDoc> = {},
): BalanceCheckDoc {
  const { id, ...rest } = fields
  const check = {
    accountId,
    date: '2026-10-31',
    amount: '1234.56',
    currency: 'CAD',
    deletedAt: null,
    origin: MANUAL,
    ...rest,
  } as const
  return { type: 'balanceCheck', id: id ?? balanceCheckId(check), ...check }
}

// A balance check's id, derived from its account, day and currency, so typing the day's figure
// again is a new version of the same document.

import type { BalanceCheckDoc } from '@have-fish/core/documents'
import { uuidV5 } from './uuid-v5'

// Changing it changes every check's id.
const BALANCE_CHECK_NAMESPACE = 'b3dcf5ee-fa7d-4f0a-8a73-f3d71fea8e6c'

/** A UUID v5 (RFC 9562) of `<accountId>:<date>:<currency>`. */
export function balanceCheckId(
  check: Pick<BalanceCheckDoc, 'accountId' | 'date' | 'currency'>,
): string {
  const name = `${check.accountId}:${check.date}:${check.currency}`
  return uuidV5(BALANCE_CHECK_NAMESPACE, name)
}

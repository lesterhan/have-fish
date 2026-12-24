// Test-only: the builder of a bank format, beside fixtures.ts.

import { randomUUID } from 'node:crypto'
import type { BankFormatDoc } from '@have-fish/core/documents'
import { MANUAL } from './fixtures'

/** A live bank format for `accountId`, its id new unless given. */
export function aBankFormat(accountId: string, fields: Partial<BankFormatDoc> = {}): BankFormatDoc {
  return {
    type: 'bankFormat',
    id: randomUUID(),
    accountId,
    header: ['Date', 'Amount', 'Description'],
    date: { kind: 'iso', column: 'Date' },
    amount: { kind: 'signed', column: 'Amount' },
    description: 'Description',
    currency: null,
    status: null,
    paid: null,
    fee: null,
    byCurrency: [],
    deletedAt: null,
    origin: MANUAL,
    ...fields,
  }
}

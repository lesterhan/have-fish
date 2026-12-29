// Test-only: the draft the Import place's tests start from, the accounts it lists, and a bank
// format.

import type { AddableKind } from '@have-fish/core/account-kind'
import type { BankFormatDoc } from '@have-fish/core/documents'
import { MANUAL } from '@have-fish/core/documents.fixtures'
import type { ListedAccount } from '../../../shared/commands'
import type { Draft } from './importing'

export const DRAFT: Draft = {
  date: 'Date',
  amount: 'Amount',
  description: 'Description',
}

export const account = (
  id: string,
  currency: string | null,
  kind: AddableKind = 'bank',
): ListedAccount => ({
  id,
  name: id,
  kind,
  currency,
  start: null,
  balance: [],
  awaiting: [],
})

export const aFormat = (fields: Partial<BankFormatDoc> = {}): BankFormatDoc => ({
  type: 'bankFormat',
  id: '10000000-0000-4000-8000-000000000001',
  accountId: 'wise:czk',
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
})

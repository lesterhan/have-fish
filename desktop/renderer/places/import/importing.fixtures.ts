// Test-only: the draft the Import place's tests start from, and the accounts it lists.

import type { AddableKind } from '@have-fish/core/account-kind'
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

// The balance check form's rules: what it sends, which field shows a refusal, and what it says.

import { nameOf } from '@have-fish/core/account-path'
import { copy } from '../../../copy'
import type { InputOf, ListedCheck, WireFailure } from '../../../shared/commands'
import { day, dayOf, money } from '../../format'
import { fieldOf } from '../../ledger/refusals'

/** Which control opened the form: its header button, or the palette or menu action. */
export type Opener = 'button' | 'action'

/** Which field of the form a refusal is about. */
export function checkFieldOf(failure: WireFailure): 'account' | 'day' | 'amount' {
  const field = fieldOf(failure)
  if (field === 'date') return 'day'
  if (field === 'amount') return 'amount'
  return 'account'
}

/** What Check sends, or why it sends nothing with no account. */
export function checkInputOf(
  fields: { accountId: string; day: string; amount: string },
  today: string,
):
  | { ok: true; input: InputOf<'balanceCheck.write'> }
  | { ok: false; field: 'account'; words: string } {
  if (fields.accountId === '') {
    return { ok: false, field: 'account', words: copy.spends.check.noAccounts }
  }
  return {
    ok: true,
    input: { accountId: fields.accountId, date: dayOf(fields.day, today), amount: fields.amount },
  }
}

/** What the toast says after a check is written. */
export function checkToastOf(check: ListedCheck, today: string): string {
  const name = nameOf(check.path)
  const shown = day(check.date, today)
  if (check.off === null) return copy.spends.check.toastMatches(name, shown)
  return copy.spends.check.toastOff(name, money(check.off, check.currency, { code: true }), shown)
}

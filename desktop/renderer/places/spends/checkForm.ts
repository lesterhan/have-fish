// The balance check form's rules: what it sends, which field shows a refusal, and what it says.

import { nameOf } from '@have-fish/core/account-path'
import { splitCode } from '@have-fish/core/money'
import { copy } from '../../../copy'
import type { InputOf, ListedCheck, MetStart, WireFailure } from '../../../shared/commands'
import { asTyped, day, dayOf, money } from '../../format'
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

/**
 * What Check sends, or why it sends nothing with no account. With the currency of the check it
 * changes, the amount carries that code.
 */
export function checkInputOf(
  fields: { accountId: string; day: string; amount: string },
  today: string,
  currency?: string,
):
  | { ok: true; input: InputOf<'balanceCheck.write'> }
  | { ok: false; field: 'account' | 'amount'; words: string } {
  if (fields.accountId === '') {
    return { ok: false, field: 'account', words: copy.spends.check.noAccounts }
  }
  let amount = fields.amount
  if (currency !== undefined) {
    const typed = splitCode(amount).currency
    if (typed === undefined) amount = asTyped(amount, currency)
    else if (typed !== currency) {
      return { ok: false, field: 'amount', words: copy.spends.check.otherCurrency(currency) }
    }
  }
  return {
    ok: true,
    input: { accountId: fields.accountId, date: dayOf(fields.day, today), amount },
  }
}

/** What the toast says after a check is written. */
export function checkToastOf(check: ListedCheck, today: string): string {
  const name = nameOf(check.path)
  const shown = day(check.date, today)
  if (check.off === null) return copy.spends.check.toastMatches(name, shown)
  return copy.spends.check.toastOff(name, money(check.off, check.currency, { code: true }), shown)
}

/** What the toast says after a start was moved to meet a check, or removed at zero. */
export function meetToastOf(met: MetStart, today: string): string {
  const name = nameOf(met.path)
  const before = money(met.before.amount, met.currency, { code: true })
  const beforeDay = day(met.before.date, today)
  if (met.after === null) return copy.spends.check.toastStartRemoved(name, before, beforeDay)
  return copy.spends.check.toastMet(
    name,
    money(met.after.amount, met.currency, { code: true }),
    day(met.after.date, today),
    before,
    beforeDay,
  )
}

// Which account each of a file's other currencies goes to: those found, and those picked.

import type { ByCurrency } from '@have-fish/core/by-currency'
import type { ListedAccount } from '../../../shared/commands'
import type { Draft } from './importing'

function withTo(draft: Draft, to: Record<string, string>): Draft {
  const next = { ...draft }
  if (Object.keys(to).length === 0) delete next.to
  else next.to = to
  return next
}

/** The draft with that currency's rows going to that account; '' for None. */
export function pickTo(
  draft: Draft,
  accounts: readonly ListedAccount[],
  currency: string,
  id: string,
): Draft {
  if (id === '') {
    const to = { ...draft.to }
    delete to[currency]
    return withTo(draft, to)
  }
  const account = accounts.find((one) => one.id === id)
  if (account === undefined || account.currency !== currency) return draft
  return { ...draft, to: { ...draft.to, [currency]: id } }
}

/** The account id picked for each currency other than held. */
export function pickedFor(draft: Draft, held: string): Map<string, string> {
  const picked = new Map<string, string>()
  for (const [currency, id] of Object.entries(draft.to ?? {})) {
    if (currency === held) continue
    picked.set(currency, id)
  }
  return picked
}

/** The draft, each pick forgotten once its account isn't listed. */
export function listedTo(draft: Draft, accounts: readonly ListedAccount[]): Draft {
  const entries = Object.entries(draft.to ?? {})
  const kept = entries.filter(([currency, id]) => {
    const account = accounts.find((one) => one.id === id)
    return account !== undefined && account.currency === currency
  })
  if (kept.length === entries.length) return draft
  return withTo(draft, Object.fromEntries(kept))
}

/** Into's name, then each picked account's, in byCurrency's order. */
export function namesOf(
  into: ListedAccount,
  byCurrency: readonly { currency: string; accountId: string }[],
  accounts: readonly ListedAccount[],
): string[] {
  const names = [into.name]
  for (const entry of byCurrency) {
    const account = accounts.find((one) => one.id === entry.accountId)
    if (account !== undefined) names.push(account.name)
  }
  return names
}

/** The currencies besides held a line is in or a move reaches, as met, when two or more. */
export function foundIn(read: Extract<ByCurrency, { ok: true }>, held: string): string[] {
  const codes: string[] = []
  const add = (code: string): void => {
    if (!codes.includes(code)) codes.push(code)
  }
  const lines = [...read.rows, ...read.neither].sort((a, b) => a.line - b.line)
  for (const line of lines) {
    if ('amount' in line) {
      add(read.readAs.get(line.line) ?? line.currency)
      if (line.move !== undefined) add(line.move.currency)
    } else {
      const code = read.readAs.get(line.line)
      if (code !== undefined) add(code)
      else if (line.why === 'move') add(held)
      if (line.why === 'move') add(line.word)
    }
  }
  if (codes.length <= 1) return []
  return codes.filter((code) => code !== held)
}

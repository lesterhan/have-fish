// What the Ledger says of a transfer both banks' files hold: where it arrived, what removing it
// took off, and which bank's row an edit brought back. Words only; the window shows them.

import { nameOf } from '@have-fish/core/account-path'
import { copy } from '../../copy'
import type { ListedTransaction } from '../../shared/commands'
import { day, money } from '../format'

/** Says where each joined path's first row arrived or left, once per path; [] with none. */
export function arrivalsOf(t: ListedTransaction, today: string): string[] {
  const seen = new Set<string>()
  const lines: string[] = []
  for (const entry of t.joined ?? []) {
    if (seen.has(entry.path)) continue
    seen.add(entry.path)
    const name = nameOf(entry.path)
    const when = day(entry.date, today)
    lines.push(
      entry.path === t.fromPath
        ? copy.spends.joined.left(name, when)
        : copy.spends.joined.arrived(name, when),
    )
  }
  return lines
}

/** What removing it took off both accounts; null with nothing joined, no single amount or ends. */
export function removedWords(t: ListedTransaction): string | null {
  if (t.joined === undefined || t.simple === null || t.fromPath === null || t.toPath === null) {
    return null
  }
  const amount = money(t.simple.amount, t.simple.currency, { code: true })
  return copy.spends.joined.removed(amount, nameOf(t.fromPath), nameOf(t.toPath))
}

/** Each row a move brought back, in order; null when none came back or after is undefined. */
export function backWords(
  before: ListedTransaction,
  after: ListedTransaction | undefined,
  today: string,
): string | null {
  if (after === undefined) return null
  const kept = new Set((after.joined ?? []).map((entry) => entry.path))
  const lines: string[] = []
  for (const entry of before.joined ?? []) {
    if (kept.has(entry.path)) continue
    const leg = before.legs.find((one) => one.path === entry.path)
    if (leg === undefined) continue
    const amount = money(leg.amount.replace(/^-/, ''), leg.currency, { code: true })
    lines.push(copy.spends.joined.back(nameOf(entry.path), amount, day(entry.date, today)))
  }
  return lines.length === 0 ? null : lines.join(' ')
}

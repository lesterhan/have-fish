// What importing a statement's rows will do, counted from the rows themselves: each currency's
// rows into its own account, the accounts as met, and whether the app asks the one-side question.

import { cents } from '@have-fish/core/money'
import type { StatementRow } from '@have-fish/core/statement'
import { rowIds } from '../../main/features/imports/identified'

export type WalkAccount = {
  id: string
  name: string
  currency: string
  /** The balance the ledger holds now, in its signed cents. */
  balance: number
}

export type WalkStep = {
  file: string
  account: { name: string }
  /** The accounts for other currencies' rows, besides the one Into. */
  to?: readonly { name: string }[]
  rows: readonly StatementRow[]
  liability?: boolean
}

export type WalkedAccount = {
  name: string
  currency: string
  /** The account's balance after this step, in the ledger's signed cents. */
  balance: number
}

export type WalkAsks = { out: boolean; rows: number }

export type Walked<S extends WalkStep> = S & {
  written: number
  skipped: number
  other: number
  /** Into, then each other account in the order the rows first meet its currency. */
  accounts: WalkedAccount[]
  asks: WalkAsks | null
}

function asksOf(
  rows: readonly StatementRow[],
  liability: boolean,
  written: number,
  skipped: number,
): WalkAsks | null {
  const amounts = rows.map((row) => cents(row.amount)).filter((amount) => amount !== 0)
  if (amounts.length === 0) return null
  const out = amounts.every((amount) => amount < 0)
  const into = amounts.every((amount) => amount > 0)
  if (!into && !(out && liability)) return null
  if (written === 0 && skipped > 0) return null
  return { out, rows: amounts.length }
}

export function walk<S extends WalkStep>(
  accounts: readonly WalkAccount[],
  steps: readonly S[],
): Walked<S>[] {
  const state = new Map(
    accounts.map((account) => [account.name, { ...account, held: new Set<string>() }]),
  )
  const named = (name: string) => {
    const account = state.get(name)
    if (account === undefined) throw new Error(`no account called ${name}`)
    return account
  }
  return steps.map((step) => {
    const into = named(step.account.name)
    const targets = [into, ...(step.to ?? []).map((account) => named(account.name))]
    const matched = new Map<(typeof targets)[number], StatementRow[]>()
    let other = 0
    for (const row of [...step.rows].sort((a, b) => a.line - b.line)) {
      const target = targets.find((account) => account.currency === row.currency)
      if (target === undefined) {
        other += 1
        continue
      }
      const rows = matched.get(target)
      if (rows === undefined) matched.set(target, [row])
      else rows.push(row)
    }
    let written = 0
    let skipped = 0
    for (const [target, rows] of matched) {
      const ids = rowIds(target.id, rows)
      for (const [i, row] of rows.entries()) {
        const id = ids[i]
        if (id === undefined) throw new Error(`no row id for ${step.file} line ${row.line}`)
        if (target.held.has(id)) {
          skipped += 1
          continue
        }
        target.held.add(id)
        target.balance += cents(row.amount)
        written += 1
      }
    }
    const walkedAccounts: WalkedAccount[] = [
      { name: into.name, currency: into.currency, balance: into.balance },
      ...[...matched.keys()]
        .filter((account) => account.name !== into.name)
        .map((account) => ({
          name: account.name,
          currency: account.currency,
          balance: account.balance,
        })),
    ]
    return {
      ...step,
      written,
      skipped,
      other,
      accounts: walkedAccounts,
      asks: asksOf(step.rows, step.liability === true, written, skipped),
    }
  })
}

// What importing a statement's rows into an account will do, counted from the rows themselves:
// rows written, rows already held, rows in another currency, and the balance after.

import { cents } from '@have-fish/core/money'
import type { StatementRow } from '@have-fish/core/statement'
import { rowIds } from '../../main/features/imports/imports'

export type WalkAccount = {
  id: string
  name: string
  currency: string
  /** The balance the ledger holds now, in its signed cents. */
  balance: number
}

export type WalkStep = {
  file: string
  account: string
  rows: readonly StatementRow[]
}

export type WalkResult = {
  file: string
  account: string
  currency: string
  written: number
  skipped: number
  other: number
  /** The account's balance after this step, in the ledger's signed cents. */
  balance: number
}

export function walk(accounts: readonly WalkAccount[], steps: readonly WalkStep[]): WalkResult[] {
  const state = new Map(
    accounts.map((account) => [account.name, { ...account, held: new Set<string>() }]),
  )
  return steps.map((step) => {
    const account = state.get(step.account)
    if (account === undefined) throw new Error(`no account called ${step.account}`)
    const ids = rowIds(account.id, step.rows)
    let written = 0
    let skipped = 0
    let other = 0
    for (const [i, row] of step.rows.entries()) {
      if (row.currency !== account.currency) {
        other += 1
        continue
      }
      const id = ids[i]
      if (id === undefined) throw new Error(`no row id for ${step.file} line ${row.line}`)
      if (account.held.has(id)) {
        skipped += 1
        continue
      }
      account.held.add(id)
      account.balance += cents(row.amount)
      written += 1
    }
    return {
      file: step.file,
      account: step.account,
      currency: account.currency,
      written,
      skipped,
      other,
      balance: account.balance,
    }
  })
}

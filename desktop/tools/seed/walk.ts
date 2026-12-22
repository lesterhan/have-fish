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

type AccountName = string | { name: string }

export type WalkStep = {
  file: string
  account: AccountName
  rows: readonly StatementRow[]
}

export type Walked<S extends WalkStep> = S & {
  currency: string
  written: number
  skipped: number
  other: number
  /** The account's balance after this step, in the ledger's signed cents. */
  balance: number
}

const nameOf = (account: AccountName) => (typeof account === 'string' ? account : account.name)

export function walk<S extends WalkStep>(
  accounts: readonly WalkAccount[],
  steps: readonly S[],
): Walked<S>[] {
  const state = new Map(
    accounts.map((account) => [account.name, { ...account, held: new Set<string>() }]),
  )
  return steps.map((step) => {
    const name = nameOf(step.account)
    const account = state.get(name)
    if (account === undefined) throw new Error(`no account called ${name}`)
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
      ...step,
      currency: account.currency,
      written,
      skipped,
      other,
      balance: account.balance,
    }
  })
}

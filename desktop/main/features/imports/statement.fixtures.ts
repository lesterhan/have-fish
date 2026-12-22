// Test-only: the statement builders the import tests share.

import type { Mapping } from '@have-fish/core/statement'
import type { ImportWritten, Wire } from '../../../shared/commands'
import { type Log, runCommand } from '../../commands/run'
import type { Context } from '../../context'
import { applyLocal } from '../../ledger/apply'
import { anAccount, NOW, ok } from '../../ledger/fixtures'
import { setup } from '../spends/spends.fixtures'

export const bytesOf = (text: string): Uint8Array => new TextEncoder().encode(text)
export const JULY_TEXT = 'Date,Amount,Description\n2026-07-14,-12.50,Coffee\n2026-07-15,1500,Salary'
export const JULY = bytesOf(JULY_TEXT)
export const M: Mapping = {
  date: 'Date',
  amount: { kind: 'signed', column: 'Amount' },
  description: 'Description',
  currency: null,
}
export const log: Log = { info: () => {}, error: () => {} }

export type FileInput = { file: string; bytes: Uint8Array; accountId: string; mapping: Mapping }

export const inputOf = (accountId: string, fields: Partial<FileInput> = {}): FileInput => ({
  file: 'july.csv',
  bytes: JULY,
  accountId,
  mapping: M,
  ...fields,
})

export function withCzk() {
  const set = setup()
  const czk = anAccount({ path: 'assets:wise:czk', kind: 'bank', currency: 'CZK' })
  ok(applyLocal(set.ledger, [czk], NOW))
  return { ...set, czk }
}

export function call(ctx: Context, input: unknown): Wire<ImportWritten> {
  const answer = runCommand(ctx, 'import.write', input, log)
  if (answer instanceof Promise) throw new Error('import.write answers at once')
  return answer
}

export function written(ctx: Context, input: unknown): ImportWritten {
  const answer = call(ctx, input)
  if (!answer.ok) throw new Error(`import.write refused: ${JSON.stringify(answer)}`)
  return answer.value
}

export function writeJuly(ctx: Context, accountId: string, fields: Partial<FileInput> = {}) {
  return written(ctx, inputOf(accountId, fields))
}

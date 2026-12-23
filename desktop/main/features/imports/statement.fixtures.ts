// Test-only: the statement builders the import tests share, and the readers of what they wrote.

import type { ImportDoc, TransactionDoc } from '@have-fish/core/documents'
import { cents, format } from '@have-fish/core/money'
import type { Mapping } from '@have-fish/core/statement'
import { expect } from 'vitest'
import type { ImportWritten, Wire } from '../../../shared/commands'
import { type Log, runCommand } from '../../commands/run'
import type { Context } from '../../context'
import type { Ledger } from '../../db/ledger'
import { applyLocal } from '../../ledger/apply'
import { anAccount, NOW, ok, tempLedger, withHome } from '../../ledger/fixtures'
import { queued } from '../../ledger/outbox'
import { getDocument } from '../../ledger/store'
import { setup, spendOf } from '../spends/spends.fixtures'
import { listTransactions } from '../spends/transactions'

export const bytesOf = (text: string): Uint8Array => new TextEncoder().encode(text)
export const JULY_TEXT = 'Date,Amount,Description\n2026-07-14,-12.50,Coffee\n2026-07-15,1500,Salary'
export const JULY = bytesOf(JULY_TEXT)
export const JULY_AND_RENT = bytesOf(`${JULY_TEXT}\n2026-07-16,-8000,Rent`)
export const TYPED_TEXT =
  'Date,Amount,Description,Type\n2026-07-14,12.50,Coffee,OUT\n2026-07-15,40.00,Gift,IN'
export const NEUTRAL_TEXT = `${TYPED_TEXT}\n2026-07-16,5.00,Swap,NEUTRAL`
export const M: Mapping = {
  date: 'Date',
  amount: { kind: 'signed', column: 'Amount' },
  description: 'Description',
  currency: null,
}
export const TYPED_M: Mapping = {
  ...M,
  amount: {
    kind: 'direction',
    column: 'Amount',
    direction: 'Type',
    outWord: 'OUT',
    inWord: 'IN',
  },
}
export const log: Log = { info: () => {}, error: () => {} }

export type FileInput = {
  file: string
  bytes: Uint8Array
  accountId: string
  mapping: Mapping
  byCurrency?: { currency: string; accountId: string }[]
}

export const inputOf = (accountId: string, fields: Partial<FileInput> = {}): FileInput => ({
  file: 'july.csv',
  bytes: JULY,
  accountId,
  mapping: M,
  ...fields,
})

export function withCzk(home = 'CAD') {
  const set = setup(withHome(tempLedger(), home))
  const czk = anAccount({ path: 'assets:wise:czk', kind: 'bank', currency: 'CZK' })
  ok(applyLocal(set.ledger, [czk], NOW))
  return { ...set, czk }
}

function atOnce<T>(answer: Wire<T> | Promise<Wire<T>>, name: string): Wire<T> {
  if (answer instanceof Promise) throw new Error(`${name} answers at once`)
  return answer
}

export function call(ctx: Context, input: unknown): Wire<ImportWritten> {
  return atOnce(runCommand(ctx, 'import.write', input, log), 'import.write')
}

export function refused(ctx: Context, input: unknown, code: string): Wire<ImportWritten> {
  const before = queued(ctx.ledger.db, 10)
  const answer = call(ctx, input)
  expect(answer).toMatchObject({ ok: false, error: code })
  expect(queued(ctx.ledger.db, 10)).toEqual(before)
  return answer
}

export function importDoc(ledger: Ledger, id: string | null): ImportDoc {
  if (id === null) throw new Error('expected an import id')
  const stored = getDocument(ledger.db, 'import', id)
  if (stored === null) throw new Error('expected an import document')
  return stored.doc
}

export function knownOf(ctx: Context, input: unknown): number[] {
  const answer = atOnce(runCommand(ctx, 'import.known', input, log), 'import.known')
  if (!answer.ok) throw new Error(`import.known refused: ${JSON.stringify(answer)}`)
  return answer.value
}

export function written(ctx: Context, input: unknown): ImportWritten {
  const answer = call(ctx, input)
  if (!answer.ok) throw new Error(`import.write refused: ${JSON.stringify(answer)}`)
  return answer.value
}

export function writeJuly(ctx: Context, accountId: string, fields: Partial<FileInput> = {}) {
  return written(ctx, inputOf(accountId, fields))
}

export function all(ledger: Ledger): TransactionDoc[] {
  return listTransactions(ledger.db).map((row) => spendOf(ledger, row.id))
}

export function only(ledger: Ledger, description: string): TransactionDoc {
  const found = all(ledger).filter((doc) => doc.description === description)
  expect(found).toHaveLength(1)
  const doc = found[0]
  if (doc === undefined) throw new Error('expected one transaction')
  return doc
}

export function sumOn(ledger: Ledger, accountId: string): string {
  const sum = all(ledger)
    .flatMap((doc) => doc.postings)
    .filter((posting) => posting.accountId === accountId)
    .reduce((total, posting) => total + cents(posting.amount), 0)
  return format(sum)
}

export function addBank(ledger: Ledger, path: string, currency: string) {
  const account = anAccount({ path, kind: 'bank', currency })
  ok(applyLocal(ledger, [account], NOW))
  return account
}

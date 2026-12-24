// Test-only: the builders of an import and of a row it wrote, beside fixtures.ts.

import { randomUUID } from 'node:crypto'
import type {
  ImportDoc,
  PostingDoc,
  TransactionDoc,
  TransactionOrigin,
} from '@have-fish/core/documents'
import { aSpendIn, MAKER, MANUAL, NOW } from './fixtures'

/** A live import, its id new unless given. */
export function anImport(fields: Partial<ImportDoc> = {}): ImportDoc {
  return {
    type: 'import',
    id: randomUUID(),
    file: 'td-oct.csv',
    hash: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
    accountId: randomUUID(),
    formatId: null,
    from: '2026-10-01',
    to: '2026-10-31',
    written: 0,
    skipped: 0,
    state: 'open',
    deletedAt: null,
    origin: MANUAL,
    ...fields,
  }
}

/** A row `imp` wrote, from the bank's text, on line `line`. */
export function importedFrom(imp: ImportDoc, line = 2): TransactionOrigin {
  return {
    source: 'import',
    createdAt: NOW,
    deviceId: MAKER,
    file: imp.file,
    line,
    text: 'GROCER',
    importId: imp.id,
  }
}

/**
 * Two imports and the two rows a join leaves, invented: a live transfer W from `from` to `to`,
 * one side's posting carrying its own day, and the other side's bank row C deleted into it.
 */
export function aJoinedPair(
  from: string,
  to: string,
  fields: { amount?: string; currency?: string; date?: string; toDay?: string; fromDay?: string },
): { impW: ImportDoc; W: TransactionDoc; impC: ImportDoc; C: TransactionDoc } {
  const toDated = fields.toDay !== undefined
  if (toDated === (fields.fromDay !== undefined)) throw new Error('joined-day')
  const datedDay = fields.toDay ?? fields.fromDay ?? ''
  const datedAccount = toDated ? to : from
  const undatedAccount = toDated ? from : to
  const amount = fields.amount ?? '500.00'
  const currency = fields.currency ?? 'CAD'
  const date = fields.date ?? '2026-10-16'
  const impW = anImport({ accountId: undatedAccount })
  const impC = anImport({ accountId: datedAccount })
  const postings: PostingDoc[] = toDated
    ? [
        { accountId: from, amount: `-${amount}`, currency },
        { accountId: to, amount, currency, date: datedDay },
      ]
    : [
        { accountId: from, amount: `-${amount}`, currency, date: datedDay },
        { accountId: to, amount, currency },
      ]
  const W = aSpendIn(currency, from, to, amount, {
    date,
    postings,
    origin: importedFrom(impW, 14),
  })
  const origin = importedFrom(impC, 31)
  if (origin.source !== 'import') throw new Error('import-origin')
  const C: TransactionDoc = {
    type: 'transaction',
    id: randomUUID(),
    date: datedDay,
    description: origin.text,
    postings: [],
    ruleId: null,
    deletedAt: NOW,
    joinedInto: W.id,
    origin,
  }
  return { impW, W, impC, C }
}

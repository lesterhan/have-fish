// A document and its rows, both ways. Pure: no database, so the tests need none.

import {
  type AccountDoc,
  type AccountOrigin,
  AmountLayoutSchema,
  type BalanceCheckDoc,
  type BankFormatDoc,
  BankFormatSchema,
  DateLayoutSchema,
  type ImportDoc,
  type RateDoc,
  type SettingDoc,
  type TransactionDoc,
  type TransactionOrigin,
} from '@have-fish/core/documents'
import { cents, format } from '@have-fish/core/money'
import { formatVersion, parseVersion, type Version } from '@have-fish/core/version'
import type { Versioned } from '@have-fish/core/versioned'
import type { z } from 'zod'
import type {
  accounts,
  balanceChecks,
  bankFormats,
  imports,
  postings,
  rates,
  settings,
  transactions,
} from '../db/schema'

export type AccountRow = typeof accounts.$inferSelect
export type TransactionRow = typeof transactions.$inferSelect
export type PostingRow = typeof postings.$inferSelect
export type RateRow = typeof rates.$inferSelect
export type SettingRow = typeof settings.$inferSelect
export type ImportRow = typeof imports.$inferSelect
export type BankFormatRow = typeof bankFormats.$inferSelect
export type BalanceCheckRow = typeof balanceChecks.$inferSelect

/** The rows a transaction is stored as. */
export function transactionRows(v: Versioned<TransactionDoc>): {
  transaction: TransactionRow
  postings: PostingRow[]
} {
  const transaction = {
    id: v.doc.id,
    date: v.doc.date,
    description: v.doc.description,
    ruleId: v.doc.ruleId,
    deletedAt: v.doc.deletedAt,
    version: formatVersion(v.version),
    ...originColumns(v.doc.origin),
  }
  const postings = v.doc.postings.map((posting, position) => ({
    transactionId: v.doc.id,
    position,
    accountId: posting.accountId,
    amountCents: cents(posting.amount),
    currency: posting.currency,
  }))
  return { transaction, postings }
}

/** The row an account is stored as. */
export function accountRows(v: Versioned<AccountDoc>): { account: AccountRow } {
  return {
    account: {
      id: v.doc.id,
      deletedAt: v.doc.deletedAt,
      path: v.doc.path,
      kind: v.doc.kind,
      currency: v.doc.currency,
      version: formatVersion(v.version),
      pathKey: v.doc.path.toLowerCase(),
      ...originColumns(v.doc.origin),
    },
  }
}

/** The row a rate is stored as: its text as it came, never a number. */
export function rateRows(v: Versioned<RateDoc>): { rate: RateRow } {
  return {
    rate: {
      id: v.doc.id,
      date: v.doc.date,
      fromCurrency: v.doc.from,
      toCurrency: v.doc.to,
      rate: v.doc.rate,
      published: v.doc.published,
      deletedAt: v.doc.deletedAt,
      version: formatVersion(v.version),
      ...originColumns(v.doc.origin),
    },
  }
}

/** The row a setting is stored as. */
export function settingRows(v: Versioned<SettingDoc>): { setting: SettingRow } {
  return {
    setting: {
      id: v.doc.id,
      name: v.doc.name,
      chosen: v.doc.chosen,
      deletedAt: v.doc.deletedAt,
      version: formatVersion(v.version),
      ...originColumns(v.doc.origin),
    },
  }
}

/** The row a bank format is stored as: its header and layouts as JSON text. */
export function bankFormatRows(v: Versioned<BankFormatDoc>): { bankFormat: BankFormatRow } {
  return {
    bankFormat: {
      id: v.doc.id,
      accountId: v.doc.accountId,
      header: JSON.stringify(v.doc.header),
      date: JSON.stringify(v.doc.date),
      amount: JSON.stringify(v.doc.amount),
      description: v.doc.description,
      currency: v.doc.currency,
      deletedAt: v.doc.deletedAt,
      version: formatVersion(v.version),
      ...originColumns(v.doc.origin),
    },
  }
}

/** The row a balance check is stored as. */
export function balanceCheckRows(v: Versioned<BalanceCheckDoc>): { balanceCheck: BalanceCheckRow } {
  return {
    balanceCheck: {
      id: v.doc.id,
      accountId: v.doc.accountId,
      date: v.doc.date,
      amount: v.doc.amount,
      currency: v.doc.currency,
      deletedAt: v.doc.deletedAt,
      version: formatVersion(v.version),
      ...originColumns(v.doc.origin),
    },
  }
}

/** The row an import is stored as. */
export function importRows(v: Versioned<ImportDoc>): { import: ImportRow } {
  return {
    import: {
      id: v.doc.id,
      file: v.doc.file,
      hash: v.doc.hash,
      accountId: v.doc.accountId,
      formatId: v.doc.formatId,
      fromDate: v.doc.from,
      toDate: v.doc.to,
      written: v.doc.written,
      skipped: v.doc.skipped,
      state: v.doc.state,
      deletedAt: v.doc.deletedAt,
      version: formatVersion(v.version),
      ...originColumns(v.doc.origin),
    },
  }
}

/** The transaction its rows hold. */
export function transactionOf(
  row: TransactionRow,
  postings: PostingRow[],
): Versioned<TransactionDoc> {
  const version = versionOf(row)
  // Sorted, so the document's order doesn't depend on the order the rows were read in.
  const postingsDoc = postings
    .toSorted((a, b) => a.position - b.position)
    .map((p) => ({
      accountId: p.accountId,
      amount: format(p.amountCents),
      currency: p.currency,
    }))
  return {
    doc: {
      type: 'transaction',
      id: row.id,
      date: row.date,
      description: row.description,
      postings: postingsDoc,
      ruleId: row.ruleId,
      deletedAt: row.deletedAt,
      origin: originOf(row),
    },
    version,
  }
}

/** The account its row holds. */
export function accountOf(row: AccountRow): Versioned<AccountDoc> {
  const version = versionOf(row)
  return {
    doc: {
      type: 'account',
      id: row.id,
      path: row.path,
      kind: row.kind,
      currency: row.currency,
      deletedAt: row.deletedAt,
      origin: accountOriginOf(row),
    },
    version,
  }
}

/** The rate its row holds. */
export function rateOf(row: RateRow): Versioned<RateDoc> {
  const version = versionOf(row)
  return {
    doc: {
      type: 'rate',
      id: row.id,
      date: row.date,
      from: row.fromCurrency,
      to: row.toCurrency,
      rate: row.rate,
      published: row.published,
      deletedAt: row.deletedAt,
      origin: accountOriginOf(row),
    },
    version,
  }
}

/** The setting its row holds. */
export function settingOf(row: SettingRow): Versioned<SettingDoc> {
  return {
    doc: {
      type: 'setting',
      id: row.id,
      name: row.name,
      chosen: row.chosen,
      deletedAt: row.deletedAt,
      origin: accountOriginOf(row),
    },
    version: versionOf(row),
  }
}

/** The bank format its row holds. */
export function bankFormatOf(row: BankFormatRow): Versioned<BankFormatDoc> {
  return {
    doc: {
      type: 'bankFormat',
      id: row.id,
      accountId: row.accountId,
      header: readColumn(row, 'header', BankFormatSchema.shape.header),
      date: readColumn(row, 'date', DateLayoutSchema),
      amount: readColumn(row, 'amount', AmountLayoutSchema),
      description: row.description,
      currency: row.currency,
      deletedAt: row.deletedAt,
      origin: accountOriginOf(row),
    },
    version: versionOf(row),
  }
}

/** One of a format's JSON columns, read by its schema. */
function readColumn<T>(
  row: BankFormatRow,
  column: 'header' | 'date' | 'amount',
  schema: z.ZodType<T>,
): T {
  let value: unknown
  try {
    value = JSON.parse(row[column])
  } catch {
    throw unreadableColumn(row, column)
  }
  const result = schema.safeParse(value)
  if (!result.success) throw unreadableColumn(row, column)
  return result.data
}

/** A column that doesn't parse or fails its schema: names the row and column only. */
function unreadableColumn(row: BankFormatRow, column: 'header' | 'date' | 'amount'): Error {
  return new Error(`Could not read bank format: ${row.id} has an unreadable ${column}`)
}

/** The balance check its row holds. */
export function balanceCheckOf(row: BalanceCheckRow): Versioned<BalanceCheckDoc> {
  return {
    doc: {
      type: 'balanceCheck',
      id: row.id,
      accountId: row.accountId,
      date: row.date,
      amount: row.amount,
      currency: row.currency,
      deletedAt: row.deletedAt,
      origin: accountOriginOf(row),
    },
    version: versionOf(row),
  }
}

/** The import its row holds. */
export function importOf(row: ImportRow): Versioned<ImportDoc> {
  return {
    doc: {
      type: 'import',
      id: row.id,
      file: row.file,
      hash: row.hash,
      accountId: row.accountId,
      formatId: row.formatId,
      from: row.fromDate,
      to: row.toDate,
      written: row.written,
      skipped: row.skipped,
      state: row.state,
      deletedAt: row.deletedAt,
      origin: accountOriginOf(row),
    },
    version: versionOf(row),
  }
}

function versionOf(row: { id: string; version: string }): Version {
  const version = parseVersion(row.version)
  if (!version.ok)
    throw new Error(`Could not parse version: ${row.id} has ${JSON.stringify(row.version)}`)
  return version.value
}

/** An origin as its columns. The last four are null unless it's an import. */
function originColumns(origin: TransactionOrigin) {
  const imported = origin.source === 'import' ? origin : null
  return {
    originSource: origin.source,
    originCreatedAt: origin.createdAt,
    originDeviceId: origin.deviceId,
    originFile: imported?.file ?? null,
    originLine: imported?.line ?? null,
    originText: imported?.text ?? null,
    originImportId: imported?.importId ?? null,
  }
}

function originOf(row: TransactionRow): TransactionOrigin {
  const made = { createdAt: row.originCreatedAt, deviceId: row.originDeviceId }
  if (row.originSource !== 'import') return { source: row.originSource, ...made }

  const { originFile: file, originLine: line, originText: text, originImportId: importId } = row
  if (file === null || line === null || text === null || importId === null) {
    throw new Error(
      `Could not read origin: ${row.id} is an import without its file, line, text or import`,
    )
  }
  return { source: 'import', ...made, file, line, text, importId }
}

/** The origin of every type but a transaction: nothing imports any of them. */
function accountOriginOf(
  row: AccountRow | RateRow | SettingRow | ImportRow | BankFormatRow | BalanceCheckRow,
): AccountOrigin {
  const source = row.originSource
  if (source === 'import') throw new Error(`Could not read origin: ${row.id} is imported`)
  return { source, createdAt: row.originCreatedAt, deviceId: row.originDeviceId }
}

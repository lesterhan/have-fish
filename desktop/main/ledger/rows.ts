// A document and its rows, both ways. Pure: no database, so the tests need none.

import type {
  AccountDoc,
  AccountOrigin,
  ImportDoc,
  RateDoc,
  SettingDoc,
  TransactionDoc,
  TransactionOrigin,
} from '@have-fish/core/documents'
import { cents, format } from '@have-fish/core/money'
import { formatVersion, parseVersion, type Version } from '@have-fish/core/version'
import type { Versioned } from '@have-fish/core/versioned'
import type { accounts, imports, postings, rates, settings, transactions } from '../db/schema'

export type AccountRow = typeof accounts.$inferSelect
export type TransactionRow = typeof transactions.$inferSelect
export type PostingRow = typeof postings.$inferSelect
export type RateRow = typeof rates.$inferSelect
export type SettingRow = typeof settings.$inferSelect
export type ImportRow = typeof imports.$inferSelect

/** The rows a transaction is stored as. */
export function transactionRows(v: Versioned<TransactionDoc>): {
  transaction: TransactionRow
  postings: PostingRow[]
} {
  const transaction = {
    id: v.doc.id,
    date: v.doc.date,
    description: v.doc.description,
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

/** An account's, a rate's, a setting's or an import's origin: nothing imports any of them. */
function accountOriginOf(row: AccountRow | RateRow | SettingRow | ImportRow): AccountOrigin {
  const source = row.originSource
  if (source === 'import') throw new Error(`Could not read origin: ${row.id} is imported`)
  return { source, createdAt: row.originCreatedAt, deviceId: row.originDeviceId }
}

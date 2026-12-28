// The bank formats the ledger keeps: those live, and the one a write keeps for its file.

import { randomUUID } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import { type BankFormatReads, formatOf, sameLayout } from '@have-fish/core/bank-format'
import type { CsvTable } from '@have-fish/core/csv'
import { checkBankFormat } from '@have-fish/core/document-checks'
import { type BankFormatDoc, BankFormatSchema } from '@have-fish/core/documents'
import type Database from 'better-sqlite3'
import { desc, isNull } from 'drizzle-orm'
import type { InputOf } from '../../../shared/commands'
import { perConnection } from '../../db/prepared'
import { bankFormats } from '../../db/schema'
import { accountRefusal, checkFormatAccount } from '../../ledger/account-checks'
import { bankFormatOf } from '../../ledger/bank-format-rows'

const statements = perConnection((orm) => ({
  live: orm
    .select()
    .from(bankFormats)
    .where(isNull(bankFormats.deletedAt))
    .orderBy(desc(bankFormats.version))
    .prepare(),
}))

/** The live bank formats, newest version first, each read as its document. */
export function liveFormats(db: Database.Database): BankFormatDoc[] {
  return statements(db)
    .live.all()
    .map((row) => bankFormatOf(row).doc)
}

/** A format's reads, the parts compared to decide whether a write keeps a new version. */
function readsOf(format: BankFormatDoc): BankFormatReads {
  const { header, date, amount, description, currency, status, paid, fee, byCurrency } = format
  return { header, date, amount, description, currency, status, paid, fee, byCurrency }
}

/** The reads with their word lists and currency entries in a fixed order. */
function sortedReads(reads: BankFormatReads): BankFormatReads {
  const amount =
    reads.amount.kind === 'direction'
      ? { ...reads.amount, leftOut: [...reads.amount.leftOut].sort() }
      : reads.amount
  const status =
    reads.status === null
      ? null
      : {
          ...reads.status,
          through: [...reads.status.through].sort(),
          leftOut: [...reads.status.leftOut].sort(),
        }
  const byCurrency = [...reads.byCurrency].sort((a, b) =>
    a.currency < b.currency ? -1 : a.currency > b.currency ? 1 : 0,
  )
  return { ...reads, amount, status, byCurrency }
}

/** The format a write keeps for its file: its old one at a new version, a new one, or none. */
export function keptFormat(
  db: Database.Database,
  input: InputOf<'import.write'>,
  read: { table: CsvTable; currencies: readonly string[] },
  made: { createdAt: number; deviceId: string },
): { id: string | null; doc: BankFormatDoc | null } {
  const old =
    liveFormats(db).find(
      (format) =>
        format.accountId === input.accountId && sameLayout(format.header, read.table.header),
    ) ?? null
  const narrowed =
    old === null
      ? null
      : {
          ...old,
          byCurrency: old.byCurrency.filter(
            (entry) => accountRefusal(db, entry.accountId, [entry.currency]) === null,
          ),
        }
  const reads = formatOf(
    read.table,
    input.mapping,
    input.byCurrency ?? [],
    read.currencies,
    narrowed,
  )
  if (old !== null && isDeepStrictEqual(sortedReads(readsOf(old)), sortedReads(reads))) {
    return { id: old.id, doc: null }
  }
  const doc: BankFormatDoc = {
    type: 'bankFormat',
    id: old?.id ?? randomUUID(),
    accountId: input.accountId,
    ...reads,
    deletedAt: null,
    origin: old?.origin ?? { source: 'manual', ...made },
  }
  if (
    !BankFormatSchema.safeParse(doc).success ||
    !checkBankFormat(doc).ok ||
    checkFormatAccount(db, doc) !== null
  ) {
    return { id: old?.id ?? null, doc: null }
  }
  return { id: doc.id, doc }
}

// A bank format's row: its header and layouts kept as JSON text, read back by their schemas.

import {
  AmountLayoutSchema,
  type BankFormatDoc,
  BankFormatSchema,
  DateLayoutSchema,
  StatusLayoutSchema,
} from '@have-fish/core/documents'
import { formatVersion } from '@have-fish/core/version'
import type { Versioned } from '@have-fish/core/versioned'
import type { z } from 'zod'
import type { bankFormats } from '../db/schema'
import { accountOriginOf, originColumns, versionOf } from './rows'

export type BankFormatRow = typeof bankFormats.$inferSelect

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
      status: v.doc.status === null ? null : JSON.stringify(v.doc.status),
      paid: v.doc.paid === null ? null : JSON.stringify(v.doc.paid),
      fee: v.doc.fee === null ? null : JSON.stringify(v.doc.fee),
      byCurrency: JSON.stringify(v.doc.byCurrency),
      deletedAt: v.doc.deletedAt,
      version: formatVersion(v.version),
      ...originColumns(v.doc.origin),
    },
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
      status: row.status === null ? null : readColumn(row, 'status', StatusLayoutSchema),
      paid: row.paid === null ? null : readColumn(row, 'paid', BankFormatSchema.shape.paid),
      fee: row.fee === null ? null : readColumn(row, 'fee', BankFormatSchema.shape.fee),
      byCurrency: readColumn(row, 'byCurrency', BankFormatSchema.shape.byCurrency),
      deletedAt: row.deletedAt,
      origin: accountOriginOf(row),
    },
    version: versionOf(row),
  }
}

type BankFormatColumn = 'header' | 'date' | 'amount' | 'status' | 'paid' | 'fee' | 'byCurrency'

/** One of a format's JSON columns, read by its schema. */
function readColumn<T>(row: BankFormatRow, column: BankFormatColumn, schema: z.ZodType<T>): T {
  const text = row[column]
  if (text === null) throw unreadableColumn(row, column)
  let value: unknown
  try {
    value = JSON.parse(text)
  } catch {
    throw unreadableColumn(row, column)
  }
  const result = schema.safeParse(value)
  if (!result.success) throw unreadableColumn(row, column)
  return result.data
}

/** A column that doesn't parse or fails its schema: names the row and column only. */
function unreadableColumn(row: BankFormatRow, column: BankFormatColumn): Error {
  return new Error(`Could not read bank format: ${row.id} has an unreadable ${column}`)
}

// What importing a bank statement asks of main, and what it answers.

import type { BankFormatDoc, ImportDoc } from '@have-fish/core/documents'
import type { Mapping } from '@have-fish/core/statement'
import { z } from 'zod'
import { typed } from './wire'

/** A statement file larger than this is refused before it is read. */
export const MAX_STATEMENT_BYTES = 10_000_000

const column = typed(255)
const word = typed(255).min(1)
const mapping = z.strictObject({
  date: column,
  amount: z.discriminatedUnion('kind', [
    z.strictObject({ kind: z.literal('signed'), column }),
    z.strictObject({ kind: z.literal('liability'), column }),
    z.strictObject({
      kind: z.literal('direction'),
      column,
      direction: column,
      outWord: word,
      inWord: word.nullable(),
      move: z.strictObject({ word }).exactOptional(),
    }),
  ]),
  description: column,
  currency: column.nullable(),
  status: z.strictObject({ column, through: z.array(word).max(255) }).exactOptional(),
  paid: z.strictObject({ amount: column, currency: column }).exactOptional(),
  fee: z
    .strictObject({ amount: column, currency: column.nullable(), on: z.enum(['top', 'part']) })
    .exactOptional(),
}) satisfies z.ZodType<Mapping>

const statement = z
  .strictObject({
    file: typed(255).min(1),
    bytes: z.instanceof(Uint8Array).refine((b) => b.byteLength <= MAX_STATEMENT_BYTES),
    accountId: z.uuid(),
    mapping,
    /** The account for each other currency; import.write refuses a file that leaves one out. */
    byCurrency: z
      .array(z.strictObject({ currency: typed(3).min(3), accountId: z.uuid() }))
      .max(50)
      .exactOptional(),
    /** Where each move within one currency went, by its line; import.write refuses one missing. */
    movedTo: z
      .array(z.strictObject({ line: z.number().int().min(1), accountId: z.uuid() }))
      .max(10_000)
      .exactOptional(),
  })
  .refine((value) => {
    const entries = value.byCurrency ?? []
    const moved = value.movedTo ?? []
    return (
      new Set(entries.map((entry) => entry.currency)).size === entries.length &&
      new Set(entries.map((entry) => entry.accountId)).size === entries.length &&
      entries.every((entry) => entry.accountId !== value.accountId) &&
      new Set(moved.map((entry) => entry.line)).size === moved.length
    )
  })

export const importInputs = {
  'import.write': statement,
  'import.list': z.strictObject({}),
  'import.rows': z.strictObject({ id: z.uuid() }),
  'import.known': statement,
  'import.formats': z.strictObject({}),
  /** An import's file taken out, if `changed` is how many of its rows were sorted or renamed. */
  'import.remove': z.strictObject({ id: z.uuid(), changed: z.number().int().min(0) }),
}

/** One write's imports and rows: written, skipped, in a currency with no account or left out. */
export type ImportWritten = {
  /** The first import written, Into's when it wrote; null when none was. */
  id: string | null
  written: number
  skipped: number
  other: number
  neither: number
  /** Fees written beside their rows; left out when none was. */
  fees?: number
  /** Of the rows written, the moves; left out when none was. */
  moves?: number
}

/** One import: its file, account, days and state, and how many of its rows are left to sort. */
export type ListedImport = {
  id: string
  file: string
  account: string | null
  from: string
  to: string
  state: ImportDoc['state']
  left: number
}

/** What a removal took: its file's imports, its live rows' count, and the accounts they left. */
export type ImportRemoved = {
  /** The file's import documents, in the list's order, newest first. */
  ids: string[]
  /** How many live rows it took, fees and moves included. */
  rows: number
  /** The names of the accounts of mine whose balances it changed. */
  accounts: string[]
}

export interface ImportValues {
  'import.write': ImportWritten
  'import.list': ListedImport[]
  /** The ids of its live rows left to sort, in the list's order. */
  'import.rows': string[]
  /** The lines of its rows in a currency it goes into that writing it would skip. */
  'import.known': number[]
  /** The live bank formats, newest first. */
  'import.formats': BankFormatDoc[]
  /** What removing a file's import took. */
  'import.remove': ImportRemoved
}

/** What an undo step of an import, or of its file's removal, is called. */
export type ImportStep =
  | { action: 'importFile'; file: string }
  | { action: 'removeImport'; file: string }

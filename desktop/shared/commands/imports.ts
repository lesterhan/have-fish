// What importing a bank statement asks of main, and what it answers.

import type { ImportDoc } from '@have-fish/core/documents'
import type { Mapping } from '@have-fish/core/statement'
import { z } from 'zod'
import { typed } from './wire'

/** A statement file larger than this is refused before it is read. */
export const MAX_STATEMENT_BYTES = 10_000_000

const column = typed(255)
const mapping = z.strictObject({
  date: column,
  amount: z.discriminatedUnion('kind', [
    z.strictObject({ kind: z.literal('signed'), column }),
    z.strictObject({ kind: z.literal('liability'), column }),
  ]),
  description: column,
  currency: column.nullable(),
}) satisfies z.ZodType<Mapping>

const statement = z.strictObject({
  file: typed(255).min(1),
  bytes: z.instanceof(Uint8Array).refine((b) => b.byteLength <= MAX_STATEMENT_BYTES),
  accountId: z.uuid(),
  mapping,
})

export const importInputs = {
  'import.write': statement,
  'import.list': z.strictObject({}),
  'import.rows': z.strictObject({ id: z.uuid() }),
  'import.known': statement,
}

/** What one write did: the import it made, and the rows written, skipped or in another currency. */
export type ImportWritten = {
  id: string | null
  written: number
  skipped: number
  other: number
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

export interface ImportValues {
  'import.write': ImportWritten
  'import.list': ListedImport[]
  /** The ids of its live rows left to sort, in the list's order. */
  'import.rows': string[]
  /** The lines of its rows in the account's currency that the ledger holds, live or removed. */
  'import.known': number[]
}

/** What an undo step of an import is called. */
export type ImportStep = { action: 'importFile'; file: string }

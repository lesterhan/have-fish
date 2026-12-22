// What importing a bank statement asks of main, and what it answers.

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

export const importInputs = {
  'import.write': z.strictObject({
    file: typed(255).min(1),
    bytes: z.instanceof(Uint8Array).refine((b) => b.byteLength <= MAX_STATEMENT_BYTES),
    accountId: z.uuid(),
    mapping,
  }),
}

/** What one write did: the import it made, and the rows written, skipped or in another currency. */
export type ImportWritten = {
  id: string | null
  written: number
  skipped: number
  other: number
}

export interface ImportValues {
  'import.write': ImportWritten
}

/** What an undo step of an import is called. */
export type ImportStep = { action: 'importFile'; file: string }

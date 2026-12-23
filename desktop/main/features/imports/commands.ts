// Importing a bank statement: writing its rows into one account, and listing the imports.

import type { importInputs } from '../../../shared/commands'
import type { HandlersFor } from '../../commands/handlers'
import { knownLines, writeImport } from './imports'
import { listImports, rowIdsLeft } from './listing'

export const handlers: HandlersFor<keyof typeof importInputs> = {
  'import.write': writeImport,
  'import.list': (ctx) => ({ ok: true, value: listImports(ctx.ledger.db) }),
  'import.rows': (ctx, { id }) => ({ ok: true, value: rowIdsLeft(ctx.ledger.db, id) }),
  'import.known': knownLines,
}

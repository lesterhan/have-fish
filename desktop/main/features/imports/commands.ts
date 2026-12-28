// Importing a bank statement: writing its rows, listing the imports, and removing a file's.

import type { importInputs } from '../../../shared/commands'
import type { HandlersFor } from '../../commands/handlers'
import { liveFormats } from './formats'
import { writeImport } from './imports'
import { knownLines } from './known'
import { listImports, rowIdsLeft } from './listing'
import { removeImport } from './removal'

export const handlers: HandlersFor<keyof typeof importInputs> = {
  'import.write': writeImport,
  'import.list': (ctx) => ({ ok: true, value: listImports(ctx.ledger.db) }),
  'import.rows': (ctx, { id }) => ({ ok: true, value: rowIdsLeft(ctx.ledger.db, id) }),
  'import.known': knownLines,
  'import.formats': (ctx) => ({ ok: true, value: liveFormats(ctx.ledger.db) }),
  'import.remove': removeImport,
}

// Test-only: the builders of an import and of a row it wrote, beside fixtures.ts.

import { randomUUID } from 'node:crypto'
import type { ImportDoc, TransactionOrigin } from '@have-fish/core/documents'
import { MAKER, MANUAL, NOW } from './fixtures'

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

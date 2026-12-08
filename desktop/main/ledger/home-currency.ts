// The home currency the ledger chose: one setting, none until it chooses one or once cleared.

import type Database from 'better-sqlite3'
import { settingId } from './setting-id'
import { getDocument } from './store'

/** The home currency the ledger chose: null where it never chose one, or chose none. */
export function homeCurrencyIn(db: Database.Database): string | null {
  const stored = getDocument(db, 'setting', settingId('homeCurrency'))
  return stored === null || stored.doc.deletedAt !== null ? null : stored.doc.chosen
}

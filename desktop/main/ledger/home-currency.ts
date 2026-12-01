// The home currency the ledger chose: one setting, and CAD until it chooses one.

import type Database from 'better-sqlite3'
import { HOME_CURRENCY } from '../../shared/currency'
import { settingId } from './setting-id'
import { getDocument } from './store'

/** The home currency the ledger chose; CAD where it chose none, or took its choice back. */
export function homeCurrencyIn(db: Database.Database): string {
  const stored = getDocument(db, 'setting', settingId('homeCurrency'))
  return stored !== null && stored.doc.deletedAt === null ? stored.doc.chosen : HOME_CURRENCY
}

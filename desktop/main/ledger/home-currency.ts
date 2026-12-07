// The home currency the ledger chose: one setting, CAD until it chooses one, none once cleared.

import type Database from 'better-sqlite3'
import { HOME_CURRENCY } from '../../shared/currency'
import { settingId } from './setting-id'
import { getDocument } from './store'

/** The home currency the ledger chose: CAD where it never chose one, null where it chose none. */
export function homeCurrencyIn(db: Database.Database): string | null {
  const stored = getDocument(db, 'setting', settingId('homeCurrency'))
  if (stored === null) return HOME_CURRENCY
  return stored.doc.deletedAt === null ? stored.doc.chosen : null
}

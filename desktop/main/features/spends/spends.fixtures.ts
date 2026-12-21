// The shared builders the spends tests use: a clock, a ledger, and the readers over it.

import type { AccountDoc, TransactionDoc } from '@have-fish/core/documents'
import { expect } from 'vitest'
import type { Changed } from '../../../shared/commands'
import { present } from '../../../shared/present'
import type { Time } from '../../context'
import { contextFor } from '../../context'
import type { Ledger } from '../../db/ledger'
import { tempLedger, withHome } from '../../ledger/fixtures'
import { getDocument } from '../../ledger/store'

// 03:00 on the 30th in UTC, still the evening of the 29th in Vancouver.
export const LATE = Date.UTC(2026, 9, 30, 3)
const ZONE = 'America/Vancouver'

export function setup(ledger = withHome(tempLedger())) {
  const announced: Changed[][] = []
  const clock: Time & { at: number } = { at: LATE, now: () => clock.at, timeZone: () => ZONE }
  const ctx = contextFor({ ledger, announce: (changed) => announced.push(changed), time: clock })
  return { ledger, ctx, announced, clock }
}

export const count = (ledger: Ledger, table: string) =>
  ledger.db.prepare(`SELECT count(*) FROM ${table}`).pluck().get()

/** The live account at `path`, as stored. */
export function accountAt(ledger: Ledger, path: string): AccountDoc {
  const ids = ledger.db
    .prepare<[string], string>('SELECT id FROM accounts WHERE path = ? AND deletedAt IS NULL')
    .pluck()
    .all(path)
  expect(ids).toHaveLength(1)
  const id = present(ids[0], 'ids[0]')
  const stored = getDocument(ledger.db, 'account', id)
  if (stored === null) throw new Error(`no account at ${path}`)
  return stored.doc
}

export function spendOf(ledger: Ledger, id: string): TransactionDoc {
  const stored = getDocument(ledger.db, 'transaction', id)
  if (stored === null) throw new Error(`no transaction ${id}`)
  return stored.doc
}

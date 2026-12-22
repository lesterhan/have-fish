// Every kept release opens by today's build, and each envelope reads back as the file holds it.

import { copyFileSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readVersioned, type Versioned } from '@have-fish/core/versioned'
import { describe, expect, onTestFinished, test } from 'vitest'
import { STORED_TYPES } from '../ledger/document-types'
import { ok } from '../ledger/fixtures'
import { getDocument } from '../ledger/store'
import { openLedger } from './ledger'
import { MIGRATIONS } from './migrations'

const RELEASES = join(import.meta.dirname, '..', '..', 'releases')
const KEPT = ['ledger.sqlite', 'envelopes.json']

const versions = existsSync(RELEASES)
  ? readdirSync(RELEASES, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .sort()
  : []

/** Copies a kept release into a fresh temp folder and opens it by today's migrations. */
function openKept(version: string) {
  const dir = mkdtempSync(join(tmpdir(), 'havefish-kept-'))
  onTestFinished(() => rmSync(dir, { recursive: true, force: true }))
  for (const name of KEPT) copyFileSync(join(RELEASES, version, name), join(dir, name))
  const ledger = ok(
    openLedger({
      dir,
      installId: 'install-kept',
      migrations: MIGRATIONS,
      now: Date.UTC(2026, 11, 21, 12),
    }),
  )
  onTestFinished(() => ledger.close())
  const envelopes: Versioned[] = JSON.parse(readFileSync(join(dir, 'envelopes.json'), 'utf8'))
  return { ledger, envelopes }
}

describe('the kept ledgers', () => {
  test('desktop/releases holds at least one folder, and each holds ledger.sqlite and envelopes.json', () => {
    expect(versions.length).toBeGreaterThan(0)
    for (const version of versions) {
      expect(readdirSync(join(RELEASES, version)).sort(), `releases/${version}`).toEqual(
        [...KEPT].sort(),
      )
    }
  })

  test('each kept ledger opens with today’s migrations and is left byte for byte as it was', () => {
    for (const version of versions) {
      const kept = join(RELEASES, version, 'ledger.sqlite')
      const before = readFileSync(kept)
      openKept(version)
      expect(before.equals(readFileSync(kept)), `releases/${version} ledger.sqlite`).toBe(true)
    }
  })
})

describe('the kept envelopes', () => {
  test('each kept document is in the migrated file, and its table holds one row per envelope', () => {
    for (const version of versions) {
      const { ledger, envelopes } = openKept(version)
      for (const envelope of envelopes) {
        const which = `releases/${version} ${envelope.doc.type} ${envelope.doc.id}`
        expect(getDocument(ledger.db, envelope.doc.type, envelope.doc.id), which).not.toBeNull()
      }
      for (const type of Object.keys(STORED_TYPES) as (keyof typeof STORED_TYPES)[]) {
        const kept = envelopes.filter((envelope) => envelope.doc.type === type).length
        const rows = ledger.db
          .prepare(`SELECT count(*) FROM ${STORED_TYPES[type].table}`)
          .pluck()
          .get()
        expect(rows, `releases/${version} ${type}`).toBe(kept)
      }
    }
  })

  test('each kept envelope reads by readVersioned as the migrated file holds it', () => {
    for (const version of versions) {
      const { ledger, envelopes } = openKept(version)
      for (const envelope of envelopes) {
        const which = `releases/${version} ${envelope.doc.type} ${envelope.doc.id}`
        const read = readVersioned(envelope)
        expect(read.ok, which).toBe(true)
        if (!read.ok) continue
        const stored = getDocument(ledger.db, envelope.doc.type, envelope.doc.id)
        expect(stored, which).not.toBeNull()
        expect(read.value, which).toEqual(stored)
      }
    }
  })
})

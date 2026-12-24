// Every kept release opens by today's build, and each envelope reads back as the file holds it.

import { copyFileSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readVersioned, type Versioned } from '@have-fish/core/versioned'
import { afterAll, beforeAll, describe, expect, onTestFinished, test } from 'vitest'
import { version } from '../../package.json'
import { keepRelease } from '../../tools/seed/release'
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

type Release = { label: string; folder: string }

// Today's release is written once for the file, in a hook so its removal runs whenever it does.
let todayRoot: string
let releases: Release[]
beforeAll(() => {
  todayRoot = mkdtempSync(join(tmpdir(), 'havefish-today-'))
  keepRelease(version, todayRoot)
  releases = [
    { label: 'today', folder: join(todayRoot, version) },
    ...versions.map((kept) => ({ label: `releases/${kept}`, folder: join(RELEASES, kept) })),
  ]
})
afterAll(() => rmSync(todayRoot, { recursive: true, force: true }))

/** Copies a release into a fresh temp folder and opens it by today's migrations. */
function openKept(release: Release) {
  const dir = mkdtempSync(join(tmpdir(), 'havefish-kept-'))
  onTestFinished(() => rmSync(dir, { recursive: true, force: true }))
  for (const name of KEPT) copyFileSync(join(release.folder, name), join(dir, name))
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
  test('each folder in desktop/releases holds exactly ledger.sqlite and envelopes.json', () => {
    if (!existsSync(RELEASES)) return
    for (const entry of readdirSync(RELEASES, { withFileTypes: true })) {
      expect(entry.isDirectory(), `releases/${entry.name}`).toBe(true)
      expect(readdirSync(join(RELEASES, entry.name)).sort(), `releases/${entry.name}`).toEqual(
        [...KEPT].sort(),
      )
    }
  })

  test('the kept releases read hold today’s release beside each kept folder', () => {
    expect(releases.length, 'today plus each kept folder').toBe(versions.length + 1)
    expect(releases[0]?.label, 'today first').toBe('today')
    for (const kept of versions) {
      expect(
        releases.some((release) => release.label === `releases/${kept}`),
        `releases/${kept} read`,
      ).toBe(true)
    }
  })

  test('each kept ledger opens with today’s migrations and is left byte for byte as it was', () => {
    for (const release of releases) {
      const kept = join(release.folder, 'ledger.sqlite')
      const before = readFileSync(kept)
      openKept(release)
      expect(before.equals(readFileSync(kept)), `${release.label} ledger.sqlite`).toBe(true)
    }
  })
})

describe('the kept envelopes', () => {
  test('each kept document is in the migrated file, and its table holds one row per envelope', () => {
    for (const release of releases) {
      const { ledger, envelopes } = openKept(release)
      for (const envelope of envelopes) {
        const which = `${release.label} ${envelope.doc.type} ${envelope.doc.id}`
        expect(getDocument(ledger.db, envelope.doc.type, envelope.doc.id), which).not.toBeNull()
      }
      for (const [type, { table }] of Object.entries(STORED_TYPES)) {
        const kept = envelopes.filter((envelope) => envelope.doc.type === type).length
        const rows = ledger.db.prepare(`SELECT count(*) FROM ${table}`).pluck().get()
        expect(rows, `${release.label} ${type}`).toBe(kept)
      }
    }
  })

  test('each kept envelope reads by readVersioned as the migrated file holds it', () => {
    for (const release of releases) {
      const { ledger, envelopes } = openKept(release)
      for (const envelope of envelopes) {
        const which = `${release.label} ${envelope.doc.type} ${envelope.doc.id}`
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

import { randomBytes } from 'node:crypto'
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { failure } from '@have-fish/core/outcome'
import Database from 'better-sqlite3'
import { drizzle } from 'drizzle-orm/better-sqlite3'
import { afterEach, beforeEach, describe, expect, onTestFinished, test, vi } from 'vitest'
import { type Ledger, type OpenOptions, openLedger } from './ledger'
import type { Migration } from './migrate'
import { MIGRATIONS } from './migrations'
import { meta } from './schema'

const NOW = Date.UTC(2026, 9, 22, 12)
const INSTALL = 'install-a'

// Each test gets a fresh temp folder, deleted afterwards.
let root: string
const opened: Ledger[] = []

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'havefish-ledger-'))
})

afterEach(() => {
  for (const ledger of opened.splice(0)) ledger.close()
  rmSync(root, { recursive: true, force: true })
})

/**
 * Opens a ledger that is closed after the test, as `INSTALL` unless told otherwise. A refusal
 * fails the test.
 */
function open(options: Omit<OpenOptions, 'now' | 'installId'> & { installId?: string }): Ledger {
  const result = openLedger({ now: NOW, installId: INSTALL, ...options })
  if (!result.ok) throw new Error(`refused: ${result.failure.code}`)
  opened.push(result.value)
  return result.value
}

test('makes a missing directory, readable by you alone', () => {
  const dir = join(root, 'ledger')
  open({ dir })
  expect(statSync(dir).mode & 0o777).toBe(0o700)
})

test('tightens permission of existing directory to readable by you alone', () => {
  const dir = join(root, 'ledger')
  mkdirSync(dir, { recursive: true, mode: 0o755 })
  open({ dir })
  expect(statSync(dir).mode & 0o777).toBe(0o700)
})

test('creates a ledger db file', () => {
  const dir = join(root, 'ledger')
  open({ dir })
  expect(existsSync(join(dir, 'ledger.sqlite'))).toBeTruthy()
})

test('a zero-byte ledger file opens as a new ledger', () => {
  const dir = join(root, 'ledger')
  mkdirSync(dir)
  writeFileSync(join(dir, 'ledger.sqlite'), '')

  const ledger = open({ dir })

  expect(ledger.meta).toEqual({
    ledgerId: expect.stringMatching(/^[0-9a-f]{32}$/),
    deviceId: expect.stringMatching(/^[0-9a-f]{16}$/),
    installId: INSTALL,
    createdAt: NOW,
  })
})

test('pragmas are set properly', () => {
  const ledger = open({ dir: join(root, 'ledger') })
  expect(ledger.db.pragma('journal_mode', { simple: true })).toBe('wal')
  expect(ledger.db.pragma('synchronous', { simple: true })).toBe(2)
  expect(ledger.db.pragma('foreign_keys', { simple: true })).toBe(1)
  expect(ledger.db.pragma('busy_timeout', { simple: true })).toBe(5000)
})

test('a file whose journal mode stays out of WAL is refused', () => {
  const { pragma } = Database.prototype
  // As SQLite answers where the disk can't do WAL: the old mode, and no error.
  const spy = vi.spyOn(Database.prototype, 'pragma').mockImplementation(function (
    this: Database.Database,
    source,
    options,
  ) {
    if (source !== 'journal_mode = WAL') return pragma.call(this, source, options)
    return options?.simple ? 'delete' : [{ journal_mode: 'delete' }]
  })
  onTestFinished(() => spy.mockRestore())
  expect(() => openLedger({ dir: join(root, 'ledger'), installId: INSTALL, now: NOW })).toThrow(
    "the ledger's journal mode stayed delete, not wal",
  )
})

test('a reopened file is still synchronous FULL', () => {
  // This build of better-sqlite3 reopens a WAL file at NORMAL (1), so the pragma must be set.
  const dir = join(root, 'ledger')
  open({ dir }).close()
  const reopened = open({ dir })
  expect(reopened.db.pragma('synchronous', { simple: true })).toBe(2)
})

describe('only a have-fish ledger is opened', () => {
  test("a new file is stamped with have-fish's application id", () => {
    const ledger = open({ dir: join(root, 'ledger') })
    // "fish" in ASCII. Never change it: every existing ledger carries it.
    expect(ledger.db.pragma('application_id', { simple: true })).toBe(0x66697368)
  })

  /** Makes `ledger.sqlite` with another app's SQLite file, and returns its bytes. */
  function otherApp(make: (db: Database.Database) => void): {
    dir: string
    file: string
    bytes: Buffer
  } {
    const dir = join(root, 'ledger')
    const file = join(dir, 'ledger.sqlite')
    mkdirSync(dir)
    const db = new Database(file)
    make(db)
    db.close()
    return { dir, file, bytes: readFileSync(file) }
  }

  test('refuses an SQLite file with no id and tables of its own, and leaves it as it was', () => {
    const { dir, file, bytes } = otherApp((db) => db.exec('CREATE TABLE notes (body TEXT)'))

    expect(openLedger({ dir, installId: INSTALL, now: NOW })).toEqual(
      failure('LEDGER_UNREADABLE', { path: file }),
    )
    expect(readFileSync(file).equals(bytes)).toBe(true)
    expect(existsSync(`${file}-wal`)).toBe(false)
  })

  test("refuses an SQLite file with another app's id, and leaves it as it was", () => {
    const { dir, file, bytes } = otherApp((db) => db.pragma('application_id = 305419896'))

    expect(openLedger({ dir, installId: INSTALL, now: NOW })).toEqual(
      failure('LEDGER_UNREADABLE', { path: file }),
    )
    expect(readFileSync(file).equals(bytes)).toBe(true)
  })
})

test('refuses a file that is not SQLite, and leaves it as it was', () => {
  const dir = join(root, 'ledger')
  const file = join(dir, 'ledger.sqlite')
  mkdirSync(dir)
  const garbage = randomBytes(4096)
  writeFileSync(file, garbage)

  expect(openLedger({ dir, installId: INSTALL, now: NOW })).toEqual(
    failure('LEDGER_UNREADABLE', { path: file }),
  )
  expect(readFileSync(file).equals(garbage)).toBe(true)
})

describe('mustExist', () => {
  test('a ledger that was removed is refused as missing and not remade', () => {
    const dir = join(root, 'ledger')
    const file = join(dir, 'ledger.sqlite')
    open({ dir }).close()
    for (const suffix of ['', '-wal', '-shm']) rmSync(`${file}${suffix}`, { force: true })

    expect(openLedger({ dir, installId: INSTALL, now: NOW, mustExist: true })).toEqual(
      failure('LEDGER_MISSING', { path: file }),
    )
    expect(existsSync(file)).toBe(false)
  })

  test('a missing directory is refused as missing and never made', () => {
    const dir = join(root, 'ledger')

    expect(openLedger({ dir, installId: INSTALL, now: NOW, mustExist: true })).toEqual(
      failure('LEDGER_MISSING', { path: join(dir, 'ledger.sqlite') }),
    )
    expect(existsSync(dir)).toBe(false)
  })

  test('a zero-byte ledger file is refused as missing and stays 0 bytes', () => {
    const dir = join(root, 'ledger')
    mkdirSync(dir)
    const file = join(dir, 'ledger.sqlite')
    writeFileSync(file, '')

    expect(openLedger({ dir, installId: INSTALL, now: NOW, mustExist: true })).toEqual(
      failure('LEDGER_MISSING', { path: file }),
    )
    expect(statSync(file).size).toBe(0)
  })

  test('a ledger that is there opens with the same id', () => {
    const dir = join(root, 'ledger')
    const first = open({ dir })
    const ledgerId = first.meta.ledgerId
    first.close()

    const reopened = open({ dir, mustExist: true })

    expect(reopened.meta.ledgerId).toBe(ledgerId)
  })
})

describe('migrations', () => {
  const first: Migration = { tag: '0000_first', statements: ['CREATE TABLE item (x)'] }
  const later: Migration = { tag: '0001_later', statements: ['CREATE TABLE later (x)'] }
  // After the bundled ones, as a real file's next migrations would be.
  const upToFirst = [...MIGRATIONS, first]
  const upToLater = [...MIGRATIONS, first, later]

  test('with no migrations given, a ledger gets the bundled ones', () => {
    const ledger = open({ dir: join(root, 'ledger') })
    expect(ledger.db.prepare('SELECT tag FROM __migrations ORDER BY rowid').pluck().all()).toEqual(
      MIGRATIONS.map((m) => m.tag),
    )
    expect(tables(ledger.db)).toContain('meta')
  })

  test('opening applies the migrations it is given', () => {
    const ledger = open({ dir: join(root, 'ledger'), migrations: upToFirst })
    expect(ledger.db.prepare('SELECT tag FROM __migrations ORDER BY rowid').pluck().all()).toEqual(
      upToFirst.map((m) => m.tag),
    )
  })

  test('a file a newer build migrated is refused, and its bytes are unchanged', () => {
    const dir = join(root, 'ledger')
    const file = join(dir, 'ledger.sqlite')
    open({ dir, migrations: upToLater }).close()
    const before = readFileSync(file)

    expect(openLedger({ dir, installId: INSTALL, migrations: upToFirst, now: NOW })).toEqual(
      failure('LEDGER_TOO_NEW', { path: file, unknown: ['0001_later'] }),
    )
    expect(readFileSync(file).equals(before)).toBe(true)
  })

  /** Opens a copy read-only, runs `read` on it, and closes it. */
  function inCopy<T>(path: string, read: (copy: Database.Database) => T): T {
    const copy = new Database(path, { readonly: true })
    try {
      return read(copy)
    } finally {
      copy.close()
    }
  }
  const tables = (db: Database.Database) =>
    db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name").pluck().all()
  /** The tables these tests' own migrations make, so a new bundled table doesn't change them. */
  const fixtureTables = (db: Database.Database) =>
    tables(db).filter((name) => name === 'item' || name === 'later')

  test('a new migration is preceded by one backup, private, with the old schema', () => {
    const dir = join(root, 'ledger')
    const ledger = open({ dir, migrations: upToFirst })
    ledger.db.prepare('INSERT INTO item VALUES (1)').run()
    ledger.close()

    const live = open({ dir, migrations: upToLater })

    const backups = join(dir, 'backups')
    expect(statSync(backups).mode & 0o777).toBe(0o700)
    expect(readdirSync(backups)).toEqual([
      'ledger-2026-10-22T12-00-00-000Z-before-0001_later.sqlite',
    ])
    const backup = join(backups, readdirSync(backups)[0] ?? '')
    expect(inCopy(backup, fixtureTables)).toEqual(['item'])
    expect(inCopy(backup, (copy) => copy.prepare('SELECT x FROM item').pluck().all())).toEqual([1])
    expect(fixtureTables(live.db)).toEqual(['item', 'later'])
  })

  test('a backup can be put back as the ledger and opened', () => {
    const dir = join(root, 'ledger')
    const ledger = open({ dir, migrations: upToFirst })
    ledger.db.prepare('INSERT INTO item VALUES (1)').run()
    ledger.close()
    open({ dir, migrations: upToLater }).close()
    const backup = join(dir, 'backups', readdirSync(join(dir, 'backups'))[0] ?? '')

    // How a user puts a backup back: a fresh folder, with the backup as ledger.sqlite.
    const restored = join(root, 'restored')
    mkdirSync(restored)
    copyFileSync(backup, join(restored, 'ledger.sqlite'))
    const reopened = open({ dir: restored, migrations: upToLater })

    expect(reopened.db.prepare('SELECT x FROM item').pluck().all()).toEqual([1])
    expect(fixtureTables(reopened.db)).toEqual(['item', 'later'])
  })

  test('the backup has commits still in the WAL, which a file copy would miss', () => {
    const dir = join(root, 'ledger')
    const file = join(dir, 'ledger.sqlite')
    // Left open, so its commit stays in ledger.sqlite-wal and never reaches ledger.sqlite.
    const writer = open({ dir, migrations: upToFirst })
    writer.db.prepare('INSERT INTO item VALUES (1)').run()

    const fileCopy = join(root, 'file-copy.sqlite')
    copyFileSync(file, fileCopy)
    // Not even the table: the migration's commit is in the WAL too.
    expect(inCopy(fileCopy, tables)).toEqual([])

    open({ dir, migrations: upToLater })
    const backup = join(dir, 'backups', readdirSync(join(dir, 'backups'))[0] ?? '')
    expect(inCopy(backup, (copy) => copy.prepare('SELECT x FROM item').pluck().all())).toEqual([1])
  })

  test('a start that keeps failing leaves one backup', () => {
    const dir = join(root, 'ledger')
    const broken: Migration = { tag: '0001_broken', statements: ['ALTER TABLE missing ADD y'] }
    const ledger = open({ dir, migrations: upToFirst })
    ledger.db.prepare('INSERT INTO item VALUES (1)').run()
    ledger.close()

    for (const at of [NOW, NOW + 1000, NOW + 2000]) {
      expect(() =>
        openLedger({ dir, installId: INSTALL, migrations: [...upToFirst, broken], now: at }),
      ).toThrow(/no such table/)
    }
    expect(readdirSync(join(dir, 'backups'))).toEqual([
      'ledger-2026-10-22T12-00-00-000Z-before-0001_broken.sqlite',
    ])
  })
})

describe('meta row', () => {
  test('new ledger records the install, with zero clock and new ids', () => {
    const ledger = open({ dir: join(root, 'ledger') })
    const rows = drizzle(ledger.db).select().from(meta).all()
    expect(rows).toEqual([
      {
        id: 1,
        ledgerId: expect.stringMatching(/^[0-9a-f]{32}$/),
        deviceId: expect.stringMatching(/^[0-9a-f]{16}$/),
        installId: INSTALL,
        clockWallMs: 0,
        clockCounter: 0,
        createdAt: NOW,
      },
    ])
  })

  test('reopening the ledger does not recreate the meta row', () => {
    const ledger = open({ dir: join(root, 'ledger') })
    const rows = drizzle(ledger.db).select().from(meta).all()
    expect(rows).toEqual([
      {
        id: 1,
        ledgerId: expect.stringMatching(/^[0-9a-f]{32}$/),
        deviceId: expect.stringMatching(/^[0-9a-f]{16}$/),
        installId: INSTALL,
        clockWallMs: 0,
        clockCounter: 0,
        createdAt: NOW,
      },
    ])
    const reopenedLedger = open({ dir: join(root, 'ledger') })
    const reopenedMetaRows = drizzle(reopenedLedger.db).select().from(meta).all()
    expect(reopenedMetaRows).toEqual(rows)
  })

  /** The meta row, as stored. */
  const stored = (ledger: Ledger) => drizzle(ledger.db).select().from(meta).get()

  test('two new ledgers get different ids', () => {
    const a = stored(open({ dir: join(root, 'a') }))
    const b = stored(open({ dir: join(root, 'b') }))
    expect(a?.ledgerId).not.toBe(b?.ledgerId)
    expect(a?.deviceId).not.toBe(b?.deviceId)
  })

  test('a file opened by another install gets a new device id, and keeps the rest', () => {
    const dir = join(root, 'ledger')
    const first = open({ dir })
    first.db.prepare('UPDATE meta SET clockWallMs = ?, clockCounter = 3').run(NOW)
    const before = stored(first)
    first.close()

    const copy = stored(open({ dir, installId: 'install-b' }))

    expect(copy).toEqual({
      ...before,
      deviceId: expect.stringMatching(/^[0-9a-f]{16}$/),
      installId: 'install-b',
    })
    expect(copy?.deviceId).not.toBe(before?.deviceId)
  })

  test('the ledger carries the ids as stored, for a new file and a copy', () => {
    const dir = join(root, 'ledger')
    const created = open({ dir })
    const row = stored(created)
    expect(created.meta).toEqual({
      ledgerId: row?.ledgerId,
      deviceId: row?.deviceId,
      installId: INSTALL,
      createdAt: NOW,
    })
    created.close()

    const copy = open({ dir, installId: 'install-b' })
    expect(copy.meta).toEqual({
      ...created.meta,
      deviceId: stored(copy)?.deviceId,
      installId: 'install-b',
    })
  })
})

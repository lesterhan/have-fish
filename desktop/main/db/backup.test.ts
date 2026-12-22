import {
  copyFileSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import Database from 'better-sqlite3'
import { describe, expect, onTestFinished, test } from 'vitest'
import { applyLocal } from '../ledger/apply'
import {
  aLedgerOf,
  aSpend,
  anAccount,
  NOW,
  ok,
  openTempLedger,
  tempLedger,
} from '../ledger/fixtures'
import { writeCopy } from './backup'
import type { Ledger } from './ledger'

function fresh(): string {
  const dir = mkdtempSync(join(tmpdir(), 'havefish-backup-'))
  onTestFinished(() => rmSync(dir, { recursive: true, force: true }))
  return dir
}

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
  db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").pluck().all()

/** A ledger left open with one spend applied, so its commit is in the WAL. */
function writtenTo(ledger: Ledger): Ledger {
  const cash = anAccount()
  const food = anAccount({ path: 'expenses:food', kind: 'category' })
  ok(applyLocal(ledger, [cash, food, aSpend(cash.id, food.id)], NOW))
  return ledger
}

describe('writeCopy', () => {
  test('the copy has commits still in the WAL', () => {
    const ledger = writtenTo(tempLedger())
    const dir = fresh()
    const to = join(dir, 'copy.sqlite')
    const fileCopy = join(dir, 'file-copy.sqlite')
    copyFileSync(ledger.db.name, fileCopy)

    writeCopy(ledger.db, to)

    expect(inCopy(fileCopy, tables)).not.toContain('transactions')
    expect(
      inCopy(to, (copy) => copy.prepare('SELECT count(*) FROM transactions').pluck().get()),
    ).toBe(1)
  })

  test('the copy is readable by me alone', () => {
    const ledger = tempLedger()
    const to = join(fresh(), 'b.sqlite')

    writeCopy(ledger.db, to)

    expect(statSync(to).mode & 0o777).toBe(0o600)
  })

  test('a copy over an existing file opens as a ledger', () => {
    const ledger = tempLedger()
    const to = join(fresh(), 'b.sqlite')
    writeFileSync(to, 'old')

    writeCopy(ledger.db, to)

    expect(inCopy(to, (copy) => copy.pragma('application_id', { simple: true }))).toBe(0x66697368)
  })

  test('the copy leaves no partial or journal behind', () => {
    const ledger = tempLedger()
    const dir = fresh()
    const to = join(dir, 'b.sqlite')

    writeCopy(ledger.db, to)

    expect(readdirSync(dir)).toEqual([basename(to)])
  })

  test('a failed copy leaves the folder empty', () => {
    const ledger = tempLedger()
    ledger.close()
    const dir = fresh()
    const to = join(dir, 'b.sqlite')

    expect(() => writeCopy(ledger.db, to)).toThrow()
    expect(readdirSync(dir)).toEqual([])
  })

  test('a failed copy leaves an older backup at that name as it was', () => {
    const ledger = tempLedger()
    ledger.close()
    const to = join(fresh(), 'b.sqlite')
    writeFileSync(to, 'old')

    expect(() => writeCopy(ledger.db, to)).toThrow()
    expect(readFileSync(to, 'utf8')).toBe('old')
  })

  test('writeCopy refuses the ledger itself and leaves it as it was', () => {
    const ledger = writtenTo(tempLedger())
    const before = statSync(ledger.db.name).ino
    const rows = ledger.db.prepare('SELECT count(*) FROM transactions').pluck().get()

    expect(() => writeCopy(ledger.db, ledger.db.name)).toThrow()
    expect(statSync(ledger.db.name).ino).toBe(before)
    expect(ledger.db.prepare('SELECT count(*) FROM transactions').pluck().get()).toBe(rows)
  })

  test('writeCopy refuses the ledger -wal and leaves it as it was', () => {
    const ledger = writtenTo(tempLedger())
    const wal = `${ledger.db.name}-wal`
    const before = statSync(wal).ino

    expect(() => writeCopy(ledger.db, wal)).toThrow()
    expect(statSync(wal).ino).toBe(before)
  })

  test('writeCopy refuses the ledger -shm and leaves it as it was', () => {
    const ledger = writtenTo(tempLedger())
    const shm = `${ledger.db.name}-shm`
    const before = statSync(shm).ino

    expect(() => writeCopy(ledger.db, shm)).toThrow()
    expect(statSync(shm).ino).toBe(before)
  })

  test('writeCopy refuses a symlinked path to the ledger and leaves it as it was', () => {
    const ledger = writtenTo(tempLedger())
    const before = statSync(ledger.db.name).ino
    const link = join(fresh(), 'link')
    symlinkSync(dirname(ledger.db.name), link)

    expect(() => writeCopy(ledger.db, join(link, basename(ledger.db.name)))).toThrow()
    expect(statSync(ledger.db.name).ino).toBe(before)
  })
})

describe('at ten years', { timeout: 120_000 }, () => {
  test('at ten years, writeCopy finishes under 10,000 ms', () => {
    const temp = openTempLedger()
    onTestFinished(temp.dispose)
    const ledger = aLedgerOf(50_000, temp.ledger)
    expect(
      ledger.db.prepare('SELECT count(*) FROM transactions').pluck().get(),
    ).toBeGreaterThanOrEqual(50_000)
    const to = join(fresh(), 'b.sqlite')

    const started = performance.now()
    writeCopy(ledger.db, to)
    const took = performance.now() - started

    // About 65 ms warm; loose for a slow runner. It is paid once per press, on main.
    expect(took).toBeLessThan(10_000)
  })
})

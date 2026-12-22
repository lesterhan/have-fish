// A copy of the open ledger, made on demand where I choose: through SQLite, whole or not at all.

import { randomBytes } from 'node:crypto'
import { existsSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import type Database from 'better-sqlite3'

/**
 * Copies the open file to `to` through SQLite, never with `fs`: a byte copy would miss commits
 * still in the WAL. Made beside it under a name of its own, readable by me alone, and renamed
 * over it once whole.
 */
export function writeCopy(db: Database.Database, to: string): void {
  const target = existsSync(to)
    ? realpathSync.native(to)
    : join(realpathSync.native(dirname(to)), basename(to))
  const source = realpathSync.native(db.name)
  if (target === source || target === `${source}-wal` || target === `${source}-shm`) {
    throw new Error('a backup cannot replace the ledger file')
  }
  const partial = `${to}.${randomBytes(4).toString('hex')}.partial`
  try {
    writeFileSync(partial, '', { mode: 0o600, flag: 'wx' })
    db.prepare('VACUUM INTO ?').run(partial)
    renameSync(partial, to)
  } finally {
    rmSync(partial, { force: true })
  }
}

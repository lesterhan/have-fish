import { existsSync, mkdtempSync, readdirSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { failure } from '@have-fish/core/outcome'
import Database from 'better-sqlite3'
import type { SaveDialogSyncOptions } from 'electron'
import { describe, expect, onTestFinished, test } from 'vitest'
import { copy } from '../../../copy'
import { contextFor } from '../../context'
import type { Ledger } from '../../db/ledger'
import { applyLocal } from '../../ledger/apply'
import { aSpend, anAccount, NOW, ok, tempLedger, withHome } from '../../ledger/fixtures'
import { backUp, backUpDialog, whereIs } from './file'

function fresh(): string {
  const dir = mkdtempSync(join(tmpdir(), 'havefish-file-'))
  onTestFinished(() => rmSync(dir, { recursive: true, force: true }))
  return dir
}

function setup(answer: string | ((ledger: Ledger) => string)) {
  const ledger = withHome(tempLedger())
  const cash = anAccount()
  const food = anAccount({ path: 'expenses:food', kind: 'category' })
  ok(applyLocal(ledger, [cash, food, aSpend(cash.id, food.id)], NOW))
  const asked: SaveDialogSyncOptions[] = []
  const pick = typeof answer === 'function' ? answer(ledger) : answer
  const ctx = contextFor({
    ledger,
    announce: () => {},
    time: { now: () => NOW, timeZone: () => 'UTC' },
    chooseSavePath: (options) => {
      asked.push(options)
      return pick
    },
  })
  return { ledger, ctx, asked }
}

describe('whereIs', () => {
  test('whereIs answers the ledger’s whole path, as main opened it', () => {
    const { ctx } = setup('')
    const answered = whereIs(ctx)
    expect(answered).toEqual({ ok: true, value: { path: ctx.ledger.db.name } })
    if (!answered.ok) return
    expect(answered.value.path.endsWith('/ledger.sqlite')).toBe(true)
    expect(existsSync(answered.value.path)).toBe(true)
  })
})

describe('backUp', () => {
  test('backUp suggests the day where I am, not UTC’s', () => {
    const asked: SaveDialogSyncOptions[] = []
    const ctx = contextFor({
      ledger: tempLedger(),
      announce: () => {},
      time: { now: () => Date.UTC(2026, 11, 31, 15, 30), timeZone: () => 'Asia/Tokyo' },
      chooseSavePath: (options) => {
        asked.push(options)
        return ''
      },
    })

    expect(backUp(ctx)).toEqual({ ok: true, value: { path: null } })
    expect(asked).toHaveLength(1)
    expect(asked[0]?.defaultPath).toBe('have-fish-2027-01-01.sqlite')
  })

  test('backUpDialog asks for a dated have-fish copy with the backup words', () => {
    expect(backUpDialog('2026-12-21')).toEqual({
      title: 'Back up your ledger',
      defaultPath: 'have-fish-2026-12-21.sqlite',
      buttonLabel: 'Back up',
      filters: [{ name: 'have-fish ledger', extensions: ['sqlite'] }],
      properties: ['createDirectory', 'showOverwriteConfirmation'],
    })
  })

  test('a cancelled dialog answers { path: null }, not a refusal', () => {
    const { ctx, asked } = setup('')

    expect(backUp(ctx)).toEqual({ ok: true, value: { path: null } })
    expect(asked).toHaveLength(1)
  })

  test('backUp writes a copy that opens as a ledger holding the spend', () => {
    const to = join(fresh(), 'b.sqlite')
    const { ctx } = setup(to)

    expect(backUp(ctx)).toEqual({ ok: true, value: { path: to } })
    const copied = new Database(to, { readonly: true })
    try {
      expect(copied.prepare('SELECT count(*) FROM transactions').pluck().get()).toBe(1)
    } finally {
      copied.close()
    }
  })

  test('a folder that can’t be written answers BACKUP_NOT_WRITTEN and leaves nothing', () => {
    const dir = fresh()
    const { ctx } = setup(join(dir, 'no-such-folder', 'b.sqlite'))

    expect(backUp(ctx)).toEqual(failure('BACKUP_NOT_WRITTEN'))
    expect(readdirSync(dir)).toEqual([])
  })

  test('a backup over the ledger itself is refused and leaves its inode', () => {
    const { ledger, ctx } = setup((one) => one.db.name)
    const before = statSync(ledger.db.name).ino

    expect(backUp(ctx)).toEqual(failure('BACKUP_NOT_WRITTEN'))
    expect(statSync(ledger.db.name).ino).toBe(before)
  })
})

describe('the backed-up words', () => {
  test('the backed-up toast names the whole path', () => {
    expect(copy.settings.backedUp('/media/usb/have-fish-2026-12-21.sqlite')).toBe(
      'Backed up to /media/usb/have-fish-2026-12-21.sqlite',
    )
  })
})

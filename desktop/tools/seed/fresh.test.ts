import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, onTestFinished, test } from 'vitest'
import { seedInto, topUp } from './commands'
import { PROFILES } from './profiles'
import { hasLedger, ledgerPath, realFolders, type Where } from './sandbox'
import { aSandbox, at, NOW, TODAY } from './sandbox.fixtures'

/** A settings file in `where`'s app folder, as the app leaves one. */
function settingsIn(where: Where): string {
  mkdirSync(where.config, { recursive: true })
  const file = join(where.config, 'settings.json')
  writeFileSync(file, '{"theme":"dark"}')
  return file
}

describe('a profile that starts fresh', () => {
  test('traveller, statements and empty do, and no other', () => {
    const fresh = Object.entries(PROFILES).filter(([, p]) => p.fresh)
    expect(fresh.map(([name]) => name)).toEqual(['traveller', 'statements', 'empty'])
    const profile = PROFILES.statements
    if (profile === undefined) throw new Error('no statements profile')
    expect({ fresh: profile.fresh, grows: profile.grows, ledger: profile.ledger }).toEqual({
      fresh: true,
      grows: false,
      ledger: true,
    })
  })

  test('its seed leaves no settings and no install id', () => {
    const where = aSandbox('empty')
    const settings = settingsIn(where)
    writeFileSync(join(where.config, 'install-id'), 'an old one')

    seedInto(where, 'empty', at)

    expect(existsSync(settings)).toBe(false)
    expect(existsSync(join(where.config, 'install-id'))).toBe(false)
  })

  test('and no ledger the app made last time', () => {
    const where = aSandbox('empty')
    mkdirSync(where.data, { recursive: true })
    writeFileSync(ledgerPath(where), 'the last try')

    seedInto(where, 'empty', at)

    expect(existsSync(ledgerPath(where))).toBe(false)
  })

  test("the traveller's seed leaves no settings and a new install id, and writes a ledger", () => {
    const where = aSandbox('traveller')
    const settings = settingsIn(where)
    const installId = join(where.config, 'install-id')
    const planted = randomUUID()
    writeFileSync(installId, `${planted}\n`)

    seedInto(where, 'traveller', at)

    expect(existsSync(settings)).toBe(false)
    expect(readFileSync(installId, 'utf8').trim()).not.toBe(planted)
    expect(hasLedger(where)).toBe(true)
  })

  test('a top-up refuses the traveller', () => {
    const where = aSandbox('traveller')
    seedInto(where, 'traveller', at)

    expect(() => topUp(where, { today: TODAY, nowMs: NOW })).toThrow(/traveller has no days to add/)
  })

  test('another profile keeps its settings', () => {
    const where = aSandbox('starter')
    const settings = settingsIn(where)

    seedInto(where, 'starter', at)

    expect(readFileSync(settings, 'utf8')).toBe('{"theme":"dark"}')
  })

  test("the real folder keeps the app's own settings", () => {
    const home = mkdtempSync(join(tmpdir(), 'havefish-real-'))
    onTestFinished(() => rmSync(home, { recursive: true, force: true }))
    // Its notes go under the temp folder, not desktop/.sandbox/real.
    const real = {
      ...realFolders({ XDG_DATA_HOME: join(home, 'data'), XDG_CONFIG_HOME: join(home, 'config') }),
      root: join(home, 'notes'),
    }
    const settings = settingsIn(real)

    seedInto(real, 'empty', at)

    expect(readFileSync(settings, 'utf8')).toBe('{"theme":"dark"}')
  })
})

import { describe, expect, test } from 'vitest'
import { settingsInputs } from '../../../shared/commands'
import type { ThemeChoice } from '../../../shared/theme/theme'
import { runCommand } from '../../commands/run'
import { contextFor } from '../../context'
import { NOW, tempLedger } from '../../ledger/fixtures'
import { forgetful } from '../../machine'
import { getLookUp, getUpdates, setLookUp, setUpdates } from './settings'

function setup() {
  const shown: ThemeChoice[] = []
  const announced: unknown[] = []
  const machine = forgetful()
  const ledger = tempLedger()
  const clock = { now: () => NOW, timeZone: () => 'UTC' }
  const ctx = contextFor({
    ledger,
    announce: (c) => announced.push(c),
    time: clock,
    machine,
    showTheme: (t) => shown.push(t),
  })
  const log = { info: () => {}, error: () => {} }
  return { ctx, ledger, machine, shown, announced, log }
}

describe('settings.theme.set', () => {
  test('remembers the theme on this machine and repaints the window', () => {
    const { ctx, machine, shown, log } = setup()
    expect(runCommand(ctx, 'settings.theme.set', { theme: 'catppuccin-mocha' }, log)).toEqual({
      ok: true,
      value: { theme: 'catppuccin-mocha' },
    })
    expect([machine.theme(), shown]).toEqual(['catppuccin-mocha', ['catppuccin-mocha']])
  })

  test('touches nothing in the ledger, and is not a step to undo', () => {
    const { ctx, ledger, announced, log } = setup()
    const versions = () => ledger.db.prepare('SELECT count(*) AS n FROM outbox').get()
    const before = versions()
    runCommand(ctx, 'settings.theme.set', { theme: 'catppuccin-latte' }, log)
    expect([versions(), announced, ctx.history.nextUndo()]).toEqual([before, [], undefined])
  })

  test.each([{ theme: 'solarized' }, { theme: 'dark' }, {}, { theme: 'system', more: 1 }])(
    'refuses %j',
    (input) => {
      const { ctx, shown, log } = setup()
      expect(runCommand(ctx, 'settings.theme.set', input, log)).toMatchObject({
        ok: false,
        error: 'INPUT_MALFORMED',
      })
      expect(shown).toEqual([])
    },
  )
})

describe('settings.density.get', () => {
  test('says which density this machine is set in: Regular at first', () => {
    const { ctx, log } = setup()
    expect(runCommand(ctx, 'settings.density.get', {}, log)).toEqual({
      ok: true,
      value: { density: 'regular' },
    })
  })

  test('the one chosen last', () => {
    const { ctx, machine, log } = setup()
    machine.chooseDensity('comfortable')
    expect(runCommand(ctx, 'settings.density.get', {}, log)).toEqual({
      ok: true,
      value: { density: 'comfortable' },
    })
  })
})

describe('settings.density.set', () => {
  test('setDensity to compact: ok, and the machine’s density is compact', () => {
    const { ctx, machine, log } = setup()
    expect(runCommand(ctx, 'settings.density.set', { density: 'compact' }, log)).toEqual({
      ok: true,
      value: { density: 'compact' },
    })
    expect(machine.density()).toBe('compact')
  })

  test('touches nothing in the ledger, and is not a step to undo', () => {
    const { ctx, ledger, announced, log } = setup()
    const versions = () => ledger.db.prepare('SELECT count(*) AS n FROM outbox').get()
    const before = versions()
    runCommand(ctx, 'settings.density.set', { density: 'large' }, log)
    expect([versions(), announced, ctx.history.nextUndo()]).toEqual([before, [], undefined])
  })

  test.each([{ density: 'huge' }, { density: 'Large' }, {}, { density: 'small', more: 1 }])(
    'refuses %j',
    (input) => {
      const { ctx, machine, log } = setup()
      expect(runCommand(ctx, 'settings.density.set', input, log)).toMatchObject({
        ok: false,
        error: 'INPUT_MALFORMED',
      })
      expect(machine.density()).toBe('regular')
    },
  )
})

describe('settings.rates.get', () => {
  test('getLookUp says off on a fresh machine', () => {
    const { ctx } = setup()

    expect(getLookUp(ctx)).toEqual({ ok: true, value: { on: false } })
  })
})

describe('settings.rates.set', () => {
  test('setLookUp on answers on', () => {
    const { ctx } = setup()

    expect(setLookUp(ctx, { on: true })).toEqual({ ok: true, value: { on: true } })
  })

  test('setLookUp on leaves the machine looking rates up', () => {
    const { ctx, machine } = setup()

    setLookUp(ctx, { on: true })

    expect(machine.lookUpRates()).toBe(true)
  })

  test('a rates set touches nothing in the ledger, and is not a step to undo', () => {
    const { ctx, ledger, announced } = setup()
    const versions = () => ledger.db.prepare('SELECT count(*) AS n FROM outbox').get()
    const before = versions()

    setLookUp(ctx, { on: true })

    expect([versions(), announced, ctx.history.nextUndo()]).toEqual([before, [], undefined])
  })

  test('the schema refuses an on that is no boolean', () => {
    expect(settingsInputs['settings.rates.set'].safeParse({ on: 'yes' }).success).toBe(false)
  })
})

describe('settings.updates.get', () => {
  test('getUpdates on answers on on a fresh machine', () => {
    const { ctx } = setup()

    expect(getUpdates(ctx)).toEqual({ ok: true, value: { on: true } })
  })
})

describe('settings.updates.set', () => {
  test('setUpdates off answers off and leaves the machine not checking', () => {
    const { ctx, machine } = setup()

    expect(setUpdates(ctx, { on: false })).toEqual({ ok: true, value: { on: false } })
    expect(machine.checkUpdates()).toBe(false)
  })

  test('an updates set touches nothing in the ledger, and is not a step to undo', () => {
    const { ctx, ledger, announced } = setup()
    const versions = () => ledger.db.prepare('SELECT count(*) AS n FROM outbox').get()
    const before = versions()

    setUpdates(ctx, { on: false })

    expect([versions(), announced, ctx.history.nextUndo()]).toEqual([before, [], undefined])
  })

  test('the updates schema refuses an on that is no boolean', () => {
    expect(settingsInputs['settings.updates.set'].safeParse({ on: 'no' }).success).toBe(false)
  })
})

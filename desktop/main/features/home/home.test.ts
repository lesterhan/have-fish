import { describe, expect, test } from 'vitest'
import { type Log, runCommand } from '../../commands/run'
import { contextFor, type Time } from '../../context'
import { NOW, tempLedger } from '../../ledger/fixtures'
import { settingId } from '../../ledger/setting-id'
import { getDocument } from '../../ledger/store'

const HOUR = 3_600_000

const log: Log = { info: () => {}, error: () => {} }

function setup() {
  const ledger = tempLedger()
  let now = NOW
  const clock: Time = { now: () => now, timeZone: () => 'UTC' }
  const ctx = contextFor({ ledger, announce: () => {}, time: clock })
  /** The home main reads now. */
  const home = () => runCommand(ctx, 'home.get', {}, log)
  /** `currency` chosen, as the window chooses it; null for none. */
  const choose = (currency: string | null) => runCommand(ctx, 'home.choose', { currency }, log)
  /** What Undo and Redo would take back or put back now. */
  const steps = () => runCommand(ctx, 'ledger.steps', {}, log)
  /** The setting the ledger holds, as it holds it, or null. */
  const stored = () => getDocument(ledger.db, 'setting', settingId('homeCurrency'))?.doc ?? null
  /** How many rows the settings table holds. */
  const rows = () =>
    ledger.db.prepare<[], number>('SELECT count(*) FROM settings').pluck().get() ?? 0
  /** An hour on, so a later choice is a later version. */
  const later = () => {
    now += HOUR
  }
  return { ctx, home, choose, steps, stored, rows, later }
}

describe('the home currency, chosen', () => {
  test('a fresh ledger never chose one, and reads CAD', () => {
    const { home } = setup()

    expect(home()).toEqual({ ok: true, value: { currency: 'CAD' } })
  })

  test('choosing EUR answers EUR, and home.get then answers EUR', () => {
    const { home, choose } = setup()

    expect(choose('EUR')).toEqual({ ok: true, value: { currency: 'EUR' } })
    expect(home()).toEqual({ ok: true, value: { currency: 'EUR' } })
  })

  test('choosing twice keeps one row, and the last choice', () => {
    const { home, choose, rows } = setup()

    choose('EUR')
    choose('GBP')

    expect(home()).toEqual({ ok: true, value: { currency: 'GBP' } })
    expect(rows()).toBe(1)
  })

  test('choosing the home it already reads writes nothing, and records no step', () => {
    const { choose, steps, rows } = setup()

    expect(choose('CAD')).toEqual({ ok: true, value: { currency: 'CAD' } })

    expect(rows()).toBe(0)
    expect(steps()).toEqual({ ok: true, value: { undo: null, redo: null } })
  })

  test('choosing CAD after EUR writes CAD, as choosing CAD first never does', () => {
    const { home, choose, stored } = setup()

    choose('EUR')
    const answer = choose('CAD')

    expect(answer).toEqual({ ok: true, value: { currency: 'CAD' } })
    expect(home()).toEqual({ ok: true, value: { currency: 'CAD' } })
    expect(stored()).toMatchObject({ chosen: 'CAD', deletedAt: null })
  })

  test('a code the app does not know is refused', () => {
    const { choose } = setup()

    expect(choose('XYZ')).toEqual({
      ok: false,
      error: 'UNSUPPORTED_CURRENCY',
      detail: { currency: 'XYZ' },
    })
  })

  test('a refused choice leaves the home as it was, and records no step', () => {
    const { home, choose, steps } = setup()

    choose('XYZ')

    expect(home()).toEqual({ ok: true, value: { currency: 'CAD' } })
    expect(steps()).toEqual({ ok: true, value: { undo: null, redo: null } })
  })

  test('undo takes the choice back to CAD', () => {
    const { ctx, home, choose } = setup()
    choose('EUR')

    runCommand(ctx, 'ledger.undo', {}, log)

    expect(home()).toEqual({ ok: true, value: { currency: 'CAD' } })
  })

  test('redo puts the choice back', () => {
    const { ctx, home, choose } = setup()
    choose('EUR')
    runCommand(ctx, 'ledger.undo', {}, log)

    runCommand(ctx, 'ledger.redo', {}, log)

    expect(home()).toEqual({ ok: true, value: { currency: 'EUR' } })
  })

  test('undo after a second choice goes back to the first, not to CAD', () => {
    const { ctx, home, choose } = setup()
    choose('EUR')
    choose('GBP')

    runCommand(ctx, 'ledger.undo', {}, log)

    expect(home()).toEqual({ ok: true, value: { currency: 'EUR' } })
  })

  test('the step names choosing the home currency', () => {
    const { choose, steps } = setup()

    choose('EUR')

    expect(steps()).toEqual({ ok: true, value: { undo: { action: 'chooseHome' }, redo: null } })
  })

  test('choosing again after an undo keeps the first choice’s origin', () => {
    const { ctx, choose, stored, later } = setup()
    choose('EUR')
    runCommand(ctx, 'ledger.undo', {}, log)
    later()

    expect(choose('GBP')).toEqual({ ok: true, value: { currency: 'GBP' } })
    expect(stored()?.origin.createdAt).toBe(NOW)
  })
})

describe('the home currency, none chosen', () => {
  test('choosing none answers none, and home.get then answers none', () => {
    const { home, choose } = setup()

    expect(choose(null)).toEqual({ ok: true, value: { currency: null } })
    expect(home()).toEqual({ ok: true, value: { currency: null } })
  })

  test('none keeps the code it held, as a tombstone', () => {
    const { choose, stored } = setup()

    choose('EUR')
    choose(null)

    expect(stored()).toMatchObject({ chosen: 'EUR', deletedAt: NOW })
    expect(stored()?.origin.createdAt).toBe(NOW)
  })

  test('a fresh ledger’s none keeps CAD', () => {
    const { choose, stored } = setup()

    choose(null)

    expect(stored()).toMatchObject({ chosen: 'CAD', deletedAt: NOW })
  })

  test('choosing none twice writes once', () => {
    const { ctx, choose, steps } = setup()

    choose(null)
    expect(choose(null)).toEqual({ ok: true, value: { currency: null } })
    runCommand(ctx, 'ledger.undo', {}, log)

    expect(steps()).toEqual({ ok: true, value: { undo: null, redo: { action: 'chooseHome' } } })
  })

  test('choosing none is one step', () => {
    const { choose, steps } = setup()

    choose(null)

    expect(steps()).toEqual({ ok: true, value: { undo: { action: 'chooseHome' }, redo: null } })
  })

  test('undo of a fresh ledger’s none goes back to CAD', () => {
    const { ctx, home, choose, stored } = setup()

    choose(null)
    runCommand(ctx, 'ledger.undo', {}, log)

    expect(home()).toEqual({ ok: true, value: { currency: 'CAD' } })
    expect(stored()).toMatchObject({ chosen: 'CAD', deletedAt: null })
  })

  test('redo takes the choice back to none', () => {
    const { ctx, home, choose } = setup()

    choose(null)
    runCommand(ctx, 'ledger.undo', {}, log)
    runCommand(ctx, 'ledger.redo', {}, log)

    expect(home()).toEqual({ ok: true, value: { currency: null } })
  })

  test('undo of none chosen over EUR goes back to EUR', () => {
    const { ctx, home, choose } = setup()

    choose('EUR')
    choose(null)
    runCommand(ctx, 'ledger.undo', {}, log)

    expect(home()).toEqual({ ok: true, value: { currency: 'EUR' } })
  })

  test('undo of EUR chosen over none goes back to none', () => {
    const { ctx, home, choose } = setup()

    choose(null)
    choose('EUR')
    runCommand(ctx, 'ledger.undo', {}, log)

    expect(home()).toEqual({ ok: true, value: { currency: null } })
  })

  test('an empty code is no None', () => {
    const { choose } = setup()

    expect(choose('')).toEqual({
      ok: false,
      error: 'UNSUPPORTED_CURRENCY',
      detail: { currency: '' },
    })
  })
})

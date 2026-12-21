import { randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { failure } from '@have-fish/core/outcome'
import { afterEach, beforeEach, expect, test } from 'vitest'
import type { Ledger } from './db/ledger'
import { type Answer, startLedger } from './start'

const NOW = Date.UTC(2026, 9, 22, 12)
const INSTALL = 'install-a'

let root: string
let configDir: string
let dir: string
const opened: Ledger[] = []

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'havefish-start-'))
  configDir = join(root, 'config')
  mkdirSync(configDir)
  dir = join(root, 'ledger')
})

afterEach(() => {
  for (const ledger of opened.splice(0)) ledger.close()
  rmSync(root, { recursive: true, force: true })
})

const options = (ask: (path: string) => Answer) => ({
  dir,
  installId: INSTALL,
  now: NOW,
  configDir,
  ask,
})

const neverAsked = (): Answer => {
  throw new Error('ask was called')
}

function openedBy(result: ReturnType<typeof startLedger>): Ledger {
  if (result === 'quit') throw new Error('asked to quit')
  if (!result.ok) throw new Error(`refused: ${result.failure.code}`)
  opened.push(result.value)
  return result.value
}

function removeLedger(dir: string): void {
  for (const suffix of ['', '-wal', '-shm']) {
    rmSync(join(dir, `ledger.sqlite${suffix}`), { force: true })
  }
}

test('a first start asks nothing, opens the ledger, and writes the marker 0600', () => {
  const calls: string[] = []
  openedBy(
    startLedger(
      options((path) => {
        calls.push(path)
        return 'new'
      }),
    ),
  )

  expect(calls).toEqual([])
  const marker = join(configDir, 'ledger-opened')
  expect(existsSync(marker)).toBe(true)
  expect(statSync(marker).mode & 0o777).toBe(0o600)
})

test('a later start asks nothing and opens the same ledger', () => {
  const first = openedBy(startLedger(options(neverAsked)))
  const ledgerId = first.meta.ledgerId
  first.close()

  const again = openedBy(startLedger(options(neverAsked)))

  expect(again.meta.ledgerId).toBe(ledgerId)
})

test('a missing ledger asks once, and Quit returns quit leaving no ledger', () => {
  openedBy(startLedger(options(neverAsked))).close()
  removeLedger(dir)
  const calls: string[] = []

  const result = startLedger(
    options((path) => {
      calls.push(path)
      return 'quit'
    }),
  )

  expect(result).toBe('quit')
  expect(calls).toEqual([join(dir, 'ledger.sqlite')])
  expect(existsSync(join(dir, 'ledger.sqlite'))).toBe(false)
})

test('an empty ledger file asks once, and Quit returns quit leaving it 0 bytes', () => {
  openedBy(startLedger(options(neverAsked))).close()
  removeLedger(dir)
  const file = join(dir, 'ledger.sqlite')
  writeFileSync(file, '')

  const result = startLedger(options(() => 'quit'))

  expect(result).toBe('quit')
  expect(statSync(file).size).toBe(0)
})

test('Start a new ledger makes a new ledger and keeps the marker', () => {
  const first = openedBy(startLedger(options(neverAsked)))
  const firstId = first.meta.ledgerId
  first.close()
  removeLedger(dir)

  const after = openedBy(startLedger(options(() => 'new')))

  expect(after.meta.ledgerId).not.toBe(firstId)
  expect(existsSync(join(configDir, 'ledger-opened'))).toBe(true)
})

test('a first start with a zero-byte ledger file opens it with no question', () => {
  mkdirSync(dir)
  writeFileSync(join(dir, 'ledger.sqlite'), '')

  const ledger = openedBy(startLedger(options(neverAsked)))

  expect(ledger.meta).toEqual({
    ledgerId: expect.stringMatching(/^[0-9a-f]{32}$/),
    deviceId: expect.stringMatching(/^[0-9a-f]{16}$/),
    installId: INSTALL,
    createdAt: NOW,
  })
})

test('a refused first start does not write the marker', () => {
  mkdirSync(dir)
  writeFileSync(join(dir, 'ledger.sqlite'), randomBytes(4096))

  const result = startLedger(options(neverAsked))

  expect(result).toEqual(failure('LEDGER_UNREADABLE', { path: join(dir, 'ledger.sqlite') }))
  expect(existsSync(join(configDir, 'ledger-opened'))).toBe(false)
})

test('a marker that cannot be written closes the ledger and rethrows', () => {
  mkdirSync(dir)
  const missingConfig = join(root, 'no-such-config')

  expect(() =>
    startLedger({
      dir,
      installId: INSTALL,
      now: NOW,
      configDir: missingConfig,
      ask: neverAsked,
    }),
  ).toThrow(/ENOENT/)
  expect(existsSync(join(dir, 'ledger.sqlite'))).toBe(true)
  expect(existsSync(join(dir, 'ledger.sqlite-wal'))).toBe(false)
})

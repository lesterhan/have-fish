import { expect, test } from 'vitest'
import { dialogs } from './dialogs'

const { cannotOpen, ledgerMissing } = dialogs

test('a ledger from a newer build says to update, and that nothing changed', () => {
  const words = cannotOpen({
    code: 'LEDGER_TOO_NEW',
    details: { path: '/data/have-fish/ledger.sqlite', unknown: ['0009_later'] },
  })
  expect(words.message).toContain('newer')
  expect(words.message).toContain('/data/have-fish/ledger.sqlite')
  expect(words.message).toContain('Nothing was changed')
})

test('a file that is not a ledger names the file', () => {
  const words = cannotOpen({
    code: 'LEDGER_UNREADABLE',
    details: { path: '/data/have-fish/ledger.sqlite' },
  })
  expect(words.message).toContain('/data/have-fish/ledger.sqlite')
})

test('any other refusal still gets a title and its code', () => {
  const words = cannotOpen({ code: 'TOO_FEW_POSTINGS', details: undefined })
  expect(words.title).not.toBe('')
  expect(words.message).toContain('TOO_FEW_POSTINGS')
})

test('a missing ledger names its path and offers Quit or a new ledger', () => {
  const words = ledgerMissing('/data/have-fish/ledger.sqlite')
  expect(words.title).toBe("Your ledger isn't here")
  expect(
    words.detail.startsWith(
      'have-fish has opened a ledger before, but the one at /data/have-fish/ledger.sqlite is missing or empty.',
    ),
  ).toBe(true)
  expect(words.detail).toContain('Nothing was changed')
  expect(words.quit).toBe('Quit')
  expect(words.start).toBe('Start a new ledger')
})

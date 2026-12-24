import type { LedgerDocument } from '@have-fish/core/documents'
import type { Versioned } from '@have-fish/core/versioned'
import { readVersioned } from '@have-fish/core/versioned'
import fc from 'fast-check'
import { expect, test } from 'vitest'
import { account, anyImport, balanceCheck, rate, setting, transaction } from './arbitrary'
import { bankFormat } from './bank-format-arbitrary'
import { bankFormatOf, bankFormatRows } from './bank-format-rows'
import {
  accountOf,
  accountRows,
  balanceCheckOf,
  balanceCheckRows,
  importOf,
  importRows,
  rateOf,
  rateRows,
  settingOf,
  settingRows,
  transactionOf,
  transactionRows,
} from './rows'

const RUNS = { numRuns: 300 }

test.each([
  ['transactions', transaction],
  ['accounts', account],
  ['rates', rate],
  ['settings', setting],
  ['imports', anyImport],
  ['bankFormats', bankFormat],
  ['balanceChecks', balanceCheck],
] as const)(
  'the generated %s are valid documents, as readVersioned would return them',
  (_, arb) => {
    fc.assert(
      fc.property(arb, (v: Versioned<LedgerDocument>) => {
        expect(readVersioned(JSON.parse(JSON.stringify(v)))).toEqual({ ok: true, value: v })
      }),
      RUNS,
    )
  },
)

test('a transaction comes back from its rows as the same JSON text', () => {
  fc.assert(
    fc.property(transaction, (v) => {
      const { transaction: row, postings } = transactionRows(v)
      expect(JSON.stringify(transactionOf(row, postings))).toBe(JSON.stringify(v))
    }),
    RUNS,
  )
})

test('an account comes back from its row as the same JSON text', () => {
  fc.assert(
    fc.property(account, (v) => {
      expect(JSON.stringify(accountOf(accountRows(v).account))).toBe(JSON.stringify(v))
    }),
    RUNS,
  )
})

test('a rate comes back from its row as the same JSON text', () => {
  fc.assert(
    fc.property(rate, (v) => {
      expect(JSON.stringify(rateOf(rateRows(v).rate))).toBe(JSON.stringify(v))
    }),
    RUNS,
  )
})

test('a setting comes back from its row as the same JSON text', () => {
  fc.assert(
    fc.property(setting, (v) => {
      expect(JSON.stringify(settingOf(settingRows(v).setting))).toBe(JSON.stringify(v))
    }),
    RUNS,
  )
})

test('an import comes back from its row as the same JSON text', () => {
  fc.assert(
    fc.property(anyImport, (v) => {
      expect(JSON.stringify(importOf(importRows(v).import))).toBe(JSON.stringify(v))
    }),
    RUNS,
  )
})

test('a bank format comes back from its row as the same JSON text', () => {
  fc.assert(
    fc.property(bankFormat, (v) => {
      expect(JSON.stringify(bankFormatOf(bankFormatRows(v).bankFormat))).toBe(JSON.stringify(v))
    }),
    RUNS,
  )
})

test('a balance check comes back from its row as the same JSON text', () => {
  fc.assert(
    fc.property(balanceCheck, (v) => {
      expect(JSON.stringify(balanceCheckOf(balanceCheckRows(v).balanceCheck))).toBe(
        JSON.stringify(v),
      )
    }),
    RUNS,
  )
})

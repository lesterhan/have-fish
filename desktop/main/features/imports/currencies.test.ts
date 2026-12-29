// Writing one file into an account for each of its currencies, as one import and one undo step.

import type { Mapping, StatementRow } from '@have-fish/core/statement'
import { describe, expect, test } from 'vitest'
import { runCommand } from '../../commands/run'
import { applyLocal } from '../../ledger/apply'
import { anAccount, NOW, ok } from '../../ledger/fixtures'
import { undoLast } from '../../undo/steps'
import { accountAt, count } from '../spends/spends.fixtures'
import { listTransactions } from '../spends/transactions'
import { feeIdOf, rowIds } from './identified'
import { listImports } from './listing'
import {
  addBank,
  all,
  bytesOf,
  call,
  EACH_M,
  EACH_TEXT,
  eachInput,
  expectWholeBalances,
  importDoc,
  inputOf,
  knownOf,
  linesOf,
  log,
  M,
  only,
  refused,
  sumOn,
  TYPED_M,
  WHOLE_TEXT,
  whole,
  withCzk,
  withThree,
  written,
} from './statement.fixtures'

const TWIN_CROWNS: StatementRow[] = [
  {
    line: 3,
    date: '2026-07-02',
    amount: '-200.00',
    description: 'Crowns to dollars',
    currency: 'CZK',
    move: { amount: '12.00', currency: 'CAD' },
  },
  {
    line: 4,
    date: '2026-07-02',
    amount: '-200.00',
    description: 'Crowns to dollars',
    currency: 'CZK',
    move: { amount: '12.00', currency: 'CAD' },
  },
]

describe('writeImport writes each currency into its own account', () => {
  test('writes each currency’s rows into its own account', () => {
    const set = withThree()

    expect(written(set.ctx, eachInput(set))).toEqual({
      id: expect.any(String),
      written: 5,
      skipped: 0,
      other: 0,
      neither: 0,
      fees: 2,
    })
  })

  test('balances each account after writing every currency', () => {
    const set = withThree()
    written(set.ctx, eachInput(set))

    expect(sumOn(set.ledger, set.czk.id)).toBe('-250.00')
    expect(sumOn(set.ledger, set.cad.id)).toBe('59.00')
    expect(sumOn(set.ledger, set.eur.id)).toBe('-12.00')
  })

  test('lists one import per account, Into’s first', () => {
    const set = withThree()
    const answer = written(set.ctx, eachInput(set))
    const listed = listImports(set.ledger.db)

    expect(listed.map(({ file, account }) => ({ file, account }))).toEqual([
      { file: 'each.csv', account: 'wise:czk' },
      { file: 'each.csv', account: 'wise:cad' },
      { file: 'each.csv', account: 'wise:eur' },
    ])
    const docs = listed.map((item) => importDoc(set.ledger, item.id))
    expect(docs.map((doc) => doc.written)).toEqual([1, 3, 1])
    expect(docs.map((doc) => [doc.from, doc.to])).toEqual([
      ['2026-07-14', '2026-07-14'],
      ['2026-07-13', '2026-07-15'],
      ['2026-07-17', '2026-07-17'],
    ])
    expect(new Set(docs.map((doc) => doc.hash)).size).toBe(1)
    expect(new Set(docs.map((doc) => doc.origin.createdAt)).size).toBe(1)
    expect(answer.id).toBe(listed[0]?.id)
  })

  test('gives each row and fee the import of the account it posts to', () => {
    const set = withThree()
    written(set.ctx, eachInput(set))
    const imports = new Map(listImports(set.ledger.db).map((item) => [item.account, item.id]))
    const origins = (description: string) =>
      all(set.ledger)
        .filter((doc) => doc.description === description)
        .map((doc) => (doc.origin.source === 'import' ? doc.origin.importId : null))

    expect(origins('Gift')).toEqual([imports.get('wise:cad')])
    expect(origins('Museum')).toEqual([imports.get('wise:cad'), imports.get('wise:cad')])
    expect(origins('Fee for Museum')).toEqual([imports.get('wise:cad'), imports.get('wise:cad')])
    expect(origins('Bakery')).toEqual([imports.get('wise:czk')])
    expect(origins('Tram')).toEqual([imports.get('wise:eur')])
  })

  test('skips rows imported one account at a time, twins included', () => {
    const set = withThree()
    expect(
      written(
        set.ctx,
        eachInput(set, [], {
          accountId: set.cad.id,
          bytes: linesOf(EACH_TEXT, [2, 4, 5]),
        }),
      ),
    ).toEqual({
      id: expect.any(String),
      written: 3,
      skipped: 0,
      other: 0,
      neither: 0,
      fees: 2,
    })
    const museumIds = all(set.ledger)
      .filter((doc) => doc.description === 'Museum')
      .map((doc) => doc.id)
      .sort()
    const firstImports = listImports(set.ledger.db)
    expect(firstImports.map((item) => item.account)).toEqual(['wise:cad'])

    expect(written(set.ctx, eachInput(set))).toEqual({
      id: expect.any(String),
      written: 2,
      skipped: 3,
      other: 0,
      neither: 0,
    })
    expect(only(set.ledger, 'Bakery')).toBeDefined()
    expect(
      all(set.ledger)
        .filter((doc) => doc.description === 'Museum')
        .map((doc) => doc.id)
        .sort(),
    ).toEqual(museumIds)
    expect(all(set.ledger)).toHaveLength(7)
    const listed = listImports(set.ledger.db)
    expect(listed).toHaveLength(3)
    const newer = listed.filter((item) => item.id !== firstImports[0]?.id)
    expect(newer.map((item) => item.account).sort()).toEqual(['wise:czk', 'wise:eur'])
    expect(newer.map((item) => importDoc(set.ledger, item.id).written).sort()).toEqual([1, 1])
  })

  test('writes nothing when each account already holds its rows', () => {
    const set = withThree()
    written(set.ctx, eachInput(set))

    expect(
      written(
        set.ctx,
        eachInput(set, [], {
          accountId: set.cad.id,
          bytes: linesOf(EACH_TEXT, [2, 4, 5]),
        }),
      ),
    ).toEqual({
      id: null,
      written: 0,
      skipped: 3,
      other: 0,
      neither: 0,
    })
  })

  test('writes nothing twice on the same file', () => {
    const set = withThree()
    written(set.ctx, eachInput(set))

    expect(written(set.ctx, eachInput(set))).toEqual({
      id: null,
      written: 0,
      skipped: 5,
      other: 0,
      neither: 0,
    })
    expect(all(set.ledger)).toHaveLength(7)
  })

  test('keeps a twin’s id when the other is taken out of the file for its fee', () => {
    const set = withThree()
    const text = EACH_TEXT.replace(
      '2026-07-15,-20.00,CAD,Museum,0.50,',
      '2026-07-15,-20.00,CAD,Museum,0.50,EUR',
    )
    const answer = refused(
      set.ctx,
      eachInput(set, [], {
        accountId: set.cad.id,
        bytes: linesOf(text, [2, 4, 5]),
      }),
      'INPUT_MALFORMED',
    )
    expect(answer).toMatchObject({ detail: { path: 'bytes', issue: '3' } })
    expect(
      written(
        set.ctx,
        eachInput(set, [], {
          accountId: set.cad.id,
          bytes: linesOf(text, [2, 5]),
        }),
      ),
    ).toEqual({
      id: expect.any(String),
      written: 2,
      skipped: 0,
      other: 0,
      neither: 0,
      fees: 1,
    })
    const museumId = only(set.ledger, 'Museum').id

    expect(
      written(set.ctx, eachInput(set, ['CAD', 'EUR'], { bytes: linesOf(text, [2, 3, 5, 6]) })),
    ).toEqual({
      id: expect.any(String),
      written: 2,
      skipped: 2,
      other: 0,
      neither: 0,
    })
    expect(only(set.ledger, 'Museum').id).toBe(museumId)
  })

  test('keeps a purchase out of the EUR account when CAD paid', () => {
    const set = withThree()
    const text = [
      'Date,Amount,Currency,Description,Got,Got in',
      '2026-07-15,-20.00,CAD,Museum,15.00,EUR',
      '2026-07-17,-12.00,EUR,Tram,,',
    ].join('\n')
    const mapping: Mapping = {
      date: EACH_M.date,
      amount: EACH_M.amount,
      description: EACH_M.description,
      currency: EACH_M.currency,
      paid: { amount: 'Got', currency: 'Got in' },
    }
    written(set.ctx, eachInput(set, ['CAD', 'EUR'], { bytes: bytesOf(text), mapping }))
    const museum = only(set.ledger, 'Museum')
    const unsorted = accountAt(set.ledger, 'expenses:unsorted')
    const conversion = accountAt(set.ledger, 'equity:conversion')

    expect(museum.postings).toEqual([
      { accountId: unsorted.id, amount: '15.00', currency: 'EUR' },
      { accountId: conversion.id, amount: '-15.00', currency: 'EUR' },
      { accountId: conversion.id, amount: '20.00', currency: 'CAD' },
      { accountId: set.cad.id, amount: '-20.00', currency: 'CAD' },
    ])
    expect(listTransactions(set.ledger.db).find((row) => row.id === museum.id)?.shape).toBe(
      'converted',
    )
    expect(sumOn(set.ledger, set.eur.id)).toBe('-12.00')
  })

  test('takes the whole file back in one undo', () => {
    const set = withThree()
    written(set.ctx, eachInput(set))
    const ids = listImports(set.ledger.db).map((item) => item.id)

    ok(undoLast(set.ctx))

    for (const id of ids) expect(importDoc(set.ledger, id).deletedAt).not.toBeNull()
    const accounts = new Set([set.czk.id, set.cad.id, set.eur.id])
    expect(
      all(set.ledger).filter((doc) =>
        doc.postings.some((posting) => accounts.has(posting.accountId)),
      ),
    ).toEqual([])
  })

  test('answers lines known across every account', () => {
    const set = withThree()
    const input = eachInput(set)

    expect(knownOf(set.ctx, input)).toEqual([])
    written(set.ctx, input)
    expect(knownOf(set.ctx, input)).toEqual([2, 3, 4, 5, 6])
  })

  test('answers lines known when one account was imported alone', () => {
    const set = withThree()
    written(
      set.ctx,
      eachInput(set, [], {
        accountId: set.cad.id,
        bytes: linesOf(EACH_TEXT, [2, 4, 5]),
      }),
    )

    expect(knownOf(set.ctx, eachInput(set))).toEqual([2, 4, 5])
  })

  test('refuses a picked account that is missing', () => {
    const set = withThree()
    const missing = '00000000-0000-4000-8000-0000000000ff'
    const input = eachInput(set)
    const byCurrency = input.byCurrency?.map((entry) =>
      entry.currency === 'EUR' ? { ...entry, accountId: missing } : entry,
    )

    const answer = refused(set.ctx, { ...input, byCurrency }, 'ACCOUNT_NOT_FOUND')

    expect(answer).toMatchObject({
      error: 'ACCOUNT_NOT_FOUND',
      detail: { accountId: missing },
    })
    expect(all(set.ledger)).toEqual([])
  })

  test('refuses a deleted picked account', () => {
    const set = withThree()
    ok(applyLocal(set.ledger, [{ ...set.eur, deletedAt: NOW }], NOW))

    const answer = refused(set.ctx, eachInput(set), 'ACCOUNT_DELETED')

    expect(answer).toMatchObject({
      error: 'ACCOUNT_DELETED',
      detail: { accountId: set.eur.id },
    })
  })

  test('refuses a picked account with no currency', () => {
    const set = withThree()
    const bank = anAccount({ path: 'assets:bank', kind: 'bank', currency: null })
    ok(applyLocal(set.ledger, [bank], NOW))
    const input = eachInput(set)
    const byCurrency = input.byCurrency?.map((entry) =>
      entry.currency === 'EUR' ? { ...entry, accountId: bank.id } : entry,
    )

    const answer = refused(set.ctx, { ...input, byCurrency }, 'ACCOUNT_NOT_LOCKED')

    expect(answer).toMatchObject({
      error: 'ACCOUNT_NOT_LOCKED',
      detail: { accountId: bank.id },
    })
  })

  test('refuses a picked account locked to another currency', () => {
    const set = withThree()
    const input = eachInput(set)

    const answer = refused(
      set.ctx,
      { ...input, byCurrency: [{ currency: 'EUR', accountId: set.cad.id }] },
      'ACCOUNT_CURRENCY_LOCKED',
    )

    expect(answer).toMatchObject({
      error: 'ACCOUNT_CURRENCY_LOCKED',
      detail: { accountId: set.cad.id, currency: 'EUR', locked: 'CAD' },
    })
  })

  test('refuses Into’s own currency picked for another account', () => {
    const set = withThree()
    const czk2 = addBank(set.ledger, 'assets:wise:czk2', 'CZK')
    const input = eachInput(set)

    const answer = refused(
      set.ctx,
      { ...input, byCurrency: [{ currency: 'CZK', accountId: czk2.id }] },
      'ACCOUNT_NOT_FOUND',
    )

    expect(answer).toMatchObject({
      error: 'ACCOUNT_NOT_FOUND',
      detail: { accountId: czk2.id },
    })
  })

  test('refuses malformed byCurrency entries', () => {
    const set = withThree()
    const base = eachInput(set)
    const many = Array.from({ length: 51 }, (_, at) => ({
      currency: `C${String(at).padStart(2, '0')}`,
      accountId: `00000000-0000-4000-8000-${at.toString(16).padStart(12, '0')}`,
    }))
    const cases = [
      [
        { currency: 'CAD', accountId: set.cad.id },
        { currency: 'CAD', accountId: set.eur.id },
      ],
      [
        { currency: 'CAD', accountId: set.cad.id },
        { currency: 'EUR', accountId: set.cad.id },
      ],
      [{ currency: 'CAD', accountId: set.czk.id }],
      [{ currency: 'CA', accountId: set.cad.id }],
      many,
    ]

    for (const byCurrency of cases) {
      expect(call(set.ctx, { ...base, byCurrency })).toMatchObject({
        ok: false,
        error: 'INPUT_MALFORMED',
      })
      expect(all(set.ledger)).toEqual([])
    }
  })

  test('refuses import.known for a missing picked account', () => {
    const set = withThree()
    const missing = '00000000-0000-4000-8000-0000000000ff'
    const input = eachInput(set)
    const byCurrency = input.byCurrency?.map((entry) =>
      entry.currency === 'EUR' ? { ...entry, accountId: missing } : entry,
    )

    expect(runCommand(set.ctx, 'import.known', { ...input, byCurrency }, log)).toMatchObject({
      ok: false,
      error: 'ACCOUNT_NOT_FOUND',
    })
  })
})

describe('writeImport refuses a currency with no account', () => {
  test('refuses a row in a currency with no account and writes nothing', () => {
    const set = withThree()
    const tables = ['accounts', 'transactions', 'imports', 'outbox'] as const
    const counts = () => tables.map((table) => count(set.ledger, table))
    const before = counts()

    const answer = refused(set.ctx, eachInput(set, ['CAD']), 'INPUT_MALFORMED')

    expect(answer).toMatchObject({
      error: 'INPUT_MALFORMED',
      detail: { path: 'byCurrency', issue: 'EUR' },
    })
    expect(counts()).toEqual(before)
    expect(listImports(set.ledger.db)).toEqual([])
    expect(all(set.ledger)).toEqual([])
    expect(set.ctx.history.nextUndo()).toBeUndefined()
  })

  test('names each currency with no account once, sorted', () => {
    const set = withCzk()
    const text = [
      'Date,Amount,Description,Currency',
      '2026-07-14,-10.00,Coffee,EUR',
      '2026-07-15,-20.00,Tea,CAD',
      '2026-07-16,-5.00,Cake,EUR',
    ].join('\n')
    const input = inputOf(set.czk.id, {
      file: 'currency.csv',
      bytes: bytesOf(text),
      mapping: { ...M, currency: 'Currency' },
    })

    const answer = refused(set.ctx, input, 'INPUT_MALFORMED')

    expect(answer).toMatchObject({
      error: 'INPUT_MALFORMED',
      detail: { path: 'byCurrency', issue: 'CAD, EUR' },
    })
  })

  test('asks for a row’s own currency account before stopping at its fee in a third currency', () => {
    const set = withThree()
    const text = EACH_TEXT.replace(
      '2026-07-15,-20.00,CAD,Museum,0.50,',
      '2026-07-15,-20.00,CAD,Museum,0.50,EUR',
    )
    const bytes = linesOf(text, [3, 4])

    const answer = refused(set.ctx, eachInput(set, [], { bytes }), 'INPUT_MALFORMED')

    expect(answer).toMatchObject({
      error: 'INPUT_MALFORMED',
      detail: { path: 'byCurrency', issue: 'CAD' },
    })
  })

  test('asks no account for the currency of a fee it stops at', () => {
    const set = withThree()
    const text = EACH_TEXT.replace(
      '2026-07-15,-20.00,CAD,Museum,0.50,',
      '2026-07-15,-20.00,CAD,Museum,0.50,EUR',
    )
    const bytes = linesOf(text, [2, 3, 4, 5])

    const answer = refused(set.ctx, eachInput(set, ['CAD'], { bytes }), 'INPUT_MALFORMED')

    expect(answer).toMatchObject({ detail: { path: 'bytes', issue: '4' } })
  })

  test('needs no account for a currency only in rows the status leaves out', () => {
    const set = withCzk()
    const text = [
      'Date,Amount,Description,Currency,Status',
      '2026-07-14,-10.00,Coffee,CZK,DONE',
      '2026-07-15,-20.00,Tea,EUR,DECLINED',
    ].join('\n')
    const input = inputOf(set.czk.id, {
      file: 'status.csv',
      bytes: bytesOf(text),
      mapping: {
        ...M,
        currency: 'Currency',
        status: { column: 'Status', through: ['DONE'] },
      },
    })

    expect(written(set.ctx, input)).toEqual({
      id: expect.any(String),
      written: 1,
      skipped: 0,
      other: 0,
      neither: 1,
    })
  })

  test('needs no account for a currency only in rows whose word means nothing', () => {
    const set = withCzk()
    const text = [
      'Date,Amount,Description,Type,Currency',
      '2026-07-14,12.50,Coffee,OUT,CZK',
      '2026-07-16,5.00,Swap,NEUTRAL,EUR',
    ].join('\n')
    const input = inputOf(set.czk.id, {
      file: 'word.csv',
      bytes: bytesOf(text),
      mapping: { ...TYPED_M, currency: 'Currency' },
    })

    expect(written(set.ctx, input)).toEqual({
      id: expect.any(String),
      written: 1,
      skipped: 0,
      other: 0,
      neither: 1,
    })
  })

  test('answers import.known while a currency has no account', () => {
    const set = withThree()

    expect(knownOf(set.ctx, eachInput(set, ['CAD']))).toEqual([])
    written(set.ctx, eachInput(set))
    expect(knownOf(set.ctx, eachInput(set, ['CAD']))).toEqual([2, 3, 4, 5])
  })
})

describe('writeImport writes moves between every account picked', () => {
  test('writes every currency’s rows, moves and fees at once', () => {
    const set = withThree()

    expect(written(set.ctx, whole(set))).toEqual({
      id: expect.any(String),
      written: 9,
      skipped: 0,
      other: 0,
      neither: 1,
      fees: 6,
      moves: 5,
    })
  })

  test('balances each account after the whole file', () => {
    const set = withThree()
    written(set.ctx, whole(set))

    expectWholeBalances(set)
  })

  test('posts a move out of a picked account and its fee', () => {
    const set = withThree()
    written(set.ctx, whole(set))
    const conversion = accountAt(set.ledger, 'equity:conversion')
    const fees = accountAt(set.ledger, 'expenses:fees')

    expect(only(set.ledger, 'Dollars to euros').postings).toEqual([
      { accountId: set.eur.id, amount: '13.00', currency: 'EUR' },
      { accountId: conversion.id, amount: '-13.00', currency: 'EUR' },
      { accountId: conversion.id, amount: '20.00', currency: 'CAD' },
      { accountId: set.cad.id, amount: '-20.00', currency: 'CAD' },
    ])
    expect(only(set.ledger, 'Fee for Dollars to euros').postings).toEqual([
      { accountId: fees.id, amount: '0.50', currency: 'CAD' },
      { accountId: set.cad.id, amount: '-0.50', currency: 'CAD' },
    ])
  })

  test('lists one import per account and puts moves under the account they left', () => {
    const set = withThree()
    const answer = written(set.ctx, whole(set))
    const listed = listImports(set.ledger.db)

    expect(listed.map(({ file, account }) => ({ file, account }))).toEqual([
      { file: 'whole.csv', account: 'wise:czk' },
      { file: 'whole.csv', account: 'wise:cad' },
      { file: 'whole.csv', account: 'wise:eur' },
    ])
    expect(answer.id).toBe(listed[0]?.id)
    expect(listed.map((item) => item.left)).toEqual([1, 2, 1])
    const docs = listed.map((item) => importDoc(set.ledger, item.id))
    expect(docs.map((doc) => doc.written)).toEqual([4, 3, 2])
    expect(docs.map((doc) => [doc.from, doc.to])).toEqual([
      ['2026-07-01', '2026-07-03'],
      ['2026-07-04', '2026-07-08'],
      ['2026-07-05', '2026-07-07'],
    ])
    const imports = new Map(listed.map((item) => [item.account, item.id]))
    const origins = (description: string) =>
      all(set.ledger)
        .filter((doc) => doc.description === description)
        .map((doc) => (doc.origin.source === 'import' ? doc.origin.importId : null))

    expect(origins('Crowns to dollars')).toEqual([imports.get('wise:czk'), imports.get('wise:czk')])
    expect(origins('Crowns to euros')).toEqual([imports.get('wise:czk')])
    expect(origins('Fee for Crowns to euros')).toEqual([imports.get('wise:czk')])
    expect(origins('Dollars to euros')).toEqual([imports.get('wise:cad')])
    expect(origins('Fee for Dollars to euros')).toEqual([imports.get('wise:cad')])
    expect(origins('Euros to crowns')).toEqual([imports.get('wise:eur')])
    expect(origins('Fee for Euros to crowns')).toEqual([imports.get('wise:eur')])
  })

  test('gives the moves and fees the ids a one-account import gives', () => {
    const set = withThree()
    written(set.ctx, whole(set))
    expect(
      all(set.ledger)
        .filter((doc) => doc.description === 'Crowns to dollars')
        .map((doc) => doc.id)
        .sort(),
    ).toEqual(rowIds(set.czk.id, TWIN_CROWNS, set.cad.id).sort())
    const dollarsToEuros = rowIds(
      set.cad.id,
      [
        {
          line: 6,
          date: '2026-07-04',
          amount: '-20.00',
          description: 'Dollars to euros',
          currency: 'CAD',
          move: { amount: '13.00', currency: 'EUR' },
        },
      ],
      set.eur.id,
    )[0]
    const eurosToCrowns = rowIds(
      set.eur.id,
      [
        {
          line: 7,
          date: '2026-07-05',
          amount: '-6.00',
          description: 'Euros to crowns',
          currency: 'EUR',
          move: { amount: '150.00', currency: 'CZK' },
        },
      ],
      set.czk.id,
    )[0]
    if (dollarsToEuros === undefined || eurosToCrowns === undefined) {
      throw new Error('expected move ids')
    }
    expect(only(set.ledger, 'Dollars to euros').id).toBe(dollarsToEuros)
    expect(only(set.ledger, 'Euros to crowns').id).toBe(eurosToCrowns)
    const idsFor = (description: string) =>
      all(set.ledger)
        .filter((doc) => doc.description === description)
        .map((doc) => doc.id)
        .sort()
    for (const description of [
      'Crowns to dollars',
      'Crowns to euros',
      'Dollars to euros',
      'Euros to crowns',
    ]) {
      expect(idsFor(`Fee for ${description}`)).toEqual(idsFor(description).map(feeIdOf).sort())
    }
  })

  test('writes nothing on the same file again', () => {
    const set = withThree()
    written(set.ctx, whole(set))

    expect(written(set.ctx, whole(set))).toEqual({
      id: null,
      written: 0,
      skipped: 9,
      other: 0,
      neither: 1,
    })
    expect(all(set.ledger)).toHaveLength(15)
  })

  test('brings in only the new rows when imported into wise:cad first', () => {
    const set = withThree()

    expect(
      written(
        set.ctx,
        whole(set, [], {
          accountId: set.cad.id,
          bytes: linesOf(WHOLE_TEXT, [8, 10]),
        }),
      ),
    ).toEqual({
      id: expect.any(String),
      written: 2,
      skipped: 0,
      other: 0,
      neither: 0,
      fees: 1,
    })
    expect(written(set.ctx, whole(set))).toEqual({
      id: expect.any(String),
      written: 7,
      skipped: 2,
      other: 0,
      neither: 1,
      fees: 5,
      moves: 5,
    })
    expectWholeBalances(set)
  })

  test('brings in the twins later when EUR was picked first', () => {
    const set = withThree()

    expect(
      written(set.ctx, whole(set, ['EUR'], { bytes: linesOf(WHOLE_TEXT, [2, 5, 7, 9, 11]) })),
    ).toEqual({
      id: expect.any(String),
      written: 4,
      skipped: 0,
      other: 0,
      neither: 1,
      fees: 2,
      moves: 2,
    })
    expect(all(set.ledger).map((doc) => doc.description)).not.toContain('Crowns to dollars')
    expect(written(set.ctx, whole(set))).toEqual({
      id: expect.any(String),
      written: 5,
      skipped: 4,
      other: 0,
      neither: 1,
      fees: 4,
      moves: 3,
    })
    const twins = all(set.ledger)
      .filter((doc) => doc.description === 'Crowns to dollars')
      .map((doc) => doc.id)
      .sort()
    expect(twins).toEqual(rowIds(set.czk.id, TWIN_CROWNS, set.cad.id).sort())
    expectWholeBalances(set)
  })

  test('skips the rows when imported into wise:cad after the whole file', () => {
    const set = withThree()
    written(set.ctx, whole(set))

    expect(
      written(
        set.ctx,
        whole(set, [], {
          accountId: set.cad.id,
          bytes: linesOf(WHOLE_TEXT, [8, 10]),
        }),
      ),
    ).toEqual({
      id: null,
      written: 0,
      skipped: 2,
      other: 0,
      neither: 0,
    })
  })

  test('takes the whole file back in one undo and writes it again on a re-import', () => {
    const set = withThree()
    written(set.ctx, whole(set))
    const ids = listImports(set.ledger.db).map((item) => item.id)

    ok(undoLast(set.ctx))

    for (const id of ids) expect(importDoc(set.ledger, id).deletedAt).not.toBeNull()
    expect(sumOn(set.ledger, set.czk.id)).toBe('0.00')
    expect(sumOn(set.ledger, set.cad.id)).toBe('0.00')
    expect(sumOn(set.ledger, set.eur.id)).toBe('0.00')
    expect(written(set.ctx, whole(set))).toEqual({
      id: expect.any(String),
      written: 9,
      skipped: 0,
      other: 0,
      neither: 1,
      fees: 6,
      moves: 5,
    })
    expectWholeBalances(set)
  })

  test('answers the lines known across the whole file', () => {
    const set = withThree()
    const input = whole(set)

    expect(knownOf(set.ctx, input)).toEqual([])
    written(set.ctx, input)
    expect(knownOf(set.ctx, input)).toEqual([2, 3, 4, 5, 6, 7, 8, 9, 10])
  })
})

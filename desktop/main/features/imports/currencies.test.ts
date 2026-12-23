// Writing one file into an account for each of its currencies, as one import and one undo step.

import type { Mapping } from '@have-fish/core/statement'
import { describe, expect, test } from 'vitest'
import { runCommand } from '../../commands/run'
import { applyLocal } from '../../ledger/apply'
import { anAccount, NOW, ok } from '../../ledger/fixtures'
import { undoLast } from '../../undo/steps'
import { accountAt } from '../spends/spends.fixtures'
import { listTransactions } from '../spends/transactions'
import { feeIdOf, rowIds } from './imports'
import { listImports } from './listing'
import {
  addBank,
  all,
  bytesOf,
  call,
  type FileInput,
  importDoc,
  inputOf,
  knownOf,
  log,
  M,
  only,
  refused,
  sumOn,
  withCzk,
  written,
} from './statement.fixtures'

const EACH_TEXT = [
  'Date,Amount,Currency,Description,Charge,Charge in',
  '2026-07-13,100.00,CAD,Gift,,',
  '2026-07-14,-250.00,CZK,Bakery,,',
  '2026-07-15,-20.00,CAD,Museum,0.50,',
  '2026-07-15,-20.00,CAD,Museum,0.50,',
  '2026-07-17,-12.00,EUR,Tram,,',
  '2026-07-19,-30.00,USD,Souvenirs,,',
].join('\n')

const EACH_M: Mapping = {
  ...M,
  currency: 'Currency',
  fee: { amount: 'Charge', currency: 'Charge in', on: 'top' },
}

function withThree() {
  const set = withCzk()
  return {
    ...set,
    cad: addBank(set.ledger, 'assets:wise:cad', 'CAD'),
    eur: addBank(set.ledger, 'assets:wise:eur', 'EUR'),
  }
}

function eachInput(
  set: ReturnType<typeof withThree>,
  picks: readonly string[] = ['CAD', 'EUR'],
  fields: Partial<FileInput> = {},
): FileInput & { byCurrency?: { currency: string; accountId: string }[] } {
  const ids: Readonly<Record<string, string>> = { CAD: set.cad.id, EUR: set.eur.id }
  const base = inputOf(set.czk.id, {
    file: 'each.csv',
    bytes: bytesOf(EACH_TEXT),
    mapping: EACH_M,
    ...fields,
  })
  if (picks.length === 0) return base
  return {
    ...base,
    byCurrency: picks.map((currency) => ({ currency, accountId: ids[currency] ?? '' })),
  }
}

const WHOLE_TEXT = [
  'Date,Amount,Currency,Description,Direction,Got,Got in,Charge',
  '2026-07-01,900.00,CZK,Salary,IN,,,',
  '2026-07-02,200.00,CZK,Crowns to dollars,NEUTRAL,12.00,CAD,2.00',
  '2026-07-02,200.00,CZK,Crowns to dollars,NEUTRAL,12.00,CAD,2.00',
  '2026-07-03,250.00,CZK,Crowns to euros,NEUTRAL,10.00,EUR,2.00',
  '2026-07-04,20.00,CAD,Dollars to euros,NEUTRAL,13.00,EUR,0.50',
  '2026-07-05,6.00,EUR,Euros to crowns,NEUTRAL,150.00,CZK,0.20',
  '2026-07-06,15.00,CAD,Museum,OUT,10.00,EUR,0.40',
  '2026-07-07,4.00,EUR,Tram,OUT,,,',
  '2026-07-08,30.00,CAD,Gift,IN,,,',
  '2026-07-09,100.00,CZK,Crowns to US dollars,NEUTRAL,4.00,USD,1.00',
  '2026-07-10,3.00,USD,Souvenirs,OUT,,,',
  '2026-07-11,50.00,CZK,To my savings,NEUTRAL,,,',
].join('\n')

const WHOLE_M: Mapping = {
  date: 'Date',
  amount: {
    kind: 'direction',
    column: 'Amount',
    direction: 'Direction',
    outWord: 'OUT',
    inWord: 'IN',
    move: { word: 'NEUTRAL' },
  },
  description: 'Description',
  currency: 'Currency',
  paid: { amount: 'Got', currency: 'Got in' },
  fee: { amount: 'Charge', currency: null, on: 'top' },
}

function whole(
  set: ReturnType<typeof withThree>,
  picks: readonly string[] = ['CAD', 'EUR'],
  fields: Partial<FileInput> = {},
): FileInput {
  return eachInput(set, picks, {
    file: 'whole.csv',
    bytes: bytesOf(WHOLE_TEXT),
    mapping: WHOLE_M,
    ...fields,
  })
}

describe('writeImport writes each currency into its own account', () => {
  test('writes each currency’s rows into its own account', () => {
    const set = withThree()

    expect(written(set.ctx, eachInput(set))).toEqual({
      id: expect.any(String),
      written: 5,
      skipped: 0,
      other: 1,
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
    expect(written(set.ctx, eachInput(set, [], { accountId: set.cad.id }))).toEqual({
      id: expect.any(String),
      written: 3,
      skipped: 0,
      other: 3,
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
      other: 1,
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

    expect(written(set.ctx, eachInput(set, [], { accountId: set.cad.id }))).toEqual({
      id: null,
      written: 0,
      skipped: 3,
      other: 3,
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
      other: 1,
      neither: 0,
    })
    expect(all(set.ledger)).toHaveLength(7)
  })

  test('keeps a twin’s id when the other is left out for its fee', () => {
    const set = withThree()
    const bytes = bytesOf(
      EACH_TEXT.replace(
        '2026-07-15,-20.00,CAD,Museum,0.50,',
        '2026-07-15,-20.00,CAD,Museum,0.50,EUR',
      ),
    )
    expect(written(set.ctx, eachInput(set, [], { accountId: set.cad.id, bytes }))).toEqual({
      id: expect.any(String),
      written: 2,
      skipped: 0,
      other: 3,
      neither: 1,
      fees: 1,
    })
    const museumId = only(set.ledger, 'Museum').id

    expect(written(set.ctx, eachInput(set, ['CAD', 'EUR'], { bytes }))).toEqual({
      id: expect.any(String),
      written: 2,
      skipped: 2,
      other: 1,
      neither: 1,
    })
    expect(only(set.ledger, 'Museum').id).toBe(museumId)
  })

  test('writes only the currencies picked and counts the rest', () => {
    const set = withThree()
    expect(written(set.ctx, eachInput(set, ['CAD']))).toEqual({
      id: expect.any(String),
      written: 4,
      skipped: 0,
      other: 2,
      neither: 0,
      fees: 2,
    })
    expect(listImports(set.ledger.db)).toHaveLength(2)
    expect(
      all(set.ledger).some((doc) =>
        doc.postings.some((posting) => posting.accountId === set.eur.id),
      ),
    ).toBe(false)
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
    written(set.ctx, eachInput(set, [], { accountId: set.cad.id }))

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

describe('writeImport writes moves between every account picked', () => {
  test('writes every currency’s rows, moves and fees at once', () => {
    const set = withThree()

    expect(written(set.ctx, whole(set))).toEqual({
      id: expect.any(String),
      written: 9,
      skipped: 0,
      other: 1,
      neither: 2,
      fees: 6,
      moves: 5,
    })
  })

  test('balances each account after the whole file', () => {
    const set = withThree()
    written(set.ctx, whole(set))

    expect(sumOn(set.ledger, set.czk.id)).toBe('394.00')
    expect(sumOn(set.ledger, set.cad.id)).toBe('18.10')
    expect(sumOn(set.ledger, set.eur.id)).toBe('12.80')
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

    expect(origins('Crowns to dollars')).toEqual([
      imports.get('wise:czk'),
      imports.get('wise:czk'),
    ])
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
    const crownsToDollars = [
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
    expect(
      all(set.ledger)
        .filter((doc) => doc.description === 'Crowns to dollars')
        .map((doc) => doc.id)
        .sort(),
    ).toEqual(rowIds(set.czk.id, crownsToDollars, set.cad.id).sort())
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
      other: 1,
      neither: 2,
    })
    expect(all(set.ledger)).toHaveLength(15)
  })

  test('brings in only the new rows when imported into wise:cad first', () => {
    const set = withThree()

    expect(written(set.ctx, whole(set, [], { accountId: set.cad.id }))).toEqual({
      id: expect.any(String),
      written: 2,
      skipped: 0,
      other: 9,
      neither: 1,
      fees: 1,
    })
    expect(written(set.ctx, whole(set))).toEqual({
      id: expect.any(String),
      written: 7,
      skipped: 2,
      other: 1,
      neither: 2,
      fees: 5,
      moves: 5,
    })
    expect(sumOn(set.ledger, set.czk.id)).toBe('394.00')
    expect(sumOn(set.ledger, set.cad.id)).toBe('18.10')
    expect(sumOn(set.ledger, set.eur.id)).toBe('12.80')
  })

  test('brings in the twins later when EUR was picked first', () => {
    const set = withThree()

    expect(written(set.ctx, whole(set, ['EUR']))).toEqual({
      id: expect.any(String),
      written: 4,
      skipped: 0,
      other: 4,
      neither: 4,
      fees: 2,
      moves: 2,
    })
    expect(all(set.ledger).map((doc) => doc.description)).not.toContain('Crowns to dollars')
    expect(written(set.ctx, whole(set))).toEqual({
      id: expect.any(String),
      written: 5,
      skipped: 4,
      other: 1,
      neither: 2,
      fees: 4,
      moves: 3,
    })
    const twins = all(set.ledger)
      .filter((doc) => doc.description === 'Crowns to dollars')
      .map((doc) => doc.id)
      .sort()
    expect(twins).toEqual(
      rowIds(
        set.czk.id,
        [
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
        ],
        set.cad.id,
      ).sort(),
    )
    expect(sumOn(set.ledger, set.czk.id)).toBe('394.00')
    expect(sumOn(set.ledger, set.cad.id)).toBe('18.10')
    expect(sumOn(set.ledger, set.eur.id)).toBe('12.80')
  })

  test('skips the rows when imported into wise:cad after the whole file', () => {
    const set = withThree()
    written(set.ctx, whole(set))

    expect(written(set.ctx, whole(set, [], { accountId: set.cad.id }))).toEqual({
      id: null,
      written: 0,
      skipped: 2,
      other: 9,
      neither: 1,
    })
  })

  test('takes the whole file back in one undo and keeps it out on a re-import', () => {
    const set = withThree()
    written(set.ctx, whole(set))
    const ids = listImports(set.ledger.db).map((item) => item.id)

    ok(undoLast(set.ctx))

    for (const id of ids) expect(importDoc(set.ledger, id).deletedAt).not.toBeNull()
    expect(sumOn(set.ledger, set.czk.id)).toBe('0.00')
    expect(sumOn(set.ledger, set.cad.id)).toBe('0.00')
    expect(sumOn(set.ledger, set.eur.id)).toBe('0.00')
    expect(written(set.ctx, whole(set))).toEqual({
      id: null,
      written: 0,
      skipped: 9,
      other: 1,
      neither: 2,
    })
  })

  test('answers the lines known across the whole file', () => {
    const set = withThree()
    const input = whole(set)

    expect(knownOf(set.ctx, input)).toEqual([])
    written(set.ctx, input)
    expect(knownOf(set.ctx, input)).toEqual([2, 3, 4, 5, 6, 7, 8, 9, 10])
  })
})

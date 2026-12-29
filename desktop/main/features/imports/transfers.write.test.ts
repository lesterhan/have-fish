// A yes sent with an import: the row joined into its transfer.

import type { Mapping, StatementRow } from '@have-fish/core/statement'
import { describe, expect, test } from 'vitest'
import { ok } from '../../ledger/fixtures'
import { getDocument } from '../../ledger/store'
import { editSpend, removeSpend } from '../spends/spends'
import { accountAt } from '../spends/spends.fixtures'
import { rowIds } from './identified'
import { listImports } from './listing'
import { all, M, only, refused, sumOn, transfersOf, written } from './statement.fixtures'
import {
  balanceOn,
  CHEQUING_TEXT,
  cardPaid,
  chequingFile,
  chequingHeld,
  jarMoved,
  rowC,
  TWINS_TEXT,
  twoCurrencies,
  wiseFile,
  wiseSorted,
  withBanks,
  yes,
} from './transfers.fixtures'

describe('a yes written with the import', () => {
  test('a yes writes the row deleted as part of the transfer at the import’s moment', () => {
    const set = withBanks()
    const W = wiseSorted(set)[0]
    if (W === undefined) throw new Error('expected W')
    const answer = written(set.ctx, yes(set, W))

    expect(answer).toEqual({
      id: expect.any(String),
      written: 1,
      skipped: 0,
      other: 0,
      neither: 0,
    })
    const importId = answer.id
    if (importId === null) throw new Error('expected the import')
    expect(getDocument(set.ledger.db, 'transaction', rowC(set))?.doc).toStrictEqual({
      type: 'transaction',
      id: rowC(set),
      date: '2026-07-06',
      description: 'Wise payments',
      postings: [],
      ruleId: null,
      deletedAt: set.clock.at,
      joinedInto: W.id,
      origin: {
        source: 'import',
        createdAt: set.clock.at,
        deviceId: set.ledger.meta.deviceId,
        file: 'chequing.csv',
        line: 2,
        text: 'Wise payments',
        importId,
      },
    })
  })

  test('a yes gives the transfer’s posting on the row’s account the row’s day', () => {
    const set = withBanks()
    const W = wiseSorted(set)[0]
    if (W === undefined) throw new Error('expected W')
    written(set.ctx, yes(set, W))

    expect(getDocument(set.ledger.db, 'transaction', W.id)?.doc).toStrictEqual({
      ...W,
      postings: [
        {
          accountId: set.chequing.id,
          amount: '500.00',
          currency: 'CAD',
          date: '2026-07-06',
        },
        { accountId: set.wise.id, amount: '-500.00', currency: 'CAD' },
      ],
    })
  })

  test('a yes on the transfer’s own day leaves the transfer as it was', () => {
    const set = withBanks()
    const W = wiseSorted(
      set,
      'Date,Amount,Description\n2026-07-06,-500.00,To L. Example chequing',
    )[0]
    if (W === undefined) throw new Error('expected W')
    const before = getDocument(set.ledger.db, 'transaction', W.id)
    written(set.ctx, yes(set, W))

    expect(getDocument(set.ledger.db, 'transaction', W.id)).toEqual(before)
    for (const posting of before?.doc.postings ?? []) {
      expect(posting).not.toHaveProperty('date')
    }
    expect(getDocument(set.ledger.db, 'transaction', rowC(set))?.doc).toMatchObject({
      deletedAt: set.clock.at,
      joinedInto: W.id,
    })
  })

  test('a joined transfer keeps each account at its bank’s balance over the weekend', () => {
    const set = withBanks()
    const W = wiseSorted(set)[0]
    if (W === undefined) throw new Error('expected W')
    written(set.ctx, yes(set, W))

    expect(balanceOn(set, set.wise.id, '2026-07-03')).toBe('-500.00')
    expect(balanceOn(set, set.chequing.id, '2026-07-05')).toBe('0.00')
    expect(balanceOn(set, set.chequing.id, '2026-07-06')).toBe('500.00')

    const plain = withBanks()
    wiseSorted(plain)
    written(plain.ctx, chequingFile(plain, CHEQUING_TEXT, { joins: [{ line: 2, id: null }] }))
    expect(balanceOn(plain, plain.chequing.id, '2026-07-05')).toBe('500.00')
    expect(balanceOn(plain, plain.chequing.id, '2026-07-06')).toBe('1000.00')
  })

  test('a none writes its row as its own, beside the transfer', () => {
    const set = withBanks()
    const W = wiseSorted(set)[0]
    if (W === undefined) throw new Error('expected W')
    const beforeW = getDocument(set.ledger.db, 'transaction', W.id)
    const answer = written(
      set.ctx,
      chequingFile(set, CHEQUING_TEXT, { joins: [{ line: 2, id: null }] }),
    )

    expect(answer).toEqual({
      id: expect.any(String),
      written: 1,
      skipped: 0,
      other: 0,
      neither: 0,
    })
    const income = accountAt(set.ledger, 'income:unsorted')
    const row = getDocument(set.ledger.db, 'transaction', rowC(set))?.doc
    expect(row).toMatchObject({
      deletedAt: null,
      postings: [
        { accountId: set.chequing.id, amount: '500.00', currency: 'CAD' },
        { accountId: income.id, amount: '-500.00', currency: 'CAD' },
      ],
    })
    expect(row).not.toHaveProperty('joinedInto')
    expect(getDocument(set.ledger.db, 'transaction', W.id)).toEqual(beforeW)
    for (const posting of beforeW?.doc.postings ?? []) {
      expect(posting).not.toHaveProperty('date')
    }
    expect(balanceOn(set, set.chequing.id, '2026-07-05')).toBe('500.00')
    expect(balanceOn(set, set.chequing.id, '2026-07-06')).toBe('1000.00')
  })

  test('a file that leaves a listed row unanswered is refused, writing nothing', () => {
    const set = withBanks()
    wiseSorted(set)
    const answer = refused(set.ctx, chequingFile(set), 'INPUT_MALFORMED')

    expect(answer).toMatchObject({ detail: { path: 'joins', issue: '2' } })
    expect(listImports(set.ledger.db).map((item) => item.account)).not.toContain('chequing')
    expect(balanceOn(set, set.chequing.id, '2026-07-06')).toBe('500.00')
  })

  test('a two-row file with the second row unanswered is refused, naming its line', () => {
    const set = withBanks()
    const W = wiseSorted(set, TWINS_TEXT)[0]
    if (W === undefined) throw new Error('expected W')
    const text = [
      'Date,Amount,Description',
      '2026-07-06,500.00,Wise payments',
      '2026-07-09,500.00,Wise payments',
    ].join('\n')
    const answer = refused(
      set.ctx,
      chequingFile(set, text, { joins: [{ line: 2, id: W.id }] }),
      'INPUT_MALFORMED',
    )

    expect(answer).toMatchObject({ detail: { path: 'joins', issue: '3' } })
  })

  test('an unanswered row and a yes never listed are refused together, ascending', () => {
    const set = withBanks()
    wiseSorted(set, TWINS_TEXT)
    const text = [
      'Date,Amount,Description',
      '2026-07-06,500.00,Wise payments',
      '2026-07-09,500.00,Wise payments',
    ].join('\n')
    const answer = refused(
      set.ctx,
      chequingFile(set, text, {
        joins: [{ line: 3, id: '00000000-0000-4000-8000-0000000000d1' }],
      }),
      'INPUT_MALFORMED',
    )

    expect(answer).toMatchObject({ detail: { path: 'joins', issue: '2, 3' } })
  })

  test('a none on each of two rows writes both as their own, beside the two transfers', () => {
    const set = withBanks()
    wiseSorted(set, TWINS_TEXT)
    const text = [
      'Date,Amount,Description',
      '2026-07-06,500.00,Wise payments',
      '2026-07-09,500.00,Wise payments',
    ].join('\n')
    const answer = written(
      set.ctx,
      chequingFile(set, text, {
        joins: [
          { line: 2, id: null },
          { line: 3, id: null },
        ],
      }),
    )

    expect(answer).toMatchObject({ written: 2 })
    expect(balanceOn(set, set.chequing.id, '2026-07-09')).toBe('2000.00')
  })

  test('a none for a row the ledger lists no transfer for writes its row as its own', () => {
    const set = withBanks()
    const answer = written(
      set.ctx,
      chequingFile(set, CHEQUING_TEXT, { joins: [{ line: 2, id: null }] }),
    )

    expect(answer).toMatchObject({ written: 1 })
    const income = accountAt(set.ledger, 'income:unsorted')
    expect(getDocument(set.ledger.db, 'transaction', rowC(set))?.doc).toMatchObject({
      deletedAt: null,
      postings: [
        { accountId: set.chequing.id, amount: '500.00', currency: 'CAD' },
        { accountId: income.id, amount: '-500.00', currency: 'CAD' },
      ],
    })
    expect(balanceOn(set, set.chequing.id, '2026-07-06')).toBe('500.00')
  })

  test('a bank’s fee row beside a joined row goes in as its own', () => {
    const set = withBanks()
    const W = wiseSorted(set)[0]
    if (W === undefined) throw new Error('expected W')
    const text = [
      'Date,Amount,Description',
      '2026-07-06,500.00,Wise payments',
      '2026-07-06,-1.50,Incoming transfer fee',
    ].join('\n')
    const answer = written(set.ctx, chequingFile(set, text, { joins: [{ line: 2, id: W.id }] }))

    expect(answer).toMatchObject({ written: 2 })
    const feeRow = only(set.ledger, 'Incoming transfer fee')
    const unsorted = accountAt(set.ledger, 'expenses:unsorted')
    expect(feeRow.deletedAt).toBeNull()
    expect(feeRow.postings).toEqual([
      { accountId: unsorted.id, amount: '1.50', currency: 'CAD' },
      { accountId: set.chequing.id, amount: '-1.50', currency: 'CAD' },
    ])
    expect(balanceOn(set, set.chequing.id, '2026-07-06')).toBe('498.50')
  })

  test('a yes for a row out joins it into the transfer it left by', () => {
    const set = withBanks()
    const W = chequingHeld(set)
    const text = 'Date,Amount,Description,Charge\n2026-07-03,-501.50,To L. Example chequing,1.50'
    const mapping: Mapping = {
      ...M,
      fee: { amount: 'Charge', currency: null, on: 'part' },
    }
    written(set.ctx, wiseFile(set, text, { mapping, joins: [{ line: 2, id: W.id }] }))
    const row: StatementRow = {
      line: 2,
      date: '2026-07-03',
      amount: '-501.50',
      description: 'To L. Example chequing',
      currency: 'CAD',
      fee: { amount: '1.50', on: 'part' },
    }
    const rowId = rowIds(set.wise.id, [row])[0]
    if (rowId === undefined) throw new Error('expected the row')
    expect(getDocument(set.ledger.db, 'transaction', rowId)?.doc).toMatchObject({
      deletedAt: set.clock.at,
      joinedInto: W.id,
      postings: [],
    })
    const stored = getDocument(set.ledger.db, 'transaction', W.id)?.doc
    expect(stored?.postings.find((posting) => posting.accountId === set.wise.id)).toMatchObject({
      date: '2026-07-03',
    })
    const feeRow = only(set.ledger, 'Fee for To L. Example chequing')
    expect(feeRow.postings.find((posting) => posting.accountId === set.wise.id)?.amount).toBe(
      '-1.50',
    )
    expect(balanceOn(set, set.wise.id, '2026-07-03')).toBe('-501.50')
    expect(balanceOn(set, set.chequing.id, '2026-07-05')).toBe('0.00')
  })

  test('a yes to the farther of two transfers joins that one', () => {
    const set = withBanks()
    const sorted = wiseSorted(set, TWINS_TEXT)
    const [first, second] = sorted
    if (first === undefined || second === undefined) throw new Error('expected two transfers')
    const beforeSecond = getDocument(set.ledger.db, 'transaction', second.id)
    written(set.ctx, chequingFile(set, CHEQUING_TEXT, { joins: [{ line: 2, id: first.id }] }))

    const stored = getDocument(set.ledger.db, 'transaction', first.id)?.doc
    expect(stored?.postings.find((posting) => posting.accountId === set.chequing.id)).toMatchObject(
      { date: '2026-07-06' },
    )
    expect(getDocument(set.ledger.db, 'transaction', second.id)).toEqual(beforeSecond)
  })

  test('two rows joined to two transfers keep chequing at its bank’s balance on each day between', () => {
    const set = withBanks()
    const sorted = wiseSorted(set, TWINS_TEXT)
    const [first, second] = sorted
    if (first === undefined || second === undefined) throw new Error('expected two transfers')
    const text = [
      'Date,Amount,Description',
      '2026-07-06,500.00,Wise payments',
      '2026-07-09,500.00,Wise payments',
    ].join('\n')
    written(
      set.ctx,
      chequingFile(set, text, {
        joins: [
          { line: 2, id: first.id },
          { line: 3, id: second.id },
        ],
      }),
    )

    expect(balanceOn(set, set.chequing.id, '2026-07-05')).toBe('0.00')
    expect(balanceOn(set, set.chequing.id, '2026-07-06')).toBe('500.00')
    expect(balanceOn(set, set.chequing.id, '2026-07-08')).toBe('500.00')
    expect(balanceOn(set, set.chequing.id, '2026-07-09')).toBe('1000.00')
    expect(balanceOn(set, set.wise.id, '2026-07-07')).toBe('-1000.00')
  })

  test('of two rows and one transfer, the row answered none goes in as its own', () => {
    const set = withBanks()
    const W = wiseSorted(set)[0]
    if (W === undefined) throw new Error('expected W')
    const text = [
      'Date,Amount,Description',
      '2026-07-06,500.00,Wise payments',
      '2026-07-07,500.00,Wise payments',
    ].join('\n')
    const answer = written(
      set.ctx,
      chequingFile(set, text, {
        joins: [
          { line: 2, id: W.id },
          { line: 3, id: null },
        ],
      }),
    )

    expect(answer).toMatchObject({ written: 2 })
    const row: StatementRow = {
      line: 3,
      date: '2026-07-07',
      amount: '500.00',
      description: 'Wise payments',
      currency: 'CAD',
    }
    const rowId = rowIds(set.chequing.id, [row])[0]
    if (rowId === undefined) throw new Error('expected the row')
    const stored = getDocument(set.ledger.db, 'transaction', rowId)?.doc
    expect(stored).toMatchObject({ deletedAt: null })
    expect(stored?.postings).toContainEqual({
      accountId: set.chequing.id,
      amount: '500.00',
      currency: 'CAD',
    })
    expect(stored?.postings).toContainEqual({
      accountId: accountAt(set.ledger, 'income:unsorted').id,
      amount: '-500.00',
      currency: 'CAD',
    })
    expect(balanceOn(set, set.chequing.id, '2026-07-07')).toBe('1000.00')
  })

  test('a card’s payment joined keeps each account at its statement on the days between', () => {
    const set = withBanks()
    const { payment, visaFile } = cardPaid(set)
    written(set.ctx, { ...visaFile, joins: [{ line: 2, id: payment.id }] })

    expect(balanceOn(set, set.visa.id, '2026-07-15')).toBe('0.00')
    expect(balanceOn(set, set.visa.id, '2026-07-16')).toBe('300.00')
    expect(balanceOn(set, set.chequing.id, '2026-07-15')).toBe('-300.00')
  })

  test('a jar’s own row joined into Wise’s move counts it once', () => {
    const set = withBanks()
    const { jar, move, jarFile } = jarMoved(set)
    written(set.ctx, { ...jarFile, joins: [{ line: 2, id: move.id }] })

    expect(sumOn(set.ledger, jar.id)).toBe('200.00')
    expect(getDocument(set.ledger.db, 'transaction', move.id)?.doc).toEqual(move)

    const plain = withBanks()
    const moved = jarMoved(plain)
    written(plain.ctx, { ...moved.jarFile, joins: [{ line: 2, id: null }] })
    expect(sumOn(plain.ledger, moved.jar.id)).toBe('400.00')
  })

  test('a file of several currencies joins only its own transfer’s row', () => {
    const set = withBanks()
    const { czk, transfer, bothFile } = twoCurrencies(set)
    const answer = written(set.ctx, { ...bothFile, joins: [{ line: 2, id: transfer.id }] })

    expect(answer).toMatchObject({ written: 2 })
    expect(sumOn(set.ledger, set.wise.id)).toBe('500.00')
    expect(sumOn(set.ledger, czk.id)).toBe('500.00')
    expect(sumOn(set.ledger, set.chequing.id)).toBe('-500.00')
  })

  test('two yeses for one transfer are refused, writing nothing', () => {
    const set = withBanks()
    const W = wiseSorted(set)[0]
    if (W === undefined) throw new Error('expected W')
    const before = all(set.ledger)
    const text = [
      'Date,Amount,Description',
      '2026-07-06,500.00,Wise payments',
      '2026-07-07,500.00,Wise payments',
    ].join('\n')

    refused(
      set.ctx,
      chequingFile(set, text, {
        joins: [
          { line: 2, id: W.id },
          { line: 3, id: W.id },
        ],
      }),
      'INPUT_MALFORMED',
    )
    expect(all(set.ledger)).toEqual(before)
  })

  test('two answers for one line are refused, writing nothing', () => {
    const set = withBanks()
    const sorted = wiseSorted(set, TWINS_TEXT)
    const [first, second] = sorted
    if (first === undefined || second === undefined) throw new Error('expected two transfers')
    const before = all(set.ledger)

    refused(
      set.ctx,
      chequingFile(set, CHEQUING_TEXT, {
        joins: [
          { line: 2, id: first.id },
          { line: 2, id: second.id },
        ],
      }),
      'INPUT_MALFORMED',
    )
    expect(all(set.ledger)).toEqual(before)
  })

  test('a yes for a transfer changed since the asking is refused', () => {
    const set = withBanks()
    const W = wiseSorted(set)[0]
    if (W === undefined) throw new Error('expected W')
    const chequing = yes(set, W)
    expect(transfersOf(set.ctx, chequing).map((entry) => entry.line)).toEqual([2])
    ok(editSpend(set.ctx, { id: W.id, amount: '600.00', description: W.description }))

    expect(refused(set.ctx, chequing, 'INPUT_MALFORMED')).toMatchObject({
      detail: { path: 'joins', issue: '2' },
    })
  })

  test('a yes for a transfer deleted since the asking is refused', () => {
    const set = withBanks()
    const W = wiseSorted(set)[0]
    if (W === undefined) throw new Error('expected W')
    ok(removeSpend(set.ctx, { id: W.id }))

    expect(refused(set.ctx, yes(set, W), 'INPUT_MALFORMED')).toMatchObject({
      detail: { path: 'joins', issue: '2' },
    })
  })

  test('a yes for a transfer another file joined since is refused', () => {
    const set = withBanks()
    const W = wiseSorted(set)[0]
    if (W === undefined) throw new Error('expected W')
    written(
      set.ctx,
      chequingFile(set, 'Date,Amount,Description\n2026-07-06,500.00,Wise transfer in', {
        file: 'chequing-b.csv',
        joins: [{ line: 2, id: W.id }],
      }),
    )

    expect(refused(set.ctx, yes(set, W), 'INPUT_MALFORMED')).toMatchObject({
      detail: { path: 'joins', issue: '2' },
    })
  })

  test('a yes for a row the ledger holds is refused', () => {
    const set = withBanks()
    const W = wiseSorted(set)[0]
    if (W === undefined) throw new Error('expected W')
    written(set.ctx, chequingFile(set, CHEQUING_TEXT, { joins: [{ line: 2, id: null }] }))

    expect(refused(set.ctx, yes(set, W), 'INPUT_MALFORMED')).toMatchObject({
      detail: { path: 'joins', issue: '2' },
    })
  })

  test('yeses for a line the file lacks or a transfer never listed are refused, by line', () => {
    const set = withBanks()
    const W = wiseSorted(set)[0]
    if (W === undefined) throw new Error('expected W')

    const answer = refused(
      set.ctx,
      chequingFile(set, CHEQUING_TEXT, {
        joins: [
          { line: 9, id: W.id },
          { line: 2, id: '00000000-0000-4000-8000-0000000000d1' },
        ],
      }),
      'INPUT_MALFORMED',
    )
    expect(answer).toMatchObject({ detail: { path: 'joins', issue: '2, 9' } })
  })

  test('a joined transfer’s amount can’t then be changed', () => {
    const set = withBanks()
    const W = wiseSorted(set)[0]
    if (W === undefined) throw new Error('expected W')
    written(set.ctx, yes(set, W))

    expect(editSpend(set.ctx, { id: W.id, amount: '600.00', description: W.description })).toEqual({
      ok: false,
      failure: { code: 'TRANSFER_JOINED', details: { id: W.id } },
    })
  })
})

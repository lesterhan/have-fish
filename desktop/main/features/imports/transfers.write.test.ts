// A yes sent with an import: the row joined into its transfer, its undo, redo and removal.

import type { Mapping, StatementRow } from '@have-fish/core/statement'
import { describe, expect, test } from 'vitest'
import { ok } from '../../ledger/fixtures'
import { getDocument } from '../../ledger/store'
import { joinedRowsOf } from '../../ledger/transaction-rules'
import { redoLast, undoLast } from '../../undo/steps'
import { editSpend, removeSpend } from '../spends/spends'
import { accountAt } from '../spends/spends.fixtures'
import { rowIds } from './identified'
import {
  addBank,
  all,
  balanceOn,
  bytesOf,
  CHEQUING_TEXT,
  chequingHeld,
  inputOf,
  knownOf,
  M,
  only,
  refused,
  removal,
  sumOn,
  transfersOf,
  WISE_TEXT,
  wiseSorted,
  wiseToJar,
  withBanks,
  written,
} from './statement.fixtures'

const CHEQUING_ROW: StatementRow = {
  line: 2,
  date: '2026-07-06',
  amount: '500.00',
  description: 'Wise payments',
  currency: 'CAD',
}

const C = (set: ReturnType<typeof withBanks>) => {
  const id = rowIds(set.chequing.id, [CHEQUING_ROW])[0]
  if (id === undefined) throw new Error('expected C')
  return id
}

function yes(set: ReturnType<typeof withBanks>, W: { id: string }) {
  return inputOf(set.chequing.id, {
    file: 'chequing.csv',
    bytes: bytesOf(CHEQUING_TEXT),
    joins: [{ line: 2, id: W.id }],
  })
}

function movesBack(
  rows: string[],
  jarRows: string[],
  on: 'top' | 'part' = 'top',
): {
  set: ReturnType<typeof withBanks>
  czk: { id: string }
  jar: { id: string }
  wise: ReturnType<typeof wiseToJar>
  back: { id: string }[]
} {
  const set = withBanks()
  const czk = addBank(set.ledger, 'assets:wise:czk', 'CZK')
  const jar = addBank(set.ledger, 'assets:wise:jar', 'CZK')
  const wise = wiseToJar(czk.id, jar.id, rows, on)
  const wiseAnswer = written(set.ctx, wise)
  const joins = jarRows.map((_, index) => {
    const line = index + 2
    const moveDoc = all(set.ledger).find(
      (doc) =>
        doc.origin.source === 'import' &&
        doc.origin.importId === wiseAnswer.id &&
        doc.origin.line === line &&
        doc.postings.some((posting) => posting.accountId === jar.id),
    )
    if (moveDoc === undefined) throw new Error('expected a move')
    return { line, id: moveDoc.id }
  })
  const wiseImport = wiseAnswer.id
  if (wiseImport === null) throw new Error('expected Wise’s import')
  const jarText = ['Date,Amount,Description', ...jarRows].join('\n')
  const jarAnswer = written(
    set.ctx,
    inputOf(jar.id, { file: 'jar.csv', bytes: bytesOf(jarText), joins }),
  )
  const jarImport = jarAnswer.id
  if (jarImport === null) throw new Error('expected the jar’s import')
  removal(set.ctx, { id: wiseImport, changed: 0 })
  const back = all(set.ledger)
    .filter((doc) => doc.origin.source === 'import' && doc.origin.importId === jarImport)
    .sort((a, b) =>
      a.origin.source === 'import' && b.origin.source === 'import'
        ? a.origin.line - b.origin.line
        : 0,
    )
  return { set, czk, jar, wise, back }
}

describe('a yes written with the import', () => {
  test('a yes writes the row deleted as part of the transfer at the import’s moment', () => {
    const set = withBanks()
    const W = wiseSorted(set)[0]
    if (W === undefined) throw new Error('expected W')
    const answer = written(set.ctx, yes(set, W))

    expect(answer).toMatchObject({ written: 1, skipped: 0, other: 0, neither: 0 })
    expect(answer.id).toEqual(expect.any(String))
    const importId = answer.id
    if (importId === null) throw new Error('expected the import')
    expect(getDocument(set.ledger.db, 'transaction', C(set))?.doc).toStrictEqual({
      type: 'transaction',
      id: C(set),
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
    expect(getDocument(set.ledger.db, 'transaction', C(set))?.doc).toMatchObject({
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
    written(
      plain.ctx,
      inputOf(plain.chequing.id, { file: 'chequing.csv', bytes: bytesOf(CHEQUING_TEXT) }),
    )
    expect(balanceOn(plain, plain.chequing.id, '2026-07-05')).toBe('500.00')
    expect(balanceOn(plain, plain.chequing.id, '2026-07-06')).toBe('1000.00')
  })

  test('a file sent with no yes writes its row as its own, as before', () => {
    const set = withBanks()
    const W = wiseSorted(set)[0]
    if (W === undefined) throw new Error('expected W')
    const beforeW = getDocument(set.ledger.db, 'transaction', W.id)
    const answer = written(
      set.ctx,
      inputOf(set.chequing.id, { file: 'chequing.csv', bytes: bytesOf(CHEQUING_TEXT) }),
    )

    expect(answer).toMatchObject({ written: 1, skipped: 0, other: 0, neither: 0 })
    expect(answer.id).toEqual(expect.any(String))
    const income = accountAt(set.ledger, 'income:unsorted')
    expect(getDocument(set.ledger.db, 'transaction', C(set))?.doc).toMatchObject({
      deletedAt: null,
      postings: [
        { accountId: set.chequing.id, amount: '500.00', currency: 'CAD' },
        { accountId: income.id, amount: '-500.00', currency: 'CAD' },
      ],
    })
    expect(getDocument(set.ledger.db, 'transaction', W.id)).toEqual(beforeW)
    for (const posting of beforeW?.doc.postings ?? []) {
      expect(posting).not.toHaveProperty('date')
    }
    expect(sumOn(set.ledger, set.chequing.id)).toBe('1000.00')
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
    const answer = written(
      set.ctx,
      inputOf(set.chequing.id, {
        file: 'chequing.csv',
        bytes: bytesOf(text),
        joins: [{ line: 2, id: W.id }],
      }),
    )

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
    written(
      set.ctx,
      inputOf(set.wise.id, {
        file: 'wise.csv',
        bytes: bytesOf(text),
        mapping,
        joins: [{ line: 2, id: W.id }],
      }),
    )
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
    const sorted = wiseSorted(
      set,
      'Date,Amount,Description\n2026-07-03,-500.00,To L. Example chequing\n2026-07-07,-500.00,To L. Example chequing',
    )
    const [first, second] = sorted
    if (first === undefined || second === undefined) throw new Error('expected two transfers')
    const beforeSecond = getDocument(set.ledger.db, 'transaction', second.id)
    written(
      set.ctx,
      inputOf(set.chequing.id, {
        file: 'chequing.csv',
        bytes: bytesOf(CHEQUING_TEXT),
        joins: [{ line: 2, id: first.id }],
      }),
    )

    const stored = getDocument(set.ledger.db, 'transaction', first.id)?.doc
    expect(stored?.postings.find((posting) => posting.accountId === set.chequing.id)).toMatchObject(
      { date: '2026-07-06' },
    )
    expect(getDocument(set.ledger.db, 'transaction', second.id)).toEqual(beforeSecond)
  })

  test('two rows joined to two transfers keep chequing at its bank’s balance on each day between', () => {
    const set = withBanks()
    const sorted = wiseSorted(
      set,
      'Date,Amount,Description\n2026-07-03,-500.00,To L. Example chequing\n2026-07-07,-500.00,To L. Example chequing',
    )
    const [first, second] = sorted
    if (first === undefined || second === undefined) throw new Error('expected two transfers')
    const text = [
      'Date,Amount,Description',
      '2026-07-06,500.00,Wise payments',
      '2026-07-09,500.00,Wise payments',
    ].join('\n')
    written(
      set.ctx,
      inputOf(set.chequing.id, {
        file: 'chequing.csv',
        bytes: bytesOf(text),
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

  test('of two rows and one transfer, the row with no yes goes in as its own', () => {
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
      inputOf(set.chequing.id, {
        file: 'chequing.csv',
        bytes: bytesOf(text),
        joins: [{ line: 2, id: W.id }],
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
    const answer = written(
      set.ctx,
      inputOf(set.chequing.id, {
        file: 'chequing.csv',
        bytes: bytesOf('Date,Amount,Description\n2026-07-15,-300.00,Visa payment'),
      }),
    )
    const row = all(set.ledger).find(
      (doc) =>
        doc.origin.source === 'import' &&
        doc.origin.importId === answer.id &&
        doc.origin.line === 2,
    )
    if (row === undefined) throw new Error('expected the card payment')
    const payment = ok(
      editSpend(set.ctx, {
        id: row.id,
        amount: '300.00',
        description: row.description,
        to: { account: set.visa.id },
      }),
    )
    const mapping: Mapping = { ...M, amount: { kind: 'liability', column: 'Amount' } }
    written(
      set.ctx,
      inputOf(set.visa.id, {
        file: 'visa.csv',
        bytes: bytesOf('Date,Amount,Description\n2026-07-16,-300.00,Card paid'),
        mapping,
        joins: [{ line: 2, id: payment.id }],
      }),
    )

    expect(balanceOn(set, set.visa.id, '2026-07-15')).toBe('0.00')
    expect(balanceOn(set, set.visa.id, '2026-07-16')).toBe('300.00')
    expect(balanceOn(set, set.chequing.id, '2026-07-15')).toBe('-300.00')
  })

  test('a jar’s own row joined into Wise’s move counts it once', () => {
    const set = withBanks()
    const czk = addBank(set.ledger, 'assets:wise:czk', 'CZK')
    const jar = addBank(set.ledger, 'assets:wise:jar', 'CZK')
    const wise = wiseToJar(czk.id, jar.id)
    const wiseAnswer = written(set.ctx, wise)
    const move = all(set.ledger).find(
      (doc) =>
        doc.origin.source === 'import' &&
        doc.origin.importId === wiseAnswer.id &&
        doc.origin.line === 2,
    )
    if (move === undefined) throw new Error('expected the move')
    const jarText = 'Date,Amount,Description\n2026-07-14,200.00,From Wise'
    written(
      set.ctx,
      inputOf(jar.id, {
        file: 'jar.csv',
        bytes: bytesOf(jarText),
        joins: [{ line: 2, id: move.id }],
      }),
    )

    expect(sumOn(set.ledger, jar.id)).toBe('200.00')
    expect(getDocument(set.ledger.db, 'transaction', move.id)?.doc).toEqual(move)

    const plain = withBanks()
    const plainCzk = addBank(plain.ledger, 'assets:wise:czk', 'CZK')
    const plainJar = addBank(plain.ledger, 'assets:wise:jar', 'CZK')
    written(plain.ctx, wiseToJar(plainCzk.id, plainJar.id))
    written(plain.ctx, inputOf(plainJar.id, { file: 'jar.csv', bytes: bytesOf(jarText) }))
    expect(sumOn(plain.ledger, plainJar.id)).toBe('400.00')
  })

  test('a file of several currencies joins only its own transfer’s row', () => {
    const set = withBanks()
    const czk = addBank(set.ledger, 'assets:wise:czk', 'CZK')
    const answer = written(
      set.ctx,
      inputOf(set.chequing.id, {
        file: 'chequing.csv',
        bytes: bytesOf('Date,Amount,Description\n2026-07-03,-500.00,To my Wise'),
      }),
    )
    const row = all(set.ledger).find(
      (doc) =>
        doc.origin.source === 'import' &&
        doc.origin.importId === answer.id &&
        doc.origin.line === 2,
    )
    if (row === undefined) throw new Error('expected the row')
    const transfer = ok(
      editSpend(set.ctx, {
        id: row.id,
        amount: '500.00',
        description: row.description,
        to: { account: set.wise.id },
      }),
    )
    const wise = inputOf(czk.id, {
      file: 'wise.csv',
      bytes: bytesOf(
        [
          'Date,Amount,Currency,Description',
          '2026-07-06,500.00,CAD,From L. Example chequing',
          '2026-07-06,500.00,CZK,Gift',
        ].join('\n'),
      ),
      mapping: { ...M, currency: 'Currency' },
      byCurrency: [{ currency: 'CAD', accountId: set.wise.id }],
      joins: [{ line: 2, id: transfer.id }],
    })
    const writtenAnswer = written(set.ctx, wise)

    expect(writtenAnswer).toMatchObject({ written: 2 })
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
      inputOf(set.chequing.id, {
        file: 'chequing.csv',
        bytes: bytesOf(text),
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
    const sorted = wiseSorted(
      set,
      'Date,Amount,Description\n2026-07-03,-500.00,To L. Example chequing\n2026-07-07,-500.00,To L. Example chequing',
    )
    const [first, second] = sorted
    if (first === undefined || second === undefined) throw new Error('expected two transfers')
    const before = all(set.ledger)

    refused(
      set.ctx,
      inputOf(set.chequing.id, {
        file: 'chequing.csv',
        bytes: bytesOf(CHEQUING_TEXT),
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
      inputOf(set.chequing.id, {
        file: 'chequing-b.csv',
        bytes: bytesOf('Date,Amount,Description\n2026-07-06,500.00,Wise transfer in'),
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
    written(
      set.ctx,
      inputOf(set.chequing.id, { file: 'chequing.csv', bytes: bytesOf(CHEQUING_TEXT) }),
    )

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
      inputOf(set.chequing.id, {
        file: 'chequing.csv',
        bytes: bytesOf(CHEQUING_TEXT),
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

describe('undo, redo, removal and importing again of a joined row', () => {
  test('Ctrl+Z of an import that joined takes the join with it', () => {
    const set = withBanks()
    const W = wiseSorted(set)[0]
    if (W === undefined) throw new Error('expected W')
    const answer = written(set.ctx, yes(set, W))
    const importId = answer.id
    if (importId === null) throw new Error('expected the import')
    set.clock.at += 60_000
    ok(undoLast(set.ctx))

    const storedC = getDocument(set.ledger.db, 'transaction', C(set))?.doc
    expect(storedC).toMatchObject({ deletedAt: set.clock.at, postings: [] })
    expect(storedC).not.toHaveProperty('joinedInto')
    const storedW = getDocument(set.ledger.db, 'transaction', W.id)?.doc
    expect(
      storedW?.postings.find((posting) => posting.accountId === set.chequing.id),
    ).not.toHaveProperty('date')
    expect(getDocument(set.ledger.db, 'import', importId)?.doc.deletedAt).toBe(set.clock.at)
    expect(balanceOn(set, set.chequing.id, '2026-07-05')).toBe('500.00')
  })

  test('after Ctrl+Z the row lists its transfer again', () => {
    const set = withBanks()
    const W = wiseSorted(set)[0]
    if (W === undefined) throw new Error('expected W')
    written(set.ctx, yes(set, W))
    set.clock.at += 60_000
    ok(undoLast(set.ctx))

    const chequing = inputOf(set.chequing.id, {
      file: 'chequing.csv',
      bytes: bytesOf(CHEQUING_TEXT),
    })
    expect(transfersOf(set.ctx, chequing)).toEqual([
      {
        line: 2,
        candidates: [
          {
            id: W.id,
            accountId: set.wise.id,
            date: '2026-07-03',
            description: 'To L. Example chequing',
          },
        ],
      },
    ])
  })

  test('redo writes the join again', () => {
    const set = withBanks()
    const W = wiseSorted(set)[0]
    if (W === undefined) throw new Error('expected W')
    written(set.ctx, yes(set, W))
    const cWritten = getDocument(set.ledger.db, 'transaction', C(set))?.doc
    set.clock.at += 60_000
    ok(undoLast(set.ctx))
    set.clock.at += 60_000
    ok(redoLast(set.ctx))

    expect(getDocument(set.ledger.db, 'transaction', C(set))?.doc).toEqual(cWritten)
    const storedW = getDocument(set.ledger.db, 'transaction', W.id)?.doc
    expect(
      storedW?.postings.find((posting) => posting.accountId === set.chequing.id),
    ).toMatchObject({ date: '2026-07-06' })
    expect(balanceOn(set, set.chequing.id, '2026-07-05')).toBe('0.00')
  })

  test('Ctrl+Z of an import that joined is refused once its transfer was renamed', () => {
    const set = withBanks()
    const W = wiseSorted(set)[0]
    if (W === undefined) throw new Error('expected W')
    written(set.ctx, yes(set, W))
    ok(editSpend(set.ctx, { id: W.id, amount: '500.00', description: 'Rent move' }))
    const cBefore = getDocument(set.ledger.db, 'transaction', C(set))?.doc
    const wBefore = getDocument(set.ledger.db, 'transaction', W.id)?.doc
    set.ctx.history.dropUndo()

    expect(undoLast(set.ctx)).toMatchObject({
      ok: false,
      failure: { code: 'CHANGED_SINCE' },
    })
    expect(getDocument(set.ledger.db, 'transaction', C(set))?.doc).toEqual(cBefore)
    expect(getDocument(set.ledger.db, 'transaction', W.id)?.doc).toEqual(wBefore)
  })

  test('importing the joined file again adds nothing and lists nothing', () => {
    const set = withBanks()
    const W = wiseSorted(set)[0]
    if (W === undefined) throw new Error('expected W')
    written(set.ctx, yes(set, W))
    const chequing = inputOf(set.chequing.id, {
      file: 'chequing.csv',
      bytes: bytesOf(CHEQUING_TEXT),
    })
    const again = written(set.ctx, chequing)

    expect(again).toEqual({ id: null, written: 0, skipped: 1, other: 0, neither: 0 })
    expect(transfersOf(set.ctx, chequing)).toEqual([])
    expect(knownOf(set.ctx, chequing)).toEqual([2])
  })

  test('importing Wise’s file again after a join adds nothing', () => {
    const set = withBanks()
    const W = wiseSorted(set)[0]
    if (W === undefined) throw new Error('expected W')
    written(set.ctx, yes(set, W))

    expect(
      written(set.ctx, inputOf(set.wise.id, { file: 'wise.csv', bytes: bytesOf(WISE_TEXT) })),
    ).toEqual({ id: null, written: 0, skipped: 1, other: 0, neither: 0 })
  })

  test('removing chequing’s import, then importing it again, asks again and joins again', () => {
    const set = withBanks()
    const W = wiseSorted(set)[0]
    if (W === undefined) throw new Error('expected W')
    const answer = written(set.ctx, yes(set, W))
    const firstImport = answer.id
    if (firstImport === null) throw new Error('expected the import')
    removal(set.ctx, { id: firstImport, changed: 0 })
    const chequing = inputOf(set.chequing.id, {
      file: 'chequing.csv',
      bytes: bytesOf(CHEQUING_TEXT),
    })
    expect(transfersOf(set.ctx, chequing)).toEqual([
      {
        line: 2,
        candidates: [
          {
            id: W.id,
            accountId: set.wise.id,
            date: '2026-07-03',
            description: 'To L. Example chequing',
          },
        ],
      },
    ])
    const second = written(set.ctx, { ...chequing, joins: [{ line: 2, id: W.id }] })
    const secondImport = second.id
    if (secondImport === null) throw new Error('expected the new import')
    expect(getDocument(set.ledger.db, 'transaction', C(set))?.doc).toMatchObject({
      deletedAt: set.clock.at,
      joinedInto: W.id,
      origin: { source: 'import', importId: secondImport },
    })
    expect(balanceOn(set, set.chequing.id, '2026-07-05')).toBe('0.00')
    expect(balanceOn(set, set.chequing.id, '2026-07-06')).toBe('500.00')
  })

  test('removing Wise’s import, then importing it again, joins its row into the one brought back', () => {
    const set = withBanks()
    const W = wiseSorted(set)[0]
    if (W === undefined) throw new Error('expected W')
    written(set.ctx, yes(set, W))
    if (W.origin.source !== 'import') throw new Error('expected an import origin')
    removal(set.ctx, { id: W.origin.importId, changed: 0 })
    const wiseAgain = inputOf(set.wise.id, {
      file: 'wise.csv',
      bytes: bytesOf(WISE_TEXT),
    })
    expect(transfersOf(set.ctx, wiseAgain)).toEqual([
      {
        line: 2,
        candidates: [
          {
            id: C(set),
            accountId: set.chequing.id,
            date: '2026-07-06',
            description: 'Wise payments',
          },
        ],
      },
    ])
    const second = written(set.ctx, {
      ...wiseAgain,
      joins: [{ line: 2, id: C(set) }],
    })
    const secondImport = second.id
    if (secondImport === null) throw new Error('expected the new import')
    expect(getDocument(set.ledger.db, 'transaction', W.id)?.doc).toMatchObject({
      deletedAt: set.clock.at,
      joinedInto: C(set),
      origin: { source: 'import', importId: secondImport },
    })
    const storedC = getDocument(set.ledger.db, 'transaction', C(set))?.doc
    expect(storedC?.postings.find((posting) => posting.accountId === set.wise.id)).toMatchObject({
      date: '2026-07-03',
    })
    expect(balanceOn(set, set.wise.id, '2026-07-03')).toBe('-500.00')
    expect(balanceOn(set, set.chequing.id, '2026-07-05')).toBe('0.00')
  })

  test('removing Wise’s import after a jar’s row joined its move asks about the move again', () => {
    const { set, jar, wise, back } = movesBack(
      ['2026-07-14,200.00,CZK,To my jar,NEUTRAL,,,'],
      ['2026-07-15,200.00,From Wise'],
    )

    expect(transfersOf(set.ctx, wise)).toEqual([
      {
        line: 2,
        candidates: [
          {
            id: back[0]?.id,
            accountId: jar.id,
            date: '2026-07-15',
            description: 'From Wise',
          },
        ],
      },
    ])
  })

  test('a move with no account said yet lists nothing', () => {
    const { set, wise } = movesBack(
      ['2026-07-14,200.00,CZK,To my jar,NEUTRAL,,,'],
      ['2026-07-15,200.00,From Wise'],
    )

    expect(transfersOf(set.ctx, { ...wise, movedTo: [] })).toEqual([])
  })

  test('a move lists no transfer with an account it didn’t reach', () => {
    const { set, wise } = movesBack(
      ['2026-07-14,200.00,CZK,To my jar,NEUTRAL,,,'],
      ['2026-07-15,200.00,From Wise'],
    )
    const trip = addBank(set.ledger, 'assets:wise:trip', 'CZK')

    expect(transfersOf(set.ctx, { ...wise, movedTo: [{ line: 2, accountId: trip.id }] })).toEqual(
      [],
    )
  })

  test('a yes joins Wise’s move again, each account right on each day', () => {
    const { set, czk, jar, wise, back } = movesBack(
      ['2026-07-14,200.00,CZK,To my jar,NEUTRAL,,,'],
      ['2026-07-15,200.00,From Wise'],
    )
    const W = back[0]
    if (W === undefined) throw new Error('expected the brought-back row')
    const answer = written(set.ctx, { ...wise, joins: [{ line: 2, id: W.id }] })

    expect(answer).toEqual({
      id: expect.any(String),
      written: 1,
      skipped: 0,
      other: 0,
      neither: 0,
      moves: 1,
    })
    const newImport = answer.id
    if (newImport === null) throw new Error('expected the new import')
    const moveRow: StatementRow = {
      line: 2,
      date: '2026-07-14',
      amount: '-200.00',
      description: 'To my jar',
      currency: 'CZK',
      move: { amount: '200.00', currency: 'CZK' },
    }
    const moveId = rowIds(czk.id, [moveRow], jar.id)[0]
    if (moveId === undefined) throw new Error('expected the move row')
    expect(getDocument(set.ledger.db, 'transaction', moveId)?.doc).toMatchObject({
      deletedAt: set.clock.at,
      joinedInto: W.id,
      origin: { source: 'import', importId: newImport },
      postings: [],
    })
    const storedBack = getDocument(set.ledger.db, 'transaction', W.id)?.doc
    expect(storedBack?.postings.find((posting) => posting.accountId === czk.id)).toMatchObject({
      date: '2026-07-14',
    })
    expect(balanceOn(set, czk.id, '2026-07-13')).toBe('0.00')
    expect(balanceOn(set, czk.id, '2026-07-14')).toBe('-200.00')
    expect(balanceOn(set, jar.id, '2026-07-14')).toBe('0.00')
    expect(balanceOn(set, jar.id, '2026-07-15')).toBe('200.00')

    const plain = movesBack(
      ['2026-07-14,200.00,CZK,To my jar,NEUTRAL,,,'],
      ['2026-07-15,200.00,From Wise'],
    )
    written(plain.set.ctx, plain.wise)
    expect(sumOn(plain.set.ledger, plain.jar.id)).toBe('400.00')
  })

  test('two moves alike on one day each join one of the jar’s two rows', () => {
    const rows = [
      '2026-07-14,200.00,CZK,To my jar,NEUTRAL,,,',
      '2026-07-14,200.00,CZK,To my jar,NEUTRAL,,,',
    ]
    const jarRows = ['2026-07-15,200.00,From Wise', '2026-07-15,200.00,From Wise']
    const { set, czk, jar, wise, back } = movesBack(rows, jarRows)
    const found = transfersOf(set.ctx, wise)

    expect(found.map((entry) => entry.line)).toEqual([2, 3])
    const ids = back.map((doc) => doc.id).sort()
    for (const entry of found) {
      expect(entry.candidates.map((candidate) => candidate.id)).toEqual(ids)
    }
    const [first, second] = back
    if (first === undefined || second === undefined) throw new Error('expected two transfers')
    const answer = written(set.ctx, {
      ...wise,
      joins: [
        { line: 2, id: first.id },
        { line: 3, id: second.id },
      ],
    })
    const newImport = answer.id
    if (newImport === null) throw new Error('expected the new import')
    for (const [index, transfer] of [first, second].entries()) {
      const joined = joinedRowsOf(set.ledger.db, transfer.id)
      expect(joined).toHaveLength(1)
      expect(joined[0]?.origin).toMatchObject({
        source: 'import',
        importId: newImport,
        line: index + 2,
      })
    }
    expect(balanceOn(set, czk.id, '2026-07-14')).toBe('-400.00')
    expect(balanceOn(set, jar.id, '2026-07-14')).toBe('0.00')
    expect(balanceOn(set, jar.id, '2026-07-15')).toBe('400.00')
  })

  test('a move with a part-of fee joined again writes its fee once', () => {
    const rows = ['2026-07-14,200.00,CZK,To my jar,NEUTRAL,,,3.00']
    const { set, czk, jar, wise, back } = movesBack(rows, ['2026-07-15,197.00,From Wise'], 'part')
    expect(transfersOf(set.ctx, wiseToJar(czk.id, jar.id, rows, 'top'))).toEqual([])
    const W = back[0]
    if (W === undefined) throw new Error('expected the brought-back row')
    const answer = written(set.ctx, { ...wise, joins: [{ line: 2, id: W.id }] })

    expect(answer).toMatchObject({ written: 1, moves: 1 })
    const fee = only(set.ledger, 'Fee for To my jar')
    expect(fee.postings.find((posting) => posting.accountId === czk.id)).toMatchObject({
      amount: '-3.00',
    })
    expect(sumOn(set.ledger, czk.id)).toBe('-200.00')
    expect(sumOn(set.ledger, jar.id)).toBe('197.00')
  })
})

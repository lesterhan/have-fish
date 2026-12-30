// A joined row after its write: Ctrl+Z, redo, removal and importing either file again.

import type { StatementRow } from '@have-fish/core/statement'
import { describe, expect, test } from 'vitest'
import { ok } from '../../ledger/fixtures'
import { getDocument } from '../../ledger/store'
import { joinedRowsOf } from '../../ledger/transaction-rules'
import { redoLast, undoLast } from '../../undo/steps'
import { editSpend } from '../spends/spends'
import { rowIds } from './identified'
import {
  addBank,
  all,
  bytesOf,
  inputOf,
  knownOf,
  only,
  refused,
  removal,
  sumOn,
  transfersOf,
  written,
} from './statement.fixtures'
import {
  balanceOn,
  chequingFile,
  rowAt,
  rowC,
  wiseFile,
  wiseSorted,
  wiseToJar,
  withBanks,
  yes,
} from './transfers.fixtures'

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
    return { line, id: rowAt(set, wiseAnswer, line).id }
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

    const storedC = getDocument(set.ledger.db, 'transaction', rowC(set))?.doc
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

    const chequing = chequingFile(set)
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
    const cWritten = getDocument(set.ledger.db, 'transaction', rowC(set))?.doc
    set.clock.at += 60_000
    ok(undoLast(set.ctx))
    set.clock.at += 60_000
    ok(redoLast(set.ctx))

    expect(getDocument(set.ledger.db, 'transaction', rowC(set))?.doc).toEqual(cWritten)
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
    const cBefore = getDocument(set.ledger.db, 'transaction', rowC(set))?.doc
    const wBefore = getDocument(set.ledger.db, 'transaction', W.id)?.doc
    set.ctx.history.dropUndo()

    expect(undoLast(set.ctx)).toMatchObject({
      ok: false,
      failure: { code: 'CHANGED_SINCE' },
    })
    expect(getDocument(set.ledger.db, 'transaction', rowC(set))?.doc).toEqual(cBefore)
    expect(getDocument(set.ledger.db, 'transaction', W.id)?.doc).toEqual(wBefore)
  })

  test('importing the joined file again adds nothing and lists nothing', () => {
    const set = withBanks()
    const W = wiseSorted(set)[0]
    if (W === undefined) throw new Error('expected W')
    written(set.ctx, yes(set, W))
    const chequing = chequingFile(set)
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

    expect(written(set.ctx, wiseFile(set))).toEqual({
      id: null,
      written: 0,
      skipped: 1,
      other: 0,
      neither: 0,
    })
  })

  test('removing chequing’s import, then importing it again, asks again and joins again', () => {
    const set = withBanks()
    const W = wiseSorted(set)[0]
    if (W === undefined) throw new Error('expected W')
    const answer = written(set.ctx, yes(set, W))
    const firstImport = answer.id
    if (firstImport === null) throw new Error('expected the import')
    removal(set.ctx, { id: firstImport, changed: 0 })
    const chequing = chequingFile(set)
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
    expect(getDocument(set.ledger.db, 'transaction', rowC(set))?.doc).toMatchObject({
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
    const wiseAgain = wiseFile(set)
    expect(transfersOf(set.ctx, wiseAgain)).toEqual([
      {
        line: 2,
        candidates: [
          {
            id: rowC(set),
            accountId: set.chequing.id,
            date: '2026-07-06',
            description: 'Wise payments',
          },
        ],
      },
    ])
    const second = written(set.ctx, {
      ...wiseAgain,
      joins: [{ line: 2, id: rowC(set) }],
    })
    const secondImport = second.id
    if (secondImport === null) throw new Error('expected the new import')
    expect(getDocument(set.ledger.db, 'transaction', W.id)?.doc).toMatchObject({
      deletedAt: set.clock.at,
      joinedInto: rowC(set),
      origin: { source: 'import', importId: secondImport },
    })
    const storedC = getDocument(set.ledger.db, 'transaction', rowC(set))?.doc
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

  test('refuses a listed move left unanswered and writes nothing', () => {
    const { set, czk, jar, wise } = movesBack(
      ['2026-07-14,200.00,CZK,To my jar,NEUTRAL,,,'],
      ['2026-07-15,200.00,From Wise'],
    )

    const answer = refused(set.ctx, wise, 'INPUT_MALFORMED')

    expect(answer).toMatchObject({ detail: { path: 'joins', issue: '2' } })
    expect(sumOn(set.ledger, jar.id)).toBe('200.00')
    expect(sumOn(set.ledger, czk.id)).toBe('-200.00')
  })

  test('writes nothing for either file after a joined move', () => {
    const { set, jar, wise, back } = movesBack(
      ['2026-07-14,200.00,CZK,To my jar,NEUTRAL,,,'],
      ['2026-07-15,200.00,From Wise'],
    )
    const W = back[0]
    if (W === undefined) throw new Error('expected the brought-back row')
    written(set.ctx, { ...wise, joins: [{ line: 2, id: W.id }] })

    expect(written(set.ctx, wise)).toEqual({
      id: null,
      written: 0,
      skipped: 1,
      other: 0,
      neither: 0,
    })
    expect(
      written(
        set.ctx,
        inputOf(jar.id, {
          file: 'jar.csv',
          bytes: bytesOf('Date,Amount,Description\n2026-07-15,200.00,From Wise'),
        }),
      ),
    ).toMatchObject({ written: 0, skipped: 1 })
    expect(sumOn(set.ledger, jar.id)).toBe('200.00')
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
    written(plain.set.ctx, { ...plain.wise, joins: [{ line: 2, id: null }] })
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

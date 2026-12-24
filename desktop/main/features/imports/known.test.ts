// Which of a statement's rows the ledger holds already, as import.known answers it.

import { randomUUID } from 'node:crypto'
import { describe, expect, test } from 'vitest'
import { runCommand } from '../../commands/run'
import { applyLocal } from '../../ledger/apply'
import { anAccount, NOW, ok, recorded } from '../../ledger/fixtures'
import { queued } from '../../ledger/outbox'
import { undoLast } from '../../undo/steps'
import { removeSpend } from '../spends/spends'
import {
  bytesOf,
  inputOf,
  JULY_AND_RENT,
  knownOf,
  linesOf,
  log,
  M,
  NEUTRAL_TEXT,
  only,
  TYPED_M,
  withCzk,
  writeJuly,
  written,
} from './statement.fixtures'

describe('knownLines', () => {
  test('answers the lines already held and leaves the new row out', () => {
    const { ctx, czk } = withCzk()
    writeJuly(ctx, czk.id)

    expect(knownOf(ctx, inputOf(czk.id, { file: 'b.csv', bytes: JULY_AND_RENT }))).toEqual([2, 3])
  })

  test('answers no lines when no row is held', () => {
    const { ctx, czk } = withCzk()

    expect(knownOf(ctx, inputOf(czk.id))).toEqual([])
  })

  test('answers a row removed by hand as held', () => {
    const { ledger, ctx, czk } = withCzk()
    writeJuly(ctx, czk.id)
    const coffee = only(ledger, 'Coffee')
    ok(removeSpend(ctx, { id: coffee.id }))

    expect(knownOf(ctx, inputOf(czk.id))).toEqual([2, 3])
  })

  test('answers the rows of an undone import as new', () => {
    const { ctx, czk } = withCzk()
    writeJuly(ctx, czk.id)
    ok(undoLast(ctx))

    expect(knownOf(ctx, inputOf(czk.id))).toEqual([])
  })

  test('answers the same rows when the file is renamed', () => {
    const { ctx, czk } = withCzk()
    writeJuly(ctx, czk.id, { file: 'july.csv' })

    expect(knownOf(ctx, inputOf(czk.id, { file: 'statement.csv' }))).toEqual([2, 3])
  })

  test('answers no rows for another account', () => {
    const { ledger, ctx, czk } = withCzk()
    writeJuly(ctx, czk.id)
    const second = anAccount({ path: 'assets:wise:czk2', kind: 'bank', currency: 'CZK' })
    ok(applyLocal(ledger, [second], NOW))

    expect(knownOf(ctx, inputOf(second.id))).toEqual([])
  })

  test('answers a row whose spacing and case differ', () => {
    const { ctx, czk } = withCzk()
    const first = bytesOf('Date,Amount,Description\n2026-07-14,-12.50,Coffee shop')
    const spaced = bytesOf('Date,Amount,Description\n2026-07-14,-12.50,COFFEE   shop')
    written(ctx, inputOf(czk.id, { file: 'shop.csv', bytes: first }))

    expect(knownOf(ctx, inputOf(czk.id, { file: 'spaced.csv', bytes: spaced }))).toEqual([2])
  })

  test('answers both identical rows', () => {
    const { ctx, czk } = withCzk()
    const twins = bytesOf(
      'Date,Amount,Description\n2026-07-14,-4.50,Coffee\n2026-07-14,-4.50,Coffee',
    )
    written(ctx, inputOf(czk.id, { bytes: twins }))

    expect(knownOf(ctx, inputOf(czk.id, { bytes: twins }))).toEqual([2, 3])
  })

  test('answers a lone row of a second file on a cut day', () => {
    const { ctx, czk } = withCzk()
    const one = bytesOf('Date,Amount,Description\n2026-07-14,-4.50,Coffee')
    const two = bytesOf('Date,Amount,Description\n2026-07-14,-4.50,Coffee')
    written(ctx, inputOf(czk.id, { file: 'one.csv', bytes: one }))

    expect(knownOf(ctx, inputOf(czk.id, { file: 'two.csv', bytes: two }))).toEqual([2])
  })

  test('asks only about rows in the account currency', () => {
    const { ctx, czk } = withCzk()
    const text =
      'Date,Amount,Description,Currency\n2026-07-14,-10.00,Coffee,CZK\n2026-07-20,-20.00,Tea,EUR'
    const mapped = inputOf(czk.id, {
      file: 'other.csv',
      bytes: bytesOf(text),
      mapping: { ...M, currency: 'Currency' },
    })
    written(ctx, { ...mapped, bytes: linesOf(text, [2]) })

    const ran = recorded(() => {
      expect(knownOf(ctx, mapped)).toEqual([2])
    })
    const held = ran.filter(({ sql }) => sql.includes('json_each'))
    expect(held).toHaveLength(2)
    for (const { args } of held) expect(JSON.parse(args[0] as string)).toHaveLength(1)
  })

  test('reads no document of a held row that is live', () => {
    const { ctx, czk } = withCzk()
    writeJuly(ctx, czk.id)

    const ran = recorded(() => {
      expect(knownOf(ctx, inputOf(czk.id))).toEqual([2, 3])
    })
    expect(ran.filter(({ sql }) => /from "transactions" .*"id" = /s.test(sql))).toEqual([])
  })

  test('writes nothing and adds no step', () => {
    const { ctx, czk } = withCzk()
    writeJuly(ctx, czk.id)
    const outbox = queued(ctx.ledger.db, 10)
    const step = ctx.history.nextUndo()

    expect(knownOf(ctx, inputOf(czk.id, { file: 'b.csv', bytes: JULY_AND_RENT }))).toEqual([2, 3])
    expect(queued(ctx.ledger.db, 10)).toEqual(outbox)
    expect(ctx.history.nextUndo()).toBe(step)
  })

  test('refuses an account the ledger lacks', () => {
    const { ctx } = withCzk()
    const absent = randomUUID()
    expect(runCommand(ctx, 'import.known', inputOf(absent), log)).toEqual({
      ok: false,
      error: 'ACCOUNT_NOT_FOUND',
      detail: { accountId: absent },
    })
  })

  test('refuses bytes that are not UTF-8', () => {
    const { ctx, czk } = withCzk()
    const bad = new Uint8Array([...bytesOf('Date,Amount,Description\n2026-07-14,-1,Caf'), 0xe9])
    expect(
      runCommand(ctx, 'import.known', inputOf(czk.id, { file: 'july.csv', bytes: bad }), log),
    ).toEqual({
      ok: false,
      error: 'STATEMENT_UNREADABLE',
      detail: { file: 'july.csv' },
    })
  })

  test('never answers a left-out row as known', () => {
    const { ctx, czk } = withCzk()
    writeJuly(ctx, czk.id, { bytes: bytesOf(NEUTRAL_TEXT), mapping: TYPED_M })

    expect(
      knownOf(ctx, inputOf(czk.id, { bytes: bytesOf(NEUTRAL_TEXT), mapping: TYPED_M })),
    ).toEqual([2, 3])
  })
})

// A bank row an import brought in stays on the account its file was read into: an edit moving
// it elsewhere is refused, and nothing else an edit does to it is.

import { DOCUMENT_TYPES, type TransactionDoc } from '@have-fish/core/documents'
import { describe, expect, test } from 'vitest'
import { applyLocal } from '../../ledger/apply'
import { anAccount, aSpendIn, NOW, ok, recorded } from '../../ledger/fixtures'
import { anImport, importedFrom } from '../../ledger/imports.fixtures'
import { getDocument, liveAccountAt } from '../../ledger/store'
import { removeImport } from '../imports/removal'
import { fromSide, importedPair, moneyIn } from './joined.fixtures'
import { editSpend } from './spends'

const importsRead = (ran: readonly { sql: string }[]) =>
  ran.filter(({ sql }) => /\bimports\b/.test(sql))

function movedBefore() {
  const made = moneyIn()
  const moved: TransactionDoc = {
    ...made.row,
    postings: made.row.postings.map((posting) =>
      posting.accountId === made.chequing.id ? { ...posting, accountId: made.wise.id } : posting,
    ),
  }
  ok(applyLocal(made.ledger, [moved], NOW + 1_000))
  made.clock.at = NOW + 2_000
  ok(editSpend(made.ctx, { id: made.row.id, amount: '500.00', description: 'Top up' }))
  return made
}

describe('a bank row stays on the account its file was read into', () => {
  test('refuses moving a money-in bank row to another account', () => {
    const made = moneyIn()
    expect(
      editSpend(made.ctx, {
        id: made.row.id,
        amount: '500.00',
        description: 'GROCER',
        to: { account: made.wise.id },
      }),
    ).toEqual({
      ok: false,
      failure: { code: 'IMPORTED_ROW_MOVED', details: { id: made.row.id } },
    })
  })

  test('writes nothing and leaves no undo step when a bank row move is refused', () => {
    const made = moneyIn()
    const before = getDocument(made.ledger.db, 'transaction', made.row.id)
    const undo = made.ctx.history.nextUndo()
    const answer = editSpend(made.ctx, {
      id: made.row.id,
      amount: '500.00',
      description: 'GROCER',
      to: { account: made.wise.id },
    })
    expect(getDocument(made.ledger.db, 'transaction', made.row.id)).toEqual(before)
    expect(made.ctx.history.nextUndo()).toBe(undo)
    expect(answer).toEqual({
      ok: false,
      failure: { code: 'IMPORTED_ROW_MOVED', details: { id: made.row.id } },
    })
  })

  test('saves a source change on an imported row that keeps its account', () => {
    const made = moneyIn()
    ok(
      editSpend(made.ctx, {
        id: made.row.id,
        amount: '500.00',
        description: 'Pay',
        from: { income: 'salary' },
      }),
    )
    const stored = getDocument(made.ledger.db, 'transaction', made.row.id)?.doc
    const salary = liveAccountAt(made.ledger.db, 'income:salary')
    expect(stored?.description).toBe('Pay')
    expect(stored?.postings).toEqual([
      { accountId: made.chequing.id, amount: '500.00', currency: 'CAD' },
      { accountId: salary, amount: '-500.00', currency: 'CAD' },
    ])
  })

  test('refuses moving the row removal brought back off its file account', () => {
    const made = importedPair()
    const before = getDocument(made.ledger.db, 'transaction', made.C.id)?.doc
    ok(removeImport(made.ctx, { id: made.impW.id, changed: 0 }))
    const back = getDocument(made.ledger.db, 'transaction', made.C.id)?.doc
    expect(back?.deletedAt).toBeNull()
    expect(back?.origin).toEqual(before?.origin)
    expect(
      back?.postings.map(({ accountId, amount, currency }) => ({ accountId, amount, currency })),
    ).toEqual([
      { accountId: made.wise.id, amount: '-500.00', currency: 'CAD' },
      { accountId: made.chequing.id, amount: '500.00', currency: 'CAD' },
    ])
    expect(
      editSpend(made.ctx, {
        id: made.C.id,
        amount: '500.00',
        description: 'GROCER',
        to: { account: made.visa.id },
      }),
    ).toEqual({
      ok: false,
      failure: { code: 'IMPORTED_ROW_MOVED', details: { id: made.C.id } },
    })
  })

  test('refuses moving a transfer its file wrote off that file account', () => {
    const made = fromSide()
    const beforeW = getDocument(made.ledger.db, 'transaction', made.W.id)
    const beforeC = getDocument(made.ledger.db, 'transaction', made.C.id)
    expect(
      editSpend(made.ctx, {
        id: made.W.id,
        amount: '500.00',
        description: 'GROCER',
        to: { account: made.visa.id },
      }),
    ).toEqual({
      ok: false,
      failure: { code: 'IMPORTED_ROW_MOVED', details: { id: made.W.id } },
    })
    expect(getDocument(made.ledger.db, 'transaction', made.W.id)).toEqual(beforeW)
    expect(getDocument(made.ledger.db, 'transaction', made.C.id)).toEqual(beforeC)
  })

  test('lets a bank row move once its import is removed', () => {
    const made = moneyIn()
    const at = NOW + 30_000
    ok(applyLocal(made.ledger, [DOCUMENT_TYPES.import.tombstone(made.imp, at)], at))
    ok(
      editSpend(made.ctx, {
        id: made.row.id,
        amount: '500.00',
        description: 'GROCER',
        to: { account: made.wise.id },
      }),
    )
    const income = liveAccountAt(made.ledger.db, 'income:unsorted')
    const stored = getDocument(made.ledger.db, 'transaction', made.row.id)?.doc
    expect(stored?.postings).toEqual([
      { accountId: made.wise.id, amount: '500.00', currency: 'CAD' },
      { accountId: income, amount: '-500.00', currency: 'CAD' },
    ])
  })

  test('lets a bank row move when its import was never applied', () => {
    const made = moneyIn()
    const gift = anAccount({ path: 'income:gift', kind: 'income' })
    const row = aSpendIn('CAD', gift.id, made.chequing.id, '500.00', {
      origin: importedFrom(anImport({ accountId: made.chequing.id }), 2),
    })
    ok(applyLocal(made.ledger, [gift, row], NOW))
    ok(
      editSpend(made.ctx, {
        id: row.id,
        amount: '500.00',
        description: 'GROCER',
        to: { account: made.wise.id },
      }),
    )
    const stored = getDocument(made.ledger.db, 'transaction', row.id)?.doc
    expect(stored?.postings).toEqual([
      { accountId: gift.id, amount: '-500.00', currency: 'CAD' },
      { accountId: made.wise.id, amount: '500.00', currency: 'CAD' },
    ])
  })

  test('renames a bank row already moved before this change', () => {
    const made = movedBefore()
    const stored = getDocument(made.ledger.db, 'transaction', made.row.id)?.doc
    expect(stored?.description).toBe('Top up')
    expect(stored?.postings.find((p) => p.accountId === made.wise.id)).toMatchObject({
      amount: '500.00',
      currency: 'CAD',
    })
  })

  test('moves a bank row already moved before back onto its file account', () => {
    const made = movedBefore()
    made.clock.at = NOW + 3_000
    ok(
      editSpend(made.ctx, {
        id: made.row.id,
        amount: '500.00',
        description: 'Top up',
        to: { account: made.chequing.id },
      }),
    )
    const stored = getDocument(made.ledger.db, 'transaction', made.row.id)?.doc
    expect(stored?.postings.find((p) => p.accountId === made.chequing.id)).toMatchObject({
      amount: '500.00',
      currency: 'CAD',
    })
  })

  test('reads the import only when a To leaves its account', () => {
    const made = moneyIn()
    const rename = recorded(() => {
      ok(editSpend(made.ctx, { id: made.row.id, amount: '500.00', description: 'Pay' }))
    })
    expect(importsRead(rename)).toEqual([])
    made.clock.at = NOW + 1_000
    const source = recorded(() => {
      ok(
        editSpend(made.ctx, {
          id: made.row.id,
          amount: '500.00',
          description: 'Pay',
          from: { income: 'salary' },
        }),
      )
    })
    expect(importsRead(source)).toEqual([])
    const move = recorded(() => {
      expect(
        editSpend(made.ctx, {
          id: made.row.id,
          amount: '500.00',
          description: 'GROCER',
          to: { account: made.wise.id },
        }),
      ).toEqual({
        ok: false,
        failure: { code: 'IMPORTED_ROW_MOVED', details: { id: made.row.id } },
      })
    })
    expect(importsRead(move)).toHaveLength(1)
  })
})

// Test-only: the joined transfer tests' worlds, beside the tests that use them.

import { DOCUMENT_TYPES, type ImportDoc, type TransactionDoc } from '@have-fish/core/documents'
import { applyLocal } from '../../ledger/apply'
import { anAccount, MANUAL, NOW, ok } from '../../ledger/fixtures'
import { aJoinedPair } from '../../ledger/imports.fixtures'
import { getDocument } from '../../ledger/store'
import { all, bytesOf, inputOf, written } from '../imports/statement.fixtures'
import { checkOn, setup } from './checks.fixtures'
import { editSpend } from './spends'

export const WISE_CSV = bytesOf('Date,Amount,Description\n2026-10-16,-500.00,GROCER')
export const CHEQUING_CSV = bytesOf('Date,Amount,Description\n2026-10-19,500.00,GROCER')

export function inBankWords(doc: TransactionDoc): TransactionDoc {
  return doc.origin.source === 'import' ? { ...doc, description: doc.origin.text } : doc
}

export function addWisePair(
  made: ReturnType<typeof setup>,
  fields: Parameters<typeof aJoinedPair>[2],
  typed = false,
) {
  const wise = anAccount({ path: 'assets:wise', kind: 'bank' })
  ok(applyLocal(made.ledger, [wise], NOW))
  const pair = aJoinedPair(wise.id, made.chequing.id, fields)
  const W = typed ? { ...pair.W, origin: MANUAL } : inBankWords(pair.W)
  const impC = { ...pair.impC, hash: 'a'.repeat(64) }
  ok(applyLocal(made.ledger, [pair.impW, W, impC, pair.C], NOW))
  const storedW = getDocument(made.ledger.db, 'transaction', W.id)?.doc
  const storedC = getDocument(made.ledger.db, 'transaction', pair.C.id)?.doc
  if (storedW === undefined || storedC === undefined) throw new Error('missing joined pair')
  return { wise, impW: pair.impW, W: storedW, impC, C: storedC }
}

export function lateWhole() {
  const made = setup()
  const pair = addWisePair(made, { toDay: '2026-10-19' })
  return { ...made, ...pair }
}

export function sameDay() {
  const made = setup()
  const pair = addWisePair(made, { toDay: '2026-10-16' })
  return { ...made, ...pair }
}

export function fromSide(options: { typed?: boolean } = {}) {
  const made = setup()
  const pair = addWisePair(made, { date: '2026-10-19', fromDay: '2026-10-16' }, options.typed)
  return { ...made, ...pair }
}

export function movedToVisa(made: ReturnType<typeof setup> & { W: TransactionDoc }) {
  made.clock.at = NOW + 60_000
  ok(
    editSpend(made.ctx, {
      id: made.W.id,
      amount: '500.00',
      description: 'GROCER',
      to: { account: made.visa.id },
    }),
  )
}

export function chequingOut(made: ReturnType<typeof setup> & { impC: ImportDoc }) {
  const at = NOW + 30_000
  ok(applyLocal(made.ledger, [DOCUMENT_TYPES.import.tombstone(made.impC, at)], at))
}

export function importedRow(
  made: ReturnType<typeof setup>,
  accountId: string,
  file: string,
  bytes: Uint8Array,
): { imp: ImportDoc; row: TransactionDoc } {
  const answer = written(made.ctx, inputOf(accountId, { file, bytes }))
  if (answer.id === null) throw new Error('expected an import id')
  const imp = getDocument(made.ledger.db, 'import', answer.id)?.doc
  const row = all(made.ledger).find(
    (doc) => doc.origin.source === 'import' && doc.origin.importId === answer.id,
  )
  if (imp === undefined || row === undefined) throw new Error('expected an imported row')
  return { imp, row }
}

export function importedPair() {
  const made = setup()
  const wise = anAccount({ path: 'assets:wise', kind: 'bank', currency: 'CAD' })
  ok(applyLocal(made.ledger, [wise, { ...made.chequing, currency: 'CAD' }], NOW))
  const { imp: impW, row: W } = importedRow(made, wise.id, 'wise.csv', WISE_CSV)
  made.clock.at = NOW + 1_000
  const { imp: impC, row: C } = importedRow(made, made.chequing.id, 'chequing.csv', CHEQUING_CSV)
  const joinAt = NOW + 2_000
  const joinedW: TransactionDoc = {
    ...W,
    postings: [
      { accountId: wise.id, amount: '-500.00', currency: 'CAD' },
      {
        accountId: made.chequing.id,
        amount: '500.00',
        currency: 'CAD',
        date: '2026-10-19',
      },
    ],
  }
  const joinedC: TransactionDoc = {
    ...C,
    postings: [],
    deletedAt: joinAt,
    joinedInto: W.id,
  }
  ok(applyLocal(made.ledger, [joinedW, joinedC], joinAt))
  const storedW = getDocument(made.ledger.db, 'transaction', W.id)?.doc
  const storedC = getDocument(made.ledger.db, 'transaction', C.id)?.doc
  if (storedW === undefined || storedC === undefined) throw new Error('missing joined pair')
  return { ...made, wise, W: storedW, C: storedC, impW, impC }
}

export function moneyIn() {
  const made = setup()
  const wise = anAccount({ path: 'assets:wise', kind: 'bank', currency: 'CAD' })
  ok(applyLocal(made.ledger, [wise, { ...made.chequing, currency: 'CAD' }], NOW))
  const { imp, row } = importedRow(made, made.chequing.id, 'chequing.csv', CHEQUING_CSV)
  return { ...made, wise, imp, row }
}

export function held(made: ReturnType<typeof setup>, accountId: string, date: string): string {
  return checkOn(made.ctx, accountId, '0', date).held
}

// Test-only: the banks, files and sorted transfers the transfer tests share.

import type { TransactionDoc } from '@have-fish/core/documents'
import { cents, format } from '@have-fish/core/money'
import type { Mapping } from '@have-fish/core/statement'
import type { ImportWritten } from '../../../shared/commands'
import { applyLocal } from '../../ledger/apply'
import { anAccount, aSpendIn, NOW, ok, tempLedger, withHome } from '../../ledger/fixtures'
import { anImport, importedFrom } from '../../ledger/imports.fixtures'
import { getDocument } from '../../ledger/store'
import { checkOn } from '../spends/checks.fixtures'
import { editSpend } from '../spends/spends'
import { setup, spendOf } from '../spends/spends.fixtures'
import { rowIds } from './identified'
import {
  addBank,
  all,
  bytesOf,
  type FileInput,
  inputOf,
  M,
  WHOLE_M,
  WHOLE_TEXT,
  written,
} from './statement.fixtures'

export const WISE_TEXT = 'Date,Amount,Description\n2026-07-03,-500.00,To L. Example chequing'
export const CHEQUING_TEXT = 'Date,Amount,Description\n2026-07-06,500.00,Wise payments'
export const TWINS_TEXT =
  'Date,Amount,Description\n2026-07-03,-500.00,To L. Example chequing\n2026-07-07,-500.00,To L. Example chequing'

export function chequingFile(
  set: ReturnType<typeof withBanks>,
  text = CHEQUING_TEXT,
  fields: Partial<FileInput> = {},
): FileInput {
  return inputOf(set.chequing.id, { file: 'chequing.csv', bytes: bytesOf(text), ...fields })
}

export function wiseFile(
  set: ReturnType<typeof withBanks>,
  text = WISE_TEXT,
  fields: Partial<FileInput> = {},
): FileInput {
  return inputOf(set.wise.id, { file: 'wise.csv', bytes: bytesOf(text), ...fields })
}

/** The row `answer`'s import wrote at `line`, as stored, its fee row passed by. */
export function rowAt(
  set: ReturnType<typeof withBanks>,
  answer: ImportWritten,
  line: number,
): TransactionDoc {
  const row = all(set.ledger).find(
    (doc) =>
      doc.origin.source === 'import' &&
      doc.origin.importId === answer.id &&
      doc.origin.line === line &&
      doc.description !== `Fee for ${doc.origin.text}`,
  )
  if (row === undefined) throw new Error('expected a row')
  return row
}

export function yes(set: ReturnType<typeof withBanks>, W: { id: string }): FileInput {
  return chequingFile(set, CHEQUING_TEXT, { joins: [{ line: 2, id: W.id }] })
}

export function rowC(set: ReturnType<typeof withBanks>): string {
  const id = rowIds(set.chequing.id, [
    {
      line: 2,
      date: '2026-07-06',
      amount: '500.00',
      description: 'Wise payments',
      currency: 'CAD',
    },
  ])[0]
  if (id === undefined) throw new Error('expected C')
  return id
}

export function withBanks() {
  const set = setup(withHome(tempLedger(), 'CAD'))
  const wise = addBank(set.ledger, 'assets:wise:cad', 'CAD')
  const chequing = addBank(set.ledger, 'assets:chequing', 'CAD')
  const visa = anAccount({ path: 'liabilities:visa', kind: 'card', currency: 'CAD' })
  ok(applyLocal(set.ledger, [visa], NOW))
  return { ...set, wise, chequing, visa }
}

export function sortedTo(
  set: ReturnType<typeof withBanks>,
  doc: TransactionDoc,
  to: { id: string },
): TransactionDoc {
  if (doc.origin.source !== 'import') throw new Error('a sorted row came from an import')
  const imp = getDocument(set.ledger.db, 'import', doc.origin.importId)?.doc
  const posting = doc.postings.find((one) => one.accountId === imp?.accountId)
  if (posting === undefined) throw new Error('a posting on its import account')
  ok(
    editSpend(set.ctx, {
      id: doc.id,
      amount: format(Math.abs(cents(posting.amount))),
      description: doc.description,
      to: { account: to.id },
    }),
  )
  return spendOf(set.ledger, doc.id)
}

export function wiseSorted(set: ReturnType<typeof withBanks>, text = WISE_TEXT): TransactionDoc[] {
  const answer = written(set.ctx, wiseFile(set, text))
  const rows = all(set.ledger)
    .filter(
      (doc) =>
        doc.origin.source === 'import' &&
        doc.origin.importId === answer.id &&
        doc.description !== `Fee for ${doc.origin.text}` &&
        doc.postings.some((posting) => posting.accountId === set.wise.id),
    )
    .sort((a, b) =>
      a.origin.source === 'import' && b.origin.source === 'import'
        ? a.origin.line - b.origin.line
        : 0,
    )
  return rows.map((doc) => sortedTo(set, doc, set.chequing))
}

export function chequingHeld(
  set: ReturnType<typeof withBanks>,
  fields: Partial<TransactionDoc> = {},
): TransactionDoc {
  const imp = anImport({ accountId: set.chequing.id })
  const doc = aSpendIn('CAD', set.wise.id, set.chequing.id, '500.00', {
    date: '2026-07-06',
    description: 'Wise payments',
    origin: importedFrom(imp, 2),
    ...fields,
  })
  ok(applyLocal(set.ledger, [imp, doc], NOW))
  return spendOf(set.ledger, doc.id)
}

export function wiseToJar(
  czkId: string,
  jarId: string,
  rows: readonly string[] = ['2026-07-14,200.00,CZK,To my jar,NEUTRAL,,,'],
  on: 'top' | 'part' = 'top',
): FileInput {
  const header = WHOLE_TEXT.split('\n')[0] ?? ''
  return inputOf(czkId, {
    file: 'wise-czk.csv',
    bytes: bytesOf([header, ...rows].join('\n')),
    mapping: { ...WHOLE_M, fee: { amount: 'Charge', currency: null, on } },
    movedTo: rows.map((_, index) => ({ line: index + 2, accountId: jarId })),
  })
}

/** Chequing's 300.00 payment sorted to the card, and the card's own file, which has it a day on. */
export function cardPaid(set: ReturnType<typeof withBanks>) {
  const answer = written(
    set.ctx,
    chequingFile(set, 'Date,Amount,Description\n2026-07-15,-300.00,Visa payment'),
  )
  const payment = sortedTo(set, rowAt(set, answer, 2), set.visa)
  const mapping: Mapping = { ...M, amount: { kind: 'liability', column: 'Amount' } }
  const visaFile = inputOf(set.visa.id, {
    file: 'visa.csv',
    bytes: bytesOf('Date,Amount,Description\n2026-07-16,-300.00,Card paid'),
    mapping,
  })
  return { payment, visaFile }
}

/** Wise's 200.00 CZK move into a jar, imported, and the jar's own file, which has it too. */
export function jarMoved(set: ReturnType<typeof withBanks>) {
  const czk = addBank(set.ledger, 'assets:wise:czk', 'CZK')
  const jar = addBank(set.ledger, 'assets:wise:jar', 'CZK')
  const move = rowAt(set, written(set.ctx, wiseToJar(czk.id, jar.id)), 2)
  const jarFile = inputOf(jar.id, {
    file: 'jar.csv',
    bytes: bytesOf('Date,Amount,Description\n2026-07-14,200.00,From Wise'),
  })
  return { czk, jar, move, jarFile }
}

/** Chequing's 500.00 sorted to Wise, and Wise's file of two currencies, which has it at line 2. */
export function twoCurrencies(set: ReturnType<typeof withBanks>) {
  const czk = addBank(set.ledger, 'assets:wise:czk', 'CZK')
  const answer = written(
    set.ctx,
    chequingFile(set, 'Date,Amount,Description\n2026-07-03,-500.00,To my Wise'),
  )
  const transfer = sortedTo(set, rowAt(set, answer, 2), set.wise)
  const bothFile = inputOf(czk.id, {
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
  })
  return { czk, transfer, bothFile }
}

export function balanceOn(
  set: ReturnType<typeof withBanks>,
  accountId: string,
  day: string,
): string {
  return checkOn(set.ctx, accountId, '0', day).held
}

// Test-only: the statement builders the import tests share, and the readers of what they wrote.

import type { ImportDoc, TransactionDoc } from '@have-fish/core/documents'
import { cents, format } from '@have-fish/core/money'
import type { Mapping } from '@have-fish/core/statement'
import { expect } from 'vitest'
import type { ImportKnown, ImportRemoved, ImportWritten, Wire } from '../../../shared/commands'
import { type Log, runCommand } from '../../commands/run'
import type { Context } from '../../context'
import type { Ledger } from '../../db/ledger'
import { applyLocal } from '../../ledger/apply'
import {
  aLedgerOf,
  anAccount,
  aSpendIn,
  NOW,
  ok,
  tempLedger,
  withHome,
} from '../../ledger/fixtures'
import { anImport, importedFrom } from '../../ledger/imports.fixtures'
import { queued } from '../../ledger/outbox'
import { getDocument } from '../../ledger/store'
import { checkOn } from '../spends/checks.fixtures'
import { editSpend } from '../spends/spends'
import { setup, spendOf } from '../spends/spends.fixtures'
import { listTransactions } from '../spends/transactions'

export const bytesOf = (text: string): Uint8Array => new TextEncoder().encode(text)
export function linesOf(text: string, lines: readonly number[]): Uint8Array {
  const all = text.split('\n')
  return bytesOf([all[0] ?? '', ...lines.map((line) => all[line - 1] ?? '')].join('\n'))
}
export const JULY_TEXT = 'Date,Amount,Description\n2026-07-14,-12.50,Coffee\n2026-07-15,1500,Salary'
export const JULY = bytesOf(JULY_TEXT)
export const JULY_AND_RENT = bytesOf(`${JULY_TEXT}\n2026-07-16,-8000,Rent`)
export const TYPED_TEXT =
  'Date,Amount,Description,Type\n2026-07-14,12.50,Coffee,OUT\n2026-07-15,40.00,Gift,IN'
export const NEUTRAL_TEXT = `${TYPED_TEXT}\n2026-07-16,5.00,Swap,NEUTRAL`
export const M: Mapping = {
  date: 'Date',
  amount: { kind: 'signed', column: 'Amount' },
  description: 'Description',
  currency: null,
}
export const TYPED_M: Mapping = {
  ...M,
  amount: {
    kind: 'direction',
    column: 'Amount',
    direction: 'Type',
    outWord: 'OUT',
    inWord: 'IN',
  },
}
export const log: Log = { info: () => {}, error: () => {} }

export type FileInput = {
  file: string
  bytes: Uint8Array
  accountId: string
  mapping: Mapping
  byCurrency?: { currency: string; accountId: string }[]
  movedTo?: { line: number; accountId: string }[]
  joins?: { line: number; id: string }[]
}

export const inputOf = (accountId: string, fields: Partial<FileInput> = {}): FileInput => ({
  file: 'july.csv',
  bytes: JULY,
  accountId,
  mapping: M,
  ...fields,
})

export function withCzk(home = 'CAD') {
  const set = setup(withHome(tempLedger(), home))
  const czk = anAccount({ path: 'assets:wise:czk', kind: 'bank', currency: 'CZK' })
  ok(applyLocal(set.ledger, [czk], NOW))
  return { ...set, czk }
}

function atOnce<T>(answer: Wire<T> | Promise<Wire<T>>, name: string): Wire<T> {
  if (answer instanceof Promise) throw new Error(`${name} answers at once`)
  return answer
}

export function call(ctx: Context, input: unknown): Wire<ImportWritten> {
  return atOnce(runCommand(ctx, 'import.write', input, log), 'import.write')
}

export function refused(ctx: Context, input: unknown, code: string): Wire<ImportWritten> {
  const before = queued(ctx.ledger.db, 10)
  const answer = call(ctx, input)
  expect(answer).toMatchObject({ ok: false, error: code })
  expect(queued(ctx.ledger.db, 10)).toEqual(before)
  return answer
}

export function removal(ctx: Context, input: unknown): Wire<ImportRemoved> {
  return atOnce(runCommand(ctx, 'import.remove', input, log), 'import.remove')
}

export function importDoc(ledger: Ledger, id: string | null): ImportDoc {
  if (id === null) throw new Error('expected an import id')
  const stored = getDocument(ledger.db, 'import', id)
  if (stored === null) throw new Error('expected an import document')
  return stored.doc
}

export function askKnown(ctx: Context, input: unknown): ImportKnown {
  const answer = atOnce(runCommand(ctx, 'import.known', input, log), 'import.known')
  if (!answer.ok) throw new Error(`import.known refused: ${JSON.stringify(answer)}`)
  return answer.value
}

export function knownOf(ctx: Context, input: unknown): number[] {
  return askKnown(ctx, input).lines
}

export function transfersOf(ctx: Context, input: unknown): ImportKnown['transfers'] {
  return askKnown(ctx, input).transfers
}

export function written(ctx: Context, input: unknown): ImportWritten {
  const answer = call(ctx, input)
  if (!answer.ok) throw new Error(`import.write refused: ${JSON.stringify(answer)}`)
  return answer.value
}

export function writeJuly(ctx: Context, accountId: string, fields: Partial<FileInput> = {}) {
  return written(ctx, inputOf(accountId, fields))
}

export function all(ledger: Ledger): TransactionDoc[] {
  return listTransactions(ledger.db).map((row) => spendOf(ledger, row.id))
}

export function only(ledger: Ledger, description: string): TransactionDoc {
  const found = all(ledger).filter((doc) => doc.description === description)
  expect(found).toHaveLength(1)
  const doc = found[0]
  if (doc === undefined) throw new Error('expected one transaction')
  return doc
}

export function sumOn(ledger: Ledger, accountId: string): string {
  const sum = all(ledger)
    .flatMap((doc) => doc.postings)
    .filter((posting) => posting.accountId === accountId)
    .reduce((total, posting) => total + cents(posting.amount), 0)
  return format(sum)
}

export function addBank(ledger: Ledger, path: string, currency: string) {
  const account = anAccount({ path, kind: 'bank', currency })
  ok(applyLocal(ledger, [account], NOW))
  return account
}

export const EACH_TEXT = [
  'Date,Amount,Currency,Description,Charge,Charge in',
  '2026-07-13,100.00,CAD,Gift,,',
  '2026-07-14,-250.00,CZK,Bakery,,',
  '2026-07-15,-20.00,CAD,Museum,0.50,',
  '2026-07-15,-20.00,CAD,Museum,0.50,',
  '2026-07-17,-12.00,EUR,Tram,,',
].join('\n')

export const EACH_M: Mapping = {
  ...M,
  currency: 'Currency',
  fee: { amount: 'Charge', currency: 'Charge in', on: 'top' },
}

export function withThree() {
  const set = withCzk()
  return {
    ...set,
    cad: addBank(set.ledger, 'assets:wise:cad', 'CAD'),
    eur: addBank(set.ledger, 'assets:wise:eur', 'EUR'),
  }
}

export function eachInput(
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

export const WHOLE_TEXT = [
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
  '2026-07-11,50.00,CZK,To my savings,HELD,,,',
].join('\n')

export const WHOLE_M: Mapping = {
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

export function expectWholeBalances(set: ReturnType<typeof withThree>): void {
  expect(sumOn(set.ledger, set.czk.id)).toBe('394.00')
  expect(sumOn(set.ledger, set.cad.id)).toBe('18.10')
  expect(sumOn(set.ledger, set.eur.id)).toBe('12.80')
}

export function whole(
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

export const yearOf = (rows: number): Uint8Array => {
  const lines = ['Date,Amount,Description']
  for (let n = 1; n <= rows; n++) lines.push(`2026-07-14,-${n}.00,Row ${n}`)
  return bytesOf(lines.join('\n'))
}

export const WARM = bytesOf('Date,Amount,Description\n2026-06-30,-1.00,Warm')

/** The import's id, which a file that wrote rows always has. */
export function idOf(answer: ReturnType<typeof writeJuly>): string {
  if (answer.id === null) throw new Error('expected an import id')
  return answer.id
}

export const THREE = bytesOf(
  'Date,Amount,Description\n2026-07-14,-1.00,One\n2026-07-15,-2.00,Two\n2026-07-16,-3.00,Three',
)

export const YEAR = bytesOf(
  [
    'Date,Amount,Description',
    ...Array.from({ length: 3000 }, (_, i) => `2026-07-14,-${(i % 900) + 1}.00,Row ${i + 1}`),
  ].join('\n'),
)

export const WISE_TEXT = 'Date,Amount,Description\n2026-07-03,-500.00,To L. Example chequing'
export const CHEQUING_TEXT = 'Date,Amount,Description\n2026-07-06,500.00,Wise payments'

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
  const answer = written(set.ctx, inputOf(set.wise.id, { file: 'wise.csv', bytes: bytesOf(text) }))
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

export function balanceOn(
  set: ReturnType<typeof withBanks>,
  accountId: string,
  day: string,
): string {
  return checkOn(set.ctx, accountId, '0', day).held
}

export function ledgerWith(file: string, bytes: Uint8Array) {
  const set = setup(aLedgerOf(50_000))
  const czk = anAccount({ path: 'assets:wise:czk', kind: 'bank', currency: 'CZK' })
  ok(applyLocal(set.ledger, [czk], NOW))
  const imported = writeJuly(set.ctx, czk.id, { file, bytes })
  return { ...set, importId: idOf(imported) }
}

export function ledgerWithThree() {
  return ledgerWith('three.csv', THREE)
}

export function ledgerWithYear() {
  return ledgerWith('year.csv', YEAR)
}

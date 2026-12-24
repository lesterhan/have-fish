// The release book's made-up Wise statement, imported by the app's own import.write.

import type { Mapping } from '@have-fish/core/statement'
import { type Log, runCommand } from '../../main/commands/run'
import { contextFor } from '../../main/context'
import type { Ledger } from '../../main/db/ledger'
import type { InputOf } from '../../shared/commands'
import type { Book } from './book'

export type StatementSetup = Omit<InputOf<'import.write'>, 'bytes'>
export type KeptStatement = { text: string; setup: StatementSetup }

const HEADER = 'Day,Sum,Way,Details,Currency,State,Paid sum,Paid currency,Fee,Fee currency'
const ROWS = [
  '2026-12-19,4.50,Sent,COFFEE CART,CAD,Done,,,,',
  '2026-12-19,4.50,Sent,COFFEE CART,CAD,Done,,,,',
  '2026-12-19,1200,Sent,RAMEN STAND,JPY,Done,,,,',
  '2026-12-19,20.00,Sent,BOOK SHOP,CAD,Done,,,0.40,CAD',
  '2026-12-19,100.00,Moved,TO YEN BALANCE,CAD,Done,15000,JPY,,',
  '2026-12-19,-13.80,Sent,Galerie  He\u0301risson,CAD,Done,9.00,EUR,,',
  '2026-12-19,250.00,Received,FROM A FRIEND,CAD,Done,,,,',
]
const TEXT = [HEADER, ...ROWS].join('\n')
const MAPPING: Mapping = {
  date: 'Day',
  amount: {
    kind: 'direction',
    column: 'Sum',
    direction: 'Way',
    outWord: 'Sent',
    inWord: 'Received',
    move: { word: 'Moved' },
  },
  description: 'Details',
  currency: 'Currency',
  status: { column: 'State', through: ['Done'] },
  paid: { amount: 'Paid sum', currency: 'Paid currency' },
  fee: { amount: 'Fee', currency: 'Fee currency', on: 'part' },
}

const quiet: Log = { info: () => {}, error: () => {} }

/** The release book's statement, its setup ready for import.write. */
export function releaseStatement(book: Book): KeptStatement {
  const wise = book.accounts.get('assets:wise')
  const jpy = book.accounts.get('assets:wise:jpy')
  if (wise === undefined || jpy === undefined) {
    throw new Error('the release book needs assets:wise and assets:wise:jpy')
  }
  return {
    text: TEXT,
    setup: {
      file: 'wise-statement.csv',
      accountId: wise.id,
      mapping: MAPPING,
      byCurrency: [{ currency: 'JPY', accountId: jpy.id }],
    },
  }
}

/** Writes the statement through the app's import.write, throwing on a refusal or short write. */
export function importStatement(ledger: Ledger, kept: KeptStatement, nowMs: number): void {
  const ctx = contextFor({
    ledger,
    announce: () => {},
    time: { now: () => nowMs, timeZone: () => 'UTC' },
  })
  const bytes = new TextEncoder().encode(kept.text)
  const answer = runCommand(ctx, 'import.write', { ...kept.setup, bytes }, quiet)
  if (answer instanceof Promise) throw new Error('import.write waits')
  if (!answer.ok) throw new Error(`the statement was refused: ${answer.error}`)
  const rows = kept.text.trimEnd().split('\n').length - 1
  const { written, other, neither } = answer.value
  if (written !== rows || other !== 0 || neither !== 0) {
    throw new Error(
      `the statement wrote ${written} of ${rows} rows, ${other} other and ${neither} neither`,
    )
  }
}

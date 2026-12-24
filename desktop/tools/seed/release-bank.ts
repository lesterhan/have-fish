// The release book's bank side: invented formats, imports, checks and the rows they brought.

import { createHash } from 'node:crypto'
import type { BalanceCheckDoc, BankFormatDoc, ImportDoc } from '@have-fish/core/documents'
import { balanceCheckId } from '../../main/ledger/balance-check-id'
import type { Book, BookOptions } from './book'
import { uuidFrom } from './random'

const hashOf = (file: string) => createHash('sha256').update(file).digest('hex')

/** The import id a row imported before imports were documents holds after its migration. */
export const NIL_IMPORT_ID = '00000000-0000-0000-0000-000000000000'

/** Adds the release book's bank formats, imports, checks and the rows they brought. */
export function addBankDocs(
  book: Book,
  options: BookOptions,
  at: (date: string, hour: number) => number,
) {
  const account = (path: string) => {
    const found = book.accounts.get(path)
    if (!found) throw new Error(`release account missing: ${path}`)
    return found
  }
  const chequing = account('assets:bank:chequing')
  const visa = account('liabilities:visa')
  const wise = account('assets:wise')
  const wiseJpy = account('assets:wise:jpy')

  const formatWise: BankFormatDoc = {
    type: 'bankFormat',
    id: uuidFrom(`${options.seed}:bankFormat:assets:wise`),
    accountId: wise.id,
    header: [
      'Day',
      'Sum',
      'Way',
      'Details',
      'Currency',
      'State',
      'Paid sum',
      'Paid currency',
      'Fee',
      'Fee currency',
      '',
    ],
    date: { kind: 'iso', column: 'Day' },
    amount: {
      kind: 'direction',
      column: 'Sum',
      direction: 'Way',
      outWord: 'Sent',
      inWord: 'Received',
      moveWord: 'Moved',
      leftOut: ['Held'],
    },
    description: 'Details',
    currency: 'Currency',
    status: { column: 'State', through: ['Done'], leftOut: ['Cancelled'] },
    paid: { amount: 'Paid sum', currency: 'Paid currency' },
    fee: { amount: 'Fee', currency: 'Fee currency', on: 'part' },
    byCurrency: [{ currency: 'JPY', accountId: wiseJpy.id }],
    deletedAt: null,
    origin: { source: 'manual', createdAt: at('2026-12-18', 8), deviceId: options.deviceId },
  }
  const formatChequing: BankFormatDoc = {
    type: 'bankFormat',
    id: uuidFrom(`${options.seed}:bankFormat:assets:bank:chequing`),
    accountId: chequing.id,
    header: ['Posted', 'Amount', 'Memo', 'Fee'],
    date: { kind: 'iso', column: 'Posted' },
    amount: { kind: 'signed', column: 'Amount' },
    description: 'Memo',
    currency: null,
    status: null,
    paid: null,
    fee: { amount: 'Fee', currency: null, on: 'top' },
    byCurrency: [],
    deletedAt: null,
    origin: { source: 'manual', createdAt: at('2026-12-17', 10), deviceId: options.deviceId },
  }
  const formatVisa: BankFormatDoc = {
    type: 'bankFormat',
    id: uuidFrom(`${options.seed}:bankFormat:liabilities:visa`),
    accountId: visa.id,
    header: ['Date', 'Charge', 'Merchant'],
    date: { kind: 'iso', column: 'Date' },
    amount: { kind: 'liability', column: 'Charge' },
    description: 'Merchant',
    currency: null,
    status: null,
    paid: null,
    fee: null,
    byCurrency: [],
    deletedAt: null,
    origin: { source: 'system', createdAt: at('2026-12-15', 19), deviceId: options.deviceId },
  }
  const formatOld: BankFormatDoc = {
    type: 'bankFormat',
    id: uuidFrom(`${options.seed}:bankFormat:assets:bank:chequing:old`),
    accountId: chequing.id,
    header: ['Date', 'Amount', 'Type', 'Memo'],
    date: { kind: 'iso', column: 'Date' },
    amount: {
      kind: 'direction',
      column: 'Amount',
      direction: 'Type',
      outWord: 'Debit',
      inWord: null,
      moveWord: null,
      leftOut: [],
    },
    description: 'Memo',
    currency: null,
    status: null,
    paid: null,
    fee: null,
    byCurrency: [],
    deletedAt: at('2026-12-17', 9),
    origin: { source: 'manual', createdAt: at('2026-12-12', 9), deviceId: options.deviceId },
  }

  const statementCreatedAt = at('2026-12-17', 9)
  const statementDoc: ImportDoc = {
    type: 'import',
    id: uuidFrom(`${options.seed}:import:statement.csv`),
    file: 'statement.csv',
    hash: hashOf('statement.csv'),
    accountId: chequing.id,
    formatId: null,
    from: '2026-12-12',
    to: '2026-12-16',
    written: 2,
    skipped: 0,
    state: 'open',
    deletedAt: null,
    origin: {
      source: 'manual',
      createdAt: statementCreatedAt,
      deviceId: options.deviceId,
    },
  }
  const wiseImport: ImportDoc = {
    type: 'import',
    id: uuidFrom(`${options.seed}:import:wise-december.csv`),
    file: 'wise-december.csv',
    hash: hashOf('wise-december.csv'),
    accountId: wise.id,
    formatId: formatWise.id,
    from: '2026-12-17',
    to: '2026-12-17',
    written: 1,
    skipped: 1,
    state: 'finished',
    deletedAt: null,
    origin: {
      source: 'manual',
      createdAt: at('2026-12-18', 9),
      deviceId: options.deviceId,
    },
  }
  const visaImport: ImportDoc = {
    type: 'import',
    id: uuidFrom(`${options.seed}:import:visa.csv`),
    file: 'visa.csv',
    hash: hashOf('visa.csv'),
    accountId: visa.id,
    formatId: formatVisa.id,
    from: '2026-12-15',
    to: '2026-12-15',
    written: 1,
    skipped: 0,
    state: 'open',
    deletedAt: at('2026-12-16', 8),
    origin: {
      source: 'system',
      createdAt: at('2026-12-15', 20),
      deviceId: options.deviceId,
    },
  }

  const cardCheck: BalanceCheckDoc = {
    type: 'balanceCheck',
    id: balanceCheckId({ accountId: visa.id, date: '2026-12-15', currency: 'CAD' }),
    accountId: visa.id,
    date: '2026-12-15',
    amount: '-1004.50',
    currency: 'CAD',
    deletedAt: null,
    origin: {
      source: 'manual',
      createdAt: at('2026-12-15', 21),
      deviceId: options.deviceId,
    },
  }
  const bankCheck: BalanceCheckDoc = {
    type: 'balanceCheck',
    id: balanceCheckId({ accountId: chequing.id, date: '2026-12-14', currency: 'CAD' }),
    accountId: chequing.id,
    date: '2026-12-14',
    amount: '9876.54',
    currency: 'CAD',
    deletedAt: at('2026-12-15', 9),
    origin: {
      source: 'system',
      createdAt: at('2026-12-14', 20),
      deviceId: options.deviceId,
    },
  }
  book.others.push(
    formatWise,
    formatChequing,
    formatVisa,
    formatOld,
    statementDoc,
    wiseImport,
    visaImport,
    cardCheck,
    bankCheck,
  )

  book.add(
    '2026-12-12',
    'CAFÉ ÉPICERIE',
    [
      ['expenses:food', 2_500, 'CAD'],
      ['assets:bank:chequing', -2_500, 'CAD'],
    ],
    {
      origin: {
        source: 'import',
        createdAt: statementCreatedAt,
        deviceId: options.deviceId,
        file: 'statement.csv',
        line: 37,
        text: 'CAFÉ ÉPICERIE',
        importId: statementDoc.id,
      },
    },
  )
  book.add(
    '2026-12-11',
    'MARCHÉ CENTRAL',
    [
      ['expenses:food', 1_840, 'CAD'],
      ['assets:bank:chequing', -1_840, 'CAD'],
    ],
    {
      origin: {
        source: 'import',
        createdAt: at('2026-12-11', 15),
        deviceId: options.deviceId,
        file: 'old-statement.csv',
        line: 5,
        text: 'MARCHÉ CENTRAL',
        importId: NIL_IMPORT_ID,
      },
    },
  )
  const moved = book.add(
    '2026-12-17',
    'Moved to Wise',
    [
      ['assets:bank:chequing', -50_000, 'CAD'],
      ['assets:wise', 50_000, 'CAD'],
    ],
    {
      origin: {
        source: 'import',
        createdAt: at('2026-12-18', 9),
        deviceId: options.deviceId,
        file: 'wise-december.csv',
        line: 14,
        text: 'FROM CHEQUING',
        importId: wiseImport.id,
      },
    },
  )
  moved.doc = {
    ...moved.doc,
    postings: moved.doc.postings.map((posting, i) =>
      i === 0 ? { ...posting, date: '2026-12-16' } : posting,
    ),
  }
  moved.final = moved.doc
  const movedInto = book.add(
    '2026-12-16',
    'TRANSFER TO WISE',
    [
      ['assets:bank:chequing', -50_000, 'CAD'],
      ['assets:wise', 50_000, 'CAD'],
    ],
    {
      origin: {
        source: 'import',
        createdAt: statementCreatedAt,
        deviceId: options.deviceId,
        file: 'statement.csv',
        line: 38,
        text: 'TRANSFER TO WISE',
        importId: statementDoc.id,
      },
    },
  )
  book.deleteEntry(movedInto, at('2026-12-18', 10), moved.doc.id)
  const corner = book.add(
    '2026-12-15',
    'CORNER STORE',
    [
      ['expenses:food', 725, 'CAD'],
      ['liabilities:visa', -725, 'CAD'],
    ],
    {
      origin: {
        source: 'import',
        createdAt: at('2026-12-15', 20),
        deviceId: options.deviceId,
        file: 'visa.csv',
        line: 3,
        text: 'CORNER STORE',
        importId: visaImport.id,
      },
    },
  )
  book.deleteEntry(corner, at('2026-12-16', 8))
}

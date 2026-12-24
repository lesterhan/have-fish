// The release fixture book: made-up data covering each document type, kind, origin and edge, and
// the folder a release keeps it in.

import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  type BalanceCheckDoc,
  type BankFormatDoc,
  DOCUMENT_TYPES,
  type ImportDoc,
} from '@have-fish/core/documents'
import { balanceCheckId } from '../../main/ledger/balance-check-id'
import { queued } from '../../main/ledger/outbox'
import { noonOf } from '../../scenes/fixture'
import { Book, type BookOptions, dayMs } from './book'
import { uuidFrom } from './random'
import { open, sandbox, write } from './sandbox'

export const RELEASE_TODAY = '2026-12-20'
const HOUR_MS = 3_600_000
const hashOf = (file: string) => createHash('sha256').update(file).digest('hex')

/** The release book, unwritten. */
export function releaseBook(options: BookOptions): Book {
  const book = new Book(options)
  const day = '2026-12-10'
  const at = (date: string, hour: number) => Math.min(dayMs(date) + hour * HOUR_MS, options.nowMs)

  const chequing = book.open('assets:bank:chequing', 'bank', 'CAD', day)
  book.open('assets:cash', 'cash', null, day)
  book.open('assets:cash:jpy', 'cash', 'JPY', day)
  const visa = book.open('liabilities:visa', 'card', 'CAD', day)
  const loan = book.open('liabilities:loan:car', 'loan', 'CAD', day)
  loan.deletedAt = at('2026-12-12', 12)
  const wise = book.open('assets:wise', 'bank', 'CAD', day)
  const wiseJpy = book.open('assets:wise:jpy', 'bank', 'JPY', day)
  book.open('expenses:food', 'category', null, day)
  book.open('income:salary', 'income', null, day)
  book.open('equity:opening', 'opening', null, day, true)
  book.open('equity:conversion', 'conversion', null, day, true)

  book.add(
    day,
    'Starting balance',
    [
      ['assets:bank:chequing', 1_000_000, 'CAD'],
      ['equity:opening', -1_000_000, 'CAD'],
    ],
    { shape: 'opening' },
  )
  book.add(
    day,
    'Starting yen',
    [
      ['assets:cash:jpy', 500_000, 'JPY'],
      ['equity:opening', -500_000, 'JPY'],
    ],
    { shape: 'opening' },
  )
  const groceries = book.add('2026-12-11', 'Groceries', [
    ['expenses:food', 1_250, 'CAD'],
    ['assets:bank:chequing', -1_250, 'CAD'],
  ])
  groceries.doc = {
    ...groceries.doc,
    ruleId: uuidFrom(`${options.seed}:rule:groceries`),
  }
  groceries.final = groceries.doc
  const statementImportId = uuidFrom(`${options.seed}:import:statement.csv`)
  const statementImportAt = at('2026-12-17', 9)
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
        createdAt: statementImportAt,
        deviceId: options.deviceId,
        file: 'statement.csv',
        line: 37,
        text: 'CAFÉ ÉPICERIE',
        importId: statementImportId,
      },
    },
  )

  const mistyped = book.add('2026-12-13', 'Mistyped then fixed', [
    ['expenses:food', 999, 'CAD'],
    ['assets:bank:chequing', -999, 'CAD'],
  ])
  book.mistype(
    mistyped,
    'description',
    { ...mistyped.doc, description: 'Mistyped then fixd' },
    at('2026-12-13', 18),
  )

  const long = 'Cafe\u0301 \u{1F382} '.padEnd(200, 'x')
  book.add('2026-12-14', long, [
    ['expenses:food', 450, 'CAD'],
    ['liabilities:visa', -450, 'CAD'],
  ])

  const gone = book.add('2026-12-14', 'Saved twice then deleted', [
    ['expenses:food', 600, 'CAD'],
    ['liabilities:visa', -600, 'CAD'],
  ])
  book.deletedCopy(gone, at('2026-12-14', 16))

  const big = 99_999_999_999
  book.add('2026-12-15', 'Largest spend', [
    ['expenses:food', big, 'CAD'],
    ['liabilities:visa', -big, 'CAD'],
  ])
  book.add('2026-12-15', 'Yen lunch', [
    ['expenses:food', 150_000, 'JPY'],
    ['assets:cash:jpy', -150_000, 'JPY'],
  ])
  book.add(
    '2026-12-16',
    'Changed CAD to yen',
    [
      ['assets:bank:chequing', -100_000, 'CAD'],
      ['equity:conversion', 100_000, 'CAD'],
      ['equity:conversion', -1_500_000, 'JPY'],
      ['assets:cash:jpy', 1_500_000, 'JPY'],
    ],
    {
      shape: 'wise-conversion',
      origin: {
        source: 'system',
        createdAt: at('2026-12-16', 14),
        deviceId: options.deviceId,
      },
    },
  )

  book.addRate('2026-12-15', 'USD', '1.38', 'manual')
  book.addRate('2026-12-16', 'EUR', '1.48', 'system')
  const removed = book.addRate('2026-12-17', 'GBP', '1.74', 'manual')
  Object.assign(removed, DOCUMENT_TYPES.rate.tombstone(removed, at('2026-12-17', 18)))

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

  const statementImport: ImportDoc = {
    type: 'import',
    id: statementImportId,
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
      createdAt: statementImportAt,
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
    statementImport,
    wiseImport,
    visaImport,
    cardCheck,
    bankCheck,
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
        importId: '00000000-0000-0000-0000-000000000000',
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
        createdAt: statementImportAt,
        deviceId: options.deviceId,
        file: 'statement.csv',
        line: 38,
        text: 'TRANSFER TO WISE',
        importId: statementImport.id,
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
  return book
}

/** Writes into/<version>/ledger.sqlite and envelopes.json from the release book, once. */
export function keepRelease(version: string, into: string): void {
  const folder = join(into, version)
  if (existsSync(folder)) throw new Error(`releases/${version} is already kept`)
  const base = mkdtempSync(join(tmpdir(), 'havefish-release-'))
  try {
    const where = sandbox('release', base)
    const nowMs = noonOf(RELEASE_TODAY)
    const ledger = open(where, nowMs)
    try {
      const book = releaseBook({
        seed: '1',
        today: RELEASE_TODAY,
        nowMs,
        deviceId: ledger.meta.deviceId,
      })
      write(ledger, book)
      const envelopes: unknown[] = queued(ledger.db, 1000).map((row) => JSON.parse(row.body))
      mkdirSync(folder, { recursive: true })
      ledger.db.prepare('VACUUM INTO ?').run(join(folder, 'ledger.sqlite'))
      writeFileSync(join(folder, 'envelopes.json'), `${JSON.stringify(envelopes, null, 2)}\n`)
    } finally {
      ledger.close()
    }
  } finally {
    rmSync(base, { recursive: true, force: true })
  }
}

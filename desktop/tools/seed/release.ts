// The release fixture book: made-up data covering each document type, kind, origin and edge, and
// the folder a release keeps it in.

import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DOCUMENT_TYPES } from '@have-fish/core/documents'
import { queued } from '../../main/ledger/outbox'
import { noonOf } from '../../scenes/fixture'
import { Book, type BookOptions, dayMs } from './book'
import { uuidFrom } from './random'
import { addBankDocs, statementImport } from './release-bank'
import { open, sandbox, write } from './sandbox'

export const RELEASE_TODAY = '2026-12-20'
const HOUR_MS = 3_600_000

/** The release book, unwritten. */
export function releaseBook(options: BookOptions): Book {
  const book = new Book(options)
  const day = '2026-12-10'
  const at = (date: string, hour: number) => Math.min(dayMs(date) + hour * HOUR_MS, options.nowMs)

  book.open('assets:bank:chequing', 'bank', 'CAD', day)
  book.open('assets:cash', 'cash', null, day)
  book.open('assets:cash:jpy', 'cash', 'JPY', day)
  book.open('liabilities:visa', 'card', 'CAD', day)
  const loan = book.open('liabilities:loan:car', 'loan', 'CAD', day)
  loan.deletedAt = at('2026-12-12', 12)
  book.open('assets:wise', 'bank', 'CAD', day)
  book.open('assets:wise:jpy', 'bank', 'JPY', day)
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
  const statement = statementImport(options, at)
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
        createdAt: statement.createdAt,
        deviceId: options.deviceId,
        file: 'statement.csv',
        line: 37,
        text: 'CAFÉ ÉPICERIE',
        importId: statement.id,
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

  addBankDocs(book, options, at)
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

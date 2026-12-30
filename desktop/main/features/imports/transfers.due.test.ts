// The transfers a statement should hold a row of, as import.known lists them, and the correct
// months that name none.

import type { TransactionDoc } from '@have-fish/core/documents'
import { describe, expect, test } from 'vitest'
import type { ImportKnown } from '../../../shared/commands'
import { applyLocal } from '../../ledger/apply'
import { aSpendIn, NOW, ok } from '../../ledger/fixtures'
import { anImport, importedFrom } from '../../ledger/imports.fixtures'
import { writeSpend } from '../spends/spends'
import { addBank, askKnown, bytesOf, inputOf, M, WHOLE_M, written } from './statement.fixtures'
import {
  CHEQUING_TEXT,
  cardPaid,
  chequingFile,
  chequingHeld,
  jarMoved,
  rowAt,
  sortedTo,
  TWINS_TEXT,
  twoCurrencies,
  wiseFile,
  wiseSorted,
  withBanks,
  yes,
} from './transfers.fixtures'

const FEE_TEXT = [
  'Date,Amount,Description',
  '2026-07-01,-12.00,Coffee',
  '2026-07-06,498.50,Wise payments',
  '2026-07-10,-8.00,Bakery',
].join('\n')

const dueOf = (set: ReturnType<typeof withBanks>, file: unknown) => askKnown(set.ctx, file).due

/** The due transfers no row of the file is offered, by id. */
const unnamedOf = (known: ImportKnown): string[] => {
  const listed = new Set(
    known.transfers.flatMap((entry) => entry.candidates.map((candidate) => candidate.id)),
  )
  return known.due.filter((entry) => !listed.has(entry.id)).map((entry) => entry.id)
}

describe('the transfers a file should hold a row of', () => {
  test('names Wise’s transfer the file has no row of, and lists no row for it', () => {
    const set = withBanks()
    const W = wiseSorted(set)[0]
    if (W === undefined) throw new Error('expected W')
    const file = chequingFile(set, FEE_TEXT)

    expect(dueOf(set, file)).toEqual([
      {
        id: W.id,
        onId: set.chequing.id,
        amount: '500.00',
        currency: 'CAD',
        accountId: set.wise.id,
        date: '2026-07-03',
      },
    ])
    expect(askKnown(set.ctx, file).transfers).toEqual([])
  })

  test('lists a transfer a row could be and still names it, for the window to weigh', () => {
    const set = withBanks()
    const W = wiseSorted(set)[0]
    if (W === undefined) throw new Error('expected W')
    const file = chequingFile(set, FEE_TEXT.replace('498.50', '500.00'))

    expect(dueOf(set, file)).toEqual([
      {
        id: W.id,
        onId: set.chequing.id,
        amount: '500.00',
        currency: 'CAD',
        accountId: set.wise.id,
        date: '2026-07-03',
      },
    ])
    expect(askKnown(set.ctx, file).transfers).toEqual([
      {
        line: 3,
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

  test('names nothing while the transfer’s row could still come after the file’s last day', () => {
    const set = withBanks()
    wiseSorted(set)
    const text = [
      'Date,Amount,Description',
      '2026-07-01,-12.00,Coffee',
      '2026-07-06,498.50,Wise payments',
      '2026-07-09,-8.00,Bakery',
    ].join('\n')

    expect(dueOf(set, chequingFile(set, text))).toEqual([])
  })

  test('names a transfer whose days lie from the file’s first day, not before it', () => {
    const set = withBanks()
    const W = wiseSorted(set)[0]
    if (W === undefined) throw new Error('expected W')
    const fromTwo = [
      'Date,Amount,Description',
      '2026-07-02,-12.00,Coffee',
      '2026-07-06,498.50,Wise payments',
      '2026-07-10,-8.00,Bakery',
    ].join('\n')
    const fromThree = fromTwo.replace('2026-07-02', '2026-07-03')

    expect(dueOf(set, chequingFile(set, fromTwo))).toEqual([
      {
        id: W.id,
        onId: set.chequing.id,
        amount: '500.00',
        currency: 'CAD',
        accountId: set.wise.id,
        date: '2026-07-03',
      },
    ])
    expect(dueOf(set, chequingFile(set, fromThree))).toEqual([])
  })

  test('names a transfer out of the account whose row out could only be inside the file', () => {
    const set = withBanks()
    const W = chequingHeld(set)
    const text = ['Date,Amount,Description', '2026-06-28,-5.00,Fee', '2026-07-08,-1.00,Fee'].join(
      '\n',
    )

    expect(dueOf(set, wiseFile(set, text))).toEqual([
      {
        id: W.id,
        onId: set.wise.id,
        amount: '-500.00',
        currency: 'CAD',
        accountId: set.chequing.id,
        date: '2026-07-06',
      },
    ])
    const later = text.replace('2026-06-28', '2026-06-30')
    expect(dueOf(set, wiseFile(set, later))).toEqual([])
  })

  test('names nothing for a transfer whose days all lie before the rows the file asks about', () => {
    const set = withBanks()
    const W = chequingHeld(set)
    const first = [
      'Date,Amount,Description',
      '2026-06-28,-5.00,Fee',
      '2026-07-02,-1.00,Fee',
      '2026-07-12,-3.00,Fee',
    ].join('\n')
    written(set.ctx, wiseFile(set, first, { file: 'wise-1.csv' }))
    const later = [first, '2026-07-13,-2.00,Fee', '2026-07-20,-4.00,Fee'].join('\n')

    expect(dueOf(set, wiseFile(set, later))).toEqual([])
    const reaches = [first, '2026-07-07,-2.00,Fee', '2026-07-20,-4.00,Fee'].join('\n')
    expect(dueOf(set, wiseFile(set, reaches, { file: 'wise-3.csv' }))).toEqual([
      {
        id: W.id,
        onId: set.wise.id,
        amount: '-500.00',
        currency: 'CAD',
        accountId: set.chequing.id,
        date: '2026-07-06',
      },
    ])
  })

  test('names nothing when a row imported before could be the transfer', () => {
    const set = withBanks()
    wiseSorted(set)
    written(set.ctx, chequingFile(set, CHEQUING_TEXT, { joins: [{ line: 2, id: null }] }))
    const text = [
      'Date,Amount,Description',
      '2026-07-01,-12.00,Coffee',
      '2026-07-06,500.00,Wise payments',
      '2026-07-10,-8.00,Bakery',
    ].join('\n')

    expect(dueOf(set, chequingFile(set, text, { file: 'chequing-2.csv' }))).toEqual([])
  })

  test('names a transfer a held row at its amount, outside its days, cannot be', () => {
    const set = withBanks()
    const W = wiseSorted(set)[0]
    if (W === undefined) throw new Error('expected W')
    const early = [
      'Date,Amount,Description',
      '2026-06-20,-1.00,Tea',
      '2026-06-25,500.00,Gift',
    ].join('\n')
    written(set.ctx, chequingFile(set, early, { file: 'chequing-1.csv' }))
    const text = [
      early,
      '2026-07-01,-12.00,Coffee',
      '2026-07-06,498.50,Wise payments',
      '2026-07-10,-8.00,Bakery',
    ].join('\n')

    expect(dueOf(set, chequingFile(set, text, { file: 'chequing-2.csv' }))).toEqual([
      {
        id: W.id,
        onId: set.chequing.id,
        amount: '500.00',
        currency: 'CAD',
        accountId: set.wise.id,
        date: '2026-07-03',
      },
    ])
  })

  test('keeps a transfer quiet for a row out paid in another currency in its days', () => {
    const set = withBanks()
    chequingHeld(set)
    const text = [
      'Date,Amount,Description,Spent,Spent in',
      '2026-06-28,-5.00,Fee,,',
      '2026-07-04,-500.00,Card,340.00,EUR',
      '2026-07-08,-1.00,Fee,,',
    ].join('\n')
    const file = wiseFile(set, text, {
      mapping: { ...M, paid: { amount: 'Spent', currency: 'Spent in' } },
    })

    expect(dueOf(set, file)).toEqual([])
  })

  test('names nothing while the file has a stop, even at the transfer’s own arrival', () => {
    const set = withBanks()
    wiseSorted(set)
    const text = [
      'Date,Amount,Description,Spent,Spent in',
      '2026-07-01,-12.00,Coffee,,',
      '2026-07-06,500.00,Wise payments,340.00,EUR',
      '2026-07-10,-8.00,Bakery,,',
    ].join('\n')
    const file = chequingFile(set, text, {
      mapping: { ...M, paid: { amount: 'Spent', currency: 'Spent in' } },
    })

    expect(dueOf(set, file)).toEqual([])
  })

  test('names nothing for a transfer an earlier file joined', () => {
    const set = withBanks()
    const W = wiseSorted(set)[0]
    if (W === undefined) throw new Error('expected W')
    written(set.ctx, yes(set, W))
    const text = [
      'Date,Amount,Description',
      '2026-07-01,-12.00,Coffee',
      '2026-07-10,-8.00,Bakery',
    ].join('\n')

    expect(dueOf(set, chequingFile(set, text, { file: 'chequing-2.csv' }))).toEqual([])
  })

  test('names nothing when the same file is read again with nothing new', () => {
    const set = withBanks()
    wiseSorted(set)
    written(set.ctx, chequingFile(set, FEE_TEXT))

    expect(dueOf(set, chequingFile(set, FEE_TEXT))).toEqual([])
  })

  test('names nothing for a transfer typed by hand', () => {
    const set = withBanks()
    ok(
      writeSpend(set.ctx, {
        amount: '500.00',
        description: 'To chequing',
        from: set.wise.id,
        to: { account: set.chequing.id },
        date: '2026-07-03',
      }),
    )

    expect(dueOf(set, chequingFile(set, FEE_TEXT))).toEqual([])
  })

  test('names nothing for a transfer the file’s own account wrote', () => {
    const set = withBanks()
    const imp = anImport({ accountId: set.chequing.id })
    const doc = aSpendIn('CAD', set.wise.id, set.chequing.id, '500.00', {
      date: '2026-07-03',
      origin: importedFrom(imp, 9),
    })
    ok(applyLocal(set.ledger, [imp, doc], NOW))

    expect(dueOf(set, chequingFile(set, FEE_TEXT))).toEqual([])
  })

  test('names a card’s payment a card file read backwards has no row of, and lists it when owed', () => {
    const set = withBanks()
    const { payment } = cardPaid(set)
    const text = [
      'Date,Amount,Description',
      '2026-07-10,25.00,Bookshop',
      '2026-07-16,-300.00,Card paid',
      '2026-07-24,8.00,Bakery',
    ].join('\n')
    const signed = inputOf(set.visa.id, {
      file: 'visa-signed.csv',
      bytes: bytesOf(text),
      mapping: M,
    })
    const owed = owedIn(set.visa.id, text)

    expect(dueOf(set, signed)).toEqual([
      {
        id: payment.id,
        onId: set.visa.id,
        amount: '300.00',
        currency: 'CAD',
        accountId: set.chequing.id,
        date: '2026-07-15',
      },
    ])
    expect(dueOf(set, owed)).toEqual([
      {
        id: payment.id,
        onId: set.visa.id,
        amount: '300.00',
        currency: 'CAD',
        accountId: set.chequing.id,
        date: '2026-07-15',
      },
    ])
    expect(askKnown(set.ctx, owed).transfers).toEqual([
      {
        line: 3,
        candidates: [
          {
            id: payment.id,
            accountId: set.chequing.id,
            date: '2026-07-15',
            description: 'Visa payment',
          },
        ],
      },
    ])
  })

  test('names a move into a jar from the jar’s own file', () => {
    const set = withBanks()
    const { czk, jar, move } = jarMoved(set)
    const text = [
      'Date,Amount,Description',
      '2026-07-10,5.00,Interest',
      '2026-07-22,1.00,Interest',
    ].join('\n')
    const file = inputOf(jar.id, { file: 'jar.csv', bytes: bytesOf(text) })

    expect(dueOf(set, file)).toEqual([
      {
        id: move.id,
        onId: jar.id,
        amount: '200.00',
        currency: 'CZK',
        accountId: czk.id,
        date: '2026-07-14',
      },
    ])
  })

  test('names each account of a file by its own rows’ days', () => {
    const set = withBanks()
    const { transfer, bothFile } = twoCurrencies(set)
    const text = [
      'Date,Amount,Currency,Description',
      '2026-07-01,1.00,CAD,Coffee',
      '2026-07-12,2.00,CAD,Tea',
      '2026-07-06,500.00,CZK,Gift',
    ].join('\n')

    expect(dueOf(set, { ...bothFile, bytes: bytesOf(text) })).toEqual([
      {
        id: transfer.id,
        onId: set.wise.id,
        amount: '500.00',
        currency: 'CAD',
        accountId: set.chequing.id,
        date: '2026-07-03',
      },
    ])
    const oneDay = [
      'Date,Amount,Currency,Description',
      '2026-07-06,1.00,CAD,Coffee',
      '2026-07-01,5.00,CZK,Gift',
      '2026-07-20,6.00,CZK,Gift',
    ].join('\n')
    expect(dueOf(set, { ...bothFile, bytes: bytesOf(oneDay) })).toEqual([])
  })

  test('names nothing for an exchange through the conversion account', () => {
    const set = withBanks()
    const czk = addBank(set.ledger, 'assets:wise:czk', 'CZK')
    const header = 'Date,Amount,Currency,Description,Direction,Got,Got in,Charge'
    const move = '2026-07-15,400.00,CZK,To my dollars,NEUTRAL,24.00,CAD,'
    written(
      set.ctx,
      inputOf(czk.id, {
        file: 'wise-czk.csv',
        bytes: bytesOf([header, move].join('\n')),
        mapping: WHOLE_M,
        byCurrency: [{ currency: 'CAD', accountId: set.wise.id }],
      }),
    )
    const text = [
      'Date,Amount,Description',
      '2026-07-10,-1.00,Coffee',
      '2026-07-22,-1.00,Tea',
    ].join('\n')

    expect(dueOf(set, wiseFile(set, text))).toEqual([])
  })

  test('leaves out a row the status column says didn’t go through when naming a transfer', () => {
    const set = withBanks()
    const W = wiseSorted(set)[0]
    if (W === undefined) throw new Error('expected W')
    const text = [
      'Date,Amount,Description,Status',
      '2026-07-01,-12.00,Coffee,DONE',
      '2026-07-06,500.00,Wise payments,PENDING',
      '2026-07-10,-8.00,Bakery,DONE',
    ].join('\n')
    const file = chequingFile(set, text, {
      mapping: { ...M, status: { column: 'Status', through: ['DONE'] } },
    })

    expect(dueOf(set, file)).toEqual([
      {
        id: W.id,
        onId: set.chequing.id,
        amount: '500.00',
        currency: 'CAD',
        accountId: set.wise.id,
        date: '2026-07-03',
      },
    ])
    expect(askKnown(set.ctx, file).transfers).toEqual([])
  })
})

describe('a correct month names nothing', () => {
  test('names nothing through a month of Wise’s file and then chequing’s, joined or not', () => {
    const set = withBanks()
    const wise = [
      'Date,Amount,Description',
      '2026-07-03,-500.00,To L. Example chequing',
      '2026-07-10,-20.00,Coffee',
      '2026-07-24,-300.00,To L. Example chequing',
    ].join('\n')
    const answer = written(set.ctx, wiseFile(set, wise))
    const five = sortedTo(set, rowAt(set, answer, 2), set.chequing)
    const three = sortedTo(set, rowAt(set, answer, 4), set.chequing)
    const chequing = [
      'Date,Amount,Description',
      '2026-07-01,-12.00,Coffee',
      '2026-07-06,500.00,Wise payments',
      '2026-07-17,2000.00,Pay',
      '2026-07-27,300.00,Wise payments',
      '2026-07-31,-8.00,Bakery',
    ].join('\n')
    const known = askKnown(set.ctx, chequingFile(set, chequing))

    expect(known.due.map((entry) => entry.id)).toEqual([five.id, three.id])
    expect(unnamedOf(known)).toEqual([])

    written(
      set.ctx,
      chequingFile(set, chequing, {
        joins: [
          { line: 3, id: five.id },
          { line: 5, id: three.id },
        ],
      }),
    )
    expect(unnamedOf(askKnown(set.ctx, chequingFile(set, chequing)))).toEqual([])
    const later = [chequing, '2026-08-14,-5.00,Coffee'].join('\n')
    expect(
      unnamedOf(askKnown(set.ctx, chequingFile(set, later, { file: 'chequing-2.csv' }))),
    ).toEqual([])
  })

  test('names nothing for a month Wise’s file offers to chequing’s own transfers', () => {
    const set = withBanks()
    chequingHeld(set)
    const imp = anImport({ accountId: set.chequing.id })
    const doc = aSpendIn('CAD', set.wise.id, set.chequing.id, '300.00', {
      date: '2026-07-27',
      description: 'Wise payments',
      origin: importedFrom(imp, 3),
    })
    ok(applyLocal(set.ledger, [imp, doc], NOW))
    const wise = [
      'Date,Amount,Description',
      '2026-07-01,-1.00,Coffee',
      '2026-07-03,-500.00,To L. Example chequing',
      '2026-07-24,-300.00,To L. Example chequing',
      '2026-07-31,-2.00,Bakery',
    ].join('\n')

    expect(unnamedOf(askKnown(set.ctx, wiseFile(set, wise)))).toEqual([])
  })

  test('names nothing for transfers near either end of a month', () => {
    const set = withBanks()
    const wise = [
      'Date,Amount,Description',
      '2026-06-30,-100.00,To L. Example chequing',
      '2026-07-28,-150.00,To L. Example chequing',
      '2026-07-29,-160.00,To L. Example chequing',
    ].join('\n')
    const answer = written(set.ctx, wiseFile(set, wise))
    for (const line of [2, 3, 4]) sortedTo(set, rowAt(set, answer, line), set.chequing)
    const july = [
      'Date,Amount,Description',
      '2026-07-01,-1.00,Coffee',
      '2026-07-02,100.00,Wise payments',
      '2026-07-31,160.00,Wise payments',
    ].join('\n')
    const august = [
      'Date,Amount,Description',
      '2026-08-01,-1.00,Coffee',
      '2026-08-03,150.00,Wise payments',
      '2026-08-31,-1.00,Bakery',
    ].join('\n')

    expect(dueOf(set, chequingFile(set, july))).toEqual([])
    expect(dueOf(set, chequingFile(set, august, { file: 'chequing-8.csv' }))).toEqual([])
  })

  test('names nothing whether a Wise file’s fee is part of the amount or on top', () => {
    const header = 'Date,Amount,Currency,Description,Direction,Got,Got in,Charge'
    const text =
      header +
      '\n' +
      '2026-07-01,9.00,CAD,Coffee,OUT,,,\n' +
      '2026-07-03,500.00,CAD,To L. Example chequing,OUT,,,2.00'
    const fileOf = (set: ReturnType<typeof withBanks>, on: 'part' | 'top') =>
      inputOf(set.wise.id, {
        file: 'wise.csv',
        bytes: bytesOf(text),
        mapping: { ...WHOLE_M, fee: { amount: 'Charge', currency: null, on } },
      })

    const part = withBanks()
    const partAnswer = written(part.ctx, fileOf(part, 'part'))
    sortedTo(part, rowAt(part, partAnswer, 3), part.chequing)
    const atPart = chequingFile(part, 'Date,Amount,Description\n2026-07-06,498.00,Wise payments')
    expect(unnamedOf(askKnown(part.ctx, atPart))).toEqual([])

    const top = withBanks()
    const topAnswer = written(top.ctx, fileOf(top, 'top'))
    sortedTo(top, rowAt(top, topAnswer, 3), top.chequing)
    const atTop = chequingFile(top, 'Date,Amount,Description\n2026-07-06,500.00,Wise payments')
    expect(unnamedOf(askKnown(top.ctx, atTop))).toEqual([])
  })

  test('names nothing for a card’s payment read as owed, or for the card’s file first', () => {
    const set = withBanks()
    const { payment } = cardPaid(set)
    const text = [
      'Date,Amount,Description',
      '2026-07-10,25.00,Bookshop',
      '2026-07-16,-300.00,Card paid',
      '2026-07-24,8.00,Bakery',
    ].join('\n')
    const owed = owedIn(set.visa.id, text)
    const known = askKnown(set.ctx, owed)

    expect(known.due.map((entry) => entry.id)).toEqual([payment.id])
    expect(unnamedOf(known)).toEqual([])

    const first = withBanks()
    const answer = written(first.ctx, owedIn(first.visa.id, text))
    const row = rowAt(first, answer, 3)
    const postings = [
      { accountId: first.chequing.id, amount: '-300.00', currency: 'CAD' },
      { accountId: first.visa.id, amount: '300.00', currency: 'CAD' },
    ]
    ok(applyLocal(first.ledger, [{ ...row, postings }], first.clock.at + 1_000))
    const chequing = [
      'Date,Amount,Description',
      '2026-07-01,-1.00,Coffee',
      '2026-07-15,-300.00,Wise payments',
      '2026-07-31,-1.00,Bakery',
    ].join('\n')
    expect(unnamedOf(askKnown(first.ctx, chequingFile(first, chequing)))).toEqual([])
  })

  test('names nothing for twin transfers a month’s rows each offer', () => {
    const set = withBanks()
    const Ws = wiseSorted(set, TWINS_TEXT)
    const chequing = [
      'Date,Amount,Description',
      '2026-07-01,-1.00,Coffee',
      '2026-07-06,500.00,Wise payments',
      '2026-07-08,500.00,Wise payments',
      '2026-07-31,-1.00,Bakery',
    ].join('\n')
    const known = askKnown(set.ctx, chequingFile(set, chequing))

    expect(known.due.map((entry) => entry.id).sort()).toEqual(
      Ws.map((transfer: TransactionDoc) => transfer.id).sort(),
    )
    expect(unnamedOf(known)).toEqual([])
  })
})

/** A card's file as what I owe, into `accountId`. */
function owedIn(accountId: string, text: string) {
  return inputOf(accountId, {
    file: 'visa.csv',
    bytes: bytesOf(text),
    mapping: { ...M, amount: { kind: 'liability', column: 'Amount' } },
  })
}

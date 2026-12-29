// The transfers already in the ledger a statement's row could be, as import.known lists them.

import type { Mapping } from '@have-fish/core/statement'
import { describe, expect, test } from 'vitest'
import { applyLocal } from '../../ledger/apply'
import { aSpendIn, NOW, ok } from '../../ledger/fixtures'
import { anImport, importedFrom } from '../../ledger/imports.fixtures'
import { writeSpend } from '../spends/spends'
import { addBank, bytesOf, inputOf, knownOf, M, transfersOf, written } from './statement.fixtures'
import {
  chequingFile,
  chequingHeld,
  rowAt,
  sortedTo,
  TWINS_TEXT,
  wiseFile,
  wiseSorted,
  wiseToJar,
  withBanks,
  yes,
} from './transfers.fixtures'

describe('the transfers a row could be', () => {
  test('a row in lists Wise’s transfer sorted to its account', () => {
    const set = withBanks()
    const W = wiseSorted(set)[0]
    if (W === undefined) throw new Error('expected W')
    const chequing = chequingFile(set)

    expect(transfersOf(set.ctx, chequing)).toEqual([
      {
        line: 2,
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
    expect(knownOf(set.ctx, chequing)).toEqual([])
  })

  test('a row in lists a transfer from the day before it left to seven days after', () => {
    const set = withBanks()
    const W = wiseSorted(set)[0]
    if (W === undefined) throw new Error('expected W')
    const text = [
      'Date,Amount,Description',
      '2026-07-02,500.00,Wise payments',
      '2026-07-01,500.00,Wise payments',
      '2026-07-10,500.00,Wise payments',
      '2026-07-11,500.00,Wise payments',
    ].join('\n')

    expect(transfersOf(set.ctx, chequingFile(set, text)).map((entry) => entry.line)).toEqual([2, 4])
  })

  test('a row out lists a transfer that arrived from the day before it to seven days after', () => {
    const set = withBanks()
    const W = chequingHeld(set)
    const text = [
      'Date,Amount,Description',
      '2026-07-07,-500.00,To L. Example chequing',
      '2026-07-08,-500.00,To L. Example chequing',
      '2026-06-29,-500.00,To L. Example chequing',
      '2026-06-28,-500.00,To L. Example chequing',
    ].join('\n')

    const found = transfersOf(set.ctx, wiseFile(set, text))
    expect(found.map((entry) => entry.line)).toEqual([2, 4])
    for (const entry of found) {
      expect(entry.candidates).toEqual([
        {
          id: W.id,
          accountId: set.chequing.id,
          date: '2026-07-06',
          description: 'Wise payments',
        },
      ])
    }
  })

  test('a row in alone, seven days after its transfer left, lists it', () => {
    const set = withBanks()
    const W = wiseSorted(set)[0]
    if (W === undefined) throw new Error('expected W')
    const found = transfersOf(
      set.ctx,
      chequingFile(set, 'Date,Amount,Description\n2026-07-10,500.00,Wise payments'),
    )

    expect(found).toEqual([
      {
        line: 2,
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

  test('a row out alone, seven days before its transfer arrived, lists it', () => {
    const set = withBanks()
    const W = chequingHeld(set)
    const found = transfersOf(
      set.ctx,
      wiseFile(set, 'Date,Amount,Description\n2026-06-29,-500.00,To L. Example chequing'),
    )

    expect(found).toEqual([
      {
        line: 2,
        candidates: [
          {
            id: W.id,
            accountId: set.chequing.id,
            date: '2026-07-06',
            description: 'Wise payments',
          },
        ],
      },
    ])
  })

  test('a row out lists a transfer by the day on its other account’s side', () => {
    const set = withBanks()
    const W = chequingHeld(set, {
      date: '2026-06-27',
      postings: [
        { accountId: set.wise.id, amount: '-500.00', currency: 'CAD' },
        { accountId: set.chequing.id, amount: '500.00', currency: 'CAD', date: '2026-07-06' },
      ],
    })

    expect(transfersOf(set.ctx, wiseFile(set))).toEqual([
      {
        line: 2,
        candidates: [
          {
            id: W.id,
            accountId: set.chequing.id,
            date: '2026-07-06',
            description: 'Wise payments',
          },
        ],
      },
    ])
  })

  test('a row a cent off either way lists nothing', () => {
    const set = withBanks()
    wiseSorted(set)
    const text =
      'Date,Amount,Description\n2026-07-06,500.01,Wise payments\n2026-07-06,499.99,Wise payments'

    expect(transfersOf(set.ctx, chequingFile(set, text))).toEqual([])
  })

  test('a row out of the account lists no transfer into it', () => {
    const set = withBanks()
    wiseSorted(set)
    const text = 'Date,Amount,Description\n2026-07-06,-500.00,Wise payments'

    expect(transfersOf(set.ctx, chequingFile(set, text))).toEqual([])
  })

  test('a row left unsorted on the other side lists nothing', () => {
    const set = withBanks()
    written(set.ctx, wiseFile(set))

    expect(transfersOf(set.ctx, chequingFile(set))).toEqual([])
  })

  test('a transfer typed by hand lists nothing', () => {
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

    expect(transfersOf(set.ctx, chequingFile(set))).toEqual([])
  })

  test('a transfer chequing’s own import wrote lists nothing', () => {
    const set = withBanks()
    const imp = anImport({ accountId: set.chequing.id })
    const doc = aSpendIn('CAD', set.wise.id, set.chequing.id, '500.00', {
      date: '2026-07-03',
      origin: importedFrom(imp, 9),
    })
    ok(applyLocal(set.ledger, [imp, doc], NOW))

    expect(transfersOf(set.ctx, chequingFile(set))).toEqual([])
  })

  test('a transfer the same file wrote lists nothing', () => {
    const set = withBanks()
    const mixed = [
      'Date,Amount,Description',
      '2026-07-03,-500.00,To my chequing',
      '2026-07-06,500.00,From my Wise',
    ].join('\n')
    const answer = written(set.ctx, wiseFile(set, mixed))
    const row = rowAt(set, answer, 2)
    sortedTo(set, row, set.chequing)

    expect(transfersOf(set.ctx, chequingFile(set, mixed))).toEqual([])
  })

  test('a row the ledger holds lists nothing', () => {
    const set = withBanks()
    wiseSorted(set)
    const chequing = chequingFile(set)
    written(set.ctx, chequing)

    expect(transfersOf(set.ctx, chequing)).toEqual([])
    expect(knownOf(set.ctx, chequing)).toEqual([2])
  })

  test('two transfers a row could be are listed nearest day first', () => {
    const set = withBanks()
    wiseSorted(set, TWINS_TEXT)
    const found = transfersOf(set.ctx, chequingFile(set))

    expect(found[0]?.candidates.map((candidate) => candidate.date)).toEqual([
      '2026-07-07',
      '2026-07-03',
    ])
  })

  test('two transfers a day either side are listed earlier first', () => {
    const set = withBanks()
    wiseSorted(
      set,
      'Date,Amount,Description\n2026-07-05,-500.00,To L. Example chequing\n2026-07-07,-500.00,To L. Example chequing',
    )
    const found = transfersOf(set.ctx, chequingFile(set))

    expect(found[0]?.candidates.map((candidate) => candidate.date)).toEqual([
      '2026-07-05',
      '2026-07-07',
    ])
  })

  test('two transfers on one day, as far from the row, are listed by id', () => {
    const set = withBanks()
    const imp = anImport({ accountId: set.wise.id })
    const first = aSpendIn('CAD', set.wise.id, set.chequing.id, '500.00', {
      date: '2026-07-03',
      id: 'ffffffff-ffff-4fff-bfff-ffffffffffff',
      origin: { ...importedFrom(imp, 2), createdAt: NOW - 1 },
    })
    const second = aSpendIn('CAD', set.wise.id, set.chequing.id, '500.00', {
      date: '2026-07-03',
      id: '00000000-0000-4000-8000-000000000000',
      origin: { ...importedFrom(imp, 3), createdAt: NOW },
    })
    ok(applyLocal(set.ledger, [imp, first, second], NOW))
    const found = transfersOf(set.ctx, chequingFile(set))

    expect(found[0]?.candidates.map((candidate) => candidate.id)).toEqual([
      '00000000-0000-4000-8000-000000000000',
      'ffffffff-ffff-4fff-bfff-ffffffffffff',
    ])
  })

  test('two rows each list both transfers they could be', () => {
    const set = withBanks()
    wiseSorted(set, TWINS_TEXT)
    const text = [
      'Date,Amount,Description',
      '2026-07-06,500.00,Wise payments',
      '2026-07-09,500.00,Wise payments',
    ].join('\n')
    const found = transfersOf(set.ctx, chequingFile(set, text))

    expect(found.map((entry) => entry.line)).toEqual([2, 3])
    for (const entry of found) {
      expect(entry.candidates.map((candidate) => candidate.date)).toEqual([
        '2026-07-07',
        '2026-07-03',
      ])
    }
  })

  test('a card’s file lists the payment sorted to the card', () => {
    const set = withBanks()
    const answer = written(
      set.ctx,
      chequingFile(set, 'Date,Amount,Description\n2026-07-15,-300.00,Visa payment'),
    )
    const row = rowAt(set, answer, 2)
    const payment = sortedTo(set, row, set.visa)
    const mapping: Mapping = { ...M, amount: { kind: 'liability', column: 'Amount' } }
    const visa = inputOf(set.visa.id, {
      file: 'visa.csv',
      bytes: bytesOf('Date,Amount,Description\n2026-07-16,-300.00,Card paid'),
      mapping,
    })

    expect(transfersOf(set.ctx, visa)).toEqual([
      {
        line: 2,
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

  test('a jar’s own file lists the move Wise’s file wrote into it', () => {
    const set = withBanks()
    const czk = addBank(set.ledger, 'assets:wise:czk', 'CZK')
    const jar = addBank(set.ledger, 'assets:wise:jar', 'CZK')
    const answer = written(set.ctx, wiseToJar(czk.id, jar.id))
    const move = rowAt(set, answer, 2)
    const jarFile = inputOf(jar.id, {
      file: 'jar.csv',
      bytes: bytesOf('Date,Amount,Description\n2026-07-14,200.00,From Wise'),
    })

    expect(transfersOf(set.ctx, jarFile)).toEqual([
      {
        line: 2,
        candidates: [
          {
            id: move.id,
            accountId: czk.id,
            date: '2026-07-14',
            description: 'To my jar',
          },
        ],
      },
    ])
  })

  test('a row in another currency’s account of the file lists its transfer', () => {
    const set = withBanks()
    const czk = addBank(set.ledger, 'assets:wise:czk', 'CZK')
    const answer = written(
      set.ctx,
      inputOf(set.chequing.id, {
        file: 'chequing.csv',
        bytes: bytesOf('Date,Amount,Description\n2026-07-03,-500.00,To my Wise'),
      }),
    )
    const row = rowAt(set, answer, 2)
    const transfer = sortedTo(set, row, set.wise)
    const wise = inputOf(czk.id, {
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

    expect(transfersOf(set.ctx, wise)).toEqual([
      {
        line: 2,
        candidates: [
          {
            id: transfer.id,
            accountId: set.chequing.id,
            date: '2026-07-03',
            description: 'To my Wise',
          },
        ],
      },
    ])
  })

  test('a row out with a part-of fee lists the transfer at what left before the fee', () => {
    const set = withBanks()
    const W = chequingHeld(set)
    const text = 'Date,Amount,Description,Charge\n2026-07-03,-501.50,To L. Example chequing,1.50'
    const mapping: Mapping = {
      ...M,
      fee: { amount: 'Charge', currency: null, on: 'part' },
    }
    const wise = inputOf(set.wise.id, { file: 'wise.csv', bytes: bytesOf(text), mapping })

    expect(transfersOf(set.ctx, wise)).toEqual([
      {
        line: 2,
        candidates: [
          {
            id: W.id,
            accountId: set.chequing.id,
            date: '2026-07-06',
            description: 'Wise payments',
          },
        ],
      },
    ])
    const readAtFull = inputOf(set.wise.id, {
      file: 'wise.csv',
      bytes: bytesOf(text),
      mapping: { ...M, fee: { amount: 'Charge', currency: null, on: 'top' } },
    })
    expect(transfersOf(set.ctx, readAtFull)).toEqual([])
  })

  test('a row out that paid in another currency lists nothing', () => {
    const set = withBanks()
    chequingHeld(set)
    const mapping: Mapping = { ...M, paid: { amount: 'Got', currency: 'Got in' } }
    const wise = inputOf(set.wise.id, {
      file: 'wise.csv',
      bytes: bytesOf(
        'Date,Amount,Description,Got,Got in\n2026-07-03,-500.00,To L. Example chequing,10000.00,CZK',
      ),
      mapping,
    })

    expect(transfersOf(set.ctx, wise)).toEqual([])
  })

  test('a transfer with a row of the account joined into it lists nothing', () => {
    const set = withBanks()
    const W = wiseSorted(set)[0]
    if (W === undefined) throw new Error('expected W')
    written(set.ctx, yes(set, W))
    const again = inputOf(set.chequing.id, {
      file: 'chequing-2.csv',
      bytes: bytesOf('Date,Amount,Description\n2026-07-07,500.00,Wise payments again'),
    })

    expect(transfersOf(set.ctx, again)).toEqual([])
  })
})

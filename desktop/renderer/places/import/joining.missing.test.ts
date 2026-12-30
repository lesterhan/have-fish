// The transfers no row of the file can be: the lines told above the rows when main lists one
// that no row's question offers or has picked.

import { describe, expect, test } from 'vitest'
import type { ImportKnown } from '../../../shared/commands'
import { type Given, joiningOf, missingOf } from './joining'
import {
  C8,
  CHEQUING,
  fromWise,
  givenOf,
  into,
  J15,
  listedOf,
  MOVE_ROW,
  moveIn,
  previewOf,
  readOf,
  TODAY,
  TWO,
  W3,
  W7,
} from './joining.fixtures'

const DUE3 = {
  id: W3.id,
  onId: 'c',
  amount: '500.00',
  currency: 'CAD',
  accountId: 'w',
  date: '2026-07-03',
}
const DUE7 = { ...DUE3, id: W7.id, date: '2026-07-07' }

const ALONE =
  'No row in this file matches wise:cad’s transfer of 500.00 CAD to bank:chequing, sent Fri 3 Jul. If the file shows it at another amount, or more than a week later, bank:chequing counts it twice.'
const TWIN =
  'No row in this file matches wise:cad’s transfer of 500.00 CAD to bank:chequing, sent Tue 7 Jul. If the file shows it at another amount, or more than a week later, bank:chequing counts it twice.'

const missingWith = (
  listed: ImportKnown['transfers'],
  given: ReadonlyMap<number, Given>,
  due: ImportKnown['due'] | null,
  preview = previewOf(CHEQUING),
  account = into,
) => missingOf(due, joiningOf(listed, preview, account, given, TODAY), preview, TODAY)

describe('the transfers no row of the file can be', () => {
  test('names a transfer no row of the file offers at Choose', () => {
    expect(missingWith(listedOf(), new Map(), [DUE3])).toEqual([{ id: W3.id, words: ALONE }])
  })

  test('names nothing while a row at Choose offers the transfer', () => {
    expect(missingWith(listedOf({ line: 2, candidates: [W3] }), new Map(), [DUE3])).toEqual([])
  })

  test('names nothing while a row has the transfer picked', () => {
    expect(
      missingWith(listedOf({ line: 2, candidates: [W3] }), givenOf(2, W3.id, [W3]), [DUE3]),
    ).toEqual([])
  })

  test('names the transfer once its row is answered No', () => {
    expect(
      missingWith(listedOf({ line: 2, candidates: [W3] }), givenOf(2, null, [W3]), [DUE3]),
    ).toEqual([{ id: W3.id, words: ALONE }])
  })

  test('names the other transfer once its row picks one', () => {
    expect(
      missingWith(listedOf({ line: 2, candidates: [W3, W7] }), givenOf(2, W3.id, [W3, W7]), [
        DUE3,
        DUE7,
      ]),
    ).toEqual([{ id: W7.id, words: TWIN }])
  })

  test('names nothing for a transfer another row took when a row stops asking', () => {
    expect(
      missingWith(
        listedOf({ line: 2, candidates: [W3] }, { line: 3, candidates: [W3] }),
        givenOf(2, W3.id, [W3]),
        [DUE3],
        previewOf(TWO),
      ),
    ).toEqual([])
  })

  test('keeps main’s order when main lists them out of day order', () => {
    expect(missingWith(listedOf(), new Map(), [DUE7, DUE3])).toEqual([
      { id: W7.id, words: TWIN },
      { id: W3.id, words: ALONE },
    ])
  })

  test('names a transfer out of the file’s account, the file’s account counting it twice', () => {
    expect(
      missingWith(listedOf(), new Map(), [
        {
          id: C8.id,
          onId: 'w',
          amount: '-500.00',
          currency: 'CAD',
          accountId: 'c',
          date: '2026-07-08',
        },
      ]),
    ).toEqual([
      {
        id: C8.id,
        words:
          'No row in this file matches wise:cad’s transfer of 500.00 CAD to bank:chequing, which arrived Wed 8 Jul. If the file shows it at another amount, or more than a week earlier, wise:cad counts it twice.',
      },
    ])
  })

  test('names an account the named list lacks as another account', () => {
    const lines = missingWith(listedOf(), new Map(), [{ ...DUE3, accountId: 'x' }])

    expect(lines.map((line) => line.id)).toEqual([W3.id])
    expect(
      lines[0]?.words.startsWith(
        'No row in this file matches another account’s transfer of 500.00 CAD to bank:chequing',
      ),
    ).toBe(true)
  })

  test('names nothing before main, the joining or the preview has answered', () => {
    const preview = previewOf(CHEQUING)
    const joining = joiningOf(listedOf(), preview, into, new Map(), TODAY)

    expect(missingOf(null, joining, preview, TODAY)).toEqual([])
    expect(missingOf([DUE3], null, preview, TODAY)).toEqual([])
    expect(missingOf([DUE3], joining, null, TODAY)).toEqual([])
  })

  test('names a move’s transfer once its Went to is picked and No is said', () => {
    const listed = listedOf({ line: 4, candidates: [J15] })
    const due = [
      {
        id: J15.id,
        onId: 'w',
        amount: '-200.00',
        currency: 'CAD',
        accountId: 'j',
        date: '2026-07-15',
      },
    ]
    const preview = previewOf(readOf([MOVE_ROW]), { within: [moveIn('j')] })

    expect(missingWith(listed, new Map(), due, preview, fromWise)).toEqual([])
    expect(missingWith(listed, givenOf(4, null, [J15]), due, preview, fromWise)).toEqual([
      {
        id: J15.id,
        words:
          'No row in this file matches wise:cad’s transfer of 200.00 CAD to wise:jar, which arrived Wed 15 Jul. If the file shows it at another amount, or more than a week earlier, wise:cad counts it twice.',
      },
    ])
  })

  test('names nothing for twin transfers a correct month’s rows offer or take', () => {
    const listed = listedOf({ line: 2, candidates: [W3, W7] }, { line: 3, candidates: [W3, W7] })
    const preview = previewOf(TWO)

    expect(missingWith(listed, new Map(), [DUE3, DUE7], preview)).toEqual([])
    expect(missingWith(listed, givenOf(2, W3.id, [W3, W7]), [DUE3, DUE7], preview)).toEqual([])
    const both = new Map([...givenOf(2, W3.id, [W3, W7]), ...givenOf(3, W7.id, [W3, W7])])
    expect(missingWith(listed, both, [DUE3, DUE7], preview)).toEqual([])
  })
})

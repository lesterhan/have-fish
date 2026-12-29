import { describe, expect, test } from 'vitest'
import { arrivalsOf, backWords, removedWords } from './joined'
import { aJoinedTransfer, unjoined } from './joined.fixtures'

const TODAY = '2026-12-29'

describe('arrivalsOf', () => {
  test("says a joined transfer arrived in the other bank on its row's day", () => {
    expect(arrivalsOf(aJoinedTransfer(), TODAY)).toEqual([
      "Both banks' files have it. It arrived in bank:chequing on Mon 6 Jul.",
    ])
  })

  test('says a same-day join arrived on that day', () => {
    const sameDay = aJoinedTransfer([{ path: 'assets:bank:chequing', date: '2026-07-03' }])
    expect(arrivalsOf(sameDay, TODAY)).toEqual([
      "Both banks' files have it. It arrived in bank:chequing on Fri 3 Jul.",
    ])
  })

  test('says a path arrived once, from its first row', () => {
    const two = aJoinedTransfer([
      { path: 'assets:bank:chequing', date: '2026-07-06' },
      { path: 'assets:bank:chequing', date: '2026-07-07' },
    ])
    expect(arrivalsOf(two, TODAY)).toEqual([
      "Both banks' files have it. It arrived in bank:chequing on Mon 6 Jul.",
    ])
  })

  test('says a joined transfer left the account its row came out of', () => {
    const left = {
      ...aJoinedTransfer([{ path: 'assets:wise:cad', date: '2026-07-03' }]),
      date: '2026-07-06',
    }
    expect(arrivalsOf(left, TODAY)).toEqual([
      "Both banks' files have it. It left wise:cad on Fri 3 Jul.",
    ])
  })

  test("says the year when the joined row's day is in another year", () => {
    expect(arrivalsOf(aJoinedTransfer(), '2027-01-04')).toEqual([
      "Both banks' files have it. It arrived in bank:chequing on Mon 6 Jul 2026.",
    ])
  })

  test('says nothing for a transfer with nothing joined', () => {
    expect(arrivalsOf(unjoined(aJoinedTransfer()), TODAY)).toEqual([])
  })
})

describe('removedWords', () => {
  test('says what removing a joined transfer took off both accounts, and nothing for a plain one', () => {
    expect(removedWords(aJoinedTransfer())).toBe(
      'Removed 500.00 CAD from both wise:cad and bank:chequing. Undo puts it back.',
    )
    expect(removedWords(unjoined(aJoinedTransfer()))).toBeNull()
  })
})

describe('backWords', () => {
  test("says the joined account's row came back as its own when an edit drops the join", () => {
    expect(backWords(aJoinedTransfer(), unjoined(aJoinedTransfer()), TODAY)).toBe(
      "bank:chequing's 500.00 CAD from Mon 6 Jul is back as a row of its own, to sort.",
    )
  })

  test('says each row that came back in its own words', () => {
    const two = aJoinedTransfer([
      { path: 'assets:bank:chequing', date: '2026-07-06' },
      { path: 'assets:bank:chequing', date: '2026-07-07' },
    ])
    expect(backWords(two, unjoined(two), TODAY)).toBe(
      "bank:chequing's 500.00 CAD from Mon 6 Jul is back as a row of its own, to sort. bank:chequing's 500.00 CAD from Tue 7 Jul is back as a row of its own, to sort.",
    )
  })

  test('says nothing when an edit keeps the join', () => {
    const w = aJoinedTransfer()
    expect(backWords(w, { ...w, description: 'Rent move' }, TODAY)).toBeNull()
  })

  test('says nothing when the edited row is gone', () => {
    expect(backWords(aJoinedTransfer(), undefined, TODAY)).toBeNull()
  })
})

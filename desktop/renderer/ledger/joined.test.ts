import { describe, expect, test } from 'vitest'
import type { ListedTransaction } from '../../shared/commands'
import { arrivalsOf, backWords, removedWords } from './joined'

const TODAY = '2026-12-29'

const W: ListedTransaction = {
  id: 'w',
  date: '2026-07-03',
  description: 'To L. Example chequing',
  shape: 'transfer',
  amounts: [{ amount: '500.00', currency: 'CAD' }],
  simple: { amount: '500.00', currency: 'CAD' },
  from: 'wise:cad',
  to: 'bank:chequing',
  fromPath: 'assets:wise:cad',
  toPath: 'assets:bank:chequing',
  legs: [
    { amount: '-500.00', currency: 'CAD', path: 'assets:wise:cad' },
    { amount: '500.00', currency: 'CAD', path: 'assets:bank:chequing' },
  ],
  origin: { source: 'import', at: 0, here: true, file: 'wise.csv', line: 14 },
  joined: [{ path: 'assets:bank:chequing', date: '2026-07-06' }],
}

const { joined: _joined, ...plain } = W

describe('arrivalsOf', () => {
  test("says a joined transfer arrived in the other bank on its row's day", () => {
    expect(arrivalsOf(W, TODAY)).toEqual([
      "Both banks' files have it. It arrived in bank:chequing on Mon 6 Jul.",
    ])
  })

  test('says a same-day join arrived on that day', () => {
    const sameDay = {
      ...W,
      joined: [{ path: 'assets:bank:chequing', date: '2026-07-03' }],
    }
    expect(arrivalsOf(sameDay, TODAY)).toEqual([
      "Both banks' files have it. It arrived in bank:chequing on Fri 3 Jul.",
    ])
  })

  test('says a joined transfer left the account its row came out of', () => {
    const left = {
      ...W,
      date: '2026-07-06',
      joined: [{ path: 'assets:wise:cad', date: '2026-07-03' }],
    }
    expect(arrivalsOf(left, TODAY)).toEqual([
      "Both banks' files have it. It left wise:cad on Fri 3 Jul.",
    ])
  })

  test("says the year when the joined row's day is in another year", () => {
    expect(arrivalsOf(W, '2027-01-04')).toEqual([
      "Both banks' files have it. It arrived in bank:chequing on Mon 6 Jul 2026.",
    ])
  })

  test('says nothing for a transfer with nothing joined', () => {
    expect(arrivalsOf(plain, TODAY)).toEqual([])
  })
})

describe('removedWords', () => {
  test('says what removing a joined transfer took off both accounts, and nothing for a plain one', () => {
    expect(removedWords(W)).toBe(
      'Removed 500.00 CAD from both wise:cad and bank:chequing. Undo puts it back.',
    )
    expect(removedWords(plain)).toBeNull()
  })
})

describe('backWords', () => {
  test("says the joined account's row came back as its own when an edit drops the join", () => {
    expect(backWords(W, plain, TODAY)).toBe(
      "bank:chequing's 500.00 CAD from Mon 6 Jul is back as a row of its own, to sort.",
    )
  })

  test('says nothing when an edit keeps the join', () => {
    expect(backWords(W, { ...W, description: 'Rent move' }, TODAY)).toBeNull()
  })

  test('says nothing when the edited row is gone', () => {
    expect(backWords(W, undefined, TODAY)).toBeNull()
  })
})

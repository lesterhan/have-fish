// The moves within one currency of a file: the accounts they may have gone to and the one picked.

import { describe, expect, test } from 'vitest'
import { copy } from '../../../copy'
import { day } from '../../format'
import { type Draft, type Opened, openFile } from './importing'
import { account, DRAFT } from './importing.fixtures'
import { previewOf } from './preview'
import { suggestedPreview } from './suggest'
import { holdsImport, keepingWithin, moveName, shownOf, waitingOf, withinOf } from './within'

const MONTH_TEXT = [
  'Date,Amount,Currency,Description,Direction,Got,Got in,Charge',
  '2026-07-01,900.00,CZK,Salary,IN,,,',
  '2026-07-03,120.00,CZK,Bakery,OUT,,,',
  '2026-07-05,200.00,CZK,To savings,NEUTRAL,200.00,CZK,',
  '2026-07-09,50.00,CZK,To trip jar,NEUTRAL,,,3.00',
  '2026-07-12,400.00,CZK,Crowns to dollars,NEUTRAL,24.00,CAD,5.00',
].join('\n')
const JAR_TEXT = [
  'Date,Amount,Currency,Description,Direction,Got,Got in,Charge',
  '2026-07-10,10.00,CAD,To my dollar jar,NEUTRAL,,,',
].join('\n')

const czk = account('wise:czk', 'CZK')
const savings = account('wise:czk-savings', 'CZK')
const trip = account('wise:czk-trip', 'CZK')
const cad = account('wise:cad', 'CAD')
const accounts = [czk, savings, trip, cad]

const bytesOf = (text: string): Uint8Array<ArrayBuffer> => new TextEncoder().encode(text)
const openedOf = (text: string): Opened => openFile('month.csv', bytesOf(text))
function tableOf(text: string) {
  const opened = openedOf(text)
  if (!('table' in opened)) throw new Error('expected a table')
  return opened
}

const baseDraft: Draft = {
  ...DRAFT,
  currency: 'Currency',
  direction: 'Direction',
  outWord: 'OUT',
  inWord: 'IN',
  moveWord: 'NEUTRAL',
  fee: 'Charge',
  feeOn: 'top',
  to: { CAD: cad.id },
}
const paidDraft: Draft = { ...baseDraft, paid: 'Got', paidIn: 'Got in' }

function monthPreview(draft: Draft = paidDraft) {
  const preview = previewOf(tableOf(MONTH_TEXT), draft, false, 'CZK')
  if (preview === null) throw new Error('expected a preview')
  return preview
}

const option = (one: typeof savings) => ({ id: one.id, name: one.name })

describe('withinOf', () => {
  test('lists each move within one currency in line order with the other accounts that hold it', () => {
    const within = withinOf(monthPreview(), paidDraft, czk, accounts)

    expect(within?.within).toEqual([
      {
        line: 4,
        date: '2026-07-05',
        amount: '200.00',
        description: 'To savings',
        currency: 'CZK',
        options: [option(savings), option(trip)],
        chosen: null,
      },
      {
        line: 5,
        date: '2026-07-09',
        amount: '50.00',
        description: 'To trip jar',
        currency: 'CZK',
        options: [option(savings), option(trip)],
        chosen: null,
      },
    ])
    expect(within?.movedTo).toEqual([])
    expect(within?.unread).toBe(false)
  })

  test('keeps a chosen account on its line and lists it in movedTo', () => {
    const draft: Draft = { ...paidDraft, movedTo: { 4: savings.id } }
    const within = withinOf(monthPreview(draft), draft, czk, accounts)

    expect(within?.within.map((move) => [move.line, move.chosen])).toEqual([
      [4, savings.id],
      [5, null],
    ])
    expect(within?.movedTo).toEqual([{ line: 4, accountId: savings.id }])
  })

  test('drops a pick whose account is no longer there', () => {
    const draft: Draft = { ...paidDraft, movedTo: { 4: 'an-id-no-account-has' } }
    const within = withinOf(monthPreview(draft), draft, czk, accounts)

    expect(within?.within.map((move) => [move.line, move.chosen])).toEqual([
      [4, null],
      [5, null],
    ])
    expect(within?.movedTo).toEqual([])
  })

  test('offers the other accounts when Into is one of them, not Into itself', () => {
    const draft: Draft = { ...paidDraft, movedTo: { 4: savings.id } }
    const within = withinOf(monthPreview(draft), draft, savings, accounts)

    expect(within?.within[0]?.options).toEqual([option(czk), option(trip)])
    expect(within?.within[0]?.chosen).toBeNull()
  })

  test('leaves the options empty when no other account holds the currency', () => {
    const within = withinOf(monthPreview(), paidDraft, czk, [czk, cad])

    expect(within?.within[0]?.options).toEqual([])
    expect(within?.within[0]?.chosen).toBeNull()
  })

  test('offers the accounts of a picked currency but the one that reads its lines', () => {
    const cadJar = account('wise:cad-jar', 'CAD')
    const opened = tableOf(JAR_TEXT)
    const preview = previewOf(opened, paidDraft, false, 'CZK')
    if (preview === null) throw new Error('expected a preview')
    const within = withinOf(preview, paidDraft, czk, [czk, cad, cadJar])

    expect(within?.within[0]?.options).toEqual([option(cadJar)])
    expect(within?.within[0]?.chosen).toBeNull()
  })

  test('lists nothing for a picked currency with no account, which waits for one first', () => {
    const draft: Draft = { ...paidDraft, to: {} }
    const opened = tableOf(JAR_TEXT)
    const preview = previewOf(opened, draft, false, 'CZK')
    if (preview === null) throw new Error('expected a preview')
    const within = withinOf(preview, draft, czk, accounts)

    expect(within?.within).toEqual([])
    expect(preview.waiting).toEqual(['CAD'])
  })

  test('says Target amount is unread, lists every move and keeps no answer while unread', () => {
    const draft: Draft = { ...baseDraft, movedTo: { 4: savings.id } }
    const within = withinOf(monthPreview(draft), draft, czk, accounts)

    expect(within?.unread).toBe(true)
    expect(within?.within.map((move) => move.line)).toEqual([4, 5, 6])
    expect(within?.movedTo).toEqual([])
  })

  test('lists no move and holds no import when the file has no move within one currency', () => {
    const noMove = [
      'Date,Amount,Currency,Description,Direction,Got,Got in,Charge',
      '2026-07-01,900.00,CZK,Salary,IN,,,',
      '2026-07-03,120.00,CZK,Bakery,OUT,,,',
      '2026-07-12,400.00,CZK,Crowns to dollars,NEUTRAL,24.00,CAD,5.00',
    ].join('\n')
    const preview = previewOf(tableOf(noMove), paidDraft, false, 'CZK')
    if (preview === null) throw new Error('expected a preview')
    const within = withinOf(preview, paidDraft, czk, accounts)

    expect(within?.within).toEqual([])
    expect(holdsImport(preview, [])).toBe(false)
  })

  test('answers null without a preview or Into', () => {
    expect(withinOf(null, paidDraft, czk, accounts)).toBeNull()
    expect(withinOf(monthPreview(), paidDraft, null, accounts)).toBeNull()
  })

  test('names every account passed by its id, for the accounts the rows’ questions name', () => {
    const within = withinOf(monthPreview(), paidDraft, czk, accounts)

    expect(within?.named.get(savings.id)).toBe('wise:czk-savings')
    expect([...(within?.named.entries() ?? [])]).toHaveLength(accounts.length)
  })

  test('names the accounts owed on among those passed, for the words a row’s No says', () => {
    const card = account('visa', 'CAD', 'card')
    const within = withinOf(monthPreview(), paidDraft, czk, [...accounts, card])

    expect(within?.owed.has(card.id)).toBe(true)
    expect(within?.owed.has(savings.id)).toBe(false)
    expect(within?.owed.has(czk.id)).toBe(false)
  })
})

describe('the moves still shown', () => {
  const moves = monthPreview()
  const listed = withinOf(moves, paidDraft, czk, accounts)?.within ?? []
  if (listed.length !== 2) throw new Error('expected two moves')

  test('leaves out the lines main knows, and keeps all before it answers', () => {
    expect(shownOf(listed, new Set([4])).map((move) => move.line)).toEqual([5])
    expect(shownOf(listed, null).map((move) => move.line)).toEqual([4, 5])
  })

  test('says which shown moves still wait, unread or not', () => {
    const line4 = listed.find((move) => move.line === 4)
    const line5 = listed.find((move) => move.line === 5)
    if (line4 === undefined || line5 === undefined) throw new Error('expected two moves')
    const mixed = [{ ...line4, chosen: savings.id }, line5]
    const both = [
      { ...line4, chosen: savings.id },
      { ...line5, chosen: trip.id },
    ]

    expect(waitingOf(mixed, false).map((move) => move.line)).toEqual([5])
    expect(waitingOf(both, false)).toEqual([])
    expect(waitingOf(mixed, true).map((move) => move.line)).toEqual([4, 5])
    expect(waitingOf([], true)).toEqual([])
  })

  test('holds Import while a shown move waits, is unread, or nothing waits', () => {
    const open = { stop: null, waits: [] }
    const line5 = listed.find((move) => move.line === 5)
    if (line5 === undefined) throw new Error('expected the move on line 5')
    const wait = { words: copy.imports.waits.accounts(['CAD']), answer: null }
    const stop = { words: copy.imports.mixed.stop('Currency', ['CAD'], 'CZK'), answer: null }

    expect(holdsImport(open, [line5])).toBe(true)
    expect(holdsImport(open, [])).toBe(false)
    expect(holdsImport({ stop: null, waits: [wait] }, [line5])).toBe(false)
    expect(holdsImport({ stop, waits: [] }, [line5])).toBe(false)
  })

  test('answers the same object while the reading is the same, and a new one with a pick', () => {
    const opened = tableOf(MONTH_TEXT)
    const reading = suggestedPreview(opened, paidDraft, false, czk, accounts)
    const within = keepingWithin()
    const first = within(reading, czk, accounts)
    const nextCzk = { ...czk, balance: [{ amount: '1.00', currency: 'CZK' }] }
    const nextAccounts = accounts.map((one) => ({
      ...one,
      balance: [{ amount: '1.00', currency: 'CZK' }],
    }))

    expect(first).not.toBeNull()
    expect(within(reading, nextCzk, nextAccounts)).toBe(first)
    const nextReading = suggestedPreview(
      opened,
      { ...paidDraft, movedTo: { 4: savings.id } },
      false,
      czk,
      accounts,
    )
    const next = within(nextReading, czk, accounts)
    expect(next).not.toBe(first)
    expect(next?.within[0]?.chosen).toBe(savings.id)
  })

  test('names a picker by its move’s amount that left, day and description', () => {
    const draft: Draft = { ...paidDraft, feeOn: 'part' }
    const within = withinOf(monthPreview(draft), draft, czk, accounts)
    const move = within?.within.find((one) => one.line === 5)
    if (move === undefined) throw new Error('expected the move within one currency on line 5')

    expect(move.amount).toBe('50.00')
    expect(moveName(move, '2026-12-28')).toBe(
      copy.imports.moves.row('To trip jar', day('2026-07-09', '2026-12-28'), '50.00 CZK'),
    )
  })
})

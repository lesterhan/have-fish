import { describe, expect, test } from 'vitest'
import { copy } from '../../../copy'
import { type Draft, type Opened, openFile } from './importing'
import { account, DRAFT } from './importing.fixtures'
import { ownPicks, suggestedPreview, suggestedTo, suggesting } from './suggest'

const CZK = account('wise:czk', 'CZK')
const CAD = account('wise:cad', 'CAD')
const EUR = account('wise:eur', 'EUR')

const THREE_TEXT = [
  'Date,Amount,Currency,Description',
  '2026-07-14,-100.00,CAD,Gift',
  '2026-07-15,-250.00,CZK,Bakery',
  '2026-07-16,-12.00,EUR,Tram',
].join('\n')
const THREE = openFile('three.csv', new TextEncoder().encode(THREE_TEXT))
const CARD_BELOW = openFile(
  'card.csv',
  new TextEncoder().encode(
    'Date,Amount,Description\n2026-07-13,40.00,Payment\n2026-07-14,-12.50,Coffee\n2026-07-15,-3.00,Tea',
  ),
)
const CARD_ABOVE = openFile(
  'card.csv',
  new TextEncoder().encode(
    'Date,Amount,Description\n2026-07-13,-40.00,Payment\n2026-07-14,12.50,Coffee\n2026-07-15,3.00,Tea',
  ),
)
const MAPPING: Draft = { ...DRAFT, currency: 'Currency' }

describe('the suggestion beside Into', () => {
  test('suggests the one account beside Into for each found currency', () => {
    expect(suggestedTo({}, CZK, [CZK, CAD, EUR], ['CAD', 'EUR'])).toEqual({
      to: { CAD: CAD.id, EUR: EUR.id },
      suggested: { CAD: CAD.id, EUR: EUR.id },
    })
  })

  test('leaves a currency waiting when two accounts beside Into hold it', () => {
    const second = account('wise:eur-jar', 'EUR')
    const draft = suggestedTo({}, CZK, [CZK, CAD, EUR, second], ['CAD', 'EUR'])
    expect(draft).toEqual({ to: { CAD: CAD.id }, suggested: { CAD: CAD.id } })
  })

  test('leaves a currency waiting when no account beside Into holds it', () => {
    for (const elsewhere of [account('savings:eur', 'EUR'), account('wise:old:eur', 'EUR')]) {
      const draft = suggestedTo({}, CZK, [CZK, CAD, elsewhere], ['CAD', 'EUR'])
      expect(draft).toEqual({ to: { CAD: CAD.id }, suggested: { CAD: CAD.id } })
    }
  })

  test('suggests nothing when Into has no parent', () => {
    const cash = account('cash', 'CZK', 'cash')
    const draft: Draft = { to: { CAD: CAD.id } }
    expect(
      suggestedTo(
        draft,
        cash,
        [cash, account('eur', 'EUR'), account('wallet:eur', 'EUR')],
        ['EUR'],
      ),
    ).toBe(draft)
  })

  test('does not suggest an account of another root', () => {
    const card = account('wise:eur', 'EUR', 'card')
    const draft: Draft = {}
    expect(suggestedTo(draft, CZK, [CZK, card], ['EUR'])).toBe(draft)
  })

  test('keeps a hand pick over a suggestion beside Into', () => {
    const savings = account('savings:eur', 'EUR')
    const draft: Draft = { to: { EUR: savings.id } }
    const result = suggestedTo(draft, CZK, [CZK, EUR, savings], ['EUR'])
    expect(result.to).toEqual({ EUR: savings.id })
    expect(result.suggested?.EUR).toBeUndefined()
  })

  test("suggests from the new Into's own accounts", () => {
    expect(suggestedTo({}, CAD, [CZK, CAD, EUR], ['CZK', 'EUR'])).toEqual({
      to: { CZK: CZK.id, EUR: EUR.id },
      suggested: { CZK: CZK.id, EUR: EUR.id },
    })
  })
})

describe('the preview with suggestions', () => {
  test('suggests again for a pick whose account is gone', () => {
    const result = suggestedPreview(
      THREE,
      { ...MAPPING, to: { CAD: CAD.id, EUR: 'gone' } },
      false,
      CZK,
      [CZK, CAD, EUR],
    )
    expect(result.draft.to).toEqual({ CAD: CAD.id, EUR: EUR.id })
    expect(result.preview?.suggested).toEqual([{ currency: 'EUR', name: 'wise:eur' }])
  })

  test('finds a currency reached only by a move once its account is suggested', () => {
    const opened: Opened = openFile(
      'move.csv',
      new TextEncoder().encode(
        [
          'Date,Amount,Currency,Description,Direction,Got,Got in',
          '2026-07-14,250.00,CZK,Bakery,OUT,,',
          '2026-07-15,20.00,CAD,To my euros,NEUTRAL,13.00,EUR',
        ].join('\n'),
      ),
    )
    const draft: Draft = {
      ...DRAFT,
      currency: 'Currency',
      direction: 'Direction',
      outWord: 'OUT',
      inWord: 'IN',
      moveWord: 'NEUTRAL',
      paid: 'Got',
      paidIn: 'Got in',
    }
    const result = suggestedPreview(opened, draft, false, CZK, [CZK, CAD, EUR])
    expect(result.preview?.byCurrency).toEqual([
      { currency: 'CAD', accountId: CAD.id },
      { currency: 'EUR', accountId: EUR.id },
    ])
    expect(result.preview?.waiting).toEqual([])
    expect(result.preview?.suggested).toEqual([
      { currency: 'CAD', name: 'wise:cad' },
      { currency: 'EUR', name: 'wise:eur' },
    ])
  })

  test('names the own picks before the suggested ones', () => {
    const jar = account('jar:eur', 'EUR')
    const result = suggestedPreview(THREE, { ...MAPPING, to: { EUR: jar.id } }, false, CZK, [
      CZK,
      CAD,
      EUR,
      jar,
    ])
    expect(result.preview?.own).toEqual(['wise:czk', 'jar:eur'])
    expect(result.preview?.suggested).toEqual([{ currency: 'CAD', name: 'wise:cad' }])
    expect(result.names).toEqual(['wise:czk', 'wise:cad', 'jar:eur'])
  })

  test('keeps the same answer while what it reads is the same', () => {
    const read = suggesting()
    const first = read(THREE, MAPPING, false, CZK, [CZK, CAD, EUR])
    const copied = [CZK, CAD, EUR].map((one) => ({
      ...one,
      balance: [{ amount: '1.00', currency: 'CZK' }],
    }))
    const second = read(THREE, MAPPING, false, { ...CZK }, copied)
    expect(second).toBe(first)
    const renamed = { ...EUR, name: 'wise:euro' }
    const third = read(THREE, MAPPING, false, CZK, [CZK, CAD, renamed])
    expect(third).not.toBe(first)
    expect(third.preview?.suggested).toEqual([
      { currency: 'CAD', name: 'wise:cad' },
      { currency: 'EUR', name: 'wise:euro' },
    ])
  })

  test('answers no preview while Into is null', () => {
    const result = suggestedPreview(THREE, MAPPING, false, null, [CZK, CAD, EUR])
    expect(result.preview).toBeNull()
    expect(result.names).toEqual([])
    expect(result.draft).toEqual(MAPPING)
    expect(result.draft.suggested).toBeUndefined()
  })

  test("names Into and each picked account in the file's order", () => {
    const result = suggestedPreview(THREE, MAPPING, false, CZK, [CZK, CAD, EUR])
    expect(result.names).toEqual(['wise:czk', 'wise:cad', 'wise:eur'])
  })

  test('asks the card question only when Into is a card or a loan', () => {
    const card = account('visa', 'CZK', 'card')
    const loan = account('car', 'CZK', 'loan')
    const words = copy.imports.waits.mostlyIn(2, 3, 'Coffee', '12.50 CZK')
    const askedOn = [
      {
        words,
        answer: {
          label: copy.imports.yes,
          given: { kind: 'mostlyIn', amount: 'Amount', liability: true },
        },
      },
    ]
    const askedOff = [
      {
        words,
        answer: {
          label: copy.imports.yes,
          given: { kind: 'mostlyIn', amount: 'Amount', liability: false },
        },
      },
    ]
    expect(suggestedPreview(CARD_BELOW, DRAFT, true, card, [card]).preview?.waits).toEqual(askedOn)
    expect(suggestedPreview(CARD_BELOW, DRAFT, true, loan, [loan]).preview?.waits).toEqual(askedOn)
    expect(suggestedPreview(CARD_BELOW, DRAFT, true, CZK, [CZK]).preview?.waits).toEqual([])
    expect(suggestedPreview(CARD_ABOVE, DRAFT, false, card, [card]).preview?.waits).toEqual(
      askedOff,
    )
    expect(suggestedPreview(CARD_ABOVE, DRAFT, false, loan, [loan]).preview?.waits).toEqual(
      askedOff,
    )
    expect(suggestedPreview(CARD_ABOVE, DRAFT, false, CZK, [CZK]).preview?.waits).toEqual([])
  })

  test('still asks the card question once a second currency has its suggested account', () => {
    const czk = account('visa:czk', 'CZK', 'card')
    const eur = account('visa:eur', 'EUR', 'card')
    const file = openFile(
      'card.csv',
      new TextEncoder().encode(
        'Date,Amount,Currency,Description\n2026-07-13,40.00,CZK,Payment\n2026-07-14,-12.50,CZK,Coffee\n2026-07-15,-3.00,EUR,Tea',
      ),
    )
    const draft: Draft = { ...DRAFT, currency: 'Currency' }
    const result = suggestedPreview(file, draft, true, czk, [czk, eur])
    expect(result.draft.suggested).toEqual({ EUR: eur.id })
    expect(result.preview?.waits.map((wait) => wait.words)).toEqual([
      copy.imports.waits.mostlyIn(2, 3, 'Coffee', '12.50 CZK'),
    ])
  })
})

describe('ownPicks', () => {
  test('takes suggestions out of a draft and keeps hand picks', () => {
    const eur2 = account('wise:eur2', 'EUR')
    const result = ownPicks({
      to: { CAD: CAD.id, EUR: eur2.id },
      suggested: { CAD: CAD.id, EUR: EUR.id },
    })
    expect(result).toEqual({ to: { EUR: eur2.id } })
    expect('suggested' in result).toBe(false)
  })

  test('answers the same draft when it holds no suggestion', () => {
    const draft: Draft = { to: { CAD: CAD.id } }
    expect(ownPicks(draft)).toBe(draft)
  })
})

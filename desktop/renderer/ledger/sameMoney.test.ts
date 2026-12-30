import { describe, expect, test } from 'vitest'
import { day } from '../format'
import { askSameMoney, onSameMoney, sameMoneyWords } from './sameMoney'

const TODAY = '2026-12-29'
const C1 = '00000000-0000-4000-8000-0000000000c1'
const C2 = '00000000-0000-4000-8000-0000000000c2'
const CHEQUING = '00000000-0000-4000-8000-0000000000a1'
const SAID = {
  accountId: CHEQUING,
  amount: '500.00',
  currency: 'CAD',
  rows: [{ id: C1, date: '2026-10-19', description: 'WISE PAYMENTS', inside: null }],
}
const TWINS = {
  ...SAID,
  rows: [
    ...SAID.rows,
    { id: C2, date: '2026-10-20', description: 'GIFT FROM A FRIEND', inside: 'gifts' },
  ],
}

describe('the question’s words', () => {
  test('one row asks with its day, bank words and what keeping both would do', () => {
    expect(sameMoneyWords(SAID, { name: 'bank:chequing', owes: false }, '2026-12-29')).toEqual({
      title: 'Is it already in bank:chequing’s file?',
      lead: 'bank:chequing’s file has 500.00 CAD in that could be this transfer.',
      choices: [{ id: C1, label: `Yes, ${day('2026-10-19', TODAY)}: WISE PAYMENTS` }],
      no: 'No, keep both',
      twice: 'Then bank:chequing holds 500.00 CAD twice.',
    })
  })

  test('two rows count them and name where the second sits', () => {
    const words = sameMoneyWords(TWINS, { name: 'bank:chequing', owes: false }, TODAY)
    expect(words.lead).toBe(
      'bank:chequing’s file has 2 rows of 500.00 CAD in that could be this transfer.',
    )
    expect(words.choices).toEqual([
      { id: C1, label: `Yes, ${day('2026-10-19', TODAY)}: WISE PAYMENTS` },
      {
        id: C2,
        label: `Yes, ${day('2026-10-20', TODAY)}: GIFT FROM A FRIEND, in gifts`,
      },
    ])
  })

  test('a card says payments and being paid twice', () => {
    const words = sameMoneyWords({ ...SAID, amount: '300.00' }, { name: 'visa', owes: true }, TODAY)
    expect(words.lead).toBe('visa’s file has a payment of 300.00 CAD that could be this transfer.')
    expect(words.twice).toBe('Then visa is paid 300.00 CAD twice.')
  })
})

describe('hearing the question', () => {
  test('a listener’s answer resolves the ask, and none listening answers undefined', async () => {
    const stop = onSameMoney((ask, answer) => {
      expect(ask).toEqual(SAID)
      answer(C1)
    })
    await expect(askSameMoney(SAID)).resolves.toBe(C1)
    stop()
    await expect(askSameMoney(SAID)).resolves.toBeUndefined()
  })
})

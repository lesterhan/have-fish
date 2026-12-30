import { describe, expect, test, vi } from 'vitest'
import { ACTIONS } from '../../shared/actions'
import { day } from '../format'
import {
  type Answer,
  asking,
  askSameMoney,
  onSameMoney,
  sameMoneyWords,
  standDown,
} from './sameMoney'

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
      lead: 'bank:chequing’s file has a row of 500.00 CAD arriving that could be this transfer.',
      choices: [{ id: C1, label: `Yes, ${day('2026-10-19', TODAY)}: WISE PAYMENTS` }],
      no: 'No, keep both',
      twice: 'Then bank:chequing holds 500.00 CAD twice.',
    })
  })

  test('two rows count them and name where the second sits', () => {
    const words = sameMoneyWords(TWINS, { name: 'bank:chequing', owes: false }, TODAY)
    expect(words.lead).toBe(
      'bank:chequing’s file has 2 rows of 500.00 CAD arriving that could be this transfer.',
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

describe('standing the window down', () => {
  const keys = [
    ...ACTIONS.flatMap((action) => [
      ...('accelerator' in action ? [action.accelerator] : []),
      ...('alternate' in action ? [action.alternate] : []),
    ]),
    'R',
    'G',
    'P',
    'C',
    'Delete',
  ]
  const eventOf = (accelerator: string) => {
    const parts = accelerator.split(/\+(?!$)/)
    const key = parts.pop() ?? ''
    const modifiers = parts.map((part) => part.toLowerCase())
    return {
      key: key.length === 1 ? key.toUpperCase() : key,
      ctrlKey: modifiers.includes('cmdorctrl') || modifiers.includes('ctrl'),
      metaKey: false,
      altKey: modifiers.includes('alt'),
      shiftKey: modifiers.includes('shift'),
      stopImmediatePropagation: vi.fn(),
    }
  }

  test('every shortcut is stopped while the question waits, and passes once answered', async () => {
    let answer: ((given: Answer) => void) | undefined
    const stop = onSameMoney((_ask, given) => {
      answer = given
    })
    const asked = askSameMoney(SAID)
    try {
      expect(asking()).toBe(true)
      for (const key of keys) {
        const event = eventOf(key)
        standDown(event)
        expect(event.stopImmediatePropagation, key).toHaveBeenCalledOnce()
      }
      answer?.(C1)
      await expect(asked).resolves.toBe(C1)
      expect(asking()).toBe(false)
      for (const key of keys) {
        const event = eventOf(key)
        standDown(event)
        expect(event.stopImmediatePropagation, key).not.toHaveBeenCalled()
      }
    } finally {
      stop()
      answer?.(undefined)
    }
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

  test('a question put while one waits answers the waiting one undefined first', async () => {
    const held: ((given: Answer) => void)[] = []
    const stop = onSameMoney((_ask, answer) => {
      held.push(answer)
    })
    try {
      const first = askSameMoney(SAID)
      const second = askSameMoney(TWINS)
      await expect(first).resolves.toBeUndefined()
      expect(asking()).toBe(true)
      expect(held).toHaveLength(2)
      held[1]?.(C1)
      await expect(second).resolves.toBe(C1)
      expect(asking()).toBe(false)
    } finally {
      stop()
      for (const answer of held) answer(undefined)
    }
  })
})

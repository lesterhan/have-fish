import { describe, expect, test, vi } from 'vitest'
import { ACTIONS } from '../../shared/actions'
import { type Answer, asking, askSameMoney, onSameMoney } from '../ledger/sameMoney'
import { runAction } from './actions'

describe('runAction', () => {
  const handlers = () => ({
    newSpend: vi.fn(),
    undo: vi.fn(),
    redo: vi.fn(),
    remove: vi.fn(),
    postings: vi.fn(),
    refile: vi.fn(),
    fixGuesses: vi.fn(),
    flipAmounts: vi.fn(),
    showLedger: vi.fn(),
    showAccounts: vi.fn(),
    showReports: vi.fn(),
    showImport: vi.fn(),
    showSettings: vi.fn(),
    addAccount: vi.fn(),
    checkBalance: vi.fn(),
    changeCheck: vi.fn(),
    densityCompact: vi.fn(),
    densityRegular: vi.fn(),
    densityComfortable: vi.fn(),
    densityLarge: vi.fn(),
    themeCatppuccinLatte: vi.fn(),
    themeCatppuccinMocha: vi.fn(),
    themeSystem: vi.fn(),
    palette: vi.fn(),
  })

  test("runs the action's handler", () => {
    const h = handlers()
    runAction('newSpend', h)
    expect(h.newSpend).toHaveBeenCalledOnce()
  })

  test('runs Check a balance, which has no accelerator', () => {
    const h = handlers()
    runAction('checkBalance', h)
    expect(h.checkBalance).toHaveBeenCalledOnce()
  })

  test('ignores an id it does not know', () => {
    const h = handlers()
    for (const id of ['', 'reload', 'toString', '__proto__', 'copy']) runAction(id, h)
    expect(h.newSpend).not.toHaveBeenCalled()
  })

  test('every action stands down while the question waits, and runs once answered', async () => {
    let answer: ((given: Answer) => void) | undefined
    const stop = onSameMoney((_ask, given) => {
      answer = given
    })
    const asked = askSameMoney({
      accountId: '00000000-0000-4000-8000-0000000000a1',
      amount: '500.00',
      currency: 'CAD',
      rows: [],
    })
    try {
      expect(asking()).toBe(true)
      const held = handlers()
      for (const action of ACTIONS) {
        if ('role' in action) continue
        runAction(action.id, held)
      }
      for (const [id, handler] of Object.entries(held)) expect(handler, id).not.toHaveBeenCalled()
      answer?.(null)
      await expect(asked).resolves.toBeNull()
      expect(asking()).toBe(false)
      const open = handlers()
      for (const action of ACTIONS) {
        if ('role' in action) continue
        runAction(action.id, open)
      }
      for (const [id, handler] of Object.entries(open)) expect(handler, id).toHaveBeenCalledOnce()
    } finally {
      stop()
      answer?.(undefined)
    }
  })
})

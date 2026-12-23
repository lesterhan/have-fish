import { describe, expect, test, vi } from 'vitest'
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
})

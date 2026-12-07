import { DOCUMENT_TYPES } from '@have-fish/core/documents'
import { describe, expect, test } from 'vitest'
import { applyLocal } from './apply'
import { aSetting, NOW, ok, tempLedger } from './fixtures'
import { homeCurrencyIn } from './home-currency'

describe('the home currency the ledger chose', () => {
  test('a ledger that never chose one reads CAD', () => {
    const ledger = tempLedger()

    expect(homeCurrencyIn(ledger.db)).toBe('CAD')
  })

  test('one chosen as EUR reads EUR', () => {
    const ledger = tempLedger()
    ok(applyLocal(ledger, [aSetting({ chosen: 'EUR' })], NOW))

    expect(homeCurrencyIn(ledger.db)).toBe('EUR')
  })

  test('one whose choice was cleared reads none', () => {
    const ledger = tempLedger()
    const chosen = aSetting({ chosen: 'EUR' })
    ok(applyLocal(ledger, [chosen], NOW))
    ok(applyLocal(ledger, [DOCUMENT_TYPES.setting.tombstone(chosen, NOW)], NOW))

    expect(homeCurrencyIn(ledger.db)).toBeNull()
  })
})

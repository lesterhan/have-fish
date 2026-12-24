import { describe, expect, test } from 'vitest'
import { copy } from '.'

describe('the words for a step', () => {
  test('name what it would take back or put back', () => {
    expect(copy.steps.undo.write({ action: 'write', description: 'Lunch' })).toBe(
      'Undo write Lunch',
    )
    expect(copy.steps.redo.edit({ action: 'edit', description: 'Tea' })).toBe('Redo edit Tea')
  })

  test('still read as a sentence for a spend with no description', () => {
    expect(copy.steps.undo.write({ action: 'write', description: '' })).toBe('Undo write a spend')
  })

  test('name a rate by its currency and day', () => {
    expect(
      copy.steps.redo.writeRate({ action: 'writeRate', currency: 'GBP', date: '2026-11-05' }),
    ).toBe('Redo GBP rate for 2026-11-05')
  })

  test('name a rate written in one go, by one', () => {
    expect(copy.steps.said('undo', { action: 'writeAllRates', count: 1 })).toBe('Undo 1 rate')
  })

  test('count the rates a redo puts back', () => {
    expect(copy.steps.said('redo', { action: 'writeAllRates', count: 3 })).toBe('Redo 3 rates')
  })

  test('name a rate fetched in one go, by one', () => {
    expect(copy.steps.said('undo', { action: 'fetchRates', count: 1 })).toBe('Undo 1 fetched rate')
  })

  test('count the rates a fetch puts back', () => {
    expect(copy.steps.said('redo', { action: 'fetchRates', count: 3 })).toBe('Redo 3 fetched rates')
  })

  test('name a rate removed, by its currency and day', () => {
    expect(
      copy.steps.said('undo', { action: 'removeRate', currency: 'EUR', date: '2026-11-03' }),
    ).toBe('Undo remove EUR rate for 2026-11-03')
  })

  test('name a removal put back, by its currency and day', () => {
    expect(
      copy.steps.said('redo', { action: 'removeRate', currency: 'EUR', date: '2026-11-03' }),
    ).toBe('Redo remove EUR rate for 2026-11-03')
  })

  test('name choosing the home currency, either way', () => {
    expect(copy.steps.undo.chooseHome({ action: 'chooseHome' })).toBe('Undo home currency')
    expect(copy.steps.redo.chooseHome({ action: 'chooseHome' })).toBe('Redo home currency')
  })

  test('name a balance check by its account and day, either way', () => {
    expect(
      copy.steps.said('undo', { action: 'checkBalance', name: 'chequing', date: '2026-10-31' }),
    ).toBe('Undo check of chequing for 2026-10-31')
    expect(
      copy.steps.said('redo', { action: 'checkBalance', name: 'chequing', date: '2026-10-31' }),
    ).toBe('Redo check of chequing for 2026-10-31')
  })

  test('name a removed balance check by its account and day, either way', () => {
    expect(
      copy.steps.said('undo', { action: 'removeCheck', name: 'chequing', date: '2026-10-31' }),
    ).toBe('Undo remove check of chequing for 2026-10-31')
    expect(
      copy.steps.said('redo', { action: 'removeCheck', name: 'chequing', date: '2026-10-31' }),
    ).toBe('Redo remove check of chequing for 2026-10-31')
  })

  test('name a start moved to meet a check, either way', () => {
    expect(
      copy.steps.said('undo', { action: 'meetCheck', name: 'chequing', date: '2026-10-31' }),
    ).toBe('Undo start of chequing to meet the check of 2026-10-31')
    expect(
      copy.steps.said('redo', { action: 'meetCheck', name: 'chequing', date: '2026-10-31' }),
    ).toBe('Redo start of chequing to meet the check of 2026-10-31')
  })

  test('name an import by its file, either way', () => {
    expect(copy.steps.said('undo', { action: 'importFile', file: 'july.csv' })).toBe(
      'Undo import july.csv',
    )
    expect(copy.steps.said('redo', { action: 'importFile', file: 'july.csv' })).toBe(
      'Redo import july.csv',
    )
  })

  test('names the undo and redo of a removed import', () => {
    expect(copy.steps.said('undo', { action: 'removeImport', file: 'july.csv' })).toBe(
      'Undo remove import july.csv',
    )
    expect(copy.steps.said('redo', { action: 'removeImport', file: 'july.csv' })).toBe(
      'Redo remove import july.csv',
    )
  })
})

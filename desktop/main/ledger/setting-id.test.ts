import { describe, expect, test } from 'vitest'
import { settingId } from './setting-id'

describe('settingId', () => {
  test('is a version 5 UUID', () => {
    expect(settingId('homeCurrency')).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    )
  })

  test('is fixed by its namespace and name', () => {
    expect(settingId('homeCurrency')).toBe('d95b5cfb-a1f5-5e41-aaf4-af708a946bae')
  })
})

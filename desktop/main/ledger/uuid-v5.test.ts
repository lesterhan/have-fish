import { describe, expect, test } from 'vitest'
import { uuidV5 } from './uuid-v5'

// rateId's namespace, which rate-id.ts keeps to itself.
const RATE_NAMESPACE = '1ba2c18c-1256-45ae-8e81-107659b23f02'

describe('uuidV5', () => {
  test('gives the id rateId pins, for its namespace and a rate name', () => {
    expect(uuidV5(RATE_NAMESPACE, 'manual:2026-11-05:CAD:JPY')).toBe(
      '0b6747ba-b0dc-5443-9d3b-ae01cc54d943',
    )
  })
})

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, test } from 'vitest'
import { filesIn } from '../../tools/lengths'
import { timedUnder } from './timed.fixtures'

function scripted(times: number[]) {
  const attempts: number[] = []
  const once = (attempt: number) => {
    const time = times[attempts.length]
    attempts.push(attempt)
    if (time === undefined) throw new Error('ran out of scripted times')
    return time
  }
  return { once, attempts }
}

describe('timedUnder', () => {
  test('returns 300 on a quick first try, calling once only with 0', () => {
    const { once, attempts } = scripted([300])

    expect(timedUnder(1800, once)).toBe(300)
    expect(attempts).toEqual([0])
  })

  test('returns 300 on the second try after 2000, calling once with 0 then 1', () => {
    const { once, attempts } = scripted([2000, 300])

    expect(timedUnder(1800, once)).toBe(300)
    expect(attempts).toEqual([0, 1])
  })

  test('throws listing all three slow times after three tries, never reading the fourth', () => {
    const { once, attempts } = scripted([2000, 2000, 2000, 300])

    expect(() => timedUnder(1800, once)).toThrow(
      'took 2000.0, 2000.0, 2000.0 ms against a bound of 1800 ms',
    )
    expect(attempts).toEqual([0, 1, 2])
  })

  test('returns 1799.5 on the third try, calling once with 0, 1 then 2', () => {
    const { once, attempts } = scripted([2000, 1900, 1799.5])

    expect(timedUnder(1800, once)).toBe(1799.5)
    expect(attempts).toEqual([0, 1, 2])
  })

  test('throws when every try is exactly at the bound, a miss like toBeLessThan', () => {
    const { once, attempts } = scripted([80, 80, 80])

    expect(() => timedUnder(80, once)).toThrow('took 80.0, 80.0, 80.0 ms against a bound of 80 ms')
    expect(attempts).toEqual([0, 1, 2])
  })

  test('throws the same error at once when once throws a wrong answer, never retrying', () => {
    const wrong = new Error('written 0')
    const attempts: number[] = []
    let thrown: unknown
    try {
      timedUnder(1800, (attempt) => {
        attempts.push(attempt)
        throw wrong
      })
    } catch (error) {
      thrown = error
    }

    expect(thrown).toBe(wrong)
    expect(attempts).toEqual([0])
  })

  test('throws the thrown error on a later try without a third try', () => {
    const attempts: number[] = []
    const once = (attempt: number) => {
      attempts.push(attempt)
      if (attempt === 0) return 2000
      throw new Error('written 0')
    }

    expect(() => timedUnder(1800, once)).toThrow('written 0')
    expect(attempts).toEqual([0, 1])
  })

  test('throws after one try when tries is 1, calling once only with 0', () => {
    const { once, attempts } = scripted([2000, 300])

    expect(() => timedUnder(1800, once, 1)).toThrow('took 2000.0 ms against a bound of 1800 ms')
    expect(attempts).toEqual([0])
  })
})

describe('where timed tests live', () => {
  test('every desktop file that calls timedUnder is a ten-years test file', () => {
    const root = join(import.meta.dirname, '../../..')
    const elsewhere = filesIn(root, ['desktop'])
      .filter((file) => file !== 'desktop/main/ledger/timed.fixtures.ts')
      .filter((file) => file !== 'desktop/main/ledger/timed.fixtures.test.ts')
      .filter((file) => readFileSync(join(root, file), 'utf8').includes('timedUnder('))
      .filter((file) => !file.endsWith('.ten-years.test.ts'))
    expect(elsewhere).toEqual([])
  })
})

import { describe, expect, test } from 'vitest'
import {
  asTyped,
  bandDay,
  day,
  dayOf,
  dayParts,
  daysSince,
  figureAsTyped,
  moment,
  money,
  moneyParts,
  rateText,
  rateWords,
  todayIn,
  understood,
} from './format'

describe('money', () => {
  test("grouped by thousands, with its currency's own decimals", () => {
    expect(money('1500.00', 'JPY')).toBe('1,500 JPY')
    expect(money('1234.50', 'CAD')).toBe('1,234.50')
    expect(money('1234567.05', 'EUR')).toBe('1,234,567.05 EUR')
  })

  test('the home currency goes unsaid, unless its code is asked for', () => {
    expect(money('1234.50', 'CAD', { code: true })).toBe('1,234.50 CAD')
    expect(money('4.50', 'CAD')).toBe('4.50')
  })

  test('with no home, an amount says its code', () => {
    expect(money('4.50', 'CAD', { home: null })).toBe('4.50 CAD')
  })

  test('with no home, a part says every code', () => {
    expect(moneyParts('4.50', 'CAD', { home: null }).code).toBe('CAD')
  })

  test('a true minus', () => {
    expect(money('-32.69', 'CAD')).toBe('−32.69')
    expect(money('-1500.00', 'KRW')).toBe('−1,500 KRW')
  })

  test('zero, and the cents a whole currency had before it was whole, are shown as they are', () => {
    expect(money('0.00', 'CAD')).toBe('0.00')
    expect(money('1500.50', 'JPY')).toBe('1,500.5 JPY')
  })

  test('the largest amount a posting can carry keeps every digit', () => {
    expect(money('9999999999.99', 'CAD')).toBe('9,999,999,999.99')
  })

  test('says the code of a currency the ledger did not choose as home', () => {
    expect(money('1500', 'JPY', { home: 'JPY' })).toBe('1,500')
    expect(money('4.50', 'CAD', { home: 'EUR' })).toBe('4.50 CAD')
  })
})

describe('an amount to type again', () => {
  test('the home currency goes bare and ungrouped, as the chip holds it', () => {
    expect(asTyped('1234.50', 'CAD')).toBe('1234.50')
  })

  test('a whole currency drops its zero cents and says its code', () => {
    expect(asTyped('1500.00', 'JPY')).toBe('1500 JPY')
  })

  test('another currency keeps its cents and says its code', () => {
    expect(asTyped('35.00', 'EUR')).toBe('35.00 EUR')
  })

  test('cents a whole currency held before stay shown', () => {
    expect(asTyped('1500.50', 'JPY')).toBe('1500.50 JPY')
  })
})

describe('a figure to type again, its code beside the field', () => {
  test('a yen figure drops its zero cents', () => {
    expect(figureAsTyped('5000.00', 'JPY')).toBe('5000')
  })

  test('a currency with cents keeps them', () => {
    expect(figureAsTyped('27.00', 'USD')).toBe('27.00')
  })
})

describe('a rate, from what was paid and what it bought', () => {
  test('36.20 CAD for 4,000 JPY reads 1 CAD = 110.5 JPY', () => {
    const paid = { amount: '36.20', currency: 'CAD' }
    expect(rateText(paid, { amount: '4000.00', currency: 'JPY' })).toBe('1 CAD = 110.5 JPY')
  })

  test('30 CAD for 20 EUR reads below one: 1 CAD = 0.6667 EUR', () => {
    const paid = { amount: '30.00', currency: 'CAD' }
    expect(rateText(paid, { amount: '20.00', currency: 'EUR' })).toBe('1 CAD = 0.6667 EUR')
  })

  test('rateWords reads one of `from` as so much of `to`: 1 CAD = 0.8 EUR', () => {
    expect(rateWords('CAD', '0.8', 'EUR')).toBe('1 CAD = 0.8 EUR')
  })
})

describe('day', () => {
  test('the day of the week, the day and the month, this year', () => {
    expect(day('2026-11-05', '2026-11-06')).toBe('Thu 5 Nov')
  })

  test("with the year when it isn't this one", () => {
    expect(day('2025-11-05', '2026-11-06')).toBe('Wed 5 Nov 2025')
    expect(day('2026-11-05', '2027-01-02')).toBe('Thu 5 Nov 2026')
  })

  test('in pieces, the year apart for the date list', () => {
    expect(dayParts('2026-11-05')).toEqual({
      weekday: 'Thu',
      day: '5',
      month: 'Nov',
      year: '2026',
    })
  })
})

describe('days since a use', () => {
  const at = Date.UTC(2026, 10, 5, 23, 30)

  test('counts calendar days to today, not hours', () => {
    expect(daysSince(at, '2026-11-05', 'UTC')).toBe(0)
    expect(daysSince(at, '2026-11-06', 'UTC')).toBe(1)
    expect(daysSince(at, '2026-11-15', 'UTC')).toBe(10)
    expect(daysSince(at, '2027-01-01', 'UTC')).toBe(57)
  })

  test("the use's day is where I am", () => {
    expect(daysSince(at, '2026-11-06', 'America/Toronto')).toBe(1)
    expect(daysSince(at, '2026-11-06', 'Asia/Tokyo')).toBe(0)
  })
})

describe('a moment', () => {
  test('the day, the year and the time, in the zone I am in', () => {
    const at = Date.UTC(2026, 10, 5, 12, 40)
    expect(moment(at, 'UTC')).toBe('Thu 5 Nov 2026, 12:40')
    expect(moment(at, 'America/Toronto')).toBe('Thu 5 Nov 2026, 07:40')
  })
})

test('today is the day it is where I am, not in UTC', () => {
  const late = Date.UTC(2026, 9, 30, 3)
  expect(todayIn(late, 'America/Vancouver')).toBe('2026-10-29')
  expect(todayIn(late, 'UTC')).toBe('2026-10-30')
})

// A Wednesday.
const TODAY = '2026-11-04'

test('a day typed the short way goes as its date; what it can’t read goes as typed', () => {
  expect(dayOf('y', TODAY)).toBe('2026-11-03')
  expect(dayOf(' 2026-10-31 ', TODAY)).toBe('2026-10-31')
  expect(dayOf(' next week ', TODAY)).toBe('next week')
  expect(dayOf('', TODAY)).toBe('')
})

test('what the field understood is the date it means, for a Day to show', () => {
  expect(understood('10-31', TODAY)).toBe('2026-10-31')
  expect(understood('-3', TODAY)).toBe('2026-11-01')
  expect(understood('12-25', TODAY)).toBe('2025-12-25')
})

test('nothing typed, or nothing it can read, understands nothing', () => {
  expect(understood('', TODAY)).toBeNull()
  expect(understood('soon', TODAY)).toBeNull()
})

describe('the parts of an amount, for Money', () => {
  test('a spend has no sign; money in has +; a transfer has ⇄', () => {
    expect(moneyParts('16.76', 'CAD')).toEqual({
      sign: null,
      figure: '16.76',
      code: null,
      whole: false,
    })
    expect(moneyParts('40.00', 'CAD', { way: 'in' })).toEqual({
      sign: '+',
      figure: '40.00',
      code: null,
      whole: false,
    })
    expect(moneyParts('200.00', 'CAD', { way: 'between' })).toEqual({
      sign: '⇄',
      figure: '200.00',
      code: null,
      whole: false,
    })
  })

  test('the code apart from the figure, so it can be small and quiet', () => {
    expect(moneyParts('35.00', 'EUR')).toEqual({
      sign: null,
      figure: '35.00',
      code: 'EUR',
      whole: false,
    })
    expect(moneyParts('-32.69', 'CAD', { code: true })).toEqual({
      sign: null,
      figure: '−32.69',
      code: 'CAD',
      whole: false,
    })
  })

  test('a whole currency is whole, so a column holds its cents blank', () => {
    expect(moneyParts('1500.00', 'JPY').whole).toBe(true)
  })

  test('an amount with cents is not whole', () => {
    expect(moneyParts('4.50', 'CAD').whole).toBe(false)
  })

  test("a whole currency's cents from before keep their point, and need no blank", () => {
    expect(moneyParts('1500.50', 'JPY').whole).toBe(false)
  })

  test('the home it is given goes unsaid, and every other code is said', () => {
    expect(moneyParts('4.20', 'EUR', { home: 'EUR' }).code).toBeNull()
    expect(moneyParts('4.20', 'CAD', { home: 'EUR' }).code).toBe('CAD')
  })
})

describe("a day band's day", () => {
  test('today and yesterday say so before the day', () => {
    expect(bandDay(TODAY, TODAY)).toEqual({ lead: 'today', day: 'Wed 4 Nov' })
    expect(bandDay('2026-11-03', TODAY)).toEqual({ lead: 'yesterday', day: 'Tue 3 Nov' })
  })

  test('any other day is the day alone, with its year when it isn’t this one', () => {
    expect(bandDay('2026-11-02', TODAY)).toEqual({ lead: null, day: 'Mon 2 Nov' })
    expect(bandDay('2026-11-05', TODAY)).toEqual({ lead: null, day: 'Thu 5 Nov' })
    expect(bandDay('2025-12-31', '2026-01-01')).toEqual({
      lead: 'yesterday',
      day: 'Wed 31 Dec 2025',
    })
  })
})

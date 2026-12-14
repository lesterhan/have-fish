import { describe, expect, it } from 'vitest'
import {
  add,
  cents,
  format,
  neg,
  parse,
  parseExact,
  parseTyped,
  splitCode,
  sub,
  sum,
} from './money'

describe('parse', () => {
  it('reads canonical amounts', () => {
    expect(parse('12.34')).toBe(1234)
    expect(parse('-12.34')).toBe(-1234)
    expect(parse('0.00')).toBe(0)
    expect(parse('9999999999.99')).toBe(999999999999)
  })

  it('reads every other way of writing a number', () => {
    expect(parse('5')).toBe(500)
    expect(parse('5.')).toBe(500)
    expect(parse('.5')).toBe(50)
    expect(parse('+5')).toBe(500)
    expect(parse(' 5 ')).toBe(500)
    expect(parse('007.10')).toBe(710)
    expect(parse('1e3')).toBe(100000)
    expect(parse('1.5E-1')).toBe(15)
    expect(parse('-2.5e+2')).toBe(-25000)
    expect(parse(String(0.1 + 0.2))).toBe(30)
  })

  // The same values the current app's database stored for these strings, so a ledger
  // carried over from it rounds the same.
  it('rounds to the cent, half away from zero', () => {
    expect(parse('12.345')).toBe(1235)
    expect(parse('-12.345')).toBe(-1235)
    expect(parse('12.3449999')).toBe(1234)
    expect(parse('0.005')).toBe(1)
    expect(parse('0.004')).toBe(0)
    expect(parse('1e-7')).toBe(0)
    expect(parse('9999999999.994')).toBe(999999999999)
  })

  it('never answers negative zero', () => {
    expect(Object.is(parse('-0.001'), 0)).toBe(true)
    expect(Object.is(parse('-0'), 0)).toBe(true)
  })

  it('refuses what is not a number', () => {
    for (const s of ['', ' ', '.', '-', 'abc', 'NaN', 'Infinity', '-Infinity', '1,000.00']) {
      expect(parse(s)).toBeNull()
    }
    for (const s of ['--5.00', '5.00.1', '5e', 'e5', '$5', '5 00', '0x10']) {
      expect(parse(s)).toBeNull()
    }
  })

  it('refuses an amount past the limit', () => {
    expect(parse('10000000000')).toBeNull()
    expect(parse('-10000000000')).toBeNull()
    expect(parse('9999999999.995')).toBeNull()
    expect(parse('1e10')).toBeNull()
    expect(parse('1e999999')).toBeNull()
    expect(parse('1e-999999')).toBe(0)
  })
})

describe('parseExact', () => {
  it('reads an amount at the cent, either sign', () => {
    expect(parseExact('12.34')).toBe(1234)
    expect(parseExact('-12.34')).toBe(-1234)
  })

  it('reads zeros past the cent as nothing', () => {
    expect(parseExact('10.000')).toBe(1000)
    expect(parseExact('-10.000')).toBe(-1000)
    expect(parseExact('0.10000')).toBe(10)
  })

  it('refuses a digit past the cent that parse rounds away', () => {
    const pastTheCent = [
      '10.004',
      '-10.004',
      '12.345',
      '12.3449999',
      '10.0004',
      '-10.0001',
      '12.30001',
    ]
    expect(pastTheCent.map(parse)).toEqual([1000, -1000, 1235, 1234, 1000, -1000, 1230])
    expect(pastTheCent.map(parseExact)).toEqual(pastTheCent.map(() => null))
  })

  it('refuses an amount under a cent rather than reading it as 0', () => {
    const underACent = ['0.005', '-0.001', '1e-7', '1e-999999', '0.00010', '10e-5']
    expect(underACent.map(parse)).toEqual([1, 0, 0, 0, 0, 0])
    expect(underACent.map(parseExact)).toEqual(underACent.map(() => null))
  })

  it('counts places on the value after the exponent, not in the text', () => {
    expect(parseExact('1.234e1')).toBe(1234)
    expect(parseExact('1234e-2')).toBe(1234)
    expect(parseExact('1.2345e1')).toBeNull()
    expect(parseExact('12345e-3')).toBeNull()
  })

  it('reads the limit with zeros past it, and refuses it with a digit', () => {
    expect(parse('9999999999.994')).toBe(999999999999)
    expect(parseExact('9999999999.990')).toBe(999999999999)
    expect(parseExact('9999999999.994')).toBeNull()
  })

  it('reads a zero with either sign as 0, never -0', () => {
    expect(Object.is(parseExact('-0.000'), 0)).toBe(true)
    expect(parseExact('0')).toBe(0)
  })

  it('refuses what parse refuses: not a number, or past the limit', () => {
    for (const s of ['', '.', 'abc', 'NaN', 'Infinity', '1,000.00', '5.00.1']) {
      expect(parse(s)).toBeNull()
      expect(parseExact(s)).toBeNull()
    }
    for (const s of ['10000000000', '9999999999.995', '1e999999']) {
      expect(parse(s)).toBeNull()
      expect(parseExact(s)).toBeNull()
    }
  })
})

describe('parseTyped', () => {
  it.each([
    ['1,234.56', 123456],
    ['12,345', 1234500],
    ['-1,000,000.5', -100000050],
    [' 1,234 ', 123400],
    ['4.50', 450],
    ['1234.56', 123456],
    ['.5', 50],
  ])('%j is %i cents', (typed, cents) => {
    expect(parseTyped(typed)).toBe(cents)
  })

  it.each(['4,50', '1,23', '12,3456', ',123', '1,234,5', '1.234,56', 'abc', ''])(
    '%j is not an amount',
    (typed) => {
      expect(parseTyped(typed)).toBeNull()
    },
  )
})

describe('splitCode', () => {
  it('splits the code after the amount and puts it in capitals', () => {
    expect(splitCode('1500 jpy')).toEqual({ amount: '1500', currency: 'JPY' })
  })

  it('splits a code typed with no space', () => {
    expect(splitCode('1500jpy')).toEqual({ amount: '1500', currency: 'JPY' })
  })

  it('keeps the grouping in the amount', () => {
    expect(splitCode('1,500 JPY')).toEqual({ amount: '1,500', currency: 'JPY' })
  })

  it('takes the spaces around the amount and the code off', () => {
    expect(splitCode('  1500  jpy  ')).toEqual({ amount: '1500', currency: 'JPY' })
  })

  it('gives no currency and the text untrimmed when no code is typed', () => {
    expect(splitCode(' 4.50')).toStrictEqual({ amount: ' 4.50' })
  })

  it('takes any run of letters as the code', () => {
    expect(splitCode('12 euro')).toEqual({ amount: '12', currency: 'EURO' })
  })

  it('takes letters alone as a code with no amount', () => {
    expect(splitCode('jpy')).toEqual({ amount: '', currency: 'JPY' })
  })

  it('takes no code typed before the amount', () => {
    expect(splitCode('jpy 1500')).toStrictEqual({ amount: 'jpy 1500' })
  })

  it('takes no letter inside the number as a code', () => {
    expect(splitCode('1e3')).toStrictEqual({ amount: '1e3' })
  })

  it('takes no symbol as a code', () => {
    expect(splitCode('¥1500')).toStrictEqual({ amount: '¥1500' })
  })
})

describe('format', () => {
  it('writes two places, with a leading zero and a sign only when negative', () => {
    expect(format(1234)).toBe('12.34')
    expect(format(-1234)).toBe('-12.34')
    expect(format(5)).toBe('0.05')
    expect(format(-5)).toBe('-0.05')
    expect(format(0)).toBe('0.00')
    expect(format(-0)).toBe('0.00')
    expect(format(100)).toBe('1.00')
  })

  it('refuses a fraction of a cent or a number past exact integers', () => {
    expect(() => format(1.5)).toThrow(RangeError)
    expect(() => format(Number.NaN)).toThrow(RangeError)
    expect(() => format(2 ** 53)).toThrow(RangeError)
  })

  it('names the fault, never the cents, in a thrown message', () => {
    expect(() => format(452107.5)).toThrow(/^cents are not a whole number$/)
    expect(() => format(2 ** 53)).toThrow(/^cents are not a whole number$/)
  })
})

describe('arithmetic', () => {
  it('adds without float error', () => {
    expect(sum(['0.10', '0.20'])).toBe('0.30')
    expect(add('0.10', '0.20')).toBe('0.30')
    expect(sum(Array.from({ length: 10 }, () => '0.10'))).toBe('1.00')
  })

  it('subtracts and negates', () => {
    expect(sub('0.30', '0.10')).toBe('0.20')
    expect(sub('0.10', '0.30')).toBe('-0.20')
    expect(neg('12.50')).toBe('-12.50')
    expect(neg('-12.50')).toBe('12.50')
    expect(neg('0.00')).toBe('0.00')
  })

  it('sums nothing to zero and a balanced set to exactly zero', () => {
    expect(sum([])).toBe('0.00')
    expect(sum(['100.00', '-33.33', '-33.33', '-33.34'])).toBe('0.00')
  })

  // A balance can pass the limit even though no posting does; a sum is bounded only by
  // exact integers.
  it('sums past what one posting could hold', () => {
    expect(sum(['9999999999.99', '9999999999.99'])).toBe('19999999999.98')
  })

  it('throws on something that was never an amount, rather than guessing', () => {
    expect(() => sum(['1.00', 'NaN'])).toThrow(RangeError)
    expect(() => add('1.00', '')).toThrow(RangeError)
  })
})

describe('cents', () => {
  it('reads an accepted amount', () => {
    expect(cents('-12.35')).toBe(-1235)
    expect(cents('0.00')).toBe(0)
  })

  it('throws on something that is not an amount', () => {
    expect(() => cents('abc')).toThrow(RangeError)
  })

  it('names the fault, never the amount, in a thrown message', () => {
    expect(() => cents('4521.07 CAD')).toThrow(/^not an amount$/)
    expect(() => cents('')).toThrow(/^not an amount$/)
  })
})

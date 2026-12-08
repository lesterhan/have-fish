import { describe, expect, test } from 'vitest'
import { HOME_CURRENCY } from '../../../shared/currency'
import {
  ANY,
  accountFieldOf,
  CHOOSE,
  costAsked,
  costSaid,
  lockOf,
  owes,
  refusalOn,
  sentOf,
  startCurrency,
  startingCurrency,
} from './accounts'

describe('startingCurrency', () => {
  test('cash holds any; a bank account, a card and a loan start at the home currency', () => {
    expect(startingCurrency('cash', 'EUR')).toBe(ANY)
    for (const kind of ['bank', 'card', 'loan'] as const) {
      expect(startingCurrency(kind, 'EUR')).toBe('EUR')
    }
  })

  test('with no home currency, a bank account, a card and a loan open on Choose a currency', () => {
    for (const kind of ['bank', 'card', 'loan'] as const) {
      expect(startingCurrency(kind, null)).toBe(CHOOSE)
    }
  })

  test('with no home currency, cash still holds any', () => {
    expect(startingCurrency('cash', null)).toBe(ANY)
  })
})

describe('lockOf', () => {
  test('any is null, and a currency is itself', () => {
    expect(lockOf(ANY)).toBeNull()
    expect(lockOf('EUR')).toBe('EUR')
  })
})

describe('startCurrency', () => {
  test('the account’s; for one that holds any, the home currency', () => {
    expect(startCurrency('USD', '200', 'EUR')).toBe('USD')
    expect(startCurrency(ANY, '200', 'EUR')).toBe('EUR')
    expect(startCurrency(null, '200', 'EUR')).toBe('EUR')
  })

  test('a code typed after the amount, before the account’s or the home one', () => {
    expect(startCurrency(ANY, '50 eur', 'CAD')).toBe('EUR')
    expect(startCurrency('USD', '50 EUR', 'CAD')).toBe('EUR')
  })

  test('letters that are no currency yet are no code: 50 E is the home currency', () => {
    expect(startCurrency(ANY, '50 E', 'CAD')).toBe('CAD')
  })

  test.each([null, ANY, CHOOSE])(
    'with no code, none kept and no home currency, %j has none',
    (currency) => {
      expect(startCurrency(currency, '50', null)).toBeNull()
    },
  )
})

describe('owes', () => {
  test('a card and a loan are owed; cash and a bank account are had', () => {
    expect(['cash', 'bank', 'card', 'loan'].map((k) => owes(k as 'cash'))).toEqual([
      false,
      false,
      true,
      true,
    ])
  })
})

describe('costAsked', () => {
  test('a start in another currency than the home one asks what it cost', () => {
    expect(costAsked('EUR', 'CAD')).toBe(true)
  })

  test('a start in the home currency asks nothing', () => {
    expect(costAsked('CAD', 'CAD')).toBe(false)
  })

  test('with no home currency, nothing asks: there is none to say a cost in', () => {
    expect(costAsked('EUR', null)).toBe(false)
  })
})

describe('costSaid', () => {
  test('what was typed, where a start in another currency was given', () => {
    expect(costSaid('EUR', '200', '300', 'CAD')).toBe('300')
  })

  test.each([HOME_CURRENCY, ANY])(
    'nothing, for a cost typed and left behind when the currency became %s',
    (currency) => {
      expect(costSaid(currency, '200', '300', HOME_CURRENCY)).toBe('')
    },
  )

  test('nothing, for a cost typed and left behind when the amount was emptied', () => {
    expect(costSaid('EUR', '  ', '300', 'CAD')).toBe('')
  })

  test.each(['0', '0.00'])(
    'nothing, for a zero start with a cost typed: %j has nothing to cost',
    (start) => {
      expect(costSaid('EUR', start, '300', 'CAD')).toBe('')
    },
  )

  test('nothing, for a start that is not an amount: its own refusal is the one to show', () => {
    expect(costSaid('EUR', 'lots', '300', 'CAD')).toBe('')
  })

  test('what was typed, where the start was typed with another code than the home one', () => {
    expect(costSaid(ANY, '50 EUR', '75', 'CAD')).toBe('75')
  })

  test('nothing, with no home currency to say it in', () => {
    expect(costSaid('EUR', '200', '300', null)).toBe('')
  })
})

describe('accountFieldOf', () => {
  test('a starting balance that isn’t an amount, or is one too many, shows under it', () => {
    expect(accountFieldOf({ ok: false, error: 'AMOUNT_INVALID', detail: { amount: 'x' } })).toBe(
      'start',
    )
    const yen = { amount: '1.5', currency: 'JPY' }
    expect(accountFieldOf({ ok: false, error: 'AMOUNT_TOO_PRECISE', detail: yen })).toBe('start')
    expect(
      accountFieldOf({ ok: false, error: 'ACCOUNT_ALREADY_STARTED', detail: { accountId: 'a' } }),
    ).toBe('start')
    const long = { path: 'start', issue: 'too_big' }
    expect(accountFieldOf({ ok: false, error: 'INPUT_MALFORMED', detail: long })).toBe('start')
  })

  test('a refusal about the name shows under it', () => {
    expect(accountFieldOf({ ok: false, error: 'ACCOUNT_NAME_EMPTY', detail: undefined })).toBe(
      'name',
    )
    expect(
      accountFieldOf({ ok: false, error: 'ACCOUNT_NAME_TAKEN', detail: { name: 'visa' } }),
    ).toBe('name')
    expect(accountFieldOf({ ok: false, error: 'PATH_INVALID', detail: { path: 'a::b' } })).toBe(
      'name',
    )
    const text = { path: 'path', issue: 'invalid_format' }
    expect(accountFieldOf({ ok: false, error: 'DOCUMENT_MALFORMED', detail: text })).toBe('name')
  })

  test('anything else shows under the button', () => {
    expect(accountFieldOf({ ok: false, error: 'UNEXPECTED', detail: undefined })).toBe('form')
    const kind = { path: 'kind', issue: 'invalid_value' }
    expect(accountFieldOf({ ok: false, error: 'INPUT_MALFORMED', detail: kind })).toBe('form')
  })

  test('a cost that isn’t an amount shows under it', () => {
    expect(accountFieldOf({ ok: false, error: 'COST_INVALID', detail: { cost: 'lots' } })).toBe(
      'cost',
    )
  })

  test('a cost too long for its field shows under it', () => {
    const long = { path: 'cost', issue: 'too_big' }
    expect(accountFieldOf({ ok: false, error: 'INPUT_MALFORMED', detail: long })).toBe('cost')
  })

  test('a cost with nothing to cost shows under the button', () => {
    expect(
      accountFieldOf({ ok: false, error: 'START_NOT_COSTABLE', detail: { accountId: 'a' } }),
    ).toBe('form')
  })

  test('a start in no currency, an unknown one or not the account’s shows under it', () => {
    const locked = { accountId: 'a', currency: 'EUR', locked: 'USD' }
    expect(accountFieldOf({ ok: false, error: 'CURRENCY_MISSING', detail: undefined })).toBe(
      'start',
    )
    expect(
      accountFieldOf({ ok: false, error: 'UNSUPPORTED_CURRENCY', detail: { currency: 'EURO' } }),
    ).toBe('start')
    expect(
      accountFieldOf({ ok: false, error: 'ACCOUNT_CURRENCY_LOCKED', detail: locked }),
    ).toBe('start')
  })
})

describe('sentOf', () => {
  const typed = {
    name: 'wise',
    kind: 'bank',
    currency: 'EUR',
    start: '200',
    cost: '300',
  } as const

  test('folded away, it says no start and no cost', () => {
    expect(sentOf(typed, false, 'CAD')).toEqual({ ...typed, start: '', cost: '' })
  })

  test('open, it says the start and its cost', () => {
    expect(sentOf(typed, true, 'CAD')).toEqual(typed)
  })

  test('open, a cost where none is asked is dropped', () => {
    expect(sentOf({ ...typed, currency: 'CAD' }, true, 'CAD')).toEqual({
      ...typed,
      currency: 'CAD',
      cost: '',
    })
  })
})

describe('refusalOn', () => {
  const unchosen = { field: 'currency' as const, words: 'Choose its currency' }

  test('the words of a refusal about the field', () => {
    expect(refusalOn(unchosen, 'currency')).toBe('Choose its currency')
  })

  test('nothing for another field, or none', () => {
    expect(refusalOn(unchosen, 'name', true)).toBeNull()
    expect(refusalOn(null, 'currency')).toBeNull()
  })

  test('a refusal of the whole form shows on the field that takes it', () => {
    const whole = { field: 'form' as const, words: 'Something went wrong. Try again.' }

    expect(refusalOn(whole, 'name', true)).toBe('Something went wrong. Try again.')
    expect(refusalOn(whole, 'currency')).toBeNull()
  })
})

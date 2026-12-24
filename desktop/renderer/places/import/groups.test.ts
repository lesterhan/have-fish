// The Import place's groups: what a closed group's line says and when it may not close.

import { describe, expect, test } from 'vitest'
import { copy } from '../../../copy'
import { mustOpen, summaryOf } from './groups'

const currencies = copy.imports.groups.currencies
const direction = copy.imports.groups.direction
const status = copy.imports.groups.status
const picked = copy.imports.groups.picked

describe('the line a group shows', () => {
  test('summaryOf names a group alone when nothing is picked', () => {
    expect(summaryOf('currencies', {})).toBe(currencies)
  })

  test('summaryOf treats Currency at None as no pick', () => {
    expect(summaryOf('currencies', { currency: null })).toBe(currencies)
  })

  test('summaryOf lists Currency and Fee in COLUMNS order', () => {
    expect(summaryOf('currencies', { fee: 'Charge', feeOn: 'top', currency: 'Currency' })).toBe(
      picked(currencies, [copy.imports.columns.currency, copy.imports.columns.fee]),
    )
  })

  test('summaryOf lists every currencies pick in COLUMNS order', () => {
    expect(
      summaryOf('currencies', {
        paid: 'Got',
        paidIn: 'Got in',
        fee: 'Charge',
        feeIn: 'Charge in',
        currency: 'Currency',
      }),
    ).toBe(
      picked(currencies, [
        copy.imports.columns.currency,
        copy.imports.columns.paid,
        copy.imports.columns.paidIn,
        copy.imports.columns.fee,
        copy.imports.columns.feeIn,
      ]),
    )
  })

  test('summaryOf lists Paid there alone when Paid there in is at None', () => {
    expect(summaryOf('currencies', { paid: 'Got' })).toBe(
      picked(currencies, [copy.imports.columns.paid]),
    )
  })

  test('summaryOf lists In or out alone and leaves its words out', () => {
    expect(summaryOf('direction', { direction: 'Type', outWord: 'OUT', inWord: 'IN' })).toBe(
      picked(direction, [copy.imports.columns.direction]),
    )
  })

  test('summaryOf lists Status alone and leaves its sorts out', () => {
    expect(summaryOf('status', { status: 'State', sorts: [{ word: 'DONE', went: true }] })).toBe(
      picked(status, [copy.imports.columns.status]),
    )
  })

  test('summaryOf leaves the first line’s picks out of every group', () => {
    expect(
      summaryOf('direction', { date: 'Date', amount: 'Amount', description: 'Description' }),
    ).toBe(direction)
  })
})

describe('when a group may not close', () => {
  test('mustOpen holds currencies open while The fee is waits', () => {
    expect(mustOpen('currencies', { fee: 'Charge' }, [])).toBe(true)
    expect(mustOpen('currencies', { fee: 'Charge', feeOn: 'top' }, [])).toBe(false)
  })

  test('mustOpen does not hold currencies open for Paid there alone', () => {
    expect(mustOpen('currencies', { paid: 'Got' }, [])).toBe(false)
  })

  test('mustOpen holds a group named in holds, and not another group', () => {
    expect(mustOpen('direction', {}, ['direction'])).toBe(true)
    expect(mustOpen('currencies', {}, ['direction'])).toBe(false)
    expect(mustOpen('direction', {}, [])).toBe(false)
  })

  test('mustOpen holds direction open while In or out waits for a word', () => {
    expect(mustOpen('direction', { direction: 'Type' }, [])).toBe(true)
    expect(mustOpen('direction', { direction: 'Type', outWord: 'OUT' }, [])).toBe(true)
    expect(mustOpen('direction', { direction: 'Type', outWord: 'OUT', inWord: null }, [])).toBe(
      false,
    )
  })

  test('mustOpen holds status open while a status word waits', () => {
    expect(mustOpen('status', { status: 'State' }, [])).toBe(true)
    expect(
      mustOpen(
        'status',
        {
          status: 'State',
          sorts: [
            { word: 'DONE', went: true },
            { word: 'HELD', went: null },
          ],
        },
        [],
      ),
    ).toBe(true)
    expect(
      mustOpen(
        'status',
        {
          status: 'State',
          sorts: [
            { word: 'DONE', went: true },
            { word: 'HELD', went: false },
          ],
        },
        [],
      ),
    ).toBe(false)
  })
})

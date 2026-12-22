// The rows each statement layout writes, and the CSV text it makes, from one seed and day.

import { addDays } from '@have-fish/core/calendar-date'
import { format } from '@have-fish/core/money'
import { rngFrom } from './random'

export type SeedFile = { name: string; text: string }

const SHOPS = [
  'Cedar Cafe',
  'Northside Grocer',
  'Harbour Books',
  'Maple Hardware',
  'Fenwick Bakery',
  'Lantern Restaurant',
  'Orchard Market',
  'Tidewater Sports',
  'Brightline Transit',
  'Juniper Pharmacy',
]

const TOWNS = ['FENWICK', 'MARLOWE', 'ASHBY', 'DALTON', 'QUARRY']
const HOLDER = 'Rowan Fields'
const CATEGORIES = ['Dining', 'Groceries', 'Books', 'Home', 'Transit']
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** A signed amount in the statements' style: `-27.0`, `-4.75`, `1234.5`. */
export function bankMoney(c: number): string {
  const fixed = (Math.abs(c) / 100).toFixed(2)
  const short = fixed.endsWith('0') ? fixed.slice(0, -1) : fixed
  return `${c < 0 ? '-' : ''}${short}`
}

export function dayFirstDate(date: string): string {
  const [year = '', month = '', day = ''] = date.split('-')
  const name = MONTHS[Number(month) - 1] ?? ''
  return `${day.padStart(2, '0')} ${name} ${year}`
}

const quoteAll = (cells: readonly string[]) =>
  cells.map((cell) => `"${cell.replaceAll('"', '""')}"`).join(',')

const plain = (cells: readonly string[]) => {
  for (const cell of cells) {
    if (cell.includes(',') || cell.includes('"')) throw new Error(`unquoted cell holds ${cell}`)
  }
  return cells.join(',')
}

const cardPaymentCents = 16_500
const cardPaymentDay = (today: string) => addDays(today, -12)
export const chequingStartDay = (today: string) => addDays(today, -73)
export const chequingFirstEnd = (today: string) => addDays(today, -35)
export const chequingSecondStart = (today: string) => addDays(today, -39)
const twinsDay = (today: string) => addDays(today, -37)

export type BankRow = {
  date: string
  code: string
  description: string
  cents: number
  balance: number
}

export function chequingRows(seed: string, today: string, start: number): BankRow[] {
  const rng = rngFrom(`${seed}:statements:chequing`)
  const events: { date: string; code: string; description: string; cents: number }[] = []
  const add = (date: string, code: string, description: string, cents: number) =>
    events.push({ date, code, description, cents })

  add(addDays(today, -70), 'INT', 'Interest Paid', 37)
  add(addDays(today, -66), 'AFT_IN', 'Payroll Deposit', 212_640)
  add(addDays(today, -55), 'AFT_OUT', 'Wise top-up', -8_000)
  add(addDays(today, -51), 'AFT_IN', 'Payroll Deposit', 212_640)
  add(addDays(today, -30), 'INT', 'Interest Paid', 54)
  add(addDays(today, -26), 'AFT_IN', 'Payroll Deposit', 212_640)
  add(addDays(today, -22), 'AFT_OUT', 'Wise top-up', -9_000)
  add(cardPaymentDay(today), 'AFT_OUT', 'Card Payment', -cardPaymentCents)
  add(addDays(today, -9), 'AFT_IN', 'Payroll Deposit', 212_640)
  add(addDays(today, -3), 'INT', 'Interest Paid', 41)

  for (let date = chequingStartDay(today); date <= today; date = addDays(date, 1)) {
    if (date === twinsDay(today)) {
      add(date, 'SPEND', 'Cedar Cafe', -540)
      add(date, 'SPEND', 'Cedar Cafe', -540)
      continue
    }
    const count = rng.int(0, 2)
    for (let i = 0; i < count; i++) {
      add(date, 'SPEND', rng.pick(SHOPS), -rng.cents(3.25, 46.8))
    }
  }
  events.sort((a, b) => a.date.localeCompare(b.date))
  let balance = start
  return events.map((event) => {
    balance += event.cents
    if (balance < 0) throw new Error(`chequing goes below zero on ${event.date}`)
    return { ...event, balance }
  })
}

export type CardRow = { date: string; description: string; cents: number }

export function cardRows(seed: string, today: string): CardRow[] {
  const rng = rngFrom(`${seed}:statements:card`)
  const rows: CardRow[] = []
  for (let i = 0; i < 11; i++) {
    const date = addDays(today, -(31 - i * 2))
    rows.push({ date, description: rng.pick(SHOPS), cents: -rng.cents(4.25, 96.4) })
  }
  rows.push({ date: addDays(today, -19), description: 'Harbour Books Refund', cents: 2_380 })
  rows.push({ date: cardPaymentDay(today), description: 'Card Payment', cents: cardPaymentCents })
  return rows.sort((a, b) => b.date.localeCompare(a.date))
}

export type WiseCurrency = 'CAD' | 'EUR' | 'CZK'

export type WiseRow = { date: string; description: string; cents: number; currency: WiseCurrency }

export function wiseRows(seed: string, today: string): WiseRow[] {
  const rng = rngFrom(`${seed}:statements:wise-simple`)
  const plan: { currency: WiseCurrency; offset: number; positive?: boolean }[] = [
    { currency: 'CAD', offset: -31 },
    { currency: 'EUR', offset: -28 },
    { currency: 'CZK', offset: -26 },
    { currency: 'CZK', offset: -21 },
    { currency: 'CAD', offset: -19 },
    { currency: 'EUR', offset: -16 },
    { currency: 'CZK', offset: -8 },
    { currency: 'CAD', offset: -7 },
    { currency: 'EUR', offset: -6, positive: true },
  ]
  return plan
    .map(({ currency, offset, positive }) => ({
      date: addDays(today, offset),
      description: positive ? `${rng.pick(SHOPS)} Refund` : rng.pick(SHOPS),
      cents: positive ? rng.cents(8.5, 28.4) : -rng.cents(5.2, 68.9),
      currency,
    }))
    .sort((a, b) => a.date.localeCompare(b.date))
}

export type DayFirstRow = { date: string; processed: string; description: string; cents: number }

export function dayFirstRows(seed: string, today: string): DayFirstRow[] {
  const rng = rngFrom(`${seed}:statements:day-first`)
  const rows: DayFirstRow[] = []
  for (let i = 0; i < 8; i++) {
    const date = addDays(today, -(33 - i * 3))
    const processed = addDays(date, rng.int(0, 2))
    const description = `${rng.pick(SHOPS).toUpperCase()} ${rng.pick(TOWNS)}`
    rows.push({
      date,
      processed,
      description,
      cents: rng.cents(2.5, 88.2),
    })
  }
  return rows.sort((a, b) => b.date.localeCompare(a.date))
}

export type PositiveRow = { date: string; posted: string; details: string; cents: number }

export function positiveRows(seed: string, today: string): PositiveRow[] {
  const rng = rngFrom(`${seed}:statements:positive`)
  const rows: PositiveRow[] = []
  for (let i = 0; i < 8; i++) {
    const date = addDays(today, -(34 - i * 3))
    rows.push({
      date,
      posted: addDays(date, rng.int(0, 2)),
      details: rng.pick(SHOPS),
      cents: rng.cents(3.75, 92.1),
    })
  }
  return rows.sort((a, b) => b.date.localeCompare(a.date))
}

export type HistoryRow = {
  id: string
  date: string
  created: string
  finished: string
  feeCents: number
  sourceCents: number
  targetCents: number
  targetCurrency: 'EUR' | 'CZK'
  targetName: string
  rate: string
  category: string
}

/** `rate` written with sixteen decimals, padding its own digits rather than a float's. */
function padRate(rate: string): string {
  const [whole = '0', frac = ''] = rate.split('.')
  return `${whole}.${frac.padEnd(16, '0')}`
}

export function historyRows(seed: string, today: string): HistoryRow[] {
  const rng = rngFrom(`${seed}:statements:wise-history`)
  const plan: {
    offset: number
    sourceCents: number
    feeCents: number
    rate: string
    target: 'EUR' | 'CZK'
  }[] = [
    { offset: -28, sourceCents: 8_316, feeCents: 47, rate: '0.68319', target: 'EUR' },
    { offset: -23, sourceCents: 11_240, feeCents: 63, rate: '16.5127', target: 'CZK' },
    { offset: -16, sourceCents: 4_725, feeCents: 29, rate: '0.69482', target: 'EUR' },
    { offset: -11, sourceCents: 21_380, feeCents: 121, rate: '16.3849', target: 'CZK' },
    { offset: -6, sourceCents: 6_480, feeCents: 37, rate: '0.67845', target: 'EUR' },
  ]
  const ids = [41027, 41042, 41058, 41071, 41086]
  const times = ['09:12:48', '10:04:17', '13:27:36', '15:41:09', '18:03:52']
  return plan
    .map((row, i) => {
      const date = addDays(today, row.offset)
      const time = times[i] ?? '09:12:48'
      const rate = padRate(row.rate)
      return {
        id: `CARD_TRANSACTION-${ids[i] ?? 0}`,
        date,
        created: `${date} ${time}`,
        finished: `${date} ${time}`,
        feeCents: row.feeCents,
        sourceCents: row.sourceCents,
        targetCents: Math.round(row.sourceCents * Number(rate)),
        targetCurrency: row.target,
        targetName: rng.pick(SHOPS),
        rate,
        category: rng.pick(CATEGORIES),
      }
    })
    .sort((a, b) => b.date.localeCompare(a.date))
}

export function chequingText(rows: readonly BankRow[]): string {
  const lines = [quoteAll(['date', 'transaction', 'description', 'amount', 'balance', 'currency'])]
  for (const row of rows) {
    lines.push(
      quoteAll([
        row.date,
        row.code,
        row.description,
        bankMoney(row.cents),
        bankMoney(row.balance),
        'CAD',
      ]),
    )
  }
  return `${lines.join('\n')}\n`
}

export function cardText(rows: readonly CardRow[]): string {
  const lines = ['Date,Description,Amount']
  for (const row of rows) lines.push(plain([row.date, row.description, format(row.cents)]))
  return `${lines.join('\n')}\n`
}

export function wiseText(rows: readonly WiseRow[]): string {
  const lines = ['Date,Description,Amount,Currency']
  for (const row of rows) {
    lines.push(plain([row.date, row.description, format(row.cents), row.currency]))
  }
  return `${lines.join('\n')}\n`
}

export function dayFirstText(rows: readonly DayFirstRow[]): string {
  const lines = ['Date,Date Processed,Description,Amount']
  for (const row of rows) {
    lines.push(
      plain([
        dayFirstDate(row.date),
        dayFirstDate(row.processed),
        row.description,
        format(row.cents),
      ]),
    )
  }
  return `${lines.join('\n')}\n`
}

export function positiveText(rows: readonly PositiveRow[]): string {
  const lines = [
    quoteAll(['transaction_date', 'post_date', 'type', 'details', 'amount', 'currency']),
  ]
  for (const row of rows) {
    lines.push(quoteAll([row.date, row.posted, 'Purchase', row.details, format(row.cents), 'CAD']))
  }
  return `${lines.join('\n')}\n`
}

const HISTORY_HEADER = [
  'ID',
  'Status',
  'Direction',
  'Created on',
  'Finished on',
  'Source fee amount',
  'Source fee currency',
  'Target fee amount',
  'Target fee currency',
  'Source name',
  'Source amount (after fees)',
  'Source currency',
  'Target name',
  'Target amount (after fees)',
  'Target currency',
  'Exchange rate',
  'Reference',
  'Batch',
  'Created by',
  'Category',
  'Note',
]

function historyCell(column: string, value: string): string {
  if (value === '') return ''
  const special = column === 'ID' || column === 'Created on' || column === 'Finished on'
  if (special || value.includes(' ') || value.includes(',')) {
    return `"${value.replaceAll('"', '""')}"`
  }
  return value
}

export function historyText(rows: readonly HistoryRow[]): string {
  const header = HISTORY_HEADER.map((name) =>
    name.includes(' ') || name.includes(',') ? `"${name}"` : name,
  ).join(',')
  const lines = [header]
  for (const row of rows) {
    const cells = [
      row.id,
      'COMPLETED',
      'OUT',
      row.created,
      row.finished,
      format(row.feeCents),
      'CAD',
      '',
      '',
      HOLDER,
      format(row.sourceCents),
      'CAD',
      row.targetName,
      format(row.targetCents),
      row.targetCurrency,
      row.rate,
      '',
      '',
      HOLDER,
      row.category,
      '',
    ]
    lines.push(cells.map((value, i) => historyCell(HISTORY_HEADER[i] ?? '', value)).join(','))
  }
  return `${lines.join('\n')}\n`
}

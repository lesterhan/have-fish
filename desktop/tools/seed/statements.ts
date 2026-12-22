// A fresh ledger and seven made-up statement files beside their guide, for walking the import by
// hand and seeing what each layout does today.

import { addDays } from '@have-fish/core/calendar-date'
import { format } from '@have-fish/core/money'
import type { StatementRow } from '@have-fish/core/statement'
import { accounts as accountWords } from '../../copy/accounts'
import { imports as importWords } from '../../copy/imports'
import { Book, type BookOptions } from './book'
import { money } from './guide'
import { CHEQUING, OPENING_PATH, VISA, wise } from './moves'
import { type Rng, rngFrom } from './random'
import { type WalkAccount, type WalkStep, walk } from './walk'

export type SeedFile = { name: string; text: string }

export type StatementAccount = {
  path: string
  name: string
  kind: 'bank' | 'card'
  currency: string
  /** In the ledger's sign: the card's owed below zero. */
  start: number
}

export const STATEMENT_ACCOUNTS: readonly StatementAccount[] = [
  { path: CHEQUING, name: 'bank:chequing', kind: 'bank', currency: 'CAD', start: 248_760 },
  { path: VISA, name: 'visa', kind: 'card', currency: 'CAD', start: -31_245 },
  { path: wise('CAD'), name: 'wise:cad', kind: 'bank', currency: 'CAD', start: 84_520 },
  { path: wise('CZK'), name: 'wise:czk', kind: 'bank', currency: 'CZK', start: 512_000 },
  { path: wise('EUR'), name: 'wise:eur', kind: 'bank', currency: 'EUR', start: 23_640 },
]

export type ToComeRow = {
  account: string
  date: string
  description: string
  /** The ledger's signed decimal. */
  amount: string
  /** The account's signed balance after this row, as the ledger holds it. */
  balance: string
}

export type ToCome = {
  dayFirst: ToComeRow[]
  positive: ToComeRow[]
  history: ToComeRow[]
}

export type Statements = {
  book: Book
  start: string
  files: SeedFile[]
  guide: string
  toCome: ToCome
}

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

function pickCents(rng: Rng, min: number, max: number): number {
  return rng.cents(min, max)
}

/** A signed amount in the statements' style: `-27.0`, `-4.75`, `1234.5`. */
export function bankMoney(c: number): string {
  const fixed = (Math.abs(c) / 100).toFixed(2)
  const short = fixed.endsWith('0') ? fixed.slice(0, -1) : fixed
  return `${c < 0 ? '-' : ''}${short}`
}

function dayFirstDate(date: string): string {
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
const chequingStartDay = (today: string) => addDays(today, -73)
const chequingFirstEnd = (today: string) => addDays(today, -35)
const chequingSecondStart = (today: string) => addDays(today, -39)
const twinsDay = (today: string) => addDays(today, -37)

type BankRow = { date: string; code: string; description: string; cents: number; balance: number }

function chequingRows(seed: string, today: string): BankRow[] {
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
      add(date, 'SPEND', rng.pick(SHOPS), -pickCents(rng, 3.25, 46.8))
    }
  }
  events.sort((a, b) => a.date.localeCompare(b.date))
  const chequing = STATEMENT_ACCOUNTS.find((account) => account.path === CHEQUING)
  if (chequing === undefined) throw new Error('no chequing account')
  let balance = chequing.start
  return events.map((event) => {
    balance += event.cents
    if (balance < 0) throw new Error(`chequing goes below zero on ${event.date}`)
    return { ...event, balance }
  })
}

type CardRow = { date: string; description: string; cents: number }

function cardRows(seed: string, today: string): CardRow[] {
  const rng = rngFrom(`${seed}:statements:card`)
  const rows: CardRow[] = []
  for (let i = 0; i < 11; i++) {
    const date = addDays(today, -(31 - i * 2))
    rows.push({ date, description: rng.pick(SHOPS), cents: -pickCents(rng, 4.25, 96.4) })
  }
  rows.push({ date: addDays(today, -19), description: 'Harbour Books Refund', cents: 2_380 })
  rows.push({ date: cardPaymentDay(today), description: 'Card Payment', cents: cardPaymentCents })
  return rows.sort((a, b) => b.date.localeCompare(a.date))
}

type WiseCurrency = 'CAD' | 'EUR' | 'CZK'

type WiseRow = { date: string; description: string; cents: number; currency: WiseCurrency }

function wiseRows(seed: string, today: string): WiseRow[] {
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
      cents: positive ? pickCents(rng, 8.5, 28.4) : -pickCents(rng, 5.2, 68.9),
      currency,
    }))
    .sort((a, b) => a.date.localeCompare(b.date))
}

type DayFirstRow = { date: string; processed: string; description: string; cents: number }

function dayFirstRows(seed: string, today: string): DayFirstRow[] {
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
      cents: pickCents(rng, 2.5, 88.2),
    })
  }
  return rows.sort((a, b) => b.date.localeCompare(a.date))
}

type PositiveRow = { date: string; posted: string; details: string; cents: number }

function positiveRows(seed: string, today: string): PositiveRow[] {
  const rng = rngFrom(`${seed}:statements:positive`)
  const rows: PositiveRow[] = []
  for (let i = 0; i < 8; i++) {
    const date = addDays(today, -(34 - i * 3))
    rows.push({
      date,
      posted: addDays(date, rng.int(0, 2)),
      details: rng.pick(SHOPS),
      cents: pickCents(rng, 3.75, 92.1),
    })
  }
  return rows.sort((a, b) => b.date.localeCompare(a.date))
}

type HistoryRow = {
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

function historyRows(seed: string, today: string): HistoryRow[] {
  const rng = rngFrom(`${seed}:statements:wise-history`)
  const plan: {
    offset: number
    sourceCents: number
    feeCents: number
    rate: number
    target: 'EUR' | 'CZK'
  }[] = [
    { offset: -28, sourceCents: 8_316, feeCents: 47, rate: 0.68319, target: 'EUR' },
    { offset: -23, sourceCents: 11_240, feeCents: 63, rate: 16.5127, target: 'CZK' },
    { offset: -16, sourceCents: 4_725, feeCents: 29, rate: 0.69482, target: 'EUR' },
    { offset: -11, sourceCents: 21_380, feeCents: 121, rate: 16.3849, target: 'CZK' },
    { offset: -6, sourceCents: 6_480, feeCents: 37, rate: 0.67845, target: 'EUR' },
  ]
  const ids = [41027, 41042, 41058, 41071, 41086]
  const times = ['09:12:48', '10:04:17', '13:27:36', '15:41:09', '18:03:52']
  return plan
    .map((row, i) => {
      const date = addDays(today, row.offset)
      const time = times[i] ?? '09:12:48'
      const rate = row.rate.toFixed(16)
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

function chequingText(rows: readonly BankRow[]): string {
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

function cardText(rows: readonly CardRow[]): string {
  const lines = ['Date,Description,Amount']
  for (const row of rows) lines.push(plain([row.date, row.description, format(row.cents)]))
  return `${lines.join('\n')}\n`
}

function wiseText(rows: readonly WiseRow[]): string {
  const lines = ['Date,Description,Amount,Currency']
  for (const row of rows) {
    lines.push(plain([row.date, row.description, format(row.cents), row.currency]))
  }
  return `${lines.join('\n')}\n`
}

function dayFirstText(rows: readonly DayFirstRow[]): string {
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

function positiveText(rows: readonly PositiveRow[]): string {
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

function historyText(rows: readonly HistoryRow[]): string {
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

function toComeRows(
  dayFirst: readonly DayFirstRow[],
  positive: readonly PositiveRow[],
  history: readonly HistoryRow[],
): ToCome {
  const visa = STATEMENT_ACCOUNTS.find((account) => account.path === VISA)
  const wiseCad = STATEMENT_ACCOUNTS.find((account) => account.path === wise('CAD'))
  if (visa === undefined || wiseCad === undefined) throw new Error('no accounts')
  const cards = (rows: readonly { date: string; description: string; cents: number }[]) => {
    const out: ToComeRow[] = []
    let balance = visa.start
    for (const row of [...rows].sort((a, b) => a.date.localeCompare(b.date))) {
      balance -= row.cents
      out.push({
        account: VISA,
        date: row.date,
        description: row.description,
        amount: format(-row.cents),
        balance: format(balance),
      })
    }
    return out
  }
  const converted: ToComeRow[] = []
  let balance = wiseCad.start
  for (const row of [...history].sort((a, b) => a.date.localeCompare(b.date))) {
    const amount = -(row.sourceCents + row.feeCents)
    balance += amount
    converted.push({
      account: wise('CAD'),
      date: row.date,
      description: row.targetName,
      amount: format(amount),
      balance: format(balance),
    })
  }
  return {
    dayFirst: cards(dayFirst),
    positive: cards(positive.map((row) => ({ ...row, description: row.details }))),
    history: converted,
  }
}

function walkRows(
  rows: readonly { date: string; description: string; cents: number; currency?: string }[],
  currency = 'CAD',
): StatementRow[] {
  return rows.map((row, i) => ({
    line: i + 2,
    date: row.date,
    amount: format(row.cents),
    description: row.description,
    currency: row.currency ?? currency,
  }))
}

function renderGuide(
  options: BookOptions,
  start: string,
  wrote: readonly {
    file: string
    account: StatementAccount
    columns: string
    simplified: boolean
  }[],
  walked: readonly {
    file: string
    account: string
    written: number
    skipped: number
    other: number
    balance: number
    currency: string
  }[],
  dayFirst: readonly DayFirstRow[],
): string {
  const accounts = new Map(STATEMENT_ACCOUNTS.map((account) => [account.name, account]))
  const lines = [
    '# The statements ledger',
    '',
    'Made-up statements to import into a fresh ledger, one account each, and what the app does today.',
    '',
    `Seed ${options.seed}, ${start} to ${options.today}. ${STATEMENT_ACCOUNTS.length} accounts, each with a starting balance and no rows of its own.`,
    '',
    'Open it with `bun run try statements`. The files are in `statements/` beside this guide.',
    '',
    '## Accounts',
    '',
    '| Account | Kind | Balance |',
    '|---|---|---|',
  ]
  for (const account of STATEMENT_ACCOUNTS) {
    const shown =
      account.kind === 'card'
        ? `${accountWords.owed} ${money(-account.start, account.currency)}`
        : money(account.start, account.currency)
    lines.push(`| ${account.name} | ${account.kind} | ${shown} |`)
  }
  lines.push('', '## Files, in order', '')
  for (const [i, step] of wrote.entries()) {
    const result = walked[i]
    if (result === undefined) throw new Error(`no walk for ${step.file}`)
    const account = accounts.get(step.account.name)
    if (account === undefined) throw new Error(`no account ${step.account.name}`)
    const words = importWords.written(step.file, account.name, result)
    const balance =
      account.kind === 'card'
        ? `${accountWords.owed} ${money(-result.balance, result.currency)}`
        : money(result.balance, result.currency)
    const simplified = step.simplified ? ' (simplified)' : ''
    lines.push(
      `${i + 1}. ${step.file}${simplified} into ${account.name}. Pick ${step.columns}. The app says: ${words} Balance after: ${balance}.`,
      '',
    )
  }
  lines.push(
    `${wrote.length + 1}. card-day-first.csv into visa. Pick Date, Amount and Description, Currency None. Preview only: do not import. Its layout writes dates day first. The preview says "${importWords.preview.unread('card-day-first.csv')}" and "${importWords.lines.date(2, dayFirstDate(dayFirst[0]?.date ?? ''))}", so no Import button shows.`,
    '',
    `${wrote.length + 2}. card-positive.csv into visa. Pick Date = transaction_date, Amount = amount, Description = details, Currency = currency. Preview only: do not import. Its layout writes charges positive, so the charges show under In.`,
    '',
    `${wrote.length + 3}. wise-history.csv into wise:cad. Pick Date = Finished on, Amount = Source amount (after fees), Description = Target name, Currency = Source currency. Preview only: do not import. Its layout has a direction column and no sign, so every row shows under In.`,
    '',
  )
  return `${lines.join('\n')}\n`
}

export function statements(options: BookOptions): Statements {
  const today = options.today
  const start = chequingStartDay(today)
  const book = new Book(options)
  for (const account of STATEMENT_ACCOUNTS) {
    book.open(account.path, account.kind, account.currency, start)
  }
  for (const account of STATEMENT_ACCOUNTS) {
    book.add(
      start,
      accountWords.startDescription,
      [
        [account.path, account.start, account.currency],
        [OPENING_PATH, -account.start, account.currency],
      ],
      { shape: 'opening' },
    )
  }

  const chequing = chequingRows(options.seed, today)
  const chequing1 = chequing.filter(
    (row) => row.date >= chequingStartDay(today) && row.date <= chequingFirstEnd(today),
  )
  const chequing2 = chequing.filter(
    (row) => row.date >= chequingSecondStart(today) && row.date <= today,
  )
  const card = cardRows(options.seed, today)
  const wiseSimple = wiseRows(options.seed, today)
  const dayFirst = dayFirstRows(options.seed, today)
  const positive = positiveRows(options.seed, today)
  const history = historyRows(options.seed, today)
  const toCome = toComeRows(dayFirst, positive, history)

  const accountByName = new Map(STATEMENT_ACCOUNTS.map((account) => [account.name, account]))

  const walkAccounts: WalkAccount[] = STATEMENT_ACCOUNTS.map((account) => ({
    id: account.name,
    name: account.name,
    currency: account.currency,
    balance: account.start,
  }))

  const chequingRows1 = walkRows(chequing1)
  const chequingRows2 = walkRows(chequing2)
  const cardWalkRows = walkRows(card)
  const wiseWalkRows = walkRows(wiseSimple)
  const stepDefs = [
    {
      file: 'chequing-1.csv',
      account: 'bank:chequing',
      columns: 'Date, Amount, Description and Currency',
    },
    {
      file: 'chequing-2.csv',
      account: 'bank:chequing',
      columns: 'Date, Amount, Description and Currency',
    },
    {
      file: 'chequing-1.csv',
      account: 'bank:chequing',
      columns: 'Date, Amount, Description and Currency',
    },
    { file: 'card.csv', account: 'visa', columns: 'Date, Amount and Description, Currency None' },
    { file: 'wise.csv', account: 'wise:cad', columns: 'Date, Amount, Description and Currency' },
    { file: 'wise.csv', account: 'wise:eur', columns: 'Date, Amount, Description and Currency' },
    { file: 'wise.csv', account: 'wise:czk', columns: 'Date, Amount, Description and Currency' },
  ]
  const steps: WalkStep[] = stepDefs.map((step) => ({
    file: step.file,
    account: step.account,
    rows:
      step.file === 'chequing-1.csv'
        ? chequingRows1
        : step.file === 'chequing-2.csv'
          ? chequingRows2
          : step.file === 'card.csv'
            ? cardWalkRows
            : wiseWalkRows,
  }))
  const walked = walk(walkAccounts, steps)
  const wrote = stepDefs.map((step) => {
    const account = accountByName.get(step.account)
    if (account === undefined) throw new Error(`no account ${step.account}`)
    return {
      file: step.file,
      account,
      columns: step.columns,
      simplified: step.file === 'card.csv' || step.file === 'wise.csv',
    }
  })

  const files: SeedFile[] = [
    { name: 'chequing-1.csv', text: chequingText(chequing1) },
    { name: 'chequing-2.csv', text: chequingText(chequing2) },
    { name: 'card.csv', text: cardText(card) },
    { name: 'wise.csv', text: wiseText(wiseSimple) },
    { name: 'card-day-first.csv', text: dayFirstText(dayFirst) },
    { name: 'card-positive.csv', text: positiveText(positive) },
    { name: 'wise-history.csv', text: historyText(history) },
  ]
  const guide = renderGuide(options, start, wrote, walked, dayFirst)
  return { book, start, files, guide, toCome }
}

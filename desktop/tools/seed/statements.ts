// A fresh ledger and seven made-up statement files beside their guide, for walking the import by
// hand and seeing what each layout does today.

import { format } from '@have-fish/core/money'
import type { StatementRow } from '@have-fish/core/statement'
import { accounts as accountWords } from '../../copy/accounts'
import { imports as importWords } from '../../copy/imports'
import { Book, type BookOptions } from './book'
import { money } from './guide'
import { CHEQUING, OPENING_PATH, VISA, wise } from './moves'
import {
  bankMoney,
  cardRows,
  cardText,
  chequingFirstEnd,
  chequingRows,
  chequingSecondStart,
  chequingStartDay,
  chequingText,
  type DayFirstRow,
  dayFirstDate,
  dayFirstRows,
  dayFirstText,
  type HistoryRow,
  historyRows,
  historyText,
  type PositiveRow,
  positiveRows,
  positiveText,
  type SeedFile,
  wiseRows,
  wiseText,
} from './statements.files'
import { type WalkAccount, type Walked, walk } from './walk'

export type { SeedFile }
export { bankMoney }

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

type StatementStep = {
  file: string
  account: StatementAccount
  columns: string
  rows: readonly StatementRow[]
  simplified: boolean
}

const WITH_CURRENCY = 'Date, Amount, Description and Currency'
const NO_CURRENCY = 'Date, Amount and Description, Currency None'

function accountAt(path: string): StatementAccount {
  const account = STATEMENT_ACCOUNTS.find((one) => one.path === path)
  if (account === undefined) throw new Error(`no account at ${path}`)
  return account
}

function balanceWords(account: StatementAccount, balance: number): string {
  return account.kind === 'card'
    ? `${accountWords.owed} ${money(-balance, account.currency)}`
    : money(balance, account.currency)
}

function toComeRows(
  dayFirst: readonly DayFirstRow[],
  positive: readonly PositiveRow[],
  history: readonly HistoryRow[],
): ToCome {
  const visa = accountAt(VISA)
  const wiseCad = accountAt(wise('CAD'))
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

function renderStatementsGuide(
  options: BookOptions,
  start: string,
  walked: readonly Walked<StatementStep>[],
  dayFirst: readonly DayFirstRow[],
): string {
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
    lines.push(`| ${account.name} | ${account.kind} | ${balanceWords(account, account.start)} |`)
  }
  lines.push('', '## Files, in order', '')
  for (const [i, step] of walked.entries()) {
    const words = importWords.written(step.file, step.account.name, step)
    const balance = balanceWords(step.account, step.balance)
    const simplified = step.simplified ? ' (simplified)' : ''
    lines.push(
      `${i + 1}. ${step.file}${simplified} into ${step.account.name}. Pick ${step.columns}. The app says "${words}". Balance after: ${balance}.`,
      '',
    )
  }
  lines.push(
    `${walked.length + 1}. card-day-first.csv into visa. Pick ${NO_CURRENCY}. Preview only: do not import. Its layout writes dates day first. The preview says "${importWords.preview.unread('card-day-first.csv')}" and "${importWords.lines.date(2, dayFirstDate(dayFirst[0]?.date ?? ''))}", so no Import button shows.`,
    '',
    `${walked.length + 2}. card-positive.csv into visa. Pick Date = transaction_date, Amount = amount, Description = details, Currency = currency. Preview only: do not import. Its layout writes charges positive, so the charges show under In.`,
    '',
    `${walked.length + 3}. wise-history.csv into wise:cad. Pick Date = Finished on, Amount = Source amount (after fees), Description = Target name, Currency = Source currency. Preview only: do not import. Its layout has a direction column and no sign, so every row shows under In.`,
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

  const chequing = chequingRows(options.seed, today, accountAt(CHEQUING).start)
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
  const chequingAccount = accountAt(CHEQUING)
  const steps: StatementStep[] = [
    {
      file: 'chequing-1.csv',
      account: chequingAccount,
      columns: WITH_CURRENCY,
      rows: chequingRows1,
      simplified: false,
    },
    {
      file: 'chequing-2.csv',
      account: chequingAccount,
      columns: WITH_CURRENCY,
      rows: chequingRows2,
      simplified: false,
    },
    {
      file: 'chequing-1.csv',
      account: chequingAccount,
      columns: WITH_CURRENCY,
      rows: chequingRows1,
      simplified: false,
    },
    {
      file: 'card.csv',
      account: accountAt(VISA),
      columns: NO_CURRENCY,
      rows: cardWalkRows,
      simplified: true,
    },
    {
      file: 'wise.csv',
      account: accountAt(wise('CAD')),
      columns: WITH_CURRENCY,
      rows: wiseWalkRows,
      simplified: true,
    },
    {
      file: 'wise.csv',
      account: accountAt(wise('EUR')),
      columns: WITH_CURRENCY,
      rows: wiseWalkRows,
      simplified: true,
    },
    {
      file: 'wise.csv',
      account: accountAt(wise('CZK')),
      columns: WITH_CURRENCY,
      rows: wiseWalkRows,
      simplified: true,
    },
  ]
  const walked = walk(walkAccounts, steps)

  const files: SeedFile[] = [
    { name: 'chequing-1.csv', text: chequingText(chequing1) },
    { name: 'chequing-2.csv', text: chequingText(chequing2) },
    { name: 'card.csv', text: cardText(card) },
    { name: 'wise.csv', text: wiseText(wiseSimple) },
    { name: 'card-day-first.csv', text: dayFirstText(dayFirst) },
    { name: 'card-positive.csv', text: positiveText(positive) },
    { name: 'wise-history.csv', text: historyText(history) },
  ]
  const guide = renderStatementsGuide(options, start, walked, dayFirst)
  return { book, start, files, guide, toCome }
}

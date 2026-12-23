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
  dayFirstRows,
  dayFirstText,
  type HistoryRow,
  historyRows,
  historyText,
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

export type ToCome = { history: ToComeRow[] }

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
  liability: boolean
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

function toComeRows(history: readonly HistoryRow[]): ToCome {
  const wiseCad = accountAt(wise('CAD'))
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
  return { history: converted }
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
    const switchWords =
      step.account.kind === 'card'
        ? step.liability
          ? ` Leave "${importWords.liability.label}" on: this file writes its charges above zero.`
          : ` Turn "${importWords.liability.label}" off: this file writes its charges below zero already.`
        : ''
    const sentence =
      step.written === 0 && step.skipped > 0
        ? `The preview says "${importWords.preview.nothingNew(step.file, step.skipped)}", and there is no button to import.`
        : step.skipped > 0 && step.written > 0
          ? `The preview says "${importWords.preview.someKnown(step.file, step.rows.length, step.skipped)}". The app says "${words}".`
          : `The app says "${words}".`
    lines.push(
      `${i + 1}. ${step.file}${simplified} into ${step.account.name}. Pick ${step.columns}.${switchWords} ${sentence} Balance after: ${balance}.`,
      '',
    )
  }
  lines.push(
    `${walked.length + 1}. wise-history.csv into wise:cad. Pick Date = Finished on, Amount = Source amount (after fees), Description = Target name, Currency = Source currency, ${importWords.columns.direction} = Direction, ${importWords.direction.out} OUT. Preview only: do not import. Every row now shows under Out; with Fee at None the fee beside it isn't read, so the balance would come out short.`,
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
  const toCome = toComeRows(history)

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
  const dayFirstWalkRows = walkRows(
    dayFirst.map(({ date, description, cents }) => ({ date, description, cents: -cents })),
  )
  const positiveWalkRows = walkRows(
    positive.map(({ date, details, cents }) => ({
      date,
      description: details,
      cents: -cents,
      currency: 'CAD',
    })),
  )
  const chequingAccount = accountAt(CHEQUING)
  const steps: StatementStep[] = [
    {
      file: 'chequing-1.csv',
      account: chequingAccount,
      columns: WITH_CURRENCY,
      rows: chequingRows1,
      simplified: false,
      liability: false,
    },
    {
      file: 'chequing-2.csv',
      account: chequingAccount,
      columns: WITH_CURRENCY,
      rows: chequingRows2,
      simplified: false,
      liability: false,
    },
    {
      file: 'chequing-1.csv',
      account: chequingAccount,
      columns: WITH_CURRENCY,
      rows: chequingRows1,
      simplified: false,
      liability: false,
    },
    {
      file: 'card.csv',
      account: accountAt(VISA),
      columns: NO_CURRENCY,
      rows: cardWalkRows,
      simplified: true,
      liability: false,
    },
    {
      file: 'wise.csv',
      account: accountAt(wise('CAD')),
      columns: WITH_CURRENCY,
      rows: wiseWalkRows,
      simplified: true,
      liability: false,
    },
    {
      file: 'wise.csv',
      account: accountAt(wise('EUR')),
      columns: WITH_CURRENCY,
      rows: wiseWalkRows,
      simplified: true,
      liability: false,
    },
    {
      file: 'wise.csv',
      account: accountAt(wise('CZK')),
      columns: WITH_CURRENCY,
      rows: wiseWalkRows,
      simplified: true,
      liability: false,
    },
    {
      file: 'card-day-first.csv',
      account: accountAt(VISA),
      columns: NO_CURRENCY,
      rows: dayFirstWalkRows,
      simplified: false,
      liability: true,
    },
    {
      file: 'card-positive.csv',
      account: accountAt(VISA),
      columns:
        'Date = transaction_date, Amount = amount, Description = details, Currency = currency',
      rows: positiveWalkRows,
      simplified: false,
      liability: true,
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
  const guide = renderStatementsGuide(options, start, walked)
  return { book, start, files, guide, toCome }
}

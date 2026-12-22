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
import { type WalkAccount, type WalkStep, walk } from './walk'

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

  const chequingStart = STATEMENT_ACCOUNTS.find((account) => account.path === CHEQUING)?.start ?? 0
  const chequing = chequingRows(options.seed, today, chequingStart)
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

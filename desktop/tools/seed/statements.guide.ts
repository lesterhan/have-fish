// The statements guide: the words each step says, and each account's balance after it.

import { accounts as accountWords } from '../../copy/accounts'
import { imports as importWords } from '../../copy/imports'
import type { BookOptions } from './book'
import { money } from './guide'
import type { StatementAccount, StatementStep } from './statements'
import type { Walked } from './walk'

export function balanceWords(account: StatementAccount, balance: number): string {
  return account.kind === 'card'
    ? `${accountWords.owed} ${money(-balance, account.currency)}`
    : money(balance, account.currency)
}

export function renderStatementsGuide(
  options: BookOptions,
  start: string,
  accounts: readonly StatementAccount[],
  walked: readonly Walked<StatementStep>[],
): string {
  const lines = [
    '# The statements ledger',
    '',
    'Made-up statements to import into a fresh ledger, one account each, and what the app does today.',
    '',
    `Seed ${options.seed}, ${start} to ${options.today}. ${accounts.length} accounts, each with a starting balance and no rows of its own.`,
    '',
    'Open it with `bun run try statements`. The files are in `statements/` beside this guide.',
    '',
    '## Accounts',
    '',
    '| Account | Kind | Balance |',
    '|---|---|---|',
  ]
  for (const account of accounts) {
    lines.push(`| ${account.name} | ${account.kind} | ${balanceWords(account, account.start)} |`)
  }
  lines.push('', '## Files, in order', '')
  for (const [i, step] of walked.entries()) {
    const accountsWalked = step.accounts
    const names = accountsWalked.map((one) => one.name)
    const words = importWords.written(step.file, importWords.accounts(names), step)
    const simplified = step.simplified ? ' (simplified)' : ''
    const parts = [
      `${i + 1}. ${step.file}${simplified} into ${step.account.name}. Pick ${step.columns}.`,
    ]
    if (step.account.kind === 'card') {
      parts.push(
        step.liability
          ? `Leave "${importWords.liability.label}" on: this file writes its charges above zero.`
          : `Turn "${importWords.liability.label}" off: this file writes its charges below zero already.`,
      )
    }
    if (step.asks !== null) {
      parts.push(
        `The app asks "${importWords.waits.side(step.asks.out, step.asks.rows)}": press "${importWords.yes}".`,
      )
    }
    if (accountsWalked.length > 1) {
      const waiting = accountsWalked.slice(1)
      const codes = waiting.map((one) => one.currency)
      const picks = waiting.map((one) => `${importWords.to.row(one.currency)} ${one.name}`)
      parts.push(
        `Where the button was, the app says "${importWords.waits.accounts(codes)}": pick ${importWords.accounts(picks)}.`,
      )
    }
    const sentence =
      step.written === 0 && step.skipped > 0
        ? `The preview says "${importWords.preview.nothingNew(step.file, step.skipped)}", and there is no button to import.`
        : step.skipped > 0 && step.written > 0
          ? `The preview says "${importWords.preview.someKnown(step.file, step.rows.length, step.skipped)}". The app says "${words}".`
          : `The app says "${words}".`
    parts.push(sentence)
    if (accountsWalked.length > 1) {
      const balances = accountsWalked.map((one) => {
        const statement = accounts.find((account) => account.name === one.name)
        const balance =
          statement === undefined
            ? money(one.balance, one.currency)
            : balanceWords(statement, one.balance)
        return `${one.name} ${balance}`
      })
      parts.push(`Balances after: ${importWords.accounts(balances)}.`)
    } else {
      const statement = accounts.find((account) => account.name === step.account.name)
      const balance =
        statement === undefined
          ? money(step.balance, step.currency)
          : balanceWords(statement, step.balance)
      parts.push(`Balance after: ${balance}.`)
    }
    lines.push(parts.join(' '), '')
  }
  lines.push(
    `${walked.length + 1}. wise-history.csv into wise:cad. Pick Date = Finished on, Amount = Source amount (after fees), Description = Target name, Currency = Source currency, ${importWords.columns.direction} = Direction, ${importWords.direction.out} OUT. Preview only: do not import. Every row now shows under Out; with Fee at None the fee beside it isn't read, so the balance would come out short.`,
    '',
  )
  return `${lines.join('\n')}\n`
}

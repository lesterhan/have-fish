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

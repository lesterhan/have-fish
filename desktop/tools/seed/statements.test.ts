import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { cents, format } from '@have-fish/core/money'
import { type Mapping, readStatement, type StatementRow } from '@have-fish/core/statement'
import { describe, expect, onTestFinished, test } from 'vitest'
import { accounts as accountWords } from '../../copy/accounts'
import { imports as importWords } from '../../copy/imports'
import { type Log, runCommand } from '../../main/commands/run'
import { type Context, contextFor } from '../../main/context'
import { type Draft, openFile } from '../../renderer/places/import/importing'
import { previewOf } from '../../renderer/places/import/preview'
import type { CommandName, InputOf, Values } from '../../shared/commands'
import { seedInto } from './commands'
import { money } from './guide'
import { VISA, wise } from './moves'
import { open, type Where } from './sandbox'
import { aSandbox, at, NOW } from './sandbox.fixtures'
import { STATEMENT_ACCOUNTS, type Statements, statements } from './statements'
import { cellsOf, guideOf, inSandbox, MAPPINGS, seeded, tableOf } from './statements.fixtures'
import { type WalkAccount, type WalkStep, walk } from './walk'

const quiet: Log = { info: () => {}, error: () => {} }

type ImportStep = readonly [
  file: keyof typeof MAPPINGS,
  account: string,
  to?: readonly (readonly [currency: string, account: string])[],
]

const IMPORTS: readonly ImportStep[] = [
  ['chequing-1.csv', 'bank:chequing'],
  ['chequing-2.csv', 'bank:chequing'],
  ['chequing-1.csv', 'bank:chequing'],
  ['card.csv', 'visa'],
  [
    'wise.csv',
    'wise:cad',
    [
      ['EUR', 'wise:eur'],
      ['CZK', 'wise:czk'],
    ],
  ],
  ['card-day-first.csv', 'visa'],
  ['card-positive.csv', 'visa'],
]

const identityOf = (row: StatementRow) =>
  `${row.date}|${row.description}|${row.amount}|${row.currency}`

function twinOf(rows: readonly StatementRow[]): StatementRow {
  const twin = rows.find(
    (row) => rows.filter((other) => identityOf(other) === identityOf(row)).length === 2,
  )
  if (twin === undefined) throw new Error('no identical pair')
  return twin
}

function bytesOf(where: Where, name: string): Uint8Array<ArrayBuffer> {
  return Uint8Array.from(readFileSync(inSandbox(where, name)))
}

function ledgerIn(where: Where): { ctx: Context } {
  const ledger = open(where, NOW)
  onTestFinished(() => ledger.close())
  const ctx = contextFor({
    ledger,
    announce: () => {},
    time: { now: () => NOW, timeZone: () => 'UTC' },
  })
  return { ctx }
}

function ask<N extends CommandName>(ctx: Context, name: N, input: InputOf<N>): Values[N] {
  const answered = runCommand(ctx, name, input, quiet)
  if (answered instanceof Promise) throw new Error(`${name} waits`)
  if (!answered.ok) throw new Error(`${name} refused: ${JSON.stringify(answered)}`)
  return answered.value
}

function accountsIn(ctx: Context) {
  return ask(ctx, 'account.list', {})
}

function statementRows(where: Where, file: keyof typeof MAPPINGS, held: string): StatementRow[] {
  const read = readStatement(tableOf(where, file), MAPPINGS[file], held)
  if (!read.ok) throw new Error(`${file} has line problems: ${JSON.stringify(read.lines)}`)
  return read.rows
}

function walkData(where: Where, accounts: ReturnType<typeof accountsIn>) {
  const byName = new Map(accounts.map((account) => [account.name, account]))
  const walkAccounts: WalkAccount[] = accounts.map((account) => ({
    id: account.id,
    name: account.name,
    currency: account.currency ?? '',
    balance: account.balance[0] === undefined ? 0 : cents(account.balance[0].amount),
  }))
  const steps: WalkStep[] = IMPORTS.map(([file, accountName, to]) => {
    const account = byName.get(accountName)
    if (account === undefined || account.currency === null) throw new Error(`no ${accountName}`)
    const others = (to ?? []).map(([, name]) => {
      const other = byName.get(name)
      if (other === undefined || other.currency === null) throw new Error(`no ${name}`)
      return other
    })
    return {
      file,
      account,
      to: others,
      rows: statementRows(where, file, account.currency),
      liability: MAPPINGS[file].amount.kind === 'liability',
    }
  })
  return { steps, walked: walk(walkAccounts, steps) }
}

function importStep(
  ctx: Context,
  where: Where,
  file: string,
  accountName: string,
  mapping: Mapping = MAPPINGS[file as keyof typeof MAPPINGS],
  to?: readonly (readonly [currency: string, account: string])[],
) {
  const accounts = accountsIn(ctx)
  const account = accounts.find((a) => a.name === accountName)
  if (account === undefined) throw new Error(`no ${accountName}`)
  const byCurrency = (to ?? []).map(([currency, name]) => {
    const other = accounts.find((a) => a.name === name)
    if (other === undefined) throw new Error(`no ${name}`)
    return { currency, accountId: other.id }
  })
  return ask(ctx, 'import.write', {
    file,
    bytes: bytesOf(where, file),
    accountId: account.id,
    mapping,
    ...(byCurrency.length === 0 ? {} : { byCurrency }),
  })
}

function statementFiles(where: Where): Map<string, string> {
  const dir = join(where.root, 'statements')
  return new Map(
    readdirSync(dir)
      .sort()
      .map((name) => [name, readFileSync(join(dir, name), 'utf8')]),
  )
}

describe('the statements profile', () => {
  test('the ledger holds the five starting accounts and nothing else', () => {
    const where = seeded()
    const { ctx } = ledgerIn(where)
    const accounts = accountsIn(ctx)

    expect(accounts.map((a) => [a.name, a.currency])).toEqual([
      ['bank:chequing', 'CAD'],
      ['visa', 'CAD'],
      ['wise:cad', 'CAD'],
      ['wise:czk', 'CZK'],
      ['wise:eur', 'EUR'],
    ])
    const count = ctx.ledger.db
      .prepare('SELECT count(*) FROM transactions WHERE deletedAt IS NULL')
      .pluck()
      .get()
    expect(count).toBe(5)
  })

  test("each account's start is shown positive and its balance in the ledger's sign", () => {
    const where = seeded()
    const { ctx } = ledgerIn(where)
    const accounts = accountsIn(ctx)

    for (const statement of STATEMENT_ACCOUNTS) {
      const account = accounts.find((a) => a.name === statement.name)
      if (account === undefined) throw new Error(`no ${statement.name}`)
      const shown = format(Math.abs(statement.start))
      const ledgerSign = format(statement.start)
      expect(account.start, statement.name).toMatchObject({
        amount: shown,
        currency: statement.currency,
      })
      expect(Number(account.start?.amount), statement.name).toBeGreaterThan(0)
      expect(account.balance, statement.name).toEqual([
        { amount: ledgerSign, currency: statement.currency },
      ])
    }
  })

  test('the statements folder holds the seven files and no stray', () => {
    const where = aSandbox('statements')
    const dir = join(where.root, 'statements')
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, 'stray.csv'), 'x\n')

    seedInto(where, 'statements', at)

    expect(readdirSync(dir).sort()).toEqual([
      'card-day-first.csv',
      'card-positive.csv',
      'card.csv',
      'chequing-1.csv',
      'chequing-2.csv',
      'wise-history.csv',
      'wise.csv',
    ])
  })

  test('the app writes each importable step as the guide says', () => {
    const where = seeded()
    const { ctx } = ledgerIn(where)
    const accounts = accountsIn(ctx)
    const { walked } = walkData(where, accounts)
    const guide = guideOf(where)
    let last = -1
    const balances: number[] = []
    const counts: Partial<Record<string, { written: number; skipped: number; other: number }>> = {
      'card-day-first.csv': { written: 8, skipped: 0, other: 0 },
      'card-positive.csv': { written: 8, skipped: 0, other: 0 },
      'wise.csv': { written: 9, skipped: 0, other: 0 },
    }
    const sumColumn = (file: string, column: string): number => {
      const table = tableOf(where, file)
      return table.rows.reduce((total, row) => total + cents(cellsOf(table, row)[column] ?? '0'), 0)
    }

    for (const [i, [file, accountName, to]] of IMPORTS.entries()) {
      const expected = walked[i]
      if (expected === undefined) throw new Error(`no walk result ${i}`)
      const answer = importStep(ctx, where, file, accountName, MAPPINGS[file], to)

      expect({
        file,
        account: accountName,
        written: answer.written,
        skipped: answer.skipped,
        other: answer.other,
      }).toEqual({
        file,
        account: accountName,
        written: expected.written,
        skipped: expected.skipped,
        other: expected.other,
      })
      const now = accountsIn(ctx)
      for (const account of expected.accounts) {
        const after = now.find((a) => a.name === account.name)
        expect(after?.balance, account.name).toEqual([
          { amount: format(account.balance), currency: account.currency },
        ])
      }
      const after = now.find((a) => a.name === accountName)
      balances.push(cents(after?.balance[0]?.amount ?? '0'))
      const fixed = counts[file]
      if (fixed !== undefined) {
        expect({
          written: answer.written,
          skipped: answer.skipped,
          other: answer.other,
        }).toEqual(fixed)
      }
      const names = expected.accounts.map((account) => account.name)
      const words =
        answer.written === 0 && answer.skipped > 0
          ? importWords.preview.nothingNew(file, answer.skipped)
          : importWords.written(file, importWords.accounts(names), answer)
      const lineAt = guide.indexOf(words)
      expect(lineAt, `${file} into ${accountName}`).toBeGreaterThan(last)
      last = lineAt
    }

    const step4 = walked[3]?.accounts[0]?.balance ?? 0
    const expected6 = step4 - sumColumn('card-day-first.csv', 'Amount')
    expect(balances[5]).toBe(expected6)
    expect(balances[6]).toBe(expected6 - sumColumn('card-positive.csv', 'amount'))
  })

  test("the guide's written lines are the app's words and the balance after", () => {
    const where = seeded()
    const { ctx } = ledgerIn(where)
    const accounts = accountsIn(ctx)
    const { walked } = walkData(where, accounts)
    const guide = guideOf(where)
    const byName = new Map(accounts.map((a) => [a.name, a]))

    for (const [i, [file, accountName]] of IMPORTS.entries()) {
      if (file === 'wise.csv' || file === 'card-day-first.csv' || file === 'card-positive.csv') {
        continue
      }
      const result = walked[i]
      if (result === undefined) throw new Error(`no walk result ${i}`)
      const account = byName.get(accountName)
      if (account === undefined) throw new Error(`no ${accountName}`)
      const [into] = result.accounts
      if (into === undefined) throw new Error(`no Into account for ${file}`)
      const written = importWords.written(
        file,
        importWords.accounts(result.accounts.map((one) => one.name)),
        result,
      )
      const balance =
        account.kind === 'card'
          ? `${accountWords.owed} ${money(-into.balance, into.currency)}`
          : money(into.balance, into.currency)
      const columns =
        MAPPINGS[file].currency === null
          ? 'Date, Amount and Description, Currency None'
          : 'Date, Amount, Description and Currency'
      if (file === 'card.csv') {
        expect(guide).toContain(
          `4. card.csv (simplified) into visa. Pick ${columns}. Turn "${importWords.liability.label}" off: this file writes its charges below zero already. The app says "${written}". Balance after: ${balance}.`,
        )
      } else {
        const said =
          result.written === 0 && result.skipped > 0
            ? ` The preview says "${importWords.preview.nothingNew(file, result.skipped)}", and there is no button to import.`
            : result.skipped > 0
              ? ` The preview says "${importWords.preview.someKnown(file, result.rows.length, result.skipped)}". The app says "${written}".`
              : ` The app says "${written}".`
        expect(guide).toContain(
          ` into ${accountName}. Pick ${columns}.${said} Balance after: ${balance}.`,
        )
      }
    }
  })

  test('the wise.csv step says which account each currency takes and what was written', () => {
    const where = seeded()
    const { ctx } = ledgerIn(where)
    const accounts = accountsIn(ctx)
    const { walked } = walkData(where, accounts)
    const guide = guideOf(where)
    const step = walked[4]
    if (step === undefined) throw new Error('no wise step')
    const [into, ...others] = step.accounts
    if (into === undefined) throw new Error('wise.csv has no Into account')
    const picked = others.map(
      (account) => `${importWords.to.row(account.currency)} ${account.name}`,
    )
    const written = importWords.written(
      'wise.csv',
      importWords.accounts(step.accounts.map((account) => account.name)),
      step,
    )
    const balances = step.accounts.map(
      (account) => `${account.name} ${money(account.balance, account.currency)}`,
    )
    const line = `5. wise.csv (simplified) into ${into.name}. Pick Date, Amount, Description and Currency. On ${importWords.setup.steps.accounts}, the setup's last step, pick ${importWords.accounts(picked)} before ${importWords.setup.see}. The app says "${written}". Balances after: ${importWords.accounts(balances)}.`
    expect(guide).toContain(line)
  })

  test('says to pick each currency’s account on the setup’s last step before See the rows', () => {
    const where = seeded()
    const { ctx } = ledgerIn(where)
    const accounts = accountsIn(ctx)
    const { walked } = walkData(where, accounts)
    const guide = guideOf(where)
    const step = walked[4]
    if (step === undefined) throw new Error('no wise step')
    const picked = step.accounts
      .slice(1)
      .map((account) => `${importWords.to.row(account.currency)} ${account.name}`)
    expect(guide).toContain(
      `On ${importWords.setup.steps.accounts}, the setup's last step, pick ${importWords.accounts(picked)} before ${importWords.setup.see}.`,
    )
    expect(guide).not.toContain('Where the button was')
  })

  test('the wise.csv balances are each account start plus its currency rows', () => {
    const where = seeded()
    const { ctx } = ledgerIn(where)
    const accounts = accountsIn(ctx)
    const { walked } = walkData(where, accounts)
    const guideLine =
      guideOf(where)
        .split('\n')
        .find((line) => line.includes('wise.csv (simplified) into wise:cad')) ?? ''
    const step = walked[4]
    if (step === undefined) throw new Error('no wise step')
    const table = tableOf(where, 'wise.csv')
    const currencyAt = table.header.indexOf('Currency')
    const amountAt = table.header.indexOf('Amount')
    const sums = new Map<string, number>()
    for (const row of table.rows) {
      const currency = row.cells[currencyAt] ?? ''
      const amount = cents(row.cells[amountAt] ?? '0')
      sums.set(currency, (sums.get(currency) ?? 0) + amount)
    }
    expect(step.accounts).toHaveLength(3)
    for (const account of step.accounts) {
      const start = STATEMENT_ACCOUNTS.find((one) => one.name === account.name)?.start
      if (start === undefined) throw new Error(`no start for ${account.name}`)
      const expected = start + (sums.get(account.currency) ?? 0)
      expect(account.balance, account.name).toBe(expected)
      expect(guideLine, account.name).toContain(
        `${account.name} ${money(expected, account.currency)}`,
      )
    }
  })

  test('the card steps say to answer the one-side question in the app words', () => {
    const where = seeded()
    const { ctx } = ledgerIn(where)
    const accounts = accountsIn(ctx)
    const { walked } = walkData(where, accounts)
    const guide = guideOf(where)
    const visa = accounts.find((account) => account.name === 'visa')
    if (visa === undefined) throw new Error('no visa account')
    const steps = [
      [5, 'card-day-first.csv', 'Date, Amount and Description, Currency None'],
      [
        6,
        'card-positive.csv',
        'Date = transaction_date, Amount = amount, Description = details, Currency = currency',
      ],
    ] as const
    for (const [index, file, columns] of steps) {
      const result = walked[index]
      if (result === undefined) throw new Error(`no walk result ${index}`)
      if (result.asks === null) throw new Error(`${file} asks nothing`)
      expect(result.asks).toEqual({ out: true, rows: 8 })
      const written = importWords.written(
        file,
        importWords.accounts(result.accounts.map((one) => one.name)),
        result,
      )
      const [into] = result.accounts
      if (into === undefined) throw new Error(`${file} has no account`)
      const balance = `${accountWords.owed} ${money(-into.balance, into.currency)}`
      const line = `${index + 1}. ${file} into visa. Pick ${columns}. Leave "${importWords.liability.label}" on: this file writes its charges above zero. The app asks "${importWords.waits.side(result.asks.out, result.asks.rows)}": press "${importWords.yes}". The app says "${written}". Balance after: ${balance}.`
      expect(guide).toContain(line)
    }
  })

  test('no other step asks', () => {
    const where = seeded()
    const { ctx } = ledgerIn(where)
    const accounts = accountsIn(ctx)
    const { walked } = walkData(where, accounts)
    const guide = guideOf(where)

    expect(walked.slice(0, 5).map((step) => step.asks)).toEqual([null, null, null, null, null])
    const asking = guide.split('\n').filter((line) => line.includes('The app asks'))
    expect(asking).toHaveLength(2)
    expect(asking[0]).toMatch(/^6\. card-day-first\.csv /)
    expect(asking[1]).toMatch(/^7\. card-positive\.csv /)
  })

  test('only wise.csv waits for another currency', () => {
    const where = seeded()
    const { ctx } = ledgerIn(where)
    const accounts = accountsIn(ctx)
    const { walked } = walkData(where, accounts)
    const guide = guideOf(where)

    const waiting = walked.filter((step) => step.accounts.length > 1).map((step) => step.file)
    expect(waiting).toEqual(['wise.csv'])
    const waitingLines = guide
      .split('\n')
      .filter((line) =>
        line.includes(`On ${importWords.setup.steps.accounts}, the setup's last step`),
      )
    expect(waitingLines).toHaveLength(1)
    expect(waitingLines[0]).toContain('5. wise.csv')
  })

  test('the walk asks what the window preview asks of each seed file', () => {
    const where = seeded()
    const { ctx } = ledgerIn(where)
    const accounts = accountsIn(ctx)
    const byName = new Map(accounts.map((account) => [account.name, account]))
    const { walked } = walkData(where, accounts)
    const asking: string[] = []

    for (const [i, [file, accountName, to]] of IMPORTS.entries()) {
      const result = walked[i]
      if (result === undefined) throw new Error(`no walk result ${i}`)
      if (result.written === 0) continue
      const mapping = MAPPINGS[file]
      if (mapping.amount.kind === 'direction') throw new Error(`${file} reads by direction`)
      const into = byName.get(accountName)
      if (into === undefined || into.currency === null) throw new Error(`no ${accountName}`)
      const draft: Draft = {
        date: mapping.date,
        amount: mapping.amount.column,
        description: mapping.description,
        currency: mapping.currency,
        ...(to === undefined
          ? {}
          : {
              to: Object.fromEntries(
                to.map(([currency, name]) => {
                  const other = byName.get(name)
                  if (other === undefined) throw new Error(`no ${name}`)
                  return [currency, other.id]
                }),
              ),
            }),
      }
      const liability = mapping.amount.kind === 'liability'
      const preview = previewOf(
        openFile(file, bytesOf(where, file)),
        draft,
        liability,
        into.currency,
      )
      if (preview === null) throw new Error(`${file} has no preview`)
      const sides = preview.waits.flatMap((wait) =>
        wait.answer?.given.kind === 'side' ? [wait] : [],
      )
      if (result.asks === null) {
        expect(sides, file).toEqual([])
      } else {
        asking.push(file)
        expect(sides, file).toEqual([
          {
            words: importWords.waits.side(result.asks.out, result.asks.rows),
            answer: {
              label: importWords.yes,
              given: {
                kind: 'side',
                amount: mapping.amount.column,
                out: result.asks.out,
              },
            },
          },
        ])
      }
    }

    expect(asking).toEqual(['card-day-first.csv', 'card-positive.csv'])
  })

  test('the two identical coffees stay two rows', () => {
    const where = seeded()
    const { ctx } = ledgerIn(where)
    const rows = statementRows(where, 'chequing-1.csv', 'CAD')
    const { date, description } = twinOf(rows)

    importStep(ctx, where, 'chequing-1.csv', 'bank:chequing')

    const count = ctx.ledger.db
      .prepare(
        'SELECT count(*) FROM transactions WHERE deletedAt IS NULL AND date = ? AND description = ?',
      )
      .pluck()
      .get(date, description)
    expect(count).toBe(2)
  })

  test("chequing-2 skips the shared days whole and ends at the bank's balance", () => {
    const where = seeded()
    const { ctx } = ledgerIn(where)
    const rows1 = statementRows(where, 'chequing-1.csv', 'CAD')
    const rows2 = statementRows(where, 'chequing-2.csv', 'CAD')
    const dates1 = new Set(rows1.map((r) => r.date))
    const shared = new Set(rows2.map((r) => r.date).filter((d) => dates1.has(d)))
    expect(shared.size).toBeGreaterThan(0)
    for (const date of shared) {
      const a = rows1
        .filter((r) => r.date === date)
        .map(identityOf)
        .sort()
      const b = rows2
        .filter((r) => r.date === date)
        .map(identityOf)
        .sort()
      expect(a, date).toEqual(b)
    }
    const sharedRows = rows2.filter((r) => shared.has(r.date)).length
    expect(sharedRows).toBeGreaterThan(0)
    const twin = twinOf(rows1)
    expect(shared.has(twin.date), twin.date).toBe(true)

    importStep(ctx, where, 'chequing-1.csv', 'bank:chequing')
    const answer = importStep(ctx, where, 'chequing-2.csv', 'bank:chequing')

    expect(answer).toMatchObject({
      written: rows2.length - sharedRows,
      skipped: sharedRows,
      other: 0,
    })
    const table = tableOf(where, 'chequing-2.csv')
    const balanceAt = table.header.indexOf('balance')
    const lastRow = table.rows.at(-1)
    if (lastRow === undefined) throw new Error('no last row')
    const fromFile = Math.round(Number(lastRow.cells[balanceAt]) * 100)
    const account = accountsIn(ctx).find((a) => a.name === 'bank:chequing')
    expect(cents(account?.balance[0]?.amount ?? '0')).toBe(fromFile)
  })

  test('chequing-1 again writes nothing new', () => {
    const where = seeded()
    const { ctx } = ledgerIn(where)
    const rows = statementRows(where, 'chequing-1.csv', 'CAD')

    importStep(ctx, where, 'chequing-1.csv', 'bank:chequing')
    const answer = importStep(ctx, where, 'chequing-1.csv', 'bank:chequing')

    expect(answer).toMatchObject({ written: 0, skipped: rows.length, other: 0 })
    const words = importWords.written('chequing-1.csv', 'bank:chequing', answer)
    expect(words).toContain('nothing new written')
    const guide = guideOf(where)
    expect(guide).toContain(importWords.preview.nothingNew('chequing-1.csv', rows.length))
    expect(guide).not.toContain(words)
  })

  test('wise.csv writes every currency in one import', () => {
    const where = seeded()
    const { ctx } = ledgerIn(where)
    const rows = statementRows(where, 'wise.csv', 'CAD')
    expect(rows).toHaveLength(9)
    const answer = importStep(ctx, where, 'wise.csv', 'wise:cad', MAPPINGS['wise.csv'], [
      ['EUR', 'wise:eur'],
      ['CZK', 'wise:czk'],
    ])
    expect(answer).toMatchObject({ written: rows.length, skipped: 0, other: 0 })
    const accounts = accountsIn(ctx)
    for (const [name, currency] of [
      ['wise:cad', 'CAD'],
      ['wise:eur', 'EUR'],
      ['wise:czk', 'CZK'],
    ] as const) {
      const statement = STATEMENT_ACCOUNTS.find((one) => one.name === name)
      if (statement === undefined) throw new Error(`no ${name}`)
      const sum = rows
        .filter((row) => row.currency === currency)
        .reduce((total, row) => total + cents(row.amount), 0)
      const account = accounts.find((one) => one.name === name)
      expect(cents(account?.balance[0]?.amount ?? '0'), name).toBe(statement.start + sum)
    }
  })

  test('the guide keeps only wise-history as preview only', () => {
    const where = seeded()
    const guide = guideOf(where)

    for (const line of guide.split('\n')) {
      if (line.includes('card-day-first.csv') || line.includes('card-positive.csv')) {
        expect(line).not.toContain('Preview only')
      }
    }
    expect(guide).toContain(
      `8. wise-history.csv into wise:cad. Pick Date = Finished on, Amount = Source amount (after fees), Description = Target name, Currency = Source currency, ${importWords.columns.direction} = Direction, ${importWords.direction.out} OUT. Preview only: do not import. Every row now shows under Out; with Fee at None the fee beside it isn't read, so the balance would come out short.`,
    )
  })

  test('wise-history reads as money out through its Direction column', () => {
    const where = seeded()
    const table = tableOf(where, 'wise-history.csv')
    const directionAt = table.header.indexOf('Direction')
    expect(table.rows.every((row) => row.cells[directionAt] === 'OUT')).toBe(true)
    const read = readStatement(table, MAPPINGS['wise-history.csv'], 'CAD')
    if (!read.ok) throw new Error('wise-history has line problems')

    expect(read.rows.length).toBeGreaterThan(0)
    expect(read.rows.every((row) => cents(row.amount) < 0)).toBe(true)
    expect(read.neither).toEqual([])
    const line = guideOf(where)
      .split('\n')
      .find((l) => l.includes('wise-history.csv into wise:cad'))
    expect(line).toBeDefined()
    expect(line).toContain('Preview only: do not import')
    expect(line).toContain('under Out')
  })

  test('card.csv into visa with the switch on turns its charges into money in', () => {
    const where = seeded()
    const { ctx } = ledgerIn(where)
    const accounts = accountsIn(ctx)
    const { walked } = walkData(where, accounts)
    const start = STATEMENT_ACCOUNTS.find((a) => a.path === VISA)?.start ?? 0
    const step4 = walked[3]?.accounts[0]?.balance ?? 0
    const owed: Mapping = {
      ...MAPPINGS['card.csv'],
      amount: { kind: 'liability', column: 'Amount' },
    }

    importStep(ctx, where, 'card.csv', 'visa', owed)

    const visa = accountsIn(ctx).find((a) => a.name === 'visa')
    const expected = start - (step4 - start)
    expect(cents(visa?.balance[0]?.amount ?? '0')).toBe(expected)
    expect(expected).not.toBe(step4)
    const line = guideOf(where)
      .split('\n')
      .find((one) => one.includes('4. card.csv'))
    expect(line).toContain(
      `Turn "${importWords.liability.label}" off: this file writes its charges below zero already.`,
    )
  })

  test('wise-history keeps its rows to come and the guide prints none', () => {
    const where = seeded()
    const built: Statements = statements({
      seed: at.seed,
      today: at.today,
      nowMs: at.nowMs,
      deviceId: '0123456789abcdef',
    })
    const guide = guideOf(where)
    const wiseStart = STATEMENT_ACCOUNTS.find((a) => a.path === wise('CAD'))?.start ?? 0
    expect(Object.keys(built.toCome)).toEqual(['history'])
    const historyTable = tableOf(where, 'wise-history.csv')
    expect(built.toCome.history).toHaveLength(historyTable.rows.length)
    let balance = wiseStart
    let previous = ''
    for (const row of built.toCome.history) {
      expect(row.account).toBe(wise('CAD'))
      expect(row.date >= previous).toBe(true)
      previous = row.date
      const source = historyTable.rows.find((r) => {
        const cells = cellsOf(historyTable, r)
        return (
          (cells['Finished on'] ?? '').slice(0, 10) === row.date &&
          cells['Target name'] === row.description
        )
      })
      if (source === undefined) throw new Error(`no history row for ${row.date}`)
      const sourceCells = cellsOf(historyTable, source)
      const sourceAmount = cents(sourceCells['Source amount (after fees)'] ?? '0')
      const fee = cents(sourceCells['Source fee amount'] ?? '0')
      expect(row.amount).toBe(format(-(sourceAmount + fee)))
      balance += -(sourceAmount + fee)
      expect(row.balance).toBe(format(balance))
      expect(guide).not.toContain(row.description)
    }
  })

  test('the same seed writes the same bytes and another seed different ones', () => {
    const first = aSandbox('statements')
    const second = aSandbox('statements')
    const other = aSandbox('statements')
    seedInto(first, 'statements', at)
    seedInto(second, 'statements', at)
    seedInto(other, 'statements', { ...at, seed: '2' })

    const a = statementFiles(first)
    const b = statementFiles(second)
    const c = statementFiles(other)
    expect(guideOf(first)).toBe(guideOf(second))
    expect([...a.entries()]).toEqual([...b.entries()])
    const names = [...a.keys()]
    expect(names.some((name) => a.get(name) !== c.get(name))).toBe(true)
  })
})

import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { type CsvRow, type CsvTable, readCsv } from '@have-fish/core/csv'
import { cents, format } from '@have-fish/core/money'
import { type Mapping, readStatement, type StatementRow } from '@have-fish/core/statement'
import { describe, expect, onTestFinished, test } from 'vitest'
import { accounts as accountWords } from '../../copy/accounts'
import { imports as importWords } from '../../copy/imports'
import { type Log, runCommand } from '../../main/commands/run'
import { type Context, contextFor } from '../../main/context'
import type { CommandName, InputOf, Values } from '../../shared/commands'
import { seedInto } from './commands'
import { money } from './guide'
import { VISA, wise } from './moves'
import { open, type Where } from './sandbox'
import { aSandbox, at, NOW } from './sandbox.fixtures'
import { bankMoney, STATEMENT_ACCOUNTS, type Statements, statements } from './statements'
import { type WalkAccount, type WalkStep, walk } from './walk'

const quiet: Log = { info: () => {}, error: () => {} }

const MAPPINGS = {
  'chequing-1.csv': {
    date: 'date',
    amount: { kind: 'signed', column: 'amount' },
    description: 'description',
    currency: 'currency',
  },
  'chequing-2.csv': {
    date: 'date',
    amount: { kind: 'signed', column: 'amount' },
    description: 'description',
    currency: 'currency',
  },
  'card.csv': {
    date: 'Date',
    amount: { kind: 'signed', column: 'Amount' },
    description: 'Description',
    currency: null,
  },
  'wise.csv': {
    date: 'Date',
    amount: { kind: 'signed', column: 'Amount' },
    description: 'Description',
    currency: 'Currency',
  },
  'card-day-first.csv': {
    date: 'Date',
    amount: { kind: 'liability', column: 'Amount' },
    description: 'Description',
    currency: null,
  },
  'card-positive.csv': {
    date: 'transaction_date',
    amount: { kind: 'liability', column: 'amount' },
    description: 'details',
    currency: 'currency',
  },
  'wise-history.csv': {
    date: 'Finished on',
    amount: {
      kind: 'direction',
      column: 'Source amount (after fees)',
      direction: 'Direction',
      outWord: 'OUT',
      inWord: null,
    },
    description: 'Target name',
    currency: 'Source currency',
  },
} as const satisfies Record<string, import('@have-fish/core/statement').Mapping>

const IMPORTS = [
  ['chequing-1.csv', 'bank:chequing'],
  ['chequing-2.csv', 'bank:chequing'],
  ['chequing-1.csv', 'bank:chequing'],
  ['card.csv', 'visa'],
  ['wise.csv', 'wise:cad'],
  ['wise.csv', 'wise:eur'],
  ['wise.csv', 'wise:czk'],
  ['card-day-first.csv', 'visa'],
  ['card-positive.csv', 'visa'],
] as const

function seeded(): Where {
  const where = aSandbox('statements')
  seedInto(where, 'statements', at)
  return where
}

function inSandbox(where: Where, name: string): string {
  return join(where.root, 'statements', name)
}

function fileText(where: Where, name: string): string {
  return readFileSync(inSandbox(where, name), 'utf8')
}

function tableOf(where: Where, name: string): CsvTable {
  const parsed = readCsv(fileText(where, name))
  if (!parsed.ok) throw new Error(`${name} unreadable`)
  return parsed.table
}

function cellsOf(table: CsvTable, row: CsvRow): Record<string, string> {
  return Object.fromEntries(table.header.map((h, i) => [h, row.cells[i] ?? '']))
}

const identityOf = (row: StatementRow) =>
  `${row.date}|${row.description}|${row.amount}|${row.currency}`

function twinOf(rows: readonly StatementRow[]): StatementRow {
  const twin = rows.find(
    (row) => rows.filter((other) => identityOf(other) === identityOf(row)).length === 2,
  )
  if (twin === undefined) throw new Error('no identical pair')
  return twin
}

function expectQuoted(text: string) {
  for (const line of text.trimEnd().split('\n')) {
    expect(line).toMatch(/^"(?:[^"]|"")*"(?:,"(?:[^"]|"")*")*$/)
  }
}

function bytesOf(where: Where, name: string): Uint8Array<ArrayBuffer> {
  return Uint8Array.from(readFileSync(inSandbox(where, name)))
}

function guideOf(where: Where): string {
  return readFileSync(join(where.root, 'GUIDE.md'), 'utf8')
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
  const steps: WalkStep[] = IMPORTS.map(([file, accountName]) => {
    const account = byName.get(accountName)
    if (account === undefined || account.currency === null) throw new Error(`no ${accountName}`)
    return { file, account, rows: statementRows(where, file, account.currency) }
  })
  return { steps, walked: walk(walkAccounts, steps) }
}

function importStep(
  ctx: Context,
  where: Where,
  file: string,
  accountName: string,
  mapping: Mapping = MAPPINGS[file as keyof typeof MAPPINGS],
) {
  const account = accountsIn(ctx).find((a) => a.name === accountName)
  if (account === undefined) throw new Error(`no ${accountName}`)
  return ask(ctx, 'import.write', {
    file,
    bytes: bytesOf(where, file),
    accountId: account.id,
    mapping,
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

function quotedCells(line: string): { value: string; quoted: boolean }[] {
  const cells: { value: string; quoted: boolean }[] = []
  let i = 0
  while (i <= line.length) {
    let quoted = false
    let value = ''
    if (line[i] === '"') {
      quoted = true
      i++
      while (i < line.length && line[i] !== '"') {
        value += line[i]
        i++
      }
      i++
    } else {
      while (i < line.length && line[i] !== ',') {
        value += line[i]
        i++
      }
    }
    cells.push({ value, quoted })
    if (line[i] === ',') i++
    else break
  }
  return cells
}

function parseDayFirst(text: string): string {
  const [day, mon, year] = text.split(' ')
  const months = [
    'Jan',
    'Feb',
    'Mar',
    'Apr',
    'May',
    'Jun',
    'Jul',
    'Aug',
    'Sep',
    'Oct',
    'Nov',
    'Dec',
  ]
  const m = months.indexOf(mon ?? '') + 1
  return `${year}-${String(m).padStart(2, '0')}-${day}`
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
    const sumColumn = (file: string, column: string): number => {
      const table = tableOf(where, file)
      return table.rows.reduce((total, row) => total + cents(cellsOf(table, row)[column] ?? '0'), 0)
    }

    for (const [i, [file, accountName]] of IMPORTS.entries()) {
      const expected = walked[i]
      if (expected === undefined) throw new Error(`no walk result ${i}`)
      const answer = importStep(ctx, where, file, accountName)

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
      const after = accountsIn(ctx).find((a) => a.name === accountName)
      expect(after?.balance).toEqual([
        { amount: format(expected.balance), currency: expected.currency },
      ])
      balances.push(cents(after?.balance[0]?.amount ?? '0'))
      if (i === 7 || i === 8) {
        expect({
          written: answer.written,
          skipped: answer.skipped,
          other: answer.other,
        }).toEqual({ written: 8, skipped: 0, other: 0 })
      }
      const words =
        answer.written === 0 && answer.skipped > 0
          ? importWords.preview.nothingNew(file, answer.skipped)
          : importWords.written(file, accountName, answer)
      const lineAt = guide.indexOf(words)
      expect(lineAt, `${file} into ${accountName}`).toBeGreaterThan(last)
      last = lineAt
    }

    const step4 = walked[3]?.balance ?? 0
    const expected8 = step4 - sumColumn('card-day-first.csv', 'Amount')
    expect(balances[7]).toBe(expected8)
    expect(balances[8]).toBe(expected8 - sumColumn('card-positive.csv', 'amount'))
  })

  test("the guide's written lines are the app's words and the balance after", () => {
    const where = seeded()
    const { ctx } = ledgerIn(where)
    const accounts = accountsIn(ctx)
    const { walked } = walkData(where, accounts)
    const guide = guideOf(where)
    const byName = new Map(accounts.map((a) => [a.name, a]))

    for (const [i, [file, accountName]] of IMPORTS.entries()) {
      const result = walked[i]
      if (result === undefined) throw new Error(`no walk result ${i}`)
      const account = byName.get(accountName)
      if (account === undefined) throw new Error(`no ${accountName}`)
      const written = importWords.written(file, accountName, result)
      const balance =
        account.kind === 'card'
          ? `${accountWords.owed} ${money(-result.balance, result.currency)}`
          : money(result.balance, result.currency)
      const columns =
        file === 'card-positive.csv'
          ? 'Date = transaction_date, Amount = amount, Description = details, Currency = currency'
          : MAPPINGS[file].currency === null
            ? 'Date, Amount and Description, Currency None'
            : 'Date, Amount, Description and Currency'
      if (file === 'card.csv') {
        expect(guide).toContain(
          `4. card.csv (simplified) into visa. Pick ${columns}. Turn "${importWords.liability.label}" off: this file writes its charges below zero already. The app says "${written}". Balance after: ${balance}.`,
        )
      } else if (file === 'card-day-first.csv') {
        expect(guide).toContain(
          `8. card-day-first.csv into visa. Pick ${columns}. Leave "${importWords.liability.label}" on: this file writes its charges above zero. The app says "${written}". Balance after: ${balance}.`,
        )
      } else if (file === 'card-positive.csv') {
        expect(guide).toContain(
          `9. card-positive.csv into visa. Pick ${columns}. Leave "${importWords.liability.label}" on: this file writes its charges above zero. The app says "${written}". Balance after: ${balance}.`,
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

  test('the walk counts repeated, new and other-currency rows from the files', () => {
    const first: StatementRow = {
      line: 2,
      date: '2026-03-04',
      amount: '-12.00',
      description: 'Cedar Cafe',
      currency: 'CAD',
    }
    const fresh: StatementRow = {
      line: 3,
      date: '2026-03-05',
      amount: '-6.50',
      description: 'Harbour Books',
      currency: 'CAD',
    }
    const other: StatementRow = {
      line: 4,
      date: '2026-03-06',
      amount: '-7.25',
      description: 'Cedar Cafe',
      currency: 'EUR',
    }
    const account: WalkAccount = {
      id: 'account-1',
      name: 'bank:chequing',
      currency: 'CAD',
      balance: 0,
    }
    const results = walk(
      [account],
      [
        { file: 'one.csv', account, rows: [first] },
        { file: 'two.csv', account, rows: [first, fresh, other] },
      ],
    )

    expect(results[1]).toMatchObject({ written: 1, skipped: 1, other: 1 })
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

  test('wise.csv writes each currency once and leaves the others out', () => {
    const where = seeded()
    const { ctx } = ledgerIn(where)
    const rows = statementRows(where, 'wise.csv', 'CAD')
    let totalWritten = 0

    for (const [accountName, currency] of [
      ['wise:cad', 'CAD'],
      ['wise:eur', 'EUR'],
      ['wise:czk', 'CZK'],
    ] as const) {
      const answer = importStep(ctx, where, 'wise.csv', accountName)
      expect(answer).toMatchObject({
        written: rows.filter((r) => r.currency === currency).length,
        skipped: 0,
        other: rows.filter((r) => r.currency !== currency).length,
      })
      totalWritten += answer.written
    }
    expect(totalWritten).toBe(rows.length)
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
      `10. wise-history.csv into wise:cad. Pick Date = Finished on, Amount = Source amount (after fees), Description = Target name, Currency = Source currency, ${importWords.columns.direction} = Direction, ${importWords.direction.out} OUT. Preview only: do not import. Every row now shows under Out; with Fee at None the fee beside it isn't read, so the balance would come out short.`,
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

  test('chequing files quote every cell and write amounts in their style', () => {
    const where = seeded()
    const text = fileText(where, 'chequing-1.csv')
    const lines = text.trimEnd().split('\n')

    expect(lines[0]).toBe('"date","transaction","description","amount","balance","currency"')
    expectQuoted(text)
    expect(bankMoney(-2700)).toBe('-27.0')
    expect(bankMoney(-475)).toBe('-4.75')
    expect(bankMoney(123450)).toBe('1234.5')
    const table = tableOf(where, 'chequing-1.csv')
    const codeAt = table.header.indexOf('transaction')
    const amountAt = table.header.indexOf('amount')
    const balanceAt = table.header.indexOf('balance')
    for (const row of table.rows) {
      expect(['INT', 'SPEND', 'AFT_OUT', 'AFT_IN']).toContain(row.cells[codeAt])
      expect(row.cells[amountAt], 'amount style').toMatch(/^-?\d+\.(\d[1-9]|\d)$/)
      expect(row.cells[balanceAt], 'balance style').toMatch(/^-?\d+\.(\d[1-9]|\d)$/)
    }
  })

  test('card-day-first has its layout and newest rows first', () => {
    const where = seeded()
    const text = fileText(where, 'card-day-first.csv')
    expect(text.trimEnd().split('\n')[0]).toBe('Date,Date Processed,Description,Amount')
    expect(text).not.toContain('"')
    const table = tableOf(where, 'card-day-first.csv')
    expect(table.header).toEqual(['Date', 'Date Processed', 'Description', 'Amount'])
    const dateAt = table.header.indexOf('Date')
    const processedAt = table.header.indexOf('Date Processed')
    const amountAt = table.header.indexOf('Amount')
    let previous = ''
    for (const row of table.rows) {
      const date = row.cells[dateAt] ?? ''
      const processed = row.cells[processedAt] ?? ''
      expect(date).toMatch(/^\d{2} [A-Z][a-z]{2} \d{4}$/)
      expect(processed).toMatch(/^\d{2} [A-Z][a-z]{2} \d{4}$/)
      expect(parseDayFirst(processed) >= parseDayFirst(date)).toBe(true)
      const iso = parseDayFirst(date)
      expect(iso <= previous || previous === '').toBe(true)
      previous = iso
      expect(cents(row.cells[amountAt] ?? '0')).toBeGreaterThan(0)
    }
  })

  test('card-positive quotes every cell and dates its purchases', () => {
    const where = seeded()
    const text = fileText(where, 'card-positive.csv')
    const lines = text.trimEnd().split('\n')
    expect(lines[0]).toBe('"transaction_date","post_date","type","details","amount","currency"')
    expectQuoted(text)
    const table = tableOf(where, 'card-positive.csv')
    expect(table.header).toEqual([
      'transaction_date',
      'post_date',
      'type',
      'details',
      'amount',
      'currency',
    ])
    for (const row of table.rows) {
      const cells = cellsOf(table, row)
      expect(cells.type).toBe('Purchase')
      expect(cells.post_date ?? '').toMatch(/^\d{4}-\d{2}-\d{2}$/)
      expect(cells.transaction_date ?? '').toMatch(/^\d{4}-\d{2}-\d{2}$/)
      expect((cells.post_date ?? '') >= (cells.transaction_date ?? '')).toBe(true)
    }
  })

  test('card.csv is the simple newest-first layout the guide picks', () => {
    const where = seeded()
    const text = fileText(where, 'card.csv')
    expect(text.trimEnd().split('\n')[0]).toBe('Date,Description,Amount')
    expect(text).not.toContain('"')
    for (const line of text.trimEnd().split('\n')) expect(line.split(',')).toHaveLength(3)
    const table = tableOf(where, 'card.csv')
    let previous = ''
    let below = 0
    let above = 0
    for (const row of table.rows) {
      const [date, description, amount] = row.cells
      expect(date).toMatch(/^\d{4}-\d{2}-\d{2}$/)
      expect(description ?? '').not.toMatch(/[",]/)
      expect(amount ?? '').toMatch(/^-?\d+\.\d{2}$/)
      expect(date && previous === '' ? true : (date ?? '') <= previous).toBe(true)
      previous = date ?? ''
      if (cents(amount ?? '0') < 0) below++
      if (cents(amount ?? '0') > 0) above++
    }
    expect(below).toBeGreaterThan(0)
    expect(above).toBeGreaterThanOrEqual(2)
    const guide = guideOf(where)
    expect(guide).toContain('card.csv (simplified)')
    expect(guide).toContain('Date, Amount and Description, Currency None')
  })

  test('wise.csv is the simple oldest-first layout with its currency column', () => {
    const where = seeded()
    const text = fileText(where, 'wise.csv')
    expect(text.trimEnd().split('\n')[0]).toBe('Date,Description,Amount,Currency')
    expect(text).not.toContain('"')
    for (const line of text.trimEnd().split('\n')) expect(line.split(',')).toHaveLength(4)
    const table = tableOf(where, 'wise.csv')
    const currencies = new Set<string>()
    let previous = ''
    for (const row of table.rows) {
      const [date, description, amount, currency] = row.cells
      expect(date).toMatch(/^\d{4}-\d{2}-\d{2}$/)
      expect(description ?? '').not.toMatch(/[",]/)
      expect(amount ?? '').toMatch(/^-?\d+\.\d{2}$/)
      expect(['CAD', 'EUR', 'CZK']).toContain(currency)
      currencies.add(currency ?? '')
      expect((date ?? '') >= previous).toBe(true)
      previous = date ?? ''
    }
    expect([...currencies].sort()).toEqual(['CAD', 'CZK', 'EUR'])
    const guide = guideOf(where)
    for (const account of ['wise:cad', 'wise:eur', 'wise:czk']) {
      const line = guide
        .split('\n')
        .find((l) => l.includes('wise.csv (simplified) into ' + account))
      expect(line, account).toBeDefined()
      expect(line).toContain('Date, Amount, Description and Currency')
    }
  })

  test('wise-history has its twenty-one named columns', () => {
    const where = seeded()
    const first = fileText(where, 'wise-history.csv').split('\n')[0]
    expect(first).toBe(
      'ID,Status,Direction,"Created on","Finished on","Source fee amount","Source fee currency","Target fee amount","Target fee currency","Source name","Source amount (after fees)","Source currency","Target name","Target amount (after fees)","Target currency","Exchange rate",Reference,Batch,"Created by",Category,Note',
    )
  })

  test('wise-history quotes only ids, times, spaces and commas', () => {
    const where = seeded()
    const lines = fileText(where, 'wise-history.csv').trimEnd().split('\n')
    const header = quotedCells(lines[0] ?? '').map((c) => c.value)
    let sawQuoted = false
    let sawBare = false
    let sawEmpty = false
    for (const line of lines.slice(1)) {
      const cells = quotedCells(line)
      expect(cells).toHaveLength(header.length)
      cells.forEach((cell, i) => {
        const column = header[i] ?? ''
        if (cell.value === '') {
          expect(cell.quoted, column).toBe(false)
          sawEmpty = true
          return
        }
        const expected =
          column === 'ID' ||
          column === 'Created on' ||
          column === 'Finished on' ||
          cell.value.includes(' ') ||
          cell.value.includes(',')
        expect(cell.quoted, `${column} ${cell.value}`).toBe(expected)
        if (cell.quoted) sawQuoted = true
        else sawBare = true
      })
    }
    expect(sawQuoted).toBe(true)
    expect(sawBare).toBe(true)
    expect(sawEmpty).toBe(true)
  })

  test('each wise-history row converts its source amount to its target', () => {
    const where = seeded()
    const table = tableOf(where, 'wise-history.csv')
    const rows = table.rows.map((row) => cellsOf(table, row))
    const ids = new Set<string>()
    const targets = new Set<string>()
    for (const row of rows) {
      expect(row.Status).toBe('COMPLETED')
      expect(row.Direction).toBe('OUT')
      expect(row['Source currency']).toBe('CAD')
      expect(['EUR', 'CZK']).toContain(row['Target currency'])
      targets.add(row['Target currency'] ?? '')
      expect(row.ID).toMatch(/^CARD_TRANSACTION-\d+$/)
      if (row.ID !== undefined) ids.add(row.ID)
      expect(row['Source name']).toBe(row['Created by'])
      expect(row['Source name']).not.toBe('')
      expect(row.Category).toMatch(/^\w+$/)
      expect(row['Target fee amount']).toBe('')
      expect(row['Target fee currency']).toBe('')
      expect(row.Reference).toBe('')
      expect(row.Batch).toBe('')
      expect(row.Note).toBe('')
      expect(row['Created on']).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/)
      expect(row['Finished on']).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/)
      expect(row['Source fee amount']).toMatch(/^\d+\.\d{2}$/)
      expect(row['Source amount (after fees)']).toMatch(/^\d+\.\d{2}$/)
      expect(row['Target amount (after fees)']).toMatch(/^\d+\.\d{2}$/)
      const rate = row['Exchange rate'] ?? ''
      expect(rate).toMatch(/^\d+\.\d{16}$/)
      const [whole = '', frac = ''] = String(Number(rate)).split('.')
      expect(rate).toBe(`${whole}.${frac.padEnd(16, '0')}`)
      const source = cents(row['Source amount (after fees)'] ?? '0')
      const target = cents(row['Target amount (after fees)'] ?? '0')
      expect(Math.round(source * Number(rate))).toBe(target)
    }
    expect(ids.size).toBe(rows.length)
    expect(targets.has('EUR')).toBe(true)
    expect(targets.has('CZK')).toBe(true)
  })

  test('card.csv into visa with the switch on turns its charges into money in', () => {
    const where = seeded()
    const { ctx } = ledgerIn(where)
    const accounts = accountsIn(ctx)
    const { walked } = walkData(where, accounts)
    const start = STATEMENT_ACCOUNTS.find((a) => a.path === VISA)?.start ?? 0
    const step4 = walked[3]?.balance ?? 0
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

  test('card-day-first reads its processed dates too', () => {
    const where = seeded()
    const table = tableOf(where, 'card-day-first.csv')
    const mapping: Mapping = { ...MAPPINGS['card-day-first.csv'], date: 'Date Processed' }
    const read = readStatement(table, mapping, 'CAD')
    if (!read.ok) throw new Error('card-day-first processed dates unreadable')

    expect(read.rows).toHaveLength(table.rows.length)
    for (const [i, row] of table.rows.entries()) {
      expect(read.rows[i]?.date).toBe(parseDayFirst(cellsOf(table, row)['Date Processed'] ?? ''))
    }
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

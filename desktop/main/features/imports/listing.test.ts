import { describe, expect, test } from 'vitest'
import { runCommand } from '../../commands/run'
import type { Ledger } from '../../db/ledger'
import { applyLocal } from '../../ledger/apply'
import { aLedgerOf, anAccount, aSpend, NOW, ok, recorded } from '../../ledger/fixtures'
import { anImport, importedFrom } from '../../ledger/imports.fixtures'
import { undoLast } from '../../undo/steps'
import { editSpend, removeSpend } from '../spends/spends'
import { accountAt, setup } from '../spends/spends.fixtures'
import { listTransactions } from '../spends/transactions'
import { listImports } from './listing'
import { bytesOf, log, withCzk, writeJuly } from './statement.fixtures'

const NIL = '00000000-0000-0000-0000-000000000000'

function idNamed(ledger: Ledger, description: string): string {
  const row = listTransactions(ledger.db).find((one) => one.description === description)
  if (row === undefined) throw new Error(`no row named ${description}`)
  return row.id
}

function czkPostings(from: string, to: string, amount: string) {
  return [
    { accountId: from, amount: `-${amount}`, currency: 'CZK' },
    { accountId: to, amount, currency: 'CZK' },
  ]
}

describe('listImports', () => {
  test('lists a written import with its account, days, state and count left', () => {
    const { ledger, ctx, czk } = withCzk()
    const answer = writeJuly(ctx, czk.id)

    expect(listImports(ledger.db)).toEqual([
      {
        id: answer.id,
        file: 'july.csv',
        account: 'wise:czk',
        from: '2026-07-14',
        to: '2026-07-15',
        state: 'open',
        left: 2,
      },
    ])
  })

  test('lists nothing for a ledger with no import', () => {
    const { ledger } = setup()

    expect(listImports(ledger.db)).toEqual([])
  })

  test('lists the newest written import first', () => {
    const { ledger, ctx, czk } = withCzk()
    writeJuly(ctx, czk.id, { file: 'july.csv' })
    const aug = bytesOf('Date,Amount,Description\n2026-08-02,-3.00,Tea')
    writeJuly(ctx, czk.id, { file: 'aug.csv', bytes: aug })

    expect(listImports(ledger.db).map(({ file }) => file)).toEqual(['aug.csv', 'july.csv'])
  })

  test('counts one row left after Coffee is refiled to a category', () => {
    const { ledger, ctx, czk } = withCzk()
    writeJuly(ctx, czk.id)
    const coffee = idNamed(ledger, 'Coffee')
    ok(
      editSpend(ctx, {
        id: coffee,
        amount: '12.50',
        description: 'Coffee',
        to: { category: 'food' },
      }),
    )

    expect(listImports(ledger.db)[0]?.left).toBe(1)
  })

  test('counts income and a spend left to sort', () => {
    const { ledger, ctx, czk } = withCzk()
    writeJuly(ctx, czk.id)

    expect(listImports(ledger.db)[0]?.left).toBe(2)
  })

  test('counts a row again when Coffee goes back to unsorted', () => {
    const { ledger, ctx, czk } = withCzk()
    writeJuly(ctx, czk.id)
    const coffee = idNamed(ledger, 'Coffee')
    ok(
      editSpend(ctx, {
        id: coffee,
        amount: '12.50',
        description: 'Coffee',
        to: { category: 'food' },
      }),
    )
    ok(editSpend(ctx, { id: coffee, amount: '12.50', description: 'Coffee', to: { category: '' } }))

    expect(listImports(ledger.db)[0]?.left).toBe(2)
  })

  test('counts one row left after Salary is given an income source', () => {
    const { ledger, ctx, czk } = withCzk()
    writeJuly(ctx, czk.id)
    const salary = idNamed(ledger, 'Salary')
    ok(
      editSpend(ctx, {
        id: salary,
        amount: '1500',
        description: 'Salary',
        from: { income: 'salary' },
      }),
    )

    expect(listImports(ledger.db)[0]?.left).toBe(1)
  })

  test('counts one row left after Coffee is removed', () => {
    const { ledger, ctx, czk } = withCzk()
    writeJuly(ctx, czk.id)
    ok(removeSpend(ctx, { id: idNamed(ledger, 'Coffee') }))

    expect(listImports(ledger.db)[0]?.left).toBe(1)
  })

  test('lists nothing after an import is undone', () => {
    const { ledger, ctx, czk } = withCzk()
    writeJuly(ctx, czk.id)
    ok(undoLast(ctx))

    expect(listImports(ledger.db)).toEqual([])
  })

  test('lists a finished import with its count left', () => {
    const { ledger, czk } = withCzk()
    const imp = anImport({ state: 'finished', accountId: czk.id })
    const unsorted = anAccount({ path: 'expenses:unsorted', kind: 'category' })
    const row = aSpend(czk.id, unsorted.id, '12.50', {
      postings: czkPostings(czk.id, unsorted.id, '12.50'),
      origin: importedFrom(imp),
    })
    ok(applyLocal(ledger, [imp, unsorted, row], NOW))

    expect(listImports(ledger.db)).toEqual([
      {
        id: imp.id,
        file: imp.file,
        account: 'wise:czk',
        from: imp.from,
        to: imp.to,
        state: 'finished',
        left: 1,
      },
    ])
  })

  test('counts each import only its own rows', () => {
    const { ledger, ctx, czk } = withCzk()
    const second = anAccount({ path: 'assets:wise:czk2', kind: 'bank', currency: 'CZK' })
    ok(applyLocal(ledger, [second], NOW))
    writeJuly(ctx, czk.id)
    const one = bytesOf('Date,Amount,Description\n2026-08-02,-3.00,Tea')
    writeJuly(ctx, second.id, { file: 'aug.csv', bytes: one })

    expect(listImports(ledger.db).map(({ file, left }) => [file, left])).toEqual([
      ['aug.csv', 1],
      ['july.csv', 2],
    ])
  })

  test('drops rows of the nil import from the count', () => {
    const { ledger, ctx, czk } = withCzk()
    writeJuly(ctx, czk.id)
    const unsorted = accountAt(ledger, 'expenses:unsorted')
    const nil = anImport({ id: NIL })
    const row = aSpend(czk.id, unsorted.id, '1.00', {
      postings: czkPostings(czk.id, unsorted.id, '1.00'),
      origin: importedFrom(nil),
    })
    ok(applyLocal(ledger, [row], NOW))

    const listed = listImports(ledger.db)
    expect(listed).toHaveLength(1)
    expect(listed[0]).toMatchObject({ file: 'july.csv', left: 2 })
  })

  test('lists an import whose account is missing with no account name', () => {
    const { ledger } = withCzk()
    const imp = anImport()
    ok(applyLocal(ledger, [imp], NOW))

    expect(listImports(ledger.db)).toEqual([
      {
        id: imp.id,
        file: imp.file,
        account: null,
        from: imp.from,
        to: imp.to,
        state: imp.state,
        left: 0,
      },
    ])
  })
})

describe('import.list', () => {
  test('answers import.list and refuses other input', () => {
    const { ctx, czk } = withCzk()
    const answer = writeJuly(ctx, czk.id)

    expect(runCommand(ctx, 'import.list', {}, log)).toEqual({
      ok: true,
      value: [
        {
          id: answer.id,
          file: 'july.csv',
          account: 'wise:czk',
          from: '2026-07-14',
          to: '2026-07-15',
          state: 'open',
          left: 2,
        },
      ],
    })
    expect(runCommand(ctx, 'import.list', { x: 1 }, log)).toMatchObject({
      ok: false,
      error: 'INPUT_MALFORMED',
    })
  })
})

describe('at ten years', { timeout: 120_000 }, () => {
  const THREE = bytesOf(
    'Date,Amount,Description\n2026-07-14,-1.00,One\n2026-07-15,-2.00,Two\n2026-07-16,-3.00,Three',
  )

  function ledgerWithThree() {
    const set = setup(aLedgerOf(50_000))
    const czk = anAccount({ path: 'assets:wise:czk', kind: 'bank', currency: 'CZK' })
    ok(applyLocal(set.ledger, [czk], NOW))
    writeJuly(set.ctx, czk.id, { file: 'three.csv', bytes: THREE })
    return set
  }

  test('lists a three-row import quickly on a fifty-thousand-spend ledger', () => {
    const { ledger } = ledgerWithThree()
    expect(listImports(ledger.db)[0]?.left).toBe(3)

    listImports(ledger.db)
    const started = performance.now()
    listImports(ledger.db)
    const took = performance.now() - started

    // About 0 ms warm, bounded about seven times over for a cold or busy runner.
    expect(took).toBeLessThan(100)
  })

  test('counts rows from the two unsorted accounts by index', () => {
    const { ledger } = ledgerWithThree()
    const plan = recorded(() => listImports(ledger.db)).map(({ sql, args }) =>
      ledger.db
        .prepare<unknown[], { detail: string }>(`EXPLAIN QUERY PLAN ${sql}`)
        .all(...args)
        .map((row) => row.detail),
    )
    const counts = plan.find((lines) => lines.some((line) => line.includes('accounts_path_key')))
    expect(counts).toBeDefined()

    expect(
      counts?.some(
        (line) => line.startsWith('SEARCH a USING') && line.includes('accounts_path_key'),
      ),
    ).toBe(true)
    expect(
      counts?.some(
        (line) =>
          line.startsWith('SEARCH p USING') && line.includes('postings_account_transaction'),
      ),
    ).toBe(true)
    expect(
      counts?.some((line) => line.startsWith('SEARCH t USING') && line.includes('(id=?)')),
    ).toBe(true)
    expect(counts?.some((line) => line.startsWith('SCAN'))).toBe(false)
  })
})

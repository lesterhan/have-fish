import { describe, expect, test } from 'vitest'
import { runCommand } from '../../commands/run'
import { applyLocal } from '../../ledger/apply'
import { aLedgerOf, anAccount, aSpendIn, NOW, ok, recorded } from '../../ledger/fixtures'
import { anImport, importedFrom } from '../../ledger/imports.fixtures'
import { timedUnder } from '../../ledger/timed.fixtures'
import { undoLast } from '../../undo/steps'
import { editSpend, removeSpend } from '../spends/spends'
import { accountAt, setup } from '../spends/spends.fixtures'
import { listTransactions } from '../spends/transactions'
import { listImports, rowIdsLeft } from './listing'
import { bytesOf, log, only, withCzk, writeJuly } from './statement.fixtures'

const NIL = '00000000-0000-0000-0000-000000000000'

/** The import's id, which a file that wrote rows always has. */
function idOf(answer: ReturnType<typeof writeJuly>): string {
  if (answer.id === null) throw new Error('expected an import id')
  return answer.id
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
    const coffee = only(ledger, 'Coffee').id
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
    const coffee = only(ledger, 'Coffee').id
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
    const salary = only(ledger, 'Salary').id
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
    ok(removeSpend(ctx, { id: only(ledger, 'Coffee').id }))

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
    const row = aSpendIn('CZK', czk.id, unsorted.id, '12.50', { origin: importedFrom(imp) })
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
    const row = aSpendIn('CZK', czk.id, unsorted.id, '1.00', { origin: importedFrom(nil) })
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

describe('rowIdsLeft', () => {
  test('write JULY -> rowIdsLeft is Salary then Coffee', () => {
    const { ledger, ctx, czk } = withCzk()
    const id = idOf(writeJuly(ctx, czk.id))

    expect(rowIdsLeft(ledger.db, id)).toEqual([
      only(ledger, 'Salary').id,
      only(ledger, 'Coffee').id,
    ])
  })

  test('refiling Coffee to food leaves only Salary', () => {
    const { ledger, ctx, czk } = withCzk()
    const id = idOf(writeJuly(ctx, czk.id))
    const coffee = only(ledger, 'Coffee').id
    ok(
      editSpend(ctx, {
        id: coffee,
        amount: '12.50',
        description: 'Coffee',
        to: { category: 'food' },
      }),
    )

    expect(rowIdsLeft(ledger.db, id)).toEqual([only(ledger, 'Salary').id])
  })

  test('removing Coffee leaves only Salary', () => {
    const { ledger, ctx, czk } = withCzk()
    const id = idOf(writeJuly(ctx, czk.id))
    ok(removeSpend(ctx, { id: only(ledger, 'Coffee').id }))

    expect(rowIdsLeft(ledger.db, id)).toEqual([only(ledger, 'Salary').id])
  })

  test('each import names only its own rows', () => {
    const { ledger, ctx, czk } = withCzk()
    const second = anAccount({ path: 'assets:wise:czk2', kind: 'bank', currency: 'CZK' })
    ok(applyLocal(ledger, [second], NOW))
    const july = idOf(writeJuly(ctx, czk.id))
    const one = bytesOf('Date,Amount,Description\n2026-08-02,-3.00,Tea')
    const aug = idOf(writeJuly(ctx, second.id, { file: 'aug.csv', bytes: one }))

    expect(rowIdsLeft(ledger.db, july)).toEqual([
      only(ledger, 'Salary').id,
      only(ledger, 'Coffee').id,
    ])
    expect(rowIdsLeft(ledger.db, aug)).toEqual([only(ledger, 'Tea').id])
  })

  test('a UUID no import has answers no rows', () => {
    const { ledger, ctx, czk } = withCzk()
    writeJuly(ctx, czk.id)

    expect(rowIdsLeft(ledger.db, NIL)).toEqual([])
  })

  test('four rows answer in the list’s order', () => {
    const { ledger, ctx, czk } = withCzk()
    const four = bytesOf(
      'Date,Amount,Description\n2026-07-14,-1.00,One\n2026-07-14,-2.00,Two\n2026-07-15,-3.00,Three\n2026-07-16,-4.00,Four',
    )
    const id = idOf(writeJuly(ctx, czk.id, { file: 'four.csv', bytes: four }))
    const ids = rowIdsLeft(ledger.db, id)
    const theirs = new Set(ids)

    expect(ids).toHaveLength(4)
    expect(ids).toEqual(
      listTransactions(ledger.db)
        .map((row) => row.id)
        .filter((id) => theirs.has(id)),
    )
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

describe('import.rows', () => {
  test('answers import.rows and refuses malformed input', () => {
    const { ledger, ctx, czk } = withCzk()
    const id = idOf(writeJuly(ctx, czk.id))

    expect(runCommand(ctx, 'import.rows', { id }, log)).toEqual({
      ok: true,
      value: [only(ledger, 'Salary').id, only(ledger, 'Coffee').id],
    })
    expect(runCommand(ctx, 'import.rows', { id: 'x' }, log)).toMatchObject({
      ok: false,
      error: 'INPUT_MALFORMED',
    })
  })
})

describe('at ten years', { timeout: 120_000 }, () => {
  const THREE = bytesOf(
    'Date,Amount,Description\n2026-07-14,-1.00,One\n2026-07-15,-2.00,Two\n2026-07-16,-3.00,Three',
  )
  const YEAR = bytesOf(
    [
      'Date,Amount,Description',
      ...Array.from({ length: 3000 }, (_, i) => `2026-07-14,-${(i % 900) + 1}.00,Row ${i + 1}`),
    ].join('\n'),
  )

  function ledgerWith(file: string, bytes: Uint8Array) {
    const set = setup(aLedgerOf(50_000))
    const czk = anAccount({ path: 'assets:wise:czk', kind: 'bank', currency: 'CZK' })
    ok(applyLocal(set.ledger, [czk], NOW))
    const imported = writeJuly(set.ctx, czk.id, { file, bytes })
    return { ...set, importId: idOf(imported) }
  }

  function ledgerWithThree() {
    return ledgerWith('three.csv', THREE)
  }

  function ledgerWithYear() {
    return ledgerWith('year.csv', YEAR)
  }

  function planOf(ledger: ReturnType<typeof aLedgerOf>, during: () => void): string[][] {
    return recorded(during).map(({ sql, args }) =>
      ledger.db
        .prepare<unknown[], { detail: string }>(`EXPLAIN QUERY PLAN ${sql}`)
        .all(...args)
        .map((row) => row.detail),
    )
  }

  function warm<T>(run: () => T): { value: T; took: number } {
    run()
    const started = performance.now()
    const value = run()
    return { value, took: performance.now() - started }
  }

  test('lists a three-row import quickly on a fifty-thousand-spend ledger', () => {
    const { ledger } = ledgerWithThree()
    expect(listImports(ledger.db)[0]?.left).toBe(3)

    // About 0.02 ms warm; bounded at 100 ms, seven times that rounded up to the next 100 ms,
    // for a cold or busy runner.
    const { took } = warm(() => listImports(ledger.db))
    expect(took).toBeLessThan(100)
  })

  test('counts rows from the two unsorted accounts by index', () => {
    const { ledger } = ledgerWithThree()
    const counts = planOf(ledger, () => listImports(ledger.db)).find((lines) =>
      lines.some((line) => line.includes('accounts_path_key')),
    )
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

  test('a year of 3,000 unsorted rows answers its ids at ten years', () => {
    const { ledger, importId } = ledgerWithYear()

    // Bounded as listImports is: a cold or busy runner slows both sides.
    timedUnder(100, () => {
      const { value: ids, took } = warm(() => rowIdsLeft(ledger.db, importId))
      expect(ids).toHaveLength(3000)
      return took
    })
  })

  test('searches the rows by the unsorted indexes and sorts only the import’s rows', () => {
    const { ledger, importId } = ledgerWithYear()
    const plan = planOf(ledger, () => rowIdsLeft(ledger.db, importId))
    expect(plan).toHaveLength(1)
    const lines = plan[0] ?? []
    const searches = lines.filter((line) => line.startsWith('SEARCH'))

    expect(searches).toHaveLength(3)
    expect(
      searches.some(
        (line) => line.startsWith('SEARCH a USING') && line.includes('accounts_path_key'),
      ),
    ).toBe(true)
    expect(
      searches.some(
        (line) =>
          line.startsWith('SEARCH p USING') && line.includes('postings_account_transaction'),
      ),
    ).toBe(true)
    expect(
      searches.some((line) => line.startsWith('SEARCH t USING') && line.includes('(id=?)')),
    ).toBe(true)
    expect(lines.some((line) => line.startsWith('SCAN'))).toBe(false)
    const sorts = lines.filter((line) => line.startsWith('USE TEMP B-TREE'))
    expect(sorts).toContain('USE TEMP B-TREE FOR GROUP BY')
    expect(sorts).toContain('USE TEMP B-TREE FOR ORDER BY')
    expect(
      lines.filter((line) => !line.startsWith('SEARCH') && !line.startsWith('USE TEMP B-TREE')),
    ).toEqual([])
  })
})

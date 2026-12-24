import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { formatVersion } from '@have-fish/core/version'
import { readVersioned } from '@have-fish/core/versioned'
import Database from 'better-sqlite3'
import { drizzle } from 'drizzle-orm/better-sqlite3'
import { afterEach, beforeEach, describe, expect, onTestFinished, test } from 'vitest'
import { getDocument } from '../ledger/store'
import { migrate } from './migrate'
import { MIGRATIONS } from './migrations'
import { meta } from './schema'

const NOW = Date.UTC(2026, 9, 22, 12)

let db: Database.Database
beforeEach(() => {
  db = new Database(':memory:')
  // A new file is never backed up, so the folder is never made.
  migrate(db, MIGRATIONS, NOW, join(tmpdir(), 'havefish-never-written'))
})
afterEach(() => db.close())

describe('meta', () => {
  const row = {
    ledgerId: '0123456789abcdef0123456789abcdef',
    deviceId: '0123456789abcdef',
    installId: 'install-1',
    clockWallMs: 0,
    clockCounter: 0,
    createdAt: NOW,
  }

  test('takes a row, which gets id 1', () => {
    const orm = drizzle(db)
    orm.insert(meta).values(row).run()
    expect(orm.select().from(meta).all()).toEqual([{ id: 1, ...row }])
  })

  test('refuses a second row', () => {
    const orm = drizzle(db)
    orm.insert(meta).values(row).run()
    expect(() => orm.insert(meta).values(row).run()).toThrow('meta_one_row')
  })

  describe.each([
    ['ledgerId', 32, 'meta_ledger_id'],
    ['deviceId', 16, 'meta_device_id'],
  ] as const)('%s', (column, length, check) => {
    test.each([
      ['short', 'a'.repeat(length - 1)],
      ['long', 'a'.repeat(length + 1)],
      ['uppercase', 'A'.repeat(length)],
      ['not hex', `${'a'.repeat(length - 1)}g`],
    ])('refuses one that is %s', (_why, value) => {
      const insert = () =>
        drizzle(db)
          .insert(meta)
          .values({ ...row, [column]: value })
          .run()
      expect(insert).toThrow(check)
    })
  })
})

describe('the ledger tables', () => {
  const columns = (table: string) =>
    (db.pragma(`table_info(${table})`) as { name: string; type: string; notnull: number }[]).map(
      ({ name, type, notnull }) => `${name} ${type}${notnull ? ' not null' : ''}`,
    )
  const indexes = (table: string) =>
    db
      .prepare(
        `SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = ? AND sql IS NOT NULL`,
      )
      .pluck()
      .all(table)
  const foreignKeys = (table: string) =>
    (
      db.pragma(`foreign_key_list(${table})`) as {
        from: string
        table: string
        on_delete: string
      }[]
    ).map(({ from, table, on_delete }) => `${from} -> ${table} on delete ${on_delete}`)

  test('accounts', () => {
    expect(columns('accounts')).toEqual([
      'id TEXT not null',
      'path TEXT not null',
      'pathKey TEXT not null',
      'kind TEXT not null',
      'deletedAt INTEGER',
      'version TEXT not null',
      'originSource TEXT not null',
      'originCreatedAt INTEGER not null',
      'originDeviceId TEXT not null',
      'originFile TEXT',
      'originLine INTEGER',
      'originText TEXT',
      'currency TEXT',
      'originImportId TEXT',
    ])
    expect(indexes('accounts')).toEqual(['accounts_path_key'])
  })

  test('transactions', () => {
    expect(columns('transactions')).toEqual([
      'id TEXT not null',
      'date TEXT not null',
      'description TEXT not null',
      'deletedAt INTEGER',
      'version TEXT not null',
      'originSource TEXT not null',
      'originCreatedAt INTEGER not null',
      'originDeviceId TEXT not null',
      'originFile TEXT',
      'originLine INTEGER',
      'originText TEXT',
      'originImportId TEXT',
      'ruleId TEXT',
      'joinedInto TEXT',
    ])
    expect(indexes('transactions')).toEqual([
      'transactions_date',
      'transactions_listed',
      'transactions_joined_into',
    ])
  })

  test('rates', () => {
    expect(columns('rates')).toEqual([
      'id TEXT not null',
      'date TEXT not null',
      'fromCurrency TEXT not null',
      'toCurrency TEXT not null',
      'rate TEXT not null',
      'published TEXT',
      'deletedAt INTEGER',
      'version TEXT not null',
      'originSource TEXT not null',
      'originCreatedAt INTEGER not null',
      'originDeviceId TEXT not null',
      'originFile TEXT',
      'originLine INTEGER',
      'originText TEXT',
      'originImportId TEXT',
    ])
    expect(indexes('rates')).toEqual(['rates_date'])
  })

  test('settings', () => {
    expect(columns('settings')).toEqual([
      'id TEXT not null',
      'name TEXT not null',
      'chosen TEXT not null',
      'deletedAt INTEGER',
      'version TEXT not null',
      'originSource TEXT not null',
      'originCreatedAt INTEGER not null',
      'originDeviceId TEXT not null',
      'originFile TEXT',
      'originLine INTEGER',
      'originText TEXT',
      'originImportId TEXT',
    ])
    expect(indexes('settings')).toEqual([])
  })

  test('imports', () => {
    expect(columns('imports')).toEqual([
      'id TEXT not null',
      'file TEXT not null',
      'hash TEXT not null',
      'accountId TEXT not null',
      'formatId TEXT',
      'fromDate TEXT not null',
      'toDate TEXT not null',
      'written INTEGER not null',
      'skipped INTEGER not null',
      'state TEXT not null',
      'deletedAt INTEGER',
      'version TEXT not null',
      'originSource TEXT not null',
      'originCreatedAt INTEGER not null',
      'originDeviceId TEXT not null',
      'originFile TEXT',
      'originLine INTEGER',
      'originText TEXT',
      'originImportId TEXT',
    ])
    expect(indexes('imports')).toEqual([])
    expect(foreignKeys('imports')).toEqual([])
  })

  test('bankFormats', () => {
    expect(columns('bankFormats')).toEqual([
      'id TEXT not null',
      'accountId TEXT not null',
      'header TEXT not null',
      'date TEXT not null',
      'amount TEXT not null',
      'description TEXT not null',
      'currency TEXT',
      'deletedAt INTEGER',
      'version TEXT not null',
      'originSource TEXT not null',
      'originCreatedAt INTEGER not null',
      'originDeviceId TEXT not null',
      'originFile TEXT',
      'originLine INTEGER',
      'originText TEXT',
      'originImportId TEXT',
      'status TEXT',
      'paid TEXT',
      'fee TEXT',
      'byCurrency TEXT not null',
    ])
    expect(indexes('bankFormats')).toEqual([])
    expect(foreignKeys('bankFormats')).toEqual([])
  })

  test('balanceChecks', () => {
    expect(columns('balanceChecks')).toEqual([
      'id TEXT not null',
      'accountId TEXT not null',
      'date TEXT not null',
      'amount TEXT not null',
      'currency TEXT not null',
      'deletedAt INTEGER',
      'version TEXT not null',
      'originSource TEXT not null',
      'originCreatedAt INTEGER not null',
      'originDeviceId TEXT not null',
      'originFile TEXT',
      'originLine INTEGER',
      'originText TEXT',
      'originImportId TEXT',
    ])
    expect(indexes('balanceChecks')).toEqual([])
    expect(foreignKeys('balanceChecks')).toEqual([])
  })

  test('postings, keyed by transaction and position', () => {
    expect(columns('postings')).toEqual([
      'transactionId TEXT not null',
      'position INTEGER not null',
      'accountId TEXT not null',
      'amountCents INTEGER not null',
      'currency TEXT not null',
      'date TEXT',
    ])
    const key = (db.pragma('table_info(postings)') as { name: string; pk: number }[])
      .filter((c) => c.pk > 0)
      .sort((a, b) => a.pk - b.pk)
      .map((c) => c.name)
    expect(key).toEqual(['transactionId', 'position'])
    expect(indexes('postings')).toEqual([
      'postings_account_balance',
      'postings_account_transaction',
      'postings_dated',
    ])
  })

  test('outbox, keyed by a row id, with one row per document', () => {
    expect(columns('outbox')).toEqual([
      'rowId TEXT not null',
      'docType TEXT not null',
      'docId TEXT not null',
      'version TEXT not null',
      'body TEXT not null',
    ])
    expect(indexes('outbox')).toEqual(['outbox_doc'])
    const insert = db.prepare(
      `INSERT INTO outbox (rowId, docType, docId, version, body) VALUES (?, ?, ?, 'v', '{}')`,
    )
    insert.run('row-1', 'transaction', 'doc-1')
    insert.run('row-2', 'account', 'doc-1')
    expect(() => insert.run('row-3', 'transaction', 'doc-1')).toThrow('UNIQUE constraint failed')
  })

  test('only the transaction is a foreign key: an account can arrive after its postings', () => {
    expect(foreignKeys('postings')).toEqual(['transactionId -> transactions on delete CASCADE'])
  })

  const TXN = '00000000-0000-4000-8000-000000000001'
  const ACCOUNT = '00000000-0000-4000-8000-000000000002'
  const insertTransaction = () =>
    db
      .prepare(
        `INSERT INTO transactions (id, date, description, version, originSource, originCreatedAt, originDeviceId) VALUES (?, '2026-10-29', '', 'v', 'manual', 0, '0123456789abcdef')`,
      )
      .run(TXN)
  const insertPosting = (amountCents: unknown) =>
    db
      .prepare(
        `INSERT INTO postings (transactionId, position, accountId, amountCents, currency) VALUES (?, 0, ?, ?, 'CAD')`,
      )
      .run(TXN, ACCOUNT, amountCents)

  test('a posting takes integer cents, and refuses an amount as text', () => {
    insertTransaction()
    expect(() => insertPosting('12.50')).toThrow('postings_amount_cents_integer')
    expect(() => insertPosting(12.5)).toThrow('postings_amount_cents_integer')
    insertPosting(-1250)
    expect(db.prepare('SELECT amountCents FROM postings').pluck().get()).toBe(-1250)
  })

  test('deleting a transaction deletes its postings', () => {
    insertTransaction()
    insertPosting(-1250)
    db.prepare('DELETE FROM transactions WHERE id = ?').run(TXN)
    expect(db.prepare('SELECT count(*) FROM postings').pluck().get()).toBe(0)
  })

  test('an account takes no currency, meaning any, or one', () => {
    const insert = db.prepare(
      `INSERT INTO accounts (id, path, pathKey, kind, currency, version, originSource, originCreatedAt, originDeviceId) VALUES (?, 'assets:cash', 'assets:cash', 'cash', ?, 'v', 'manual', 0, '0123456789abcdef')`,
    )
    insert.run(ACCOUNT, null)
    insert.run(TXN, 'CAD')
    expect(db.prepare('SELECT currency FROM accounts ORDER BY currency').pluck().all()).toEqual([
      null,
      'CAD',
    ])
  })

  test('two accounts can share a path', () => {
    const insert = db.prepare(
      `INSERT INTO accounts (id, path, pathKey, kind, version, originSource, originCreatedAt, originDeviceId) VALUES (?, 'assets:cash', 'assets:cash', 'cash', 'v', 'manual', 0, '0123456789abcdef')`,
    )
    insert.run(ACCOUNT)
    insert.run(TXN)
    expect(db.prepare('SELECT count(*) FROM accounts').pluck().get()).toBe(2)
  })

  test.each(['accounts', 'transactions', 'rates', 'settings', 'balanceChecks'])(
    '%s refuse a row with no origin',
    (table) => {
      // Every other column is given, so only the origin's can refuse it.
      const given = (db.pragma(`table_info(${table})`) as { name: string }[])
        .map((c) => c.name)
        .filter((name) => !name.startsWith('origin'))
      const placeholders = given.map(() => '?').join(', ')
      const insert = () =>
        db
          .prepare(`INSERT INTO ${table} (${given.join(', ')}) VALUES (${placeholders})`)
          .run(given.map(() => 'x'))
      expect(insert).toThrow(`NOT NULL constraint failed: ${table}.originSource`)
    },
  )
})

/** An in-memory file stopped before `tag` with `insert`'s rows, then migrated through `tag`. */
function fileBefore(tag: string, insert: (db: Database.Database) => void): Database.Database {
  const db = new Database(':memory:')
  onTestFinished(() => {
    db.close()
  })
  const before = MIGRATIONS.filter((m) => m.tag < tag)
  migrate(db, before, NOW, join(tmpdir(), 'havefish-never-written'))
  insert(db)
  const backups = mkdtempSync(join(tmpdir(), 'havefish-migrated-'))
  onTestFinished(() => rmSync(backups, { recursive: true, force: true }))
  const through = MIGRATIONS.filter((m) => m.tag <= tag)
  expect(migrate(db, through, NOW, backups)).toEqual({ ok: true, value: [tag] })
  return db
}

describe('0010_imports', () => {
  const MANUAL_ID = '00000000-0000-4000-8000-000000000001'
  const IMPORTED_ID = '00000000-0000-4000-8000-000000000002'
  const NIL = '00000000-0000-0000-0000-000000000000'
  const VERSION = { wallMs: NOW, counter: 0, deviceId: '0123456789abcdef' }
  const MANUAL_DOC = {
    type: 'transaction',
    id: MANUAL_ID,
    date: '2026-10-29',
    description: 'Groceries',
    postings: [
      { accountId: '00000000-0000-4000-8000-0000000000a1', amount: '-12.50', currency: 'CAD' },
      { accountId: '00000000-0000-4000-8000-0000000000a2', amount: '12.50', currency: 'CAD' },
    ],
    deletedAt: null,
    origin: { source: 'manual', createdAt: 0, deviceId: '0123456789abcdef' },
  } as const
  const IMPORTED_DOC = {
    ...MANUAL_DOC,
    id: IMPORTED_ID,
    origin: {
      source: 'import',
      createdAt: 0,
      deviceId: '0123456789abcdef',
      file: 'td-oct.csv',
      line: 15,
      text: 'GROCER',
    },
  } as const
  const manualBody = JSON.stringify({ doc: MANUAL_DOC, version: VERSION })
  const importedBody = JSON.stringify({ doc: IMPORTED_DOC, version: VERSION })

  function insert(db: Database.Database) {
    db.exec(`
      INSERT INTO transactions (id, date, description, deletedAt, version, originSource,
        originCreatedAt, originDeviceId, originFile, originLine, originText) VALUES
        ('${MANUAL_ID}', '2026-10-29', 'Groceries', NULL, 'v', 'manual', 0,
          '0123456789abcdef', NULL, NULL, NULL),
        ('${IMPORTED_ID}', '2026-10-29', 'Groceries', NULL, 'v', 'import', 0,
          '0123456789abcdef', 'td-oct.csv', 15, 'GROCER');
    `)
    const insertOutbox = db.prepare(
      'INSERT INTO outbox (rowId, docType, docId, version, body) VALUES (?, ?, ?, ?, ?)',
    )
    insertOutbox.run('row-manual', 'transaction', MANUAL_ID, 'v', manualBody)
    insertOutbox.run('row-imported', 'transaction', IMPORTED_ID, 'v', importedBody)
  }

  test('gives an imported row the nil UUID, and a manual row null', () => {
    const db = fileBefore('0010_imports', insert)
    expect(db.prepare('SELECT id, originImportId FROM transactions ORDER BY id').all()).toEqual([
      { id: MANUAL_ID, originImportId: null },
      { id: IMPORTED_ID, originImportId: NIL },
    ])
  })

  test('gives an imported transaction body still queued the nil UUID', () => {
    const db = fileBefore('0010_imports', insert)
    const body = db.prepare('SELECT body FROM outbox WHERE docId = ?').pluck().get(IMPORTED_ID)
    expect(JSON.parse(body as string).doc).toEqual({
      ...IMPORTED_DOC,
      origin: { ...IMPORTED_DOC.origin, importId: NIL },
    })
  })

  test('leaves a manual transaction body as it was, byte for byte', () => {
    const db = fileBefore('0010_imports', insert)
    expect(db.prepare('SELECT body FROM outbox WHERE docId = ?').pluck().get(MANUAL_ID)).toBe(
      manualBody,
    )
  })
})

describe('0012_rule-id', () => {
  const SPEND_ID = '00000000-0000-4000-8000-000000000001'
  const ACCOUNT_ID = '00000000-0000-4000-8000-000000000002'
  const VERSION = { wallMs: NOW, counter: 0, deviceId: '0123456789abcdef' }
  const SPEND_DOC = {
    type: 'transaction',
    id: SPEND_ID,
    date: '2026-10-29',
    description: 'Groceries',
    postings: [],
    deletedAt: 1700,
    origin: { source: 'manual', createdAt: 0, deviceId: '0123456789abcdef' },
  } as const
  const ACCOUNT_DOC = {
    type: 'account',
    id: ACCOUNT_ID,
    path: 'assets:cash',
    kind: 'cash',
    currency: null,
    deletedAt: null,
    origin: { source: 'manual', createdAt: 0, deviceId: '0123456789abcdef' },
  } as const
  const spendBody = JSON.stringify({ doc: SPEND_DOC, version: VERSION })
  const accountBody = JSON.stringify({ doc: ACCOUNT_DOC, version: VERSION })

  function insert(db: Database.Database) {
    db.exec(`
      INSERT INTO transactions (id, date, description, deletedAt, version, originSource,
        originCreatedAt, originDeviceId) VALUES
        ('${SPEND_ID}', '2026-10-29', 'Groceries', 1700, '${formatVersion(VERSION)}', 'manual', 0,
          '0123456789abcdef');
    `)
    const insertOutbox = db.prepare(
      'INSERT INTO outbox (rowId, docType, docId, version, body) VALUES (?, ?, ?, ?, ?)',
    )
    insertOutbox.run('row-spend', 'transaction', SPEND_ID, 'v', spendBody)
    insertOutbox.run('row-account', 'account', ACCOUNT_ID, 'v', accountBody)
  }

  test('reads the transactions a file held as marked by no rule', () => {
    const db = fileBefore('0012_rule-id', insert)
    const backups = mkdtempSync(join(tmpdir(), 'havefish-migrated-'))
    onTestFinished(() => rmSync(backups, { recursive: true, force: true }))
    expect(migrate(db, MIGRATIONS, NOW, backups)).toEqual({
      ok: true,
      value: MIGRATIONS.slice(MIGRATIONS.findIndex((m) => m.tag === '0012_rule-id') + 1).map(
        (m) => m.tag,
      ),
    })
    expect(getDocument(db, 'transaction', SPEND_ID)?.doc.ruleId).toBeNull()
  })

  test('gives each transaction body still queued a rule mark of null', () => {
    const db = fileBefore('0012_rule-id', insert)
    const body = db.prepare('SELECT body FROM outbox WHERE docId = ?').pluck().get(SPEND_ID)
    expect(readVersioned(JSON.parse(body as string))).toEqual({
      ok: true,
      value: { doc: { ...SPEND_DOC, ruleId: null }, version: VERSION },
    })
  })

  test('leaves the body of any other type as it was', () => {
    const db = fileBefore('0012_rule-id', insert)
    expect(db.prepare('SELECT body FROM outbox WHERE docId = ?').pluck().get(ACCOUNT_ID)).toBe(
      accountBody,
    )
  })
})

describe('0014_bank-format-reads', () => {
  const FORMAT_ID = '00000000-0000-4000-8000-0000000000b2'
  const ACCOUNT_ID = '00000000-0000-4000-8000-000000000002'
  const VERSION = { wallMs: NOW, counter: 0, deviceId: '0123456789abcdef' }
  const FORMAT_DOC = {
    type: 'bankFormat',
    id: FORMAT_ID,
    accountId: ACCOUNT_ID,
    header: ['Date', 'Amount', 'Description'],
    date: { kind: 'iso', column: 'Date' },
    amount: { kind: 'signed', column: 'Amount' },
    description: 'Description',
    currency: null,
    deletedAt: null,
    origin: { source: 'manual', createdAt: 0, deviceId: '0123456789abcdef' },
  } as const
  const ACCOUNT_DOC = {
    type: 'account',
    id: ACCOUNT_ID,
    path: 'assets:cash',
    kind: 'cash',
    currency: null,
    deletedAt: null,
    origin: { source: 'manual', createdAt: 0, deviceId: '0123456789abcdef' },
  } as const
  const formatBody = JSON.stringify({ doc: FORMAT_DOC, version: VERSION })
  const accountBody = JSON.stringify({ doc: ACCOUNT_DOC, version: VERSION })

  function insert(db: Database.Database) {
    db.prepare(
      `INSERT INTO bankFormats (id, accountId, header, date, amount, description, currency,
        deletedAt, version, originSource, originCreatedAt, originDeviceId) VALUES
        (?, ?, ?, ?, ?, ?, NULL, NULL, ?, 'manual', 0, '0123456789abcdef')`,
    ).run(
      FORMAT_ID,
      ACCOUNT_ID,
      JSON.stringify(FORMAT_DOC.header),
      JSON.stringify(FORMAT_DOC.date),
      JSON.stringify(FORMAT_DOC.amount),
      FORMAT_DOC.description,
      formatVersion(VERSION),
    )
    const insertOutbox = db.prepare(
      'INSERT INTO outbox (rowId, docType, docId, version, body) VALUES (?, ?, ?, ?, ?)',
    )
    insertOutbox.run('row-format', 'bankFormat', FORMAT_ID, 'v', formatBody)
    insertOutbox.run('row-account', 'account', ACCOUNT_ID, 'v', accountBody)
  }

  test('reads a bank format a file held with the four new fields empty', () => {
    const db = fileBefore('0014_bank-format-reads', insert)
    expect(getDocument(db, 'bankFormat', FORMAT_ID)?.doc).toEqual({
      ...FORMAT_DOC,
      status: null,
      paid: null,
      fee: null,
      byCurrency: [],
    })
  })

  test('gives each bank format body still queued the four new fields', () => {
    const db = fileBefore('0014_bank-format-reads', insert)
    const body = db.prepare('SELECT body FROM outbox WHERE docId = ?').pluck().get(FORMAT_ID)
    expect(readVersioned(JSON.parse(body as string))).toEqual({
      ok: true,
      value: {
        doc: { ...FORMAT_DOC, status: null, paid: null, fee: null, byCurrency: [] },
        version: VERSION,
      },
    })
  })

  test('leaves an account body queued at 0013 byte for byte', () => {
    const db = fileBefore('0014_bank-format-reads', insert)
    expect(db.prepare('SELECT body FROM outbox WHERE docId = ?').pluck().get(ACCOUNT_ID)).toBe(
      accountBody,
    )
  })
})

describe('0002_origin', () => {
  const TXN = '00000000-0000-4000-8000-000000000001'
  const ACCOUNT = '00000000-0000-4000-8000-000000000002'

  test('keeps the rows of a file from before origins, postings included', () => {
    const old = fileBefore('0002_origin', (db) => {
      db.exec(`
        INSERT INTO accounts (id, path, pathKey, kind, version)
          VALUES ('${ACCOUNT}', 'assets:cash', 'assets:cash', 'cash', 'v1');
        INSERT INTO transactions (id, date, description, version)
          VALUES ('${TXN}', '2026-10-29', 'Groceries', 'v2');
        INSERT INTO postings (transactionId, position, accountId, amountCents, currency)
          VALUES ('${TXN}', 0, '${ACCOUNT}', -1250, 'CAD');
      `)
    })

    const placeholder = {
      originSource: 'manual',
      originCreatedAt: 0,
      originDeviceId: '0000000000000000',
      originFile: null,
      originLine: null,
      originText: null,
    }
    expect(old.prepare('SELECT * FROM accounts').all()).toEqual([
      {
        id: ACCOUNT,
        path: 'assets:cash',
        pathKey: 'assets:cash',
        kind: 'cash',
        deletedAt: null,
        version: 'v1',
        ...placeholder,
      },
    ])
    expect(old.prepare('SELECT * FROM transactions').all()).toEqual([
      {
        id: TXN,
        date: '2026-10-29',
        description: 'Groceries',
        deletedAt: null,
        version: 'v2',
        ...placeholder,
      },
    ])
    expect(old.prepare('SELECT amountCents FROM postings').pluck().all()).toEqual([-1250])

    // The postings still cascade from the rebuilt table.
    old.prepare('DELETE FROM transactions').run()
    expect(old.prepare('SELECT count(*) FROM postings').pluck().get()).toBe(0)
  })
})

describe('0005_balances-index', () => {
  const TXN = '00000000-0000-4000-8000-000000000001'
  const ACCOUNT = '00000000-0000-4000-8000-000000000002'

  test('keeps every posting of a file from before it, and swaps the index', () => {
    let postings: unknown
    const old = fileBefore('0005_balances-index', (db) => {
      db.exec(`
        INSERT INTO transactions (id, date, description, version, originSource, originCreatedAt,
            originDeviceId)
          VALUES ('${TXN}', '2026-10-29', 'Groceries', 'v2', 'manual', 0, '0000000000000000');
        INSERT INTO postings (transactionId, position, accountId, amountCents, currency)
          VALUES ('${TXN}', 0, '${ACCOUNT}', -1250, 'CAD'), ('${TXN}', 1, 'food', 1250, 'CAD');
      `)
      postings = db.prepare('SELECT * FROM postings ORDER BY position').all()
    })

    expect(old.prepare('SELECT * FROM postings ORDER BY position').all()).toEqual(postings)
    const indexes = old
      .prepare("SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = 'postings'")
      .pluck()
      .all()
    expect(indexes).toContain('postings_account_balance')
    expect(indexes).not.toContain('postings_account_id')
  })
})

describe('0006_listed-index', () => {
  test('keeps every transaction of a file from before it, and adds the index', () => {
    let rows: unknown
    const old = fileBefore('0006_listed-index', (db) => {
      db.exec(`
        INSERT INTO transactions (id, date, description, version, originSource, originCreatedAt,
            originDeviceId, deletedAt)
          VALUES
            ('00000000-0000-4000-8000-000000000001', '2026-10-29', 'Groceries', 'v2', 'manual', 0,
              '0000000000000000', NULL),
            ('00000000-0000-4000-8000-000000000002', '2026-10-28', 'Gone', 'v3', 'manual', 0,
              '0000000000000000', 5);
      `)
      rows = db.prepare('SELECT * FROM transactions ORDER BY id').all()
    })

    expect(old.prepare('SELECT * FROM transactions ORDER BY id').all()).toEqual(rows)
    const listed = old
      .prepare('SELECT id FROM transactions INDEXED BY transactions_listed WHERE deletedAt IS NULL')
      .pluck()
      .all()
    expect(listed).toEqual(['00000000-0000-4000-8000-000000000001'])
  })
})

describe('0007_account-transaction-index', () => {
  const TXN = '00000000-0000-4000-8000-000000000001'
  const ACCOUNT = '00000000-0000-4000-8000-000000000002'

  test('keeps every posting of a file from before it, and adds the index', () => {
    let postings: unknown
    const old = fileBefore('0007_account-transaction-index', (db) => {
      db.exec(`
        INSERT INTO transactions (id, date, description, version, originSource, originCreatedAt,
            originDeviceId)
          VALUES ('${TXN}', '2026-10-29', 'Groceries', 'v2', 'manual', 0, '0000000000000000');
        INSERT INTO postings (transactionId, position, accountId, amountCents, currency)
          VALUES ('${TXN}', 0, '${ACCOUNT}', -1250, 'CAD'), ('${TXN}', 1, 'food', 1250, 'CAD');
      `)
      postings = db.prepare('SELECT * FROM postings ORDER BY position').all()
    })

    expect(old.prepare('SELECT * FROM postings ORDER BY position').all()).toEqual(postings)
    const found = old
      .prepare(
        `SELECT transactionId FROM postings INDEXED BY postings_account_transaction
          WHERE accountId = 'food'`,
      )
      .pluck()
      .all()
    expect(found).toEqual([TXN])
  })
})

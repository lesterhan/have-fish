// The release fixtures: the book every release keeps, written into a folder once.

import { createHash } from 'node:crypto'
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ACCOUNT_KINDS } from '@have-fish/core/account-kind'
import { fitsCurrency } from '@have-fish/core/currencies'
import { type BankFormatDoc, DOCUMENT_TYPES, DocumentSchema } from '@have-fish/core/documents'
import { cents, format } from '@have-fish/core/money'
import { compareVersions } from '@have-fish/core/version'
import type { Versioned } from '@have-fish/core/versioned'
import { describe, expect, onTestFinished, test } from 'vitest'
import { z } from 'zod'
import { feeIdOf } from '../../main/features/imports/imports'
import { noonOf } from '../../scenes/fixture'
import { keepRelease, RELEASE_TODAY, releaseBook } from './release'
import { NIL_IMPORT_ID } from './release-bank'

/** Runs keepRelease into a fresh temp folder and reads its envelopes back. */
function keptInto() {
  const root = mkdtempSync(join(tmpdir(), 'havefish-release-test-'))
  onTestFinished(() => rmSync(root, { recursive: true, force: true }))
  keepRelease('9.9.9', root)
  const folder = join(root, '9.9.9')
  const envelopes: Versioned[] = JSON.parse(readFileSync(join(folder, 'envelopes.json'), 'utf8'))
  return { root, folder, envelopes }
}

const docsOf = (envelopes: Versioned[]) => envelopes.map((envelope) => envelope.doc)
const transactionsOf = (envelopes: Versioned[]) =>
  docsOf(envelopes).flatMap((doc) => (doc.type === 'transaction' ? [doc] : []))
const importsOf = (envelopes: Versioned[]) =>
  docsOf(envelopes).flatMap((doc) => (doc.type === 'import' ? [doc] : []))
const statementTransactionsOf = (envelopes: Versioned[]) =>
  transactionsOf(envelopes).filter(
    (doc) => doc.origin.source === 'import' && doc.origin.file === 'wise-statement.csv',
  )
const accountByPath = (envelopes: Versioned[], path: string) => {
  const found = docsOf(envelopes).filter((doc) => doc.type === 'account' && doc.path === path)
  expect(found, `one kept account at ${path}`).toHaveLength(1)
  const account = found[0]
  if (account?.type !== 'account') throw new Error(`no kept account at ${path}`)
  return account
}
const importedRow = (envelopes: Versioned[], description: string) => {
  const row = statementTransactionsOf(envelopes).find((doc) => doc.description === description)
  expect(row, description).toBeDefined()
  if (row?.origin.source !== 'import') throw new Error(`${description} is not imported`)
  const importId = row.origin.importId
  const imp = importsOf(envelopes).find((doc) => doc.id === importId)
  return { row, imp }
}

/** The marks a setting cannot hold, and why, as marksIn names them. */
const UNHELD: Record<string, string> = {
  'setting.deletedAt set': 'one setting per name, and (home) pins the book’s live',
  'setting.origin system': 'one setting per name, and home.choose makes it manual and keeps it',
}

type SchemaNode =
  | boolean
  | {
      type?: string | string[]
      const?: unknown
      enum?: unknown[]
      oneOf?: SchemaNode[]
      anyOf?: SchemaNode[]
      properties?: Record<string, SchemaNode>
      required?: string[]
      items?: SchemaNode | SchemaNode[]
      [keyword: string]: unknown
    }

/** The keywords the walk reads: those DocumentSchema's JSON Schema holds today. */
const READ = new Set([
  'type',
  'const',
  'enum',
  'oneOf',
  'anyOf',
  'properties',
  'required',
  'items',
  'additionalProperties',
  'format',
  'pattern',
  'minLength',
  'minimum',
  'maximum',
  'maxItems',
])

/** `node` as the walk reads it; throws, naming `path` and the keyword, on what it can't read. */
function readable(node: SchemaNode, path: string, root = false): Exclude<SchemaNode, boolean> {
  if (typeof node === 'boolean') throw new Error(`${path} is ${node}, which the walk does not read`)
  for (const keyword of Object.keys(node)) {
    const read =
      (READ.has(keyword) || (root && keyword === '$schema')) &&
      (keyword !== 'additionalProperties' || node.additionalProperties === false) &&
      (keyword !== 'items' || !Array.isArray(node.items))
    if (!read) throw new Error(`${path} holds ${keyword}, which the walk does not read`)
  }
  return node
}

const objectOf = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/** Whether `value` takes `node`'s type, const or enum: enough to pick the member it reached. */
function holds(node: SchemaNode, value: unknown): boolean {
  if (typeof node === 'boolean') return node
  if (node.const !== undefined) return value === node.const
  if (node.enum !== undefined) return node.enum.includes(value)
  if (node.anyOf !== undefined) return node.anyOf.some((one) => holds(one, value))
  if (node.oneOf !== undefined) return node.oneOf.some((one) => holds(one, value))
  const types = node.type === undefined ? [] : Array.isArray(node.type) ? node.type : [node.type]
  const typed = types.some((type) => {
    if (type === 'null') return value === null
    if (type === 'array') return Array.isArray(value)
    if (type === 'object') return objectOf(value)
    if (type === 'integer') return typeof value === 'number' && Number.isInteger(value)
    if (type === 'number') return typeof value === 'number'
    return typeof value === type
  })
  if (types.length > 0 && !typed) return false
  if (objectOf(value) && node.properties !== undefined) {
    for (const [key, prop] of Object.entries(node.properties)) {
      if (typeof prop !== 'boolean' && prop.const !== undefined && value[key] !== prop.const)
        return false
    }
  }
  return true
}

/** The const property that tags a union member, if it has one. */
function tagOf(node: SchemaNode): { key: string; value: unknown } | null {
  if (typeof node === 'boolean' || node.properties === undefined) return null
  for (const [key, prop] of Object.entries(node.properties)) {
    if (typeof prop !== 'boolean' && prop.const !== undefined) return { key, value: prop.const }
  }
  return null
}

/**
 * Every mark the document schema has at `path`, and whether a value reaching it holds the mark:
 * union members, null and set nullables, enum values, optional fields present and absent, arrays.
 * It throws on a keyword it doesn't read, so a new shape fails loudly instead of giving no mark.
 */
function marksIn(schema: SchemaNode, docs: readonly unknown[]): Map<string, boolean> {
  const marks = new Map<string, boolean>()
  const mark = (name: string, held: boolean) => {
    marks.set(name, (marks.get(name) ?? false) || held)
  }
  const walk = (at: SchemaNode, values: readonly unknown[], path: string) => {
    const node = readable(at, path)
    const members = node.oneOf ?? node.anyOf
    if (members !== undefined) {
      const read = members.map((member) => readable(member, path))
      const untagged = read.filter((member) => tagOf(member) === null && member.type !== 'null')
      const nameOf = (member: Exclude<SchemaNode, boolean>) => {
        if (member.type === 'null') return 'null'
        const tag = tagOf(member)
        if (tag !== null) return String(tag.value)
        if (untagged.length === 1) return 'set'
        const type = String(member.type)
        const sameType = untagged.filter((one) => String(one.type) === type)
        return sameType.length === 1 ? type : `${type} ${sameType.indexOf(member)}`
      }
      for (const member of read) {
        const tag = tagOf(member)
        const isNull = member.type === 'null'
        const reaching = values.filter((value) => holds(member, value))
        mark(`${path} ${nameOf(member)}`, reaching.length > 0)
        if (!isNull) {
          const nextPath = tag !== null ? `${path}(${String(tag.value)})` : path
          walk(member, reaching, nextPath)
        }
      }
      return
    }
    if (Array.isArray(node.type) && node.type.includes('null')) {
      mark(
        `${path} null`,
        values.some((value) => value === null),
      )
      mark(
        `${path} set`,
        values.some((value) => value !== null),
      )
      return
    }
    if (node.enum !== undefined) {
      for (const value of node.enum) {
        mark(
          `${path} ${String(value)}`,
          values.some((one) => one === value),
        )
      }
    }
    if (node.type === 'array') {
      mark(
        `${path} non-empty`,
        values.some((value) => Array.isArray(value) && value.length > 0),
      )
      if (node.items !== undefined && !Array.isArray(node.items)) {
        const items = values.flatMap((value) => (Array.isArray(value) ? value : []))
        walk(node.items, items, `${path}[]`)
      }
      return
    }
    if (node.type === 'object' && node.properties !== undefined) {
      const required = new Set(node.required ?? [])
      for (const [key, child] of Object.entries(node.properties)) {
        const childPath = `${path}.${key}`
        if (!required.has(key)) {
          const present = values.some((value) => objectOf(value) && value[key] !== undefined)
          const absent = values.some((value) => !objectOf(value) || value[key] === undefined)
          mark(`${childPath} present`, present)
          mark(`${childPath} absent`, absent)
        }
        const childValues = values.flatMap((value) =>
          objectOf(value) && value[key] !== undefined ? [value[key]] : [],
        )
        walk(child, childValues, childPath)
      }
    }
  }
  for (const member of readable(schema, 'the schema', true).oneOf ?? []) {
    const tag = tagOf(member)
    if (tag?.key !== 'type' || typeof tag.value !== 'string') {
      throw new Error('the schema holds a member with no type tag, which the walk does not read')
    }
    walk(
      member,
      docs.filter((doc) => objectOf(doc) && doc.type === tag.value),
      tag.value,
    )
  }
  return marks
}

/** A one-member schema shaped as DocumentSchema is, its field x being `x`. */
const probe = (x: SchemaNode): SchemaNode => ({
  oneOf: [
    {
      type: 'object',
      properties: { type: { const: 'probe' }, x },
      required: ['type', 'x'],
      additionalProperties: false,
    },
  ],
})

describe('keepRelease', () => {
  test('writes exactly the ledger, its envelopes and its statement, with no wal or shm', () => {
    const { folder } = keptInto()

    expect(readdirSync(folder).sort()).toEqual([
      'envelopes.json',
      'ledger.sqlite',
      'statement.csv',
      'statement.json',
    ])
  })

  test('a second call into the same folder throws already kept and leaves the bytes', () => {
    const { root, folder } = keptInto()
    const ledgerBefore = readFileSync(join(folder, 'ledger.sqlite'))
    const envelopesBefore = readFileSync(join(folder, 'envelopes.json'))
    const statementBefore = readFileSync(join(folder, 'statement.csv'))
    const setupBefore = readFileSync(join(folder, 'statement.json'))

    expect(() => keepRelease('9.9.9', root)).toThrow('releases/9.9.9 is already kept')
    expect(readdirSync(folder).sort()).toEqual([
      'envelopes.json',
      'ledger.sqlite',
      'statement.csv',
      'statement.json',
    ])
    expect(readFileSync(join(folder, 'ledger.sqlite')).equals(ledgerBefore)).toBe(true)
    expect(readFileSync(join(folder, 'envelopes.json')).equals(envelopesBefore)).toBe(true)
    expect(readFileSync(join(folder, 'statement.csv')).equals(statementBefore)).toBe(true)
    expect(readFileSync(join(folder, 'statement.json')).equals(setupBefore)).toBe(true)
  })

  test('statement.json holds the import.write setup and no bytes', () => {
    const { folder, envelopes } = keptInto()
    const setup = JSON.parse(readFileSync(join(folder, 'statement.json'), 'utf8'))

    expect(setup).toEqual({
      file: 'wise-statement.csv',
      accountId: accountByPath(envelopes, 'assets:wise').id,
      mapping: {
        date: 'Day',
        amount: {
          kind: 'direction',
          column: 'Sum',
          direction: 'Way',
          outWord: 'Sent',
          inWord: 'Received',
          move: { word: 'Moved' },
        },
        description: 'Details',
        currency: 'Currency',
        status: { column: 'State', through: ['Done'] },
        paid: { amount: 'Paid sum', currency: 'Paid currency' },
        fee: { amount: 'Fee', currency: 'Fee currency', on: 'part' },
      },
      byCurrency: [{ currency: 'JPY', accountId: accountByPath(envelopes, 'assets:wise:jpy').id }],
    })
    expect(setup).not.toHaveProperty('bytes')
  })

  test('statement.csv is the bytes each kept statement import was written from', () => {
    const { folder, envelopes } = keptInto()
    const hash = createHash('sha256')
      .update(readFileSync(join(folder, 'statement.csv')))
      .digest('hex')
    const imports = importsOf(envelopes).filter((doc) => doc.file === 'wise-statement.csv')

    expect(imports).toHaveLength(2)
    for (const imp of imports) expect(imp.hash).toBe(hash)
  })

  test('the two COFFEE CART rows on lines 2 and 3 have different ids', () => {
    const twins = statementTransactionsOf(keptInto().envelopes).filter(
      (doc) => doc.description === 'COFFEE CART',
    )

    expect(twins).toHaveLength(2)
    expect(
      twins
        .map((doc) => (doc.origin.source === 'import' ? doc.origin.line : 0))
        .sort((a, b) => a - b),
    ).toEqual([2, 3])
    expect(new Set(twins.map((doc) => doc.id)).size).toBe(2)
  })

  test('RAMEN STAND posts to the yen account under the yen import', () => {
    const { envelopes } = keptInto()
    const { row: ramen, imp } = importedRow(envelopes, 'RAMEN STAND')
    const yen = accountByPath(envelopes, 'assets:wise:jpy')

    expect(ramen.postings).toContainEqual({
      accountId: yen.id,
      amount: '-1200.00',
      currency: 'JPY',
    })
    expect(imp?.accountId).toBe(yen.id)
  })

  test('BOOK SHOP has a fee transaction with the fee id on its line', () => {
    const { envelopes } = keptInto()
    const rows = statementTransactionsOf(envelopes).filter(
      (doc) => doc.origin.source === 'import' && doc.origin.line === 5,
    )
    const bookShop = rows.find((doc) => doc.description === 'BOOK SHOP')
    const wise = accountByPath(envelopes, 'assets:wise')

    expect(rows).toHaveLength(2)
    expect(bookShop).toBeDefined()
    if (bookShop === undefined) throw new Error('no BOOK SHOP transaction kept')
    const fee = rows.find((doc) => doc.id === feeIdOf(bookShop.id))
    expect(fee).toBeDefined()
    expect(fee?.postings).toContainEqual({
      accountId: wise.id,
      amount: '-0.40',
      currency: 'CAD',
    })
  })

  test('TO YEN BALANCE posts from the CAD account to the yen account under Into’s import', () => {
    const { envelopes } = keptInto()
    const { row: move, imp } = importedRow(envelopes, 'TO YEN BALANCE')
    const wise = accountByPath(envelopes, 'assets:wise')
    const yen = accountByPath(envelopes, 'assets:wise:jpy')

    expect(move.postings).toContainEqual({
      accountId: wise.id,
      amount: '-100.00',
      currency: 'CAD',
    })
    expect(move.postings).toContainEqual({
      accountId: yen.id,
      amount: '15000.00',
      currency: 'JPY',
    })
    expect(imp?.accountId).toBe(wise.id)
  })

  test('the kept envelopes hold every document type', () => {
    const types = new Set(docsOf(keptInto().envelopes).map((doc) => doc.type))

    expect(types).toEqual(new Set(Object.keys(DOCUMENT_TYPES)))
  })

  test('the kept accounts hold every account kind', () => {
    const kinds = new Set(
      docsOf(keptInto().envelopes).flatMap((doc) => (doc.type === 'account' ? [doc.kind] : [])),
    )

    expect(kinds).toEqual(new Set(ACCOUNT_KINDS))
  })

  test('the kept transactions hold manual, import and system origins', () => {
    const transactions = transactionsOf(keptInto().envelopes)

    expect(new Set(transactions.map((doc) => doc.origin.source))).toEqual(
      new Set(['manual', 'import', 'system']),
    )
    const imported = transactions.find(
      (doc) => doc.origin.source === 'import' && doc.description === 'CAFÉ ÉPICERIE',
    )
    expect(imported).toBeDefined()
    if (imported?.origin.source !== 'import') throw new Error('no import origin kept')
    expect(imported.origin.file).toBe('statement.csv')
    expect(imported.origin.line).toBeGreaterThanOrEqual(2)
    expect(imported.origin.text).toBe('CAFÉ ÉPICERIE')
  })

  test('the kept docs hold a null and a set currency, and typed and fetched rates', () => {
    const docs = docsOf(keptInto().envelopes)
    const accounts = docs.flatMap((doc) => (doc.type === 'account' ? [doc] : []))
    const rates = docs.flatMap((doc) => (doc.type === 'rate' ? [doc] : []))

    expect(accounts.some((doc) => doc.currency === null)).toBe(true)
    expect(accounts.some((doc) => doc.currency !== null)).toBe(true)
    expect(rates.find((doc) => doc.origin.source === 'manual')).toMatchObject({
      published: null,
      origin: { source: 'manual' },
    })
    const fetched = rates.find((doc) => doc.origin.source === 'system')
    expect(fetched).toMatchObject({ origin: { source: 'system' } })
    expect(typeof fetched?.published).toBe('string')
  })

  test('the kept envelopes hold a deleted account and a deleted transaction', () => {
    const docs = docsOf(keptInto().envelopes)

    expect(docs.some((doc) => doc.type === 'account' && doc.deletedAt !== null)).toBe(true)
    const deleted = docs.find((doc) => doc.type === 'transaction' && doc.deletedAt !== null)
    expect(deleted).toBeDefined()
    expect(deleted).toMatchObject({ postings: [], deletedAt: expect.any(Number) })
  })

  test('the kept envelopes hold a deleted rate', () => {
    const deleted = docsOf(keptInto().envelopes).find(
      (doc) => doc.type === 'rate' && doc.deletedAt !== null,
    )

    expect(deleted).toBeDefined()
    if (deleted?.type !== 'rate') throw new Error('no deleted rate kept')
    expect(deleted.origin.source).toBe('manual')
    expect(deleted.deletedAt).toBeGreaterThan(deleted.origin.createdAt)
  })

  test('a mistyped then fixed transaction keeps only its fixed envelope', () => {
    const descriptions = transactionsOf(keptInto().envelopes).map((doc) => doc.description)

    expect(descriptions).toContain('Mistyped then fixed')
    expect(descriptions).not.toContain('Mistyped then fixd')
  })

  test('a 200-unit description with a surrogate pair and combining accent is kept as written', () => {
    const description = transactionsOf(keptInto().envelopes)
      .map((doc) => doc.description)
      .find((text) => text.includes('\u{1F382}') && text.includes('e\u0301'))

    expect(description).toBeDefined()
    expect(description?.length).toBe(200)
  })

  test('the kept amounts hold the largest CAD spend, its negative and whole yen', () => {
    const envelopes = keptInto().envelopes
    const transactions = transactionsOf(envelopes)
    const food = docsOf(envelopes).find(
      (doc) => doc.type === 'account' && doc.path === 'expenses:food',
    )
    const postings = transactions.flatMap((doc) => doc.postings)
    const big = 99_999_999_999

    expect(food).toBeDefined()
    expect(postings.some((p) => p.amount === format(big) && p.currency === 'CAD')).toBe(true)
    expect(postings.some((p) => p.amount === format(-big) && p.currency === 'CAD')).toBe(true)
    for (const posting of postings) {
      expect(posting.amount).toBe(format(cents(posting.amount)))
    }
    const yen = transactions.find(
      (doc) =>
        doc.postings.length >= 2 &&
        doc.postings.every((p) => p.currency === 'JPY') &&
        doc.postings.some((p) => p.accountId === food?.id),
    )
    expect(yen).toBeDefined()
    for (const posting of yen?.postings ?? []) {
      expect(fitsCurrency(cents(posting.amount), 'JPY')).toBe(true)
    }
  })

  test('a kept transaction has four postings in CAD and JPY that convert', () => {
    const transactions = transactionsOf(keptInto().envelopes)
    const multi = transactions.find(
      (doc) =>
        doc.postings.length === 4 &&
        new Set(doc.postings.map((p) => p.currency)).size === 2 &&
        doc.postings.some((p) => p.currency === 'CAD') &&
        doc.postings.some((p) => p.currency === 'JPY'),
    )

    expect(multi).toBeDefined()
    for (const currency of ['CAD', 'JPY']) {
      const total = (multi?.postings ?? [])
        .filter((p) => p.currency === currency)
        .reduce((sum, p) => sum + cents(p.amount), 0)
      expect(total).toBe(0)
    }
  })

  test('the kept setting is homeCurrency CAD', () => {
    const settings = docsOf(keptInto().envelopes).flatMap((doc) =>
      doc.type === 'setting' ? [doc] : [],
    )

    expect(settings.find((doc) => doc.name === 'homeCurrency')).toMatchObject({ chosen: 'CAD' })
  })

  test('the kept envelopes hold one per document releaseBook gives, and those the statement wrote', () => {
    const { envelopes } = keptInto()
    const book = releaseBook({
      seed: '1',
      today: RELEASE_TODAY,
      nowMs: noonOf(RELEASE_TODAY),
      deviceId: '0123456789abcdef',
    })
    const documents = [
      ...book.accounts.values(),
      ...book.rates,
      ...book.entries.map((entry) => entry.final),
      ...book.others,
      book.home,
    ]
    const ids = new Set(docsOf(envelopes).map((doc) => doc.id))
    for (const doc of documents) expect(ids.has(doc.id), `${doc.type} ${doc.id}`).toBe(true)
    const leftovers = docsOf(envelopes).filter(
      (doc) => !documents.some((document) => document.id === doc.id),
    )
    const types = new Map<string, number>()
    for (const doc of leftovers) types.set(doc.type, (types.get(doc.type) ?? 0) + 1)

    expect(envelopes).toHaveLength(documents.length + 13)
    expect(leftovers).toHaveLength(13)
    expect(Object.fromEntries(types)).toEqual({ transaction: 8, import: 2, account: 3 })
    expect(leftovers.flatMap((doc) => (doc.type === 'account' ? [doc.path] : [])).sort()).toEqual([
      'expenses:fees',
      'expenses:unsorted',
      'income:unsorted',
    ])
  })

  test("the statement's write keeps formatWise's next version", () => {
    const { folder, envelopes } = keptInto()
    const formatWiseId = envelopes.find((envelope) => {
      const { doc } = envelope
      return doc.type === 'bankFormat'
    })
    if (formatWiseId?.doc.type !== 'bankFormat') throw new Error('expected a bank format')
    const book = releaseBook({
      seed: '1',
      today: RELEASE_TODAY,
      nowMs: noonOf(RELEASE_TODAY),
      deviceId: formatWiseId.doc.origin.deviceId,
    })
    const wise = accountByPath(envelopes, 'assets:wise')
    const bookFormats = book.others.flatMap((doc): BankFormatDoc[] =>
      doc.type === 'bankFormat' ? [doc] : [],
    )
    const formatWise = bookFormats.find((format) => format.accountId === wise.id)
    if (formatWise === undefined) throw new Error('expected formatWise')
    const keptFormats = envelopes.flatMap((envelope) =>
      envelope.doc.type === 'bankFormat' ? [envelope] : [],
    )
    expect(keptFormats.map((envelope) => envelope.doc.id).sort()).toEqual(
      bookFormats.map((format) => format.id).sort(),
    )
    const kept = keptFormats.find((envelope) => envelope.doc.id === formatWise.id)
    if (kept === undefined) throw new Error('expected the kept formatWise')
    const header = (readFileSync(join(folder, 'statement.csv'), 'utf8').split('\n')[0] ?? '').split(
      ',',
    )
    expect(kept.doc).toEqual({ ...formatWise, header })
    for (const envelope of keptFormats) {
      if (envelope.doc.id === formatWise.id) continue
      expect(compareVersions(kept.version, envelope.version)).toBeGreaterThan(0)
    }
    const imports = importsOf(envelopes).filter((doc) => doc.file === 'wise-statement.csv')
    expect(imports).toHaveLength(2)
    for (const doc of imports) expect(doc.formatId).toBe(formatWise.id)
  })

  test('each kept import row names a kept import, and a live one moves its account', () => {
    const envelopes = keptInto().envelopes
    const imports = importsOf(envelopes)
    const rows = transactionsOf(envelopes).filter(
      (doc) => doc.origin.source === 'import' && doc.origin.importId !== NIL_IMPORT_ID,
    )

    expect(rows.length).toBeGreaterThan(0)
    for (const row of rows) {
      if (row.origin.source !== 'import') throw new Error(`${row.description} is not imported`)
      const importId = row.origin.importId
      const imp = imports.find((doc) => doc.id === importId)
      expect(imp, row.description).toBeDefined()
      expect(imp?.origin.createdAt, row.description).toBe(row.origin.createdAt)
      if (row.deletedAt === null) {
        expect(
          row.postings.some((posting) => posting.accountId === imp?.accountId),
          row.description,
        ).toBe(true)
      }
    }
  })

  test('a kept import row may name the nil import', () => {
    const envelopes = keptInto().envelopes
    const rows = transactionsOf(envelopes).filter(
      (doc) =>
        doc.origin.source === 'import' &&
        doc.origin.importId === NIL_IMPORT_ID &&
        doc.deletedAt === null,
    )

    expect(rows).toHaveLength(1)
    expect(docsOf(envelopes).some((doc) => doc.type === 'import' && doc.id === NIL_IMPORT_ID)).toBe(
      false,
    )
  })

  test('a kept bank row is joined into a live transfer that carries its own day', () => {
    const envelopes = keptInto().envelopes
    const docs = docsOf(envelopes)
    const joined = transactionsOf(envelopes).find((doc) => doc.joinedInto !== undefined)

    expect(joined).toBeDefined()
    if (joined?.joinedInto === undefined) throw new Error('no joined row kept')
    expect(joined.postings).toEqual([])
    expect(joined.deletedAt).toEqual(expect.any(Number))
    const target = transactionsOf(envelopes).find(
      (doc) => doc.id === joined.joinedInto && doc.deletedAt === null,
    )
    expect(target).toBeDefined()
    if (joined.origin.source !== 'import') throw new Error('joined row is not imported')
    const importId = joined.origin.importId
    const imp = docs.find((doc) => doc.type === 'import' && doc.id === importId)
    expect(imp).toBeDefined()
    if (imp?.type !== 'import') throw new Error('joined row names no kept import')
    expect(
      target?.postings.some(
        (posting) =>
          posting.date !== undefined &&
          posting.date !== target.date &&
          posting.accountId === imp.accountId,
      ),
    ).toBe(true)
  })

  test("a kept row deleted with its import shares the import's deletedAt", () => {
    const envelopes = keptInto().envelopes
    const imports = importsOf(envelopes)
    const rows = transactionsOf(envelopes).filter(
      (doc) =>
        doc.deletedAt !== null && doc.joinedInto === undefined && doc.origin.source === 'import',
    )
    const row = rows.find((doc) => {
      if (doc.origin.source !== 'import') return false
      const importId = doc.origin.importId
      const imp = imports.find((item) => item.id === importId)
      return imp !== undefined && imp.deletedAt !== null && imp.deletedAt === doc.deletedAt
    })

    expect(row).toBeDefined()
    if (row?.origin.source !== 'import') throw new Error('no row deleted with its import')
  })

  test('the kept documents hold every member, value, null, set and optional field of the document schema', () => {
    const docs = docsOf(keptInto().envelopes)
    const marks = marksIn(z.toJSONSchema(DocumentSchema), docs)
    const missing = [...marks]
      .filter(([mark, held]) => !held && !(mark in UNHELD))
      .map(([mark]) => mark)

    expect(missing).toEqual([])
    for (const [mark, why] of Object.entries(UNHELD)) {
      expect(marks.get(mark), `${mark}: ${why}`).toBe(false)
    }
  })
})

describe('marksIn', () => {
  test('the schema walk throws on a keyword it does not read', () => {
    const unread: [SchemaNode, RegExp][] = [
      [{ type: 'array', items: { $ref: '#/$defs/Posting' } }, /probe\.x\[\] holds \$ref/],
      [
        { type: 'object', additionalProperties: { type: 'string' } },
        /probe\.x holds additionalProperties/,
      ],
      [
        { type: 'array', prefixItems: [{ type: 'string' }], items: false },
        /probe\.x holds prefixItems/,
      ],
      [{ allOf: [{ type: 'string' }, { minLength: 1 }] }, /probe\.x holds allOf/],
    ]

    for (const [x, message] of unread) {
      expect(() => marksIn(probe(x), [{ type: 'probe', x: 'a' }])).toThrow(message)
    }
  })

  test('the schema walk names each untagged member of a union apart', () => {
    const either = marksIn(probe({ anyOf: [{ type: 'string' }, { type: 'integer' }] }), [
      { type: 'probe', x: 'a' },
    ])
    const nullable = marksIn(probe({ anyOf: [{ type: 'string' }, { type: 'null' }] }), [
      { type: 'probe', x: 'a' },
    ])

    expect(either.get('probe.x string')).toBe(true)
    expect(either.get('probe.x integer')).toBe(false)
    expect(nullable.get('probe.x set')).toBe(true)
    expect(nullable.get('probe.x null')).toBe(false)
  })
})

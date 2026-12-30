import { addDays } from '@have-fish/core/calendar-date'
import type { TransactionDoc } from '@have-fish/core/documents'
import { format, cents as toCents } from '@have-fish/core/money'
import { describe, expect, test } from 'vitest'
import type { Context } from '../../context'
import { applyLocal } from '../../ledger/apply'
import { aBalanceCheck } from '../../ledger/balance-checks.fixtures'
import { aLedgerOf, anAccount, aSpendIn, NOW, ok, recorded } from '../../ledger/fixtures'
import { anImport, importedFrom } from '../../ledger/imports.fixtures'
import { getDocument, liveAccountAt } from '../../ledger/store'
import { redoLast, undoLast } from '../../undo/steps'
import { removeImport } from '../imports/removal'
import { bytesOf, inputOf, transfersOf, written } from '../imports/statement.fixtures'
import { checksOn } from './checks'
import { setup } from './checks.fixtures'
import { held, importedRow, lateWhole, movedToVisa } from './joined.fixtures'
import { editSpend, removeSpend, writeSpend } from './spends'
import { accountAt, setup as ledgerSetup } from './spends.fixtures'
import { listTransactions } from './transactions'

const WISE_OUT = 'Date,Amount,Description\n2026-10-16,-500.00,To L. Example chequing'
const CHEQUING_IN = 'Date,Amount,Description\n2026-10-19,500.00,WISE PAYMENTS'
const CHEQUING_TWO = `${CHEQUING_IN}\n2026-10-20,500.00,GIFT FROM A FRIEND\n2026-10-22,500.00,WISE PAYMENTS`
const DAYS = Array.from({ length: 11 }, (_, i) => `2026-10-${14 + i}`)

function daysOf(heldOn: (day: number) => string): string {
  return DAYS.map((date) => `${date.slice(8)}:${heldOn(Number(date.slice(8)))}`).join(' ')
}

function banks() {
  const made = setup()
  const chequing = { ...made.chequing, currency: 'CAD' }
  const visa = { ...made.visa, currency: 'CAD' }
  const wise = anAccount({ path: 'assets:wise', kind: 'bank', currency: 'CAD' })
  ok(applyLocal(made.ledger, [chequing, visa, wise], NOW))
  const checks = DAYS.flatMap((date) =>
    [chequing, visa, wise, made.food].map((account) =>
      aBalanceCheck(account.id, { date, amount: '0' }),
    ),
  )
  ok(applyLocal(made.ledger, checks, NOW))
  return { ...made, chequing, visa, wise }
}

function chequingFirst(lines = CHEQUING_IN, first: 'chequing' | 'wise' = 'chequing') {
  const made = banks()
  const read = (which: 'chequing' | 'wise') => {
    const got =
      which === 'chequing'
        ? importedRow(made, made.chequing.id, 'chequing.csv', bytesOf(lines))
        : importedRow(made, made.wise.id, 'wise.csv', bytesOf(WISE_OUT))
    made.clock.at += 60_000
    return got
  }
  const order =
    first === 'chequing' ? (['chequing', 'wise'] as const) : (['wise', 'chequing'] as const)
  const answers = order.map(read)
  const c = first === 'chequing' ? answers[0] : answers[1]
  const w = first === 'chequing' ? answers[1] : answers[0]
  if (c === undefined || w === undefined) throw new Error('missing import')
  return { ...made, C: c.row, impC: c.imp, W: w.row, impW: w.imp }
}

type HandFields =
  | Partial<TransactionDoc>
  | ((made: ReturnType<typeof banks>) => Partial<TransactionDoc>)

function byHand(
  other: 'food' | 'visa',
  fields: HandFields = {},
  on: 'chequing' | 'visa' = 'chequing',
) {
  const made = banks()
  const otherId = other === 'food' ? made.food.id : made.visa.id
  const writtenBy = on === 'chequing' ? made.chequing : made.visa
  const impC = anImport({
    accountId: writtenBy.id,
    file: `${on}.csv`,
    hash: 'a'.repeat(64),
  })
  const C = aSpendIn('CAD', otherId, made.chequing.id, '500.00', {
    date: '2026-10-19',
    description: 'WISE PAYMENTS',
    origin: importedFrom(impC, 31),
    ...(typeof fields === 'function' ? fields(made) : fields),
  })
  ok(applyLocal(made.ledger, [impC, C], NOW))
  made.clock.at += 60_000
  const { imp: impW, row: W } = importedRow(made, made.wise.id, 'wise.csv', bytesOf(WISE_OUT))
  return { ...made, C, impC, W, impW }
}

function sortTo(
  made: { ctx: Context; clock: { at: number }; W?: TransactionDoc },
  accountId: string,
  join?: string | null,
  row?: TransactionDoc,
) {
  const target = row ?? made.W
  if (target === undefined) throw new Error('no row to sort')
  made.clock.at += 60_000
  const positive = target.postings.find((posting) => toCents(posting.amount) > 0)
  if (positive === undefined) throw new Error('no positive posting')
  return editSpend(made.ctx, {
    id: target.id,
    amount: format(toCents(positive.amount)),
    description: target.description,
    to: { account: accountId },
    ...(join === undefined ? {} : { join }),
  })
}

function days(made: ReturnType<typeof banks>, accountId: string): string {
  return DAYS.map((date) => {
    const found = checksOn(made.ledger.db, [date]).find((one) => one.accountId === accountId)
    if (found === undefined) throw new Error(`no check on ${date}`)
    return `${date.slice(8)}:${found.held}`
  }).join(' ')
}

function tenYearsWithRows() {
  const made = ledgerSetup(aLedgerOf(50_000))
  const chequing = { ...accountAt(made.ledger, 'assets:chequing'), currency: 'CAD' }
  const food = accountAt(made.ledger, 'expenses:food')
  const income = anAccount({ path: 'income:unsorted', kind: 'income' })
  const wise = anAccount({ path: 'assets:wise:cad', kind: 'bank', currency: 'CAD' })
  ok(applyLocal(made.ledger, [chequing, income, wise], NOW))
  const impC = anImport({ accountId: chequing.id })
  const rows = Array.from({ length: 3000 }, (_, index) => {
    const n = index + 1
    const date = addDays('2025-10-29', Math.floor(((n - 1) * 365) / 3000))
    return aSpendIn('CAD', income.id, chequing.id, '500.00', {
      date,
      description: `Row ${n}`,
      origin: importedFrom(impC, n + 1),
    })
  })
  const impW = anImport({ accountId: wise.id })
  const W = aSpendIn('CAD', wise.id, food.id, '500.00', {
    date: '2026-04-02',
    description: 'To L. Example chequing',
    origin: importedFrom(impW, 14),
  })
  ok(applyLocal(made.ledger, [impC, ...rows, impW, W], NOW))
  return { ...made, chequing, income, wise, W }
}

describe('sorting a bank row onto another account of mine', () => {
  test('sorting a bank row onto an account with the same money asks and writes nothing', () => {
    const made = chequingFirst()
    const beforeW = getDocument(made.ledger.db, 'transaction', made.W.id)
    const beforeC = getDocument(made.ledger.db, 'transaction', made.C.id)
    expect(sortTo(made, made.chequing.id)).toEqual({
      ok: false,
      failure: {
        code: 'SAME_MONEY_UNANSWERED',
        details: {
          accountId: made.chequing.id,
          amount: '500.00',
          currency: 'CAD',
          rows: [{ id: made.C.id, date: '2026-10-19', description: 'WISE PAYMENTS', inside: null }],
        },
      },
    })
    expect(getDocument(made.ledger.db, 'transaction', made.W.id)).toEqual(beforeW)
    expect(getDocument(made.ledger.db, 'transaction', made.C.id)).toEqual(beforeC)
    expect(made.ctx.history.nextUndo()?.name).toEqual({ action: 'importFile', file: 'wise.csv' })
  })

  test("a yes hides the other file's row in the transfer and keeps the sorted row's id", () => {
    const made = chequingFirst()
    ok(sortTo(made, made.chequing.id, made.C.id))
    const storedW = getDocument(made.ledger.db, 'transaction', made.W.id)?.doc
    const storedC = getDocument(made.ledger.db, 'transaction', made.C.id)?.doc
    expect(storedW).toMatchObject({
      id: made.W.id,
      date: '2026-10-16',
      description: 'To L. Example chequing',
      origin: made.W.origin,
      deletedAt: null,
    })
    expect(storedW?.postings).toHaveLength(2)
    expect(storedW?.postings).toEqual(
      expect.arrayContaining([
        { accountId: made.wise.id, amount: '-500.00', currency: 'CAD' },
        { accountId: made.chequing.id, amount: '500.00', currency: 'CAD', date: '2026-10-19' },
      ]),
    )
    expect(storedC).toMatchObject({
      id: made.C.id,
      date: '2026-10-19',
      description: 'WISE PAYMENTS',
      postings: [],
      deletedAt: made.clock.at,
      joinedInto: made.W.id,
      origin: made.C.origin,
    })
  })

  test('a yes leaves each account matching its bank on every day between', () => {
    const made = chequingFirst()
    const beforeCheq = days(made, made.chequing.id)
    const beforeWise = days(made, made.wise.id)
    expect(beforeCheq).toBe(daysOf((day) => (day < 19 ? '1264.56' : '1764.56')))
    expect(beforeWise).toBe(daysOf((day) => (day < 16 ? '0.00' : '-500.00')))
    ok(sortTo(made, made.chequing.id, made.C.id))
    expect(days(made, made.chequing.id)).toBe(beforeCheq)
    expect(days(made, made.wise.id)).toBe(beforeWise)
  })

  test('a no keeps both rows, each on its own, and chequing holds both', () => {
    const made = chequingFirst()
    ok(sortTo(made, made.chequing.id, null))
    const storedW = getDocument(made.ledger.db, 'transaction', made.W.id)?.doc
    expect(storedW?.postings).toHaveLength(2)
    expect(storedW?.postings).toEqual(
      expect.arrayContaining([
        { accountId: made.wise.id, amount: '-500.00', currency: 'CAD' },
        { accountId: made.chequing.id, amount: '500.00', currency: 'CAD' },
      ]),
    )
    for (const posting of storedW?.postings ?? []) expect(posting).not.toHaveProperty('date')
    const storedC = getDocument(made.ledger.db, 'transaction', made.C.id)?.doc
    expect(storedC?.deletedAt).toBeNull()
    expect(storedC?.postings).toEqual(
      expect.arrayContaining([{ accountId: made.chequing.id, amount: '500.00', currency: 'CAD' }]),
    )
    expect(days(made, made.chequing.id)).toBe(
      daysOf((day) => (day < 16 ? '1264.56' : day < 19 ? '1764.56' : '2264.56')),
    )
  })

  test('sorting to a category is never asked and leaves the other row alone', () => {
    const made = chequingFirst()
    const beforeC = getDocument(made.ledger.db, 'transaction', made.C.id)
    ok(
      editSpend(made.ctx, {
        id: made.W.id,
        amount: '500.00',
        description: made.W.description,
        to: { category: 'food' },
      }),
    )
    expect(getDocument(made.ledger.db, 'transaction', made.C.id)).toEqual(beforeC)
  })

  test('sorting with no row of the other file is never asked', () => {
    const made = banks()
    const { row: W } = importedRow(made, made.wise.id, 'wise.csv', bytesOf(WISE_OUT))
    expect(sortTo({ ...made, W }, made.chequing.id).ok).toBe(true)
  })

  test('a rename, a day or an amount on a transfer already on the account is never asked', () => {
    const made = chequingFirst(`${CHEQUING_IN}\n2026-10-20,499.00,WISE PAYMENTS`)
    ok(sortTo(made, made.chequing.id, null))
    expect(
      editSpend(made.ctx, { id: made.W.id, amount: '500.00', description: 'Rent move' }).ok,
    ).toBe(true)
    expect(
      editSpend(made.ctx, {
        id: made.W.id,
        amount: '500.00',
        description: 'Rent move',
        date: '2026-10-17',
      }).ok,
    ).toBe(true)
    expect(
      editSpend(made.ctx, { id: made.W.id, amount: '499.00', description: 'Rent move' }).ok,
    ).toBe(true)
  })

  test('a spend typed by hand moved onto the account is never asked', () => {
    const made = chequingFirst()
    const typed = ok(
      writeSpend(made.ctx, {
        amount: '500.00',
        description: 'To L. Example chequing',
        from: made.wise.id,
        to: { category: '' },
      }),
    )
    ok(
      editSpend(made.ctx, {
        id: typed.id,
        amount: '500.00',
        description: 'To L. Example chequing',
        to: { account: made.chequing.id },
      }),
    )
    const stored = getDocument(made.ledger.db, 'transaction', typed.id)?.doc
    expect(stored?.postings).toEqual(
      expect.arrayContaining([{ accountId: made.chequing.id, amount: '500.00', currency: 'CAD' }]),
    )
  })

  test('two matching rows each get a Yes in day order with the bank words', () => {
    const made = chequingFirst(CHEQUING_TWO)
    const answer = sortTo(made, made.chequing.id)
    if (answer.ok) throw new Error('expected a question')
    expect(answer.failure).toMatchObject({
      code: 'SAME_MONEY_UNANSWERED',
      details: {
        rows: [
          { date: '2026-10-19', description: 'WISE PAYMENTS', inside: null },
          { date: '2026-10-20', description: 'GIFT FROM A FRIEND', inside: null },
          { date: '2026-10-22', description: 'WISE PAYMENTS', inside: null },
        ],
      },
    })
  })

  test('a row in an income source is listed with its source, and a yes and undo shift only it', () => {
    const made = chequingFirst()
    ok(
      editSpend(made.ctx, {
        id: made.C.id,
        amount: '500.00',
        description: 'WISE PAYMENTS',
        from: { income: 'transfers' },
      }),
    )
    const beforeW = getDocument(made.ledger.db, 'transaction', made.W.id)
    const beforeC = getDocument(made.ledger.db, 'transaction', made.C.id)
    const transfers = liveAccountAt(made.ledger.db, 'income:transfers')
    const answer = sortTo(made, made.chequing.id)
    if (answer.ok) throw new Error('expected a question')
    expect(answer.failure).toMatchObject({
      code: 'SAME_MONEY_UNANSWERED',
      details: { rows: [{ id: made.C.id, inside: 'transfers' }] },
    })
    ok(sortTo(made, made.chequing.id, made.C.id))
    expect(getDocument(made.ledger.db, 'transaction', made.C.id)?.doc.postings).toEqual([])
    if (transfers === undefined) throw new Error('expected income:transfers')
    const posted = made.ledger.db
      .prepare<[string], number>('SELECT count(*) FROM postings WHERE accountId = ?')
      .pluck()
      .get(transfers)
    expect(posted).toBe(0)
    ok(undoLast(made.ctx))
    expect(getDocument(made.ledger.db, 'transaction', made.W.id)?.doc).toEqual(beforeW?.doc)
    expect(getDocument(made.ledger.db, 'transaction', made.C.id)?.doc).toEqual(beforeC?.doc)
    if (beforeC === null) throw new Error('missing C before')
    expect(beforeC.doc.postings).toEqual(
      expect.arrayContaining([{ accountId: transfers, amount: '-500.00', currency: 'CAD' }]),
    )
  })

  test('a refund row in a category is listed with its category, and a yes and undo shift only it', () => {
    const made = byHand('food')
    const beforeW = getDocument(made.ledger.db, 'transaction', made.W.id)
    const beforeC = getDocument(made.ledger.db, 'transaction', made.C.id)
    expect(days(made, made.food.id)).toBe(daysOf((day) => (day < 19 ? '0.00' : '-500.00')))
    const answer = sortTo(made, made.chequing.id)
    if (answer.ok) throw new Error('expected a question')
    expect(answer.failure).toMatchObject({
      code: 'SAME_MONEY_UNANSWERED',
      details: { rows: [{ id: made.C.id, inside: 'food' }] },
    })
    ok(sortTo(made, made.chequing.id, made.C.id))
    expect(getDocument(made.ledger.db, 'transaction', made.C.id)?.doc.postings).toEqual([])
    expect(days(made, made.food.id)).toBe(daysOf(() => '0.00'))
    ok(undoLast(made.ctx))
    expect(getDocument(made.ledger.db, 'transaction', made.W.id)?.doc).toEqual(beforeW?.doc)
    expect(getDocument(made.ledger.db, 'transaction', made.C.id)?.doc).toEqual(beforeC?.doc)
    expect(days(made, made.food.id)).toBe(daysOf((day) => (day < 19 ? '0.00' : '-500.00')))
  })

  test('unsorted rows are listed before one in an income source', () => {
    const made = chequingFirst(CHEQUING_TWO)
    const mon = listTransactions(made.ledger.db).find(
      (row) => row.date === '2026-10-19' && row.description === 'WISE PAYMENTS',
    )
    if (mon === undefined) throw new Error('expected the Mon 19 row')
    ok(
      editSpend(made.ctx, {
        id: mon.id,
        amount: '500.00',
        description: 'WISE PAYMENTS',
        from: { income: 'gifts' },
      }),
    )
    const answer = sortTo(made, made.chequing.id)
    if (answer.ok) throw new Error('expected a question')
    expect(answer.failure.details).toMatchObject({
      rows: [
        { date: '2026-10-20', description: 'GIFT FROM A FRIEND', inside: null },
        { date: '2026-10-22', description: 'WISE PAYMENTS', inside: null },
        { date: '2026-10-19', description: 'WISE PAYMENTS', inside: 'gifts' },
      ],
    })
  })

  test('a row already a transfer with another account of mine is never listed', () => {
    const made = byHand('visa')
    expect(sortTo(made, made.chequing.id).ok).toBe(true)
    expect(getDocument(made.ledger.db, 'transaction', made.C.id)?.doc.deletedAt).toBeNull()
  })

  test('moving the transfer off the account brings the sorted row back unsorted', () => {
    const made = chequingFirst()
    ok(
      editSpend(made.ctx, {
        id: made.C.id,
        amount: '500.00',
        description: 'WISE PAYMENTS',
        from: { income: 'transfers' },
      }),
    )
    const transfers = liveAccountAt(made.ledger.db, 'income:transfers')
    ok(sortTo(made, made.chequing.id, made.C.id))
    ok(
      editSpend(made.ctx, {
        id: made.W.id,
        amount: '500.00',
        description: made.W.description,
        to: { account: made.visa.id },
      }),
    )
    const back = getDocument(made.ledger.db, 'transaction', made.C.id)?.doc
    const unsorted = liveAccountAt(made.ledger.db, 'income:unsorted')
    if (unsorted === undefined || transfers === undefined || back === undefined) {
      throw new Error('expected the row back')
    }
    expect(back.deletedAt).toBeNull()
    expect(back).not.toHaveProperty('joinedInto')
    expect(back.postings).toHaveLength(2)
    expect(back.postings).toEqual(
      expect.arrayContaining([
        { accountId: unsorted, amount: '-500.00', currency: 'CAD' },
        { accountId: made.chequing.id, amount: '500.00', currency: 'CAD' },
      ]),
    )
    expect(back.postings.some((posting) => posting.accountId === transfers)).toBe(false)
  })

  test("rows on either side of the transfer's day are ordered with the later side first", () => {
    const made = chequingFirst(
      'Date,Amount,Description\n2026-10-15,500.00,GIFT\n2026-10-17,500.00,GIFT',
    )
    const answer = sortTo(made, made.chequing.id)
    if (answer.ok) throw new Error('expected a question')
    expect(answer.failure.details).toMatchObject({
      rows: [{ date: '2026-10-17' }, { date: '2026-10-15' }],
    })
  })

  test('rows one day before or seven after the day it left are listed, others not', () => {
    const made = chequingFirst(
      [
        'Date,Amount,Description',
        '2026-10-14,500.00,ONE',
        '2026-10-15,500.00,TWO',
        '2026-10-23,500.00,THREE',
        '2026-10-24,500.00,FOUR',
      ].join('\n'),
    )
    const answer = sortTo(made, made.chequing.id)
    if (answer.ok) throw new Error('expected a question')
    expect(answer.failure.details).toMatchObject({
      rows: [{ date: '2026-10-23' }, { date: '2026-10-15' }],
    })
  })

  test('a row at another amount is not listed and the fee case stays counted twice', () => {
    const made = chequingFirst('Date,Amount,Description\n2026-10-19,498.50,WISE PAYMENTS')
    expect(sortTo(made, made.chequing.id).ok).toBe(true)
    expect(days(made, made.chequing.id)).toBe(
      daysOf((day) => (day < 16 ? '1264.56' : day < 19 ? '1764.56' : '2263.06')),
    )
  })

  test('a row out of the account at the same amount is not listed', () => {
    const made = chequingFirst('Date,Amount,Description\n2026-10-19,-500.00,PAYMENT')
    expect(sortTo(made, made.chequing.id).ok).toBe(true)
  })

  test('a row of more than two postings is never listed', () => {
    const made = byHand('food', (made) => ({
      postings: [
        { accountId: made.chequing.id, amount: '500.00', currency: 'CAD' },
        { accountId: made.food.id, amount: '-400.00', currency: 'CAD' },
        { accountId: made.visa.id, amount: '-100.00', currency: 'CAD' },
      ],
    }))
    expect(sortTo(made, made.chequing.id).ok).toBe(true)
    expect(getDocument(made.ledger.db, 'transaction', made.C.id)?.doc.deletedAt).toBeNull()
  })

  test("a row another account's import wrote is never listed", () => {
    const made = byHand('food', {}, 'visa')
    expect(made.impC).toMatchObject({ accountId: made.visa.id, file: 'visa.csv' })
    expect(made.C.origin).toMatchObject({ source: 'import', importId: made.impC.id })
    expect(sortTo(made, made.chequing.id).ok).toBe(true)
    expect(getDocument(made.ledger.db, 'transaction', made.C.id)?.doc.deletedAt).toBeNull()
  })

  test('a join naming no listed row is refused and writes nothing', () => {
    const made = chequingFirst()
    const beforeW = getDocument(made.ledger.db, 'transaction', made.W.id)
    const beforeC = getDocument(made.ledger.db, 'transaction', made.C.id)
    const missing = '00000000-0000-4000-8000-000000000099'
    expect(sortTo(made, made.chequing.id, missing)).toEqual({
      ok: false,
      failure: { code: 'INPUT_MALFORMED', details: { path: 'join', issue: missing } },
    })
    expect(getDocument(made.ledger.db, 'transaction', made.W.id)).toEqual(beforeW)
    expect(getDocument(made.ledger.db, 'transaction', made.C.id)).toEqual(beforeC)
  })

  test('a join naming no listed row with nothing to list is refused; null saves', () => {
    const made = banks()
    const { row: W } = importedRow(made, made.wise.id, 'wise.csv', bytesOf(WISE_OUT))
    const withW = { ...made, W }
    const missing = '00000000-0000-4000-8000-000000000099'
    expect(sortTo(withW, made.chequing.id, missing)).toEqual({
      ok: false,
      failure: { code: 'INPUT_MALFORMED', details: { path: 'join', issue: missing } },
    })
    expect(sortTo(withW, made.chequing.id, null).ok).toBe(true)
    const stored = getDocument(made.ledger.db, 'transaction', W.id)?.doc
    expect(stored?.postings).toEqual(
      expect.arrayContaining([{ accountId: made.chequing.id, amount: '500.00', currency: 'CAD' }]),
    )
  })

  test("a chequing row sorted to visa asks about visa's row and takes its day on a yes", () => {
    const made = banks()
    const chequingFile = importedRow(
      made,
      made.chequing.id,
      'chequing.csv',
      bytesOf('Date,Amount,Description\n2026-10-21,-300.00,VISA PAYMENT'),
    )
    const visaFile = importedRow(
      made,
      made.visa.id,
      'visa.csv',
      bytesOf('Date,Amount,Description\n2026-10-22,300.00,PAYMENT THANK YOU'),
    )
    const answer = sortTo(made, made.visa.id, undefined, chequingFile.row)
    if (answer.ok) throw new Error('expected a question')
    expect(answer.failure).toMatchObject({
      code: 'SAME_MONEY_UNANSWERED',
      details: {
        accountId: made.visa.id,
        amount: '300.00',
        rows: [{ id: visaFile.row.id, date: '2026-10-22', inside: null }],
      },
    })
    ok(sortTo(made, made.visa.id, visaFile.row.id, chequingFile.row))
    const storedW = getDocument(made.ledger.db, 'transaction', chequingFile.row.id)?.doc
    expect(storedW?.postings).toEqual(
      expect.arrayContaining([
        { accountId: made.visa.id, amount: '300.00', currency: 'CAD', date: '2026-10-22' },
      ]),
    )
    expect(days(made, made.chequing.id)).toBe(daysOf((day) => (day < 21 ? '1264.56' : '964.56')))
    expect(days(made, made.visa.id)).toBe(daysOf((day) => (day < 22 ? '0.00' : '300.00')))
  })

  test("moving a joined transfer back onto its row's account asks, and a yes joins it again", () => {
    const made = lateWhole()
    movedToVisa(made)
    made.clock.at = NOW + 120_000
    const answer = editSpend(made.ctx, {
      id: made.W.id,
      amount: '500.00',
      description: 'GROCER',
      to: { account: made.chequing.id },
    })
    if (answer.ok) throw new Error('expected a question')
    expect(answer.failure).toMatchObject({
      code: 'SAME_MONEY_UNANSWERED',
      details: {
        accountId: made.chequing.id,
        amount: '500.00',
        currency: 'CAD',
        rows: [{ id: made.C.id, date: '2026-10-19', description: 'GROCER', inside: null }],
      },
    })
    made.clock.at = NOW + 180_000
    ok(
      editSpend(made.ctx, {
        id: made.W.id,
        amount: '500.00',
        description: 'GROCER',
        to: { account: made.chequing.id },
        join: made.C.id,
      }),
    )
    expect(getDocument(made.ledger.db, 'transaction', made.C.id)?.doc).toMatchObject({
      deletedAt: NOW + 180_000,
      joinedInto: made.W.id,
      postings: [],
    })
    const storedW = getDocument(made.ledger.db, 'transaction', made.W.id)?.doc
    expect(
      storedW?.postings.find((posting) => posting.accountId === made.chequing.id),
    ).toMatchObject({ date: '2026-10-19' })
    expect(held(made, made.chequing.id, '2026-10-18')).toBe('1264.56')
    expect(held(made, made.chequing.id, '2026-10-19')).toBe('1764.56')
  })

  test('Ctrl+Z of a yes puts both rows back as they were, and redo joins them again', () => {
    const made = chequingFirst()
    const beforeW = getDocument(made.ledger.db, 'transaction', made.W.id)
    const beforeC = getDocument(made.ledger.db, 'transaction', made.C.id)
    const preChequing = days(made, made.chequing.id)
    const preWise = days(made, made.wise.id)
    ok(sortTo(made, made.chequing.id, made.C.id))
    ok(undoLast(made.ctx))
    expect(getDocument(made.ledger.db, 'transaction', made.W.id)?.doc).toEqual(beforeW?.doc)
    expect(getDocument(made.ledger.db, 'transaction', made.C.id)?.doc).toEqual(beforeC?.doc)
    expect(days(made, made.chequing.id)).toBe(preChequing)
    expect(days(made, made.wise.id)).toBe(preWise)
    ok(redoLast(made.ctx))
    const storedW = getDocument(made.ledger.db, 'transaction', made.W.id)?.doc
    const storedC = getDocument(made.ledger.db, 'transaction', made.C.id)?.doc
    expect(storedW?.postings).toEqual(
      expect.arrayContaining([
        { accountId: made.chequing.id, amount: '500.00', currency: 'CAD', date: '2026-10-19' },
      ]),
    )
    expect(storedC).toMatchObject({ joinedInto: made.W.id, postings: [] })
    expect(days(made, made.chequing.id)).toBe(daysOf((day) => (day < 19 ? '1264.56' : '1764.56')))
    expect(days(made, made.wise.id)).toBe(daysOf((day) => (day < 16 ? '0.00' : '-500.00')))
  })

  test("removing the row's file after a yes takes it out and leaves the transfer undated", () => {
    const made = chequingFirst()
    ok(sortTo(made, made.chequing.id, made.C.id))
    const removedAt = made.clock.at + 60_000
    made.clock.at = removedAt
    ok(removeImport(made.ctx, { id: made.impC.id, changed: 0 }))
    const storedC = getDocument(made.ledger.db, 'transaction', made.C.id)?.doc
    expect(storedC).toMatchObject({ deletedAt: removedAt, postings: [] })
    expect(storedC).not.toHaveProperty('joinedInto')
    const storedW = getDocument(made.ledger.db, 'transaction', made.W.id)?.doc
    expect(
      storedW?.postings.find((posting) => posting.accountId === made.chequing.id),
    ).not.toHaveProperty('date')
    expect(days(made, made.chequing.id)).toBe(daysOf((day) => (day < 16 ? '1264.56' : '1764.56')))
    const found = transfersOf(
      made.ctx,
      inputOf(made.chequing.id, { file: 'chequing.csv', bytes: bytesOf(CHEQUING_IN) }),
    )
    expect(found[0]?.line).toBe(2)
    expect(found[0]?.candidates.map((candidate) => candidate.id)).toContain(made.W.id)
  })

  test("removing the transfer's file after a yes leaves the row as the transfer", () => {
    const made = chequingFirst()
    ok(sortTo(made, made.chequing.id, made.C.id))
    const removedAt = made.clock.at + 60_000
    made.clock.at = removedAt
    ok(removeImport(made.ctx, { id: made.impW.id, changed: 1 }))
    expect(getDocument(made.ledger.db, 'transaction', made.W.id)?.doc.deletedAt).toBe(removedAt)
    const storedC = getDocument(made.ledger.db, 'transaction', made.C.id)?.doc
    expect(storedC).toMatchObject({
      id: made.C.id,
      date: '2026-10-19',
      deletedAt: null,
      origin: made.C.origin,
    })
    expect(storedC?.postings).toHaveLength(2)
    expect(storedC?.postings).toEqual(
      expect.arrayContaining([
        { accountId: made.wise.id, amount: '-500.00', currency: 'CAD' },
        { accountId: made.chequing.id, amount: '500.00', currency: 'CAD' },
      ]),
    )
    expect(days(made, made.wise.id)).toBe(daysOf((day) => (day < 19 ? '0.00' : '-500.00')))
    expect(days(made, made.chequing.id)).toBe(daysOf((day) => (day < 19 ? '1264.56' : '1764.56')))
    const found = transfersOf(
      made.ctx,
      inputOf(made.wise.id, { file: 'wise.csv', bytes: bytesOf(WISE_OUT) }),
    )
    expect(found[0]?.line).toBe(2)
    expect(found[0]?.candidates.map((candidate) => candidate.id)).toContain(made.C.id)
  })

  test("the same question, yes and undo work when Wise's file came first", () => {
    const made = chequingFirst(CHEQUING_IN, 'wise')
    const beforeW = getDocument(made.ledger.db, 'transaction', made.W.id)
    const beforeC = getDocument(made.ledger.db, 'transaction', made.C.id)
    expect(sortTo(made, made.chequing.id)).toEqual({
      ok: false,
      failure: {
        code: 'SAME_MONEY_UNANSWERED',
        details: {
          accountId: made.chequing.id,
          amount: '500.00',
          currency: 'CAD',
          rows: [{ id: made.C.id, date: '2026-10-19', description: 'WISE PAYMENTS', inside: null }],
        },
      },
    })
    ok(sortTo(made, made.chequing.id, made.C.id))
    expect(days(made, made.chequing.id)).toBe(daysOf((day) => (day < 19 ? '1264.56' : '1764.56')))
    expect(days(made, made.wise.id)).toBe(daysOf((day) => (day < 16 ? '0.00' : '-500.00')))
    ok(undoLast(made.ctx))
    expect(getDocument(made.ledger.db, 'transaction', made.W.id)?.doc).toEqual(beforeW?.doc)
    expect(getDocument(made.ledger.db, 'transaction', made.C.id)?.doc).toEqual(beforeC?.doc)
  })

  test('deleting the joined transfer and undoing twice returns both rows to before the sort', () => {
    const made = chequingFirst()
    const beforeW = getDocument(made.ledger.db, 'transaction', made.W.id)
    const beforeC = getDocument(made.ledger.db, 'transaction', made.C.id)
    ok(sortTo(made, made.chequing.id, made.C.id))
    const hidden = getDocument(made.ledger.db, 'transaction', made.C.id)?.doc
    ok(removeSpend(made.ctx, { id: made.W.id }))
    expect(getDocument(made.ledger.db, 'transaction', made.W.id)?.doc).toMatchObject({
      deletedAt: made.clock.at,
      postings: [],
    })
    expect(getDocument(made.ledger.db, 'transaction', made.C.id)?.doc).toEqual(hidden)
    ok(undoLast(made.ctx))
    ok(undoLast(made.ctx))
    expect(getDocument(made.ledger.db, 'transaction', made.W.id)?.doc).toEqual(beforeW?.doc)
    expect(getDocument(made.ledger.db, 'transaction', made.C.id)?.doc).toEqual(beforeC?.doc)
    expect(days(made, made.chequing.id)).toBe(daysOf((day) => (day < 19 ? '1264.56' : '1764.56')))
  })

  test('a category sort and a rename run no query on the other file, while a sort to an account runs one', () => {
    const made = chequingFirst()
    const category = recorded(() => {
      ok(
        editSpend(made.ctx, {
          id: made.W.id,
          amount: '500.00',
          description: made.W.description,
          to: { category: 'food' },
        }),
      )
    })
    expect(category.filter(({ sql }) => sql.includes('JOIN imports'))).toEqual([])
    const rename = recorded(() => {
      ok(editSpend(made.ctx, { id: made.W.id, amount: '500.00', description: 'Rent move' }))
    })
    expect(rename.filter(({ sql }) => sql.includes('JOIN imports'))).toEqual([])
    const account = recorded(() => {
      sortTo(made, made.visa.id)
    })
    expect(account.filter(({ sql }) => sql.includes('JOIN imports'))).toHaveLength(1)
  })

  test('importing either file again after a yes writes nothing', () => {
    const made = chequingFirst()
    ok(sortTo(made, made.chequing.id, made.C.id))
    expect(
      written(
        made.ctx,
        inputOf(made.chequing.id, { file: 'chequing.csv', bytes: bytesOf(CHEQUING_IN) }),
      ),
    ).toMatchObject({ written: 0, skipped: 1 })
    expect(
      written(made.ctx, inputOf(made.wise.id, { file: 'wise.csv', bytes: bytesOf(WISE_OUT) })),
    ).toMatchObject({ written: 0, skipped: 1 })
  })

  test('the read is led by the days and uses postings_account_transaction, not postings_account_balance', {
    timeout: 120_000,
  }, () => {
    const made = tenYearsWithRows()
    let answer: ReturnType<typeof sortTo> | undefined
    const ran = recorded(() => {
      answer = sortTo(made, made.chequing.id)
    })
    expect(answer).toMatchObject({ ok: false, failure: { code: 'SAME_MONEY_UNANSWERED' } })
    const reads = ran.filter(({ sql }) => sql.includes('JOIN imports'))
    expect(reads).toHaveLength(1)
    const read = reads[0]
    if (read === undefined) throw new Error('expected the read')
    const lines = made.ledger.db
      .prepare<unknown[], { detail: string }>(`EXPLAIN QUERY PLAN ${read.sql}`)
      .all(...read.args)
      .map((row) => row.detail)
    expect(lines[0]).toBe('SEARCH t USING INDEX transactions_listed (date>? AND date<?)')
    expect(lines).toContain(
      'SEARCH p EXISTS USING INDEX postings_account_transaction (accountId=? AND transactionId=?)',
    )
    for (const line of lines) expect(line).toMatch(/^(SEARCH\b|CORRELATED SCALAR SUBQUERY \d+$)/)
    for (const line of lines) expect(line).not.toContain('postings_account_balance')
  })
})

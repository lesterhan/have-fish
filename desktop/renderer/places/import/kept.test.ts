import { formatOf } from '@have-fish/core/bank-format'
import { readCsv } from '@have-fish/core/csv'
import type { BankFormatDoc } from '@have-fish/core/documents'
import { MANUAL } from '@have-fish/core/documents.fixtures'
import type { Mapping } from '@have-fish/core/statement'
import { describe, expect, test } from 'vitest'
import type { Bridge, Changed, Wire } from '../../../shared/commands'
import { listedTo } from './currencies'
import { asLiability, complete, directionOf, type Opened, openFile } from './importing'
import { account } from './importing.fixtures'
import { formatsQuery, recall, recallCaughtUp } from './kept'
import { missingTo, unansweredOf } from './setup'

const CZK = account('wise:czk', 'CZK')
const USD = account('wise:usd', 'USD')
const EUR = account('wise:eur', 'EUR')
const CARD = account('visa', 'CZK', 'card')
const VISA = account('visa', 'CZK')
const E1 = '20000000-0000-4000-8000-000000000001'
const E2 = '20000000-0000-4000-8000-000000000002'
const bytesOf = (text: string): Uint8Array<ArrayBuffer> => new TextEncoder().encode(text)

const JULY_TEXT = 'Date,Amount,Description\n2026-07-14,-12.50,Coffee\n2026-07-15,1500,Salary'
const openedOf = (name: string, text: string = JULY_TEXT): Opened => {
  const opened = openFile(name, bytesOf(text))
  if (!('table' in opened)) throw new Error('expected a table')
  return opened
}

const aFormat = (fields: Partial<BankFormatDoc> = {}): BankFormatDoc => ({
  type: 'bankFormat',
  id: '10000000-0000-4000-8000-000000000001',
  accountId: CZK.id,
  header: ['Date', 'Amount', 'Description'],
  date: { kind: 'iso', column: 'Date' },
  amount: { kind: 'signed', column: 'Amount' },
  description: 'Description',
  currency: null,
  status: null,
  paid: null,
  fee: null,
  byCurrency: [],
  deletedAt: null,
  origin: MANUAL,
  ...fields,
})

const tableOf = (text: string) => {
  const parsed = readCsv(text)
  if (!parsed.ok) throw new Error('expected a table')
  return parsed.table
}

describe('recall', () => {
  test('finds no format of another layout', () => {
    const other = aFormat({ header: ['Date', 'Amount', 'Sender'] })
    expect(recall(openedOf('aug.csv'), [other], [CZK])).toBeNull()
  })

  test('finds nothing for a refused file', () => {
    const refused = openFile('aug.pdf', bytesOf('not a table'))
    expect(recall(refused, [aFormat()], [CZK])).toBeNull()
  })

  test('sets up a file from its one format and says so', () => {
    const result = recall(openedOf('aug.csv'), [aFormat()], [CZK])
    expect(result).toEqual({
      mapping: {
        date: 'Date',
        amount: 'Amount',
        description: 'Description',
        currency: null,
        answeredNone: ['currency', 'paid', 'fee', 'status'],
      },
      accountId: CZK.id,
      ask: null,
      said: 'Set up as last time, into wise:czk',
    })
  })

  test('answers every asking picker None so no step waits', () => {
    const result = recall(openedOf('aug.csv'), [aFormat()], [CZK])
    if (result === null) throw new Error('expected a recall')
    expect(unansweredOf(result.mapping)).toEqual([])
    expect(missingTo('accounts', result.mapping, CZK)).toEqual([])
  })

  test('answers Fee in None when the fee is in the account’s currency', () => {
    const format = aFormat({
      header: ['Date', 'Amount', 'Description', 'Charge'],
      fee: { amount: 'Charge', currency: null, on: 'part' },
    })
    const text = 'Date,Amount,Description,Charge\n2026-07-14,-12.50,Coffee,0.50'
    const result = recall(openedOf('aug.csv', text), [format], [CZK])
    if (result === null) throw new Error('expected a recall')
    expect(result.mapping.fee).toBe('Charge')
    expect(result.mapping.feeOn).toBe('part')
    expect(result.mapping.answeredNone).toContain('feeIn')
    expect(unansweredOf(result.mapping)).toEqual([])
  })

  test('offers each account once and names them for Into when two match', () => {
    const usd = aFormat({
      id: E1,
      accountId: USD.id,
      amount: { kind: 'liability', column: 'Amount' },
    })
    const czk = aFormat({ id: E2, accountId: CZK.id })
    const result = recall(openedOf('aug.csv'), [usd, czk], [USD, CZK])
    expect(result).toMatchObject({
      mapping: { amount: 'Amount', liability: true },
      accountId: null,
      ask: 'import-account',
      said: 'Set up as last time for wise:usd and wise:czk; pick one in Into',
    })
  })

  test('offers an account once when two devices kept a format for it', () => {
    const newer = aFormat({ id: E1, amount: { kind: 'liability', column: 'Amount' } })
    const older = aFormat({ id: E2 })
    const result = recall(openedOf('aug.csv'), [newer, older], [CZK])
    expect(result).toMatchObject({
      mapping: { liability: true },
      accountId: CZK.id,
      ask: null,
      said: 'Set up as last time, into wise:czk',
    })
  })

  test('asks for Into when the format’s account is gone', () => {
    const gone = aFormat({ accountId: 'gone' })
    const result = recall(openedOf('aug.csv'), [gone], [CZK, USD])
    expect(result).toMatchObject({
      mapping: { date: 'Date', amount: 'Amount', description: 'Description' },
      accountId: null,
      ask: 'import-account',
      said: 'Set up as last time; its account is gone, so pick one in Into',
    })
  })

  test('falls back to the one account for Into when the format’s account is gone', () => {
    const gone = aFormat({ accountId: 'gone' })
    const result = recall(openedOf('aug.csv'), [gone], [VISA])
    expect(result).toMatchObject({
      accountId: null,
      ask: null,
      said: 'Set up as last time, into visa',
    })
  })

  test('sets up from the picked account’s own format', () => {
    const usd = aFormat({
      id: E1,
      accountId: USD.id,
      amount: { kind: 'liability', column: 'Amount' },
    })
    const czk = aFormat({ id: E2, accountId: CZK.id })
    const result = recall(openedOf('aug.csv'), [usd, czk], [USD, CZK], CZK.id)
    expect(result).toMatchObject({
      accountId: CZK.id,
      said: 'Set up as last time, into wise:czk',
    })
    expect(result?.mapping.liability).toBeUndefined()
  })

  test('finds nothing when Into has no format of that layout', () => {
    const result = recall(openedOf('aug.csv'), [aFormat()], [CZK, USD], USD.id)
    expect(result).toBeNull()
  })

  test('writes the amount column in the file’s own spelling', () => {
    const format = aFormat({
      header: ['Date', 'Amount (CAD)', 'Description'],
      amount: { kind: 'signed', column: 'Amount (CAD)' },
    })
    const text = 'Date,Amount (USD),Description\n2026-07-14,-12.50,Coffee'
    const result = recall(openedOf('aug.csv', text), [format], [CZK])
    expect(result?.mapping.amount).toBe('Amount (USD)')
  })

  test('turns the switch on for a liability format into a bank account', () => {
    const format = aFormat({ amount: { kind: 'liability', column: 'Amount' } })
    const result = recall(openedOf('aug.csv'), [format], [CZK])
    expect(result?.mapping.liability).toBe(true)
  })

  test('turns the switch off for a signed format into a card', () => {
    const result = recall(openedOf('aug.csv'), [aFormat()], [CARD])
    expect(result?.mapping.liability).toBe(false)
  })

  test('keeps a signed format’s own answer while Into asks', () => {
    const gone = aFormat({ accountId: 'gone' })
    const result = recall(openedOf('aug.csv'), [gone], [VISA, CARD])
    expect(result?.accountId).toBeNull()
    expect(result?.mapping.liability).toBe(false)
    if (result === null) throw new Error('expected a recall')
    expect(asLiability(result.mapping, CARD)).toBe(false)
  })

  test('keeps a one-word in-or-out column answered', () => {
    const format = aFormat({
      header: ['Date', 'Amount', 'Way', 'Description'],
      amount: {
        kind: 'direction',
        column: 'Amount',
        direction: 'Way',
        outWord: 'OUT',
        inWord: null,
        moveWord: null,
        leftOut: [],
      },
    })
    const text = 'Date,Amount,Way,Description\n2026-07-14,-12.50,OUT,Coffee'
    const result = recall(openedOf('aug.csv', text), [format], [CZK])
    if (result === null) throw new Error('expected a recall')
    expect(result.mapping).toMatchObject({ outWord: 'OUT', inWord: null })
    expect(result.mapping).not.toHaveProperty('moveWord')
    expect(directionOf(result.mapping)).not.toBeNull()
    expect(result.ask).toBeNull()
  })

  test('fills a direction column’s known words in the file’s spelling', () => {
    const format = aFormat({
      header: ['Date', 'Amount', 'Way', 'Description'],
      amount: {
        kind: 'direction',
        column: 'Amount',
        direction: 'Way',
        outWord: 'SENT',
        inWord: 'GOT',
        moveWord: 'SWAP',
        leftOut: ['HELD'],
      },
    })
    const text =
      'Date,Amount,Way,Description\n2026-07-14,-12.50,Sent,Coffee\n2026-07-15,1500,GOT,Salary\n2026-07-16,-3.00,HELD,Tea'
    const result = recall(openedOf('aug.csv', text), [format], [CZK])
    if (result === null) throw new Error('expected a recall')
    expect(result.mapping).toMatchObject({
      outWord: 'Sent',
      inWord: 'GOT',
      moveWord: 'SWAP',
      noMoney: ['HELD'],
    })
    expect(result.ask).toBeNull()
    expect(result.said).toBe('Set up as last time, into wise:czk')
  })

  test('leaves the direction words to pick when the file has a word never met', () => {
    const format = aFormat({
      header: ['Date', 'Amount', 'Way', 'Description'],
      amount: {
        kind: 'direction',
        column: 'Amount',
        direction: 'Way',
        outWord: 'SENT',
        inWord: 'GOT',
        moveWord: 'SWAP',
        leftOut: ['HELD'],
      },
    })
    const text =
      'Date,Amount,Way,Description\n2026-07-14,-12.50,SENT,Coffee\n2026-07-15,1500,GOT,Salary\n2026-07-16,-3.00,BACK,Tea'
    const result = recall(openedOf('aug.csv', text), [format], [CZK])
    if (result === null) throw new Error('expected a recall')
    expect(result.mapping.direction).toBe('Way')
    expect(result.mapping).not.toHaveProperty('outWord')
    expect(result.mapping).not.toHaveProperty('inWord')
    expect(result.mapping).not.toHaveProperty('moveWord')
    expect(result.ask).toBe('import-out')
    expect(result.said.endsWith('. In or out has a word not seen before: BACK')).toBe(true)
  })

  test('leaves a status word never seen waiting for its sort', () => {
    const format = aFormat({
      header: ['Date', 'Amount', 'Description', 'State'],
      status: { column: 'State', through: ['DONE'], leftOut: ['VOID'] },
    })
    const text =
      'Date,Amount,Description,State\n2026-07-14,-12.50,Coffee,DONE\n2026-07-15,-3.00,Tea,PENDING\n2026-07-16,-4.00,Bus,VOID'
    const result = recall(openedOf('aug.csv', text), [format], [CZK])
    if (result === null) throw new Error('expected a recall')
    expect(result.mapping.sorts).toEqual([
      { word: 'DONE', went: true },
      { word: 'PENDING', went: null },
      { word: 'VOID', went: false },
    ])
    expect(result.ask).toBe('import-status-1')
    expect(result.said).toBe('Set up as last time, into wise:czk')
  })

  test('names the direction’s word never met and not the status one', () => {
    const format = aFormat({
      header: ['Date', 'Amount', 'Way', 'Description', 'State'],
      amount: {
        kind: 'direction',
        column: 'Amount',
        direction: 'Way',
        outWord: 'SENT',
        inWord: 'GOT',
        moveWord: null,
        leftOut: [],
      },
      status: { column: 'State', through: ['DONE'], leftOut: [] },
    })
    const text =
      'Date,Amount,Way,Description,State\n2026-07-14,-12.50,SENT,Coffee,DONE\n2026-07-15,-3.00,BACK,Tea,PENDING'
    const result = recall(openedOf('aug.csv', text), [format], [CZK])
    if (result === null) throw new Error('expected a recall')
    expect(result.ask).toBe('import-out')
    expect(result.said).toBe(
      'Set up as last time, into wise:czk. In or out has a word not seen before: BACK',
    )
  })

  test('names at most three direction words never met and how many more', () => {
    const format = aFormat({
      header: ['Date', 'Amount', 'Way', 'Description'],
      amount: {
        kind: 'direction',
        column: 'Amount',
        direction: 'Way',
        outWord: 'OUT',
        inWord: 'IN',
        moveWord: null,
        leftOut: [],
      },
    })
    const text = [
      'Date,Amount,Way,Description',
      '2026-07-14,-1.00,OUT,Coffee',
      '2026-07-15,2.00,IN,Tea',
      '2026-07-16,-1.00,A1,Bus',
      '2026-07-17,-1.00,A2,Bus',
      '2026-07-18,-1.00,A3,Bus',
      '2026-07-19,-1.00,A4,Bus',
      '2026-07-20,-1.00,A5,Bus',
    ].join('\n')
    const result = recall(openedOf('aug.csv', text), [format], [CZK])
    if (result === null) throw new Error('expected a recall')
    expect(
      result.said.endsWith('. In or out has words not seen before: A1, A2, A3 and 2 more'),
    ).toBe(true)
  })

  test('keeps each same-key amount column in its own place whatever the order', () => {
    const format = aFormat({
      header: ['Date', 'Amount (CAD)', 'Amount (USD)', 'Description', 'Got in'],
      amount: { kind: 'signed', column: 'Amount (CAD)' },
      paid: { amount: 'Amount (USD)', currency: 'Got in' },
    })
    const text = [
      'Date,Amount (USD),Amount (CAD),Description,Got in',
      '2026-07-14,-0.50,-12.50,Coffee,EUR',
    ].join('\n')
    const result = recall(openedOf('aug.csv', text), [format], [CZK])
    if (result === null) throw new Error('expected a recall')
    expect(result.mapping).toMatchObject({
      amount: 'Amount (CAD)',
      paid: 'Amount (USD)',
      paidIn: 'Got in',
    })
    expect(result.ask).toBeNull()
  })

  test('asks again for a column whose bracket changed and says which', () => {
    const format = aFormat({
      header: ['Date', 'Amount (CAD)', 'Amount (USD)', 'Description', 'Got in'],
      amount: { kind: 'signed', column: 'Amount (CAD)' },
      paid: { amount: 'Amount (USD)', currency: 'Got in' },
    })
    const text =
      'Date,Amount (EUR),Amount (GBP),Description,Got in\n2026-07-14,-0.50,-12.50,Coffee,EUR'
    const result = recall(openedOf('aug.csv', text), [format], [CZK])
    if (result === null) throw new Error('expected a recall')
    expect(result.mapping.amount).toBeUndefined()
    expect(result.mapping.paid).toBeUndefined()
    expect(result.mapping.paidIn).toBe('Got in')
    expect(result.ask).toBe('import-amount')
    expect(result.said).toBe(
      'Set up as last time, into wise:czk. Pick Amount and Target amount again: their columns have new names',
    )
  })

  test('asks again for every column whose name changed, never answering None', () => {
    const format = aFormat({
      header: [
        'Date',
        'Amount',
        'Description',
        'Currency (a)',
        'Currency (b)',
        'Target (a)',
        'Target (b)',
        'Fee (a)',
        'Fee (b)',
        'Status (a)',
        'Status (b)',
      ],
      currency: 'Currency (a)',
      paid: { amount: 'Target (a)', currency: 'Currency (b)' },
      fee: { amount: 'Fee (a)', currency: null, on: 'top' },
      status: { column: 'Status (a)', through: ['DONE'], leftOut: [] },
    })
    const text = [
      'Date,Amount,Description,Currency (c),Currency (b),Target (c),Target (b),Fee (c),Fee (b),Status (c),Status (b)',
      '2026-07-14,-12.50,Coffee,CZK,EUR,0.50,0.10,0.20,0.00,DONE,PENDING',
    ].join('\n')
    const result = recall(openedOf('aug.csv', text), [format], [CZK])
    if (result === null) throw new Error('expected a recall')
    expect(unansweredOf(result.mapping).map((pick) => pick.label)).toEqual([
      'Currency',
      'Target amount',
      'Fee',
      'Status',
    ])
    expect(result.mapping.answeredNone).toEqual(['feeIn'])
    expect(result.ask).toBe('import-currency')
    expect(result.said).toBe(
      'Set up as last time, into wise:czk. Pick Currency, Target amount, Fee and Status again: their columns have new names',
    )
  })

  test('leaves out a direction format whose In or out column cannot be placed', () => {
    const format = aFormat({
      header: ['Date', 'Amount', 'Type (a)', 'Type (b)', 'Description'],
      amount: {
        kind: 'direction',
        column: 'Amount',
        direction: 'Type (a)',
        outWord: 'OUT',
        inWord: 'IN',
        moveWord: null,
        leftOut: [],
      },
    })
    const text = 'Date,Amount,Type (c),Type (d),Description\n2026-07-14,-1.00,OUT,,Coffee'
    expect(recall(openedOf('aug.csv', text), [format], [CZK])).toBeNull()
  })

  test('leaves a status column of too many words for the Status picker', () => {
    const format = aFormat({
      header: ['Date', 'Amount', 'Description', 'State'],
      status: { column: 'State', through: ['DONE'], leftOut: [] },
    })
    const words = Array.from({ length: 13 }, (_, i) => `W${i + 1}`)
    const text = `Date,Amount,Description,State\n${words
      .map((word, i) => `2026-07-${String(i + 1).padStart(2, '0')},-1.00,Row ${i + 1},${word}`)
      .join('\n')}`
    const result = recall(openedOf('aug.csv', text), [format], [CZK])
    if (result === null) throw new Error('expected a recall')
    expect(result.mapping.status).toBe('State')
    expect(result.mapping).not.toHaveProperty('sorts')
    expect(result.ask).toBe('import-status')
  })

  test('fills the account picked for each other currency', () => {
    const format = aFormat({
      byCurrency: [
        { currency: 'EUR', accountId: EUR.id },
        { currency: 'USD', accountId: USD.id },
      ],
    })
    const result = recall(openedOf('aug.csv'), [format], [CZK, EUR, USD])
    expect(result?.mapping.to).toEqual({ EUR: EUR.id, USD: USD.id })
  })

  test('never keeps Keep None, a yes about the rows’ sides or the Fee in yes', () => {
    const format = aFormat({
      header: ['Date', 'Amount', 'Description', 'Charge'],
      fee: { amount: 'Charge', currency: null, on: 'top' },
    })
    const text = 'Date,Amount,Description,Charge\n2026-07-14,-12.50,Coffee,0.50'
    const result = recall(openedOf('aug.csv', text), [format], [CZK])
    if (result === null) throw new Error('expected a recall')
    expect(result.mapping).not.toHaveProperty('keepNone')
    expect(result.mapping).not.toHaveProperty('oneSide')
    expect(result.mapping).not.toHaveProperty('mostlyIn')
    expect(result.mapping).not.toHaveProperty('mixedFees')
  })

  test('builds a full Wise format back into the mapping it was read with', () => {
    const text = [
      'Date,Amount,Currency,Description,Way,Got,Got in,Fee,State',
      '2026-07-14,12.50,CZK,Coffee,OUT,1.00,EUR,0.10,DONE',
      '2026-07-15,20.00,CZK,Tea,GOT,,,0.20,DONE',
      '2026-07-16,30.00,CZK,Move,MOVED,,,0.30,VOID',
      '2026-07-17,5.00,EUR,Tram,OUT,,,,DONE',
    ].join('\n')
    const mapping: Mapping = {
      date: 'Date',
      amount: {
        kind: 'direction',
        column: 'Amount',
        direction: 'Way',
        outWord: 'OUT',
        inWord: 'GOT',
        move: { word: 'MOVED' },
      },
      description: 'Description',
      currency: 'Currency',
      status: { column: 'State', through: ['DONE'] },
      paid: { amount: 'Got', currency: 'Got in' },
      fee: { amount: 'Fee', currency: null, on: 'top' },
    }
    const byCurrency = [
      { currency: 'EUR', accountId: EUR.id },
      { currency: 'USD', accountId: USD.id },
    ]
    const reads = formatOf(tableOf(text), mapping, byCurrency, ['CZK', 'EUR', 'USD'], null)
    const format: BankFormatDoc = {
      type: 'bankFormat',
      id: '10000000-0000-4000-8000-000000000001',
      accountId: CZK.id,
      ...reads,
      deletedAt: null,
      origin: { ...MANUAL },
    }
    const accounts = [CZK, EUR, USD]
    const result = recall(openedOf('aug.csv', text), [format], accounts)
    if (result === null) throw new Error('expected a recall')
    expect(complete(result.mapping, false)).toEqual(mapping)
    expect(listedTo(result.mapping, accounts).to).toEqual({
      EUR: EUR.id,
      USD: USD.id,
    })
  })

  test('waits for the formats’ latest answer before recalling a dropped file', async () => {
    const answers: ((wire: Wire<BankFormatDoc[]>) => void)[] = []
    const listeners: ((changed: Changed[]) => void)[] = []
    const bridge = {
      invoke: () =>
        new Promise<Wire<BankFormatDoc[]>>((resolve) => {
          answers.push(resolve)
        }),
      onChanged: (listener: (changed: Changed[]) => void) => {
        listeners.push(listener)
        return () => {}
      },
    } as unknown as Pick<Bridge, 'invoke' | 'onChanged'>
    const formats = formatsQuery(bridge)
    const stop = formats.start()
    formats.show(true)
    const first = answers.shift()
    if (first === undefined) throw new Error('expected a load')
    first({ ok: true, value: [] })
    await formats.caughtUp()

    for (const listener of listeners) listener([{ type: 'bankFormat', id: E1 }])
    const held = answers.shift()
    if (held === undefined) throw new Error('expected the held load')
    const opened = openedOf('aug.csv')
    let settled = false
    const pending = recallCaughtUp(formats, opened, [CZK]).then((result) => {
      settled = true
      return result
    })
    for (let i = 0; i < 3; i++) await Promise.resolve()
    expect(settled).toBe(false)
    held({ ok: true, value: [aFormat({ id: E1, accountId: CZK.id })] })
    const result = await pending
    expect(settled).toBe(true)
    expect(result).toMatchObject({
      accountId: CZK.id,
      said: 'Set up as last time, into wise:czk',
    })
    stop()
  })
})

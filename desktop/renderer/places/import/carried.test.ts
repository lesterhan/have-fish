import { type CsvTable, readCsv } from '@have-fish/core/csv'
import type { BankFormatDoc } from '@have-fish/core/documents'
import { describe, expect, test } from 'vitest'
import { copy } from '../../../copy'
import type { Bridge } from '../../../shared/commands'
import { carriedOf, carrying, sameColumns, samePicks } from './carried'
import { type Draft, type Opened, openFile } from './importing'
import { account, aFormat, DRAFT } from './importing.fixtures'
import { formatsQuery } from './kept'
import { previewOf } from './preview'

const CZK = account('wise:czk', 'CZK')
const CAD = account('wise:cad', 'CAD')
const EUR = account('wise:eur', 'EUR')

const HEADER = 'Date,Amount,Currency,Description,Direction,Got,Got in,Charge,Status'
const FIRST = [
  HEADER,
  '2026-07-01,900.00,CZK,Salary,IN,,,,DONE',
  '2026-07-03,120.00,CZK,Bakery,OUT,,,2.00,DONE',
  '2026-07-06,400.00,CZK,Crowns to dollars,NEUTRAL,24.00,CAD,5.00,DONE',
  '2026-07-08,30.00,CZK,Refund,IN,,,,HELD',
].join('\n')
const TRIMMED = [
  HEADER,
  '2026-07-01,900.00,CZK,Salary,IN,,,,DONE',
  '2026-07-03,120.00,CZK,Bakery,OUT,,,2.00,DONE',
  '2026-07-08,30.00,CZK,Refund,IN,,,,HELD',
].join('\n')

const PICKS: Draft = {
  date: 'Date',
  amount: 'Amount',
  currency: 'Currency',
  description: 'Description',
  direction: 'Direction',
  outWord: 'OUT',
  inWord: 'IN',
  moveWord: 'NEUTRAL',
  paid: 'Got',
  paidIn: 'Got in',
  fee: 'Charge',
  feeOn: 'top',
  status: 'Status',
  sorts: [
    { word: 'DONE', went: true },
    { word: 'HELD', went: false },
  ],
  answeredNone: ['feeIn'],
  liability: true,
  to: { CAD: CAD.id },
}
const INTO = copy.imports.kept.into(copy.imports.accounts(['wise:czk']))

const bytesOf = (text: string): Uint8Array<ArrayBuffer> => new TextEncoder().encode(text)
type OpenTable = Extract<Opened, { table: CsvTable }>
const openedOf = (name: string, text: string): OpenTable => {
  const opened = openFile(name, bytesOf(text))
  if (!('table' in opened)) throw new Error('expected a table')
  return opened
}
const B = openedOf('other.csv', 'Posted,Value,Payee\n2026-07-14,-3.00,Tea')
const tableOf = (text: string): CsvTable => {
  const parsed = readCsv(text)
  if (!parsed.ok) throw new Error('expected a table')
  return parsed.table
}

function formatsAnswering(docs: BankFormatDoc[], until: Promise<unknown> = Promise.resolve()) {
  const bridge = {
    invoke: async () => {
      await until
      return { ok: true, value: docs }
    },
    onChanged: () => () => {},
  } as unknown as Pick<Bridge, 'invoke' | 'onChanged'>
  const formats = formatsQuery(bridge)
  formats.show(true)
  return formats
}

describe('sameColumns', () => {
  test('reads the same columns in another order as the same', () => {
    expect(sameColumns(['Date', 'Amount', 'Description'], ['Description', 'Date', 'Amount'])).toBe(
      true,
    )
  })

  test('reads a column spelt another way as other columns', () => {
    expect(sameColumns(['Date', 'Amount', 'Description'], ['date', 'Amount', 'Description'])).toBe(
      false,
    )
  })

  test('reads a header with one more column as other columns', () => {
    expect(
      sameColumns(['Date', 'Amount', 'Description'], ['Date', 'Amount', 'Description', 'Balance']),
    ).toBe(false)
  })
})

describe('samePicks', () => {
  test('reads picks alike whatever their keys’ order', () => {
    expect(
      samePicks(
        { mapping: { date: 'Date', amount: 'Amount' }, accountId: CZK.id },
        { mapping: { amount: 'Amount', date: 'Date' }, accountId: CZK.id },
      ),
    ).toBe(true)
  })

  test('reads picks held in a proxy as the picks it holds', () => {
    const held = new Proxy({ ...PICKS, sorts: new Proxy([...(PICKS.sorts ?? [])], {}) }, {})
    expect(
      samePicks({ mapping: held, accountId: CZK.id }, { mapping: PICKS, accountId: CZK.id }),
    ).toBe(true)
  })

  test('reads a key set to undefined as one left out', () => {
    const unset = { ...DRAFT }
    Object.assign(unset, { liability: undefined })
    expect(
      samePicks({ mapping: unset, accountId: CZK.id }, { mapping: DRAFT, accountId: CZK.id }),
    ).toBe(true)
  })

  test('reads None answers given in another order as a change', () => {
    expect(
      samePicks(
        { mapping: { ...DRAFT, answeredNone: ['fee', 'paid'] }, accountId: CZK.id },
        { mapping: { ...DRAFT, answeredNone: ['paid', 'fee'] }, accountId: CZK.id },
      ),
    ).toBe(false)
  })

  test('reads an answer under the rows as no change', () => {
    expect(
      samePicks(
        {
          mapping: { ...PICKS, keepNone: 'CZK', noMoney: ['SWAP'], movedTo: { 4: CAD.id } },
          accountId: CZK.id,
        },
        { mapping: PICKS, accountId: CZK.id },
      ),
    ).toBe(true)
  })

  test('reads a column picked by hand as a change', () => {
    expect(
      samePicks(
        { mapping: { ...DRAFT, fee: 'Charge', feeOn: 'top' }, accountId: CZK.id },
        { mapping: DRAFT, accountId: CZK.id },
      ),
    ).toBe(false)
  })

  test('reads another Into as a change', () => {
    expect(
      samePicks({ mapping: DRAFT, accountId: EUR.id }, { mapping: DRAFT, accountId: CZK.id }),
    ).toBe(false)
  })
})

describe('carriedOf', () => {
  test('keeps Into, every column, the words and each currency’s account for a file of the same columns', () => {
    expect(carriedOf({ mapping: PICKS, accountId: CZK.id }, tableOf(TRIMMED), [CZK, CAD])).toEqual({
      mapping: PICKS,
      accountId: CZK.id,
      said: INTO,
      ask: null,
    })
  })

  test('carries no answer given under the last file’s rows', () => {
    const answered = {
      ...PICKS,
      keepNone: 'CZK',
      oneSide: { amount: 'Amount', out: false },
      mostlyIn: { amount: 'Amount', liability: true },
      mixedFees: 'Charge',
      noMoney: ['SWAP'],
      movedTo: { 4: CAD.id },
    }
    expect(
      carriedOf({ mapping: answered, accountId: CZK.id }, tableOf(TRIMMED), [CZK, CAD]).mapping,
    ).toEqual(PICKS)
  })

  test('asks again about a word said to have moved no money in the last file', () => {
    const SWAPPED = `${TRIMMED}\n2026-07-12,5.00,CZK,Swap,SWAP,,,,DONE`
    const mapping = carriedOf(
      { mapping: { ...PICKS, noMoney: ['SWAP'] }, accountId: CZK.id },
      tableOf(SWAPPED),
      [CZK, CAD],
    ).mapping
    expect(mapping).toMatchObject({ outWord: 'OUT', inWord: 'IN', moveWord: 'NEUTRAL' })
    expect(previewOf(openedOf('july.csv', SWAPPED), mapping, false, 'CZK')?.waits[0]?.words).toBe(
      copy.imports.waits.word('SWAP', 1, 0),
    )
  })

  const FRESH = `${TRIMMED}\n2026-07-12,5.00,CZK,Cashback,CASHBACK,,,,DONE`
  const freshCut = () =>
    carriedOf({ mapping: PICKS, accountId: CZK.id }, tableOf(FRESH), [CZK, CAD])

  test('asks In or out’s words again when the file holds one not seen', () => {
    const { mapping, ask } = freshCut()
    expect(mapping).not.toHaveProperty('outWord')
    expect(mapping).not.toHaveProperty('inWord')
    expect(mapping).not.toHaveProperty('moveWord')
    expect(mapping.direction).toBe('Direction')
    expect(ask).toBe('import-out')
  })

  test('says which In or out words were not seen', () => {
    expect(freshCut().said).toBe(
      `${INTO}. ${copy.imports.kept.fresh(copy.imports.columns.direction, ['CASHBACK'])}`,
    )
  })

  test('says no word unseen while In or out’s words were never picked', () => {
    const held = { ...PICKS }
    delete held.outWord
    delete held.inWord
    delete held.moveWord
    const result = carriedOf({ mapping: held, accountId: CZK.id }, tableOf(FRESH), [CZK, CAD])
    expect(result.said).toBe(INTO)
    expect(result.ask).toBe('import-out')
  })

  test('asks a Status word the last file didn’t have', () => {
    const VOID = `${TRIMMED}\n2026-07-12,5.00,CZK,Tram,OUT,,,,VOID`
    const result = carriedOf({ mapping: PICKS, accountId: CZK.id }, tableOf(VOID), [CZK, CAD])
    expect(result.mapping.sorts).toEqual([
      { word: 'DONE', went: true },
      { word: 'HELD', went: false },
      { word: 'VOID', went: null },
    ])
    expect(result.ask).toBe('import-status-2')
  })

  test('reads the Status words again from the file, each keeping its side', () => {
    const text = [
      HEADER,
      '2026-07-08,30.00,CZK,Refund,IN,,,,held',
      '2026-07-01,900.00,CZK,Salary,IN,,,,done',
    ].join('\n')
    const result = carriedOf({ mapping: PICKS, accountId: CZK.id }, tableOf(text), [CZK, CAD])
    expect(result.mapping.sorts).toEqual([
      { word: 'held', went: false },
      { word: 'done', went: true },
    ])
    expect(result.ask).toBeNull()
  })

  test('says Into’s account is gone when the held one isn’t listed', () => {
    const result = carriedOf({ mapping: PICKS, accountId: 'wise:gone' }, tableOf(TRIMMED), [
      CZK,
      CAD,
    ])
    expect(result.said).toBe(copy.imports.kept.gone)
    expect(result.ask).toBe('import-account')
    expect(result.accountId).toBe('wise:gone')
  })

  test('puts the prompt back when Into was never picked among several accounts', () => {
    const result = carriedOf({ mapping: PICKS, accountId: null }, tableOf(TRIMMED), [CZK, CAD])
    expect(result.said).toBe(copy.imports.drop.prompt)
    expect(result.ask).toBe('import-account')
  })

  test('names the only account when Into followed it', () => {
    const result = carriedOf({ mapping: PICKS, accountId: null }, tableOf(TRIMMED), [CZK])
    expect(result.said).toBe(INTO)
    expect(result.ask).toBeNull()
  })

  test('keeps an unfinished setup and asks its first missing pick', () => {
    const result = carriedOf({ mapping: { date: 'Date' }, accountId: CZK.id }, tableOf(TRIMMED), [
      CZK,
    ])
    expect(result.mapping).toEqual({ date: 'Date' })
    expect(result.ask).toBe('import-amount')
  })
})

describe('carrying', () => {
  const NONE = { opened: null, mapping: {}, accountId: null }
  const A = openedOf('july.csv', FIRST)
  const A2 = openedOf('july.csv', TRIMMED)
  const A3 = openedOf('july.csv', FIRST)
  const accounts = [CZK, CAD]

  test('opens a first file of new columns with nothing held', async () => {
    expect(await carrying(formatsAnswering([]))(A, accounts, NONE)).toBeNull()
  })

  test('carries the open file’s picks to a file of its columns', async () => {
    const carry = carrying(formatsAnswering([]))
    await carry(A, accounts, NONE)
    expect(
      await carry(A2, accounts, { opened: A, mapping: PICKS, accountId: CZK.id }),
    ).toMatchObject({ mapping: PICKS, accountId: CZK.id, said: INTO })
  })

  test('carries nothing to a file of other columns', async () => {
    expect(
      await carrying(formatsAnswering([]))(B, accounts, {
        opened: A,
        mapping: PICKS,
        accountId: CZK.id,
      }),
    ).toBeNull()
  })

  test('keeps the picks through a file of other columns', async () => {
    const carry = carrying(formatsAnswering([]))
    expect(await carry(B, accounts, { opened: A, mapping: PICKS, accountId: CZK.id })).toBeNull()
    expect(
      (await carry(A2, accounts, { opened: B, mapping: { date: 'Posted' }, accountId: null }))
        ?.mapping,
    ).toEqual(PICKS)
  })

  test('keeps the picks through a refused file', async () => {
    const refused = openFile('x.pdf', bytesOf('not a statement'))
    const carry = carrying(formatsAnswering([]))
    expect(
      await carry(refused, accounts, { opened: A, mapping: PICKS, accountId: CZK.id }),
    ).toBeNull()
    expect(
      (await carry(A2, accounts, { opened: refused, mapping: {}, accountId: null }))?.mapping,
    ).toEqual(PICKS)
  })

  test('carries the last picks made for those columns', async () => {
    const carry = carrying(formatsAnswering([]))
    expect(
      (await carry(A2, accounts, { opened: A, mapping: { date: 'Date' }, accountId: CZK.id }))
        ?.mapping,
    ).toEqual({ date: 'Date' })
    expect(await carry(B, accounts, { opened: A2, mapping: PICKS, accountId: CZK.id })).toBeNull()
    expect(
      (await carry(A3, accounts, { opened: B, mapping: {}, accountId: null }))?.mapping,
    ).toEqual(PICKS)
  })

  test('holds nothing once the carried file closed after its import', async () => {
    const carry = carrying(formatsAnswering([]))
    expect(
      await carry(A2, accounts, { opened: A, mapping: PICKS, accountId: CZK.id }),
    ).not.toBeNull()
    expect(await carry(A3, accounts, NONE)).toBeNull()
  })

  const TYPED =
    'Date,Amount,Description,Charge,Type\n2026-07-03,-120.00,Bakery,2.00,OUT\n2026-07-05,40.00,Gift,,IN\n2026-07-06,0.00,Card check,,NEUTRAL'
  const SAVED = aFormat({
    header: ['Date', 'Amount', 'Description', 'Charge', 'Type'],
    amount: {
      kind: 'direction',
      column: 'Amount',
      direction: 'Type',
      outWord: 'OUT',
      inWord: 'IN',
      moveWord: null,
      leftOut: ['NEUTRAL'],
    },
  })
  const savedAccounts = [CZK, EUR]
  const recalledSetup = async () => {
    const carry = carrying(formatsAnswering([SAVED]))
    const T1 = openedOf('july.csv', TYPED)
    const R1 = await carry(T1, savedAccounts, NONE)
    if (R1 === null) throw new Error('expected a recall')
    return { carry, T1, T2: openedOf('july.csv', TYPED), R1 }
  }

  test('recalls the saved setup again when the file opened from it was left unchanged', async () => {
    const { carry, T1, T2, R1 } = await recalledSetup()
    const result = await carry(T2, savedAccounts, {
      opened: { ...T1 },
      mapping: { ...R1.mapping },
      accountId: R1.accountId,
    })
    expect(result?.mapping.noMoney).toEqual(['NEUTRAL'])
    expect(result?.accountId).toBe(CZK.id)
  })

  test('carries a pick made by hand over the saved setup', async () => {
    const { carry, T1, T2, R1 } = await recalledSetup()
    const result = await carry(T2, savedAccounts, {
      opened: T1,
      mapping: { ...R1.mapping, fee: 'Charge', feeOn: 'top' },
      accountId: R1.accountId,
    })
    expect(result?.mapping).toMatchObject({ fee: 'Charge', feeOn: 'top' })
    expect(result?.mapping).not.toHaveProperty('noMoney')
  })

  test('opens into the account Into was changed to', async () => {
    const { carry, T1, T2, R1 } = await recalledSetup()
    const result = await carry(T2, savedAccounts, {
      opened: T1,
      mapping: R1.mapping,
      accountId: EUR.id,
    })
    expect(result?.accountId).toBe(EUR.id)
    expect(result?.said).toBe(copy.imports.kept.into(copy.imports.accounts(['wise:eur'])))
  })

  test('recalls the saved setup when only an answer under the rows was given', async () => {
    const { carry, T1, T2, R1 } = await recalledSetup()
    const result = await carry(T2, savedAccounts, {
      opened: T1,
      mapping: { ...R1.mapping, oneSide: { amount: 'Amount', out: false } },
      accountId: R1.accountId,
    })
    expect(result?.mapping.noMoney).toEqual(['NEUTRAL'])
    expect(result?.mapping).not.toHaveProperty('oneSide')
  })

  test('carries unimported picks over a saved setup of their columns, changed or not', async () => {
    const carry = carrying(
      formatsAnswering([aFormat({ header: HEADER.split(','), accountId: EUR.id })]),
    )
    const three = [CZK, CAD, EUR]
    const C = await carry(A2, three, { opened: A, mapping: PICKS, accountId: CZK.id })
    if (C === null) throw new Error('expected carried picks')
    const result = await carry(A3, three, {
      opened: A2,
      mapping: C.mapping,
      accountId: CZK.id,
    })
    expect(result?.accountId).toBe(CZK.id)
    expect(result?.said).toBe(INTO)
  })

  test('opens the last file dropped while an earlier one waits on the saved setups', async () => {
    let release: (() => void) | undefined
    const until = new Promise<void>((resolve) => {
      release = resolve
    })
    const carry = carrying(formatsAnswering([], until))
    const waiting = carry(B, accounts, { opened: A, mapping: PICKS, accountId: CZK.id })
    expect(
      (await carry(A2, accounts, { opened: A, mapping: PICKS, accountId: CZK.id }))?.mapping,
    ).toEqual(PICKS)
    release?.()
    const race = await Promise.race([
      waiting.then(() => 'answered'),
      new Promise<string>((resolve) => setTimeout(() => resolve('waiting'), 50)),
    ])
    expect(race).toBe('waiting')
    expect(
      (await carry(A3, accounts, { opened: A2, mapping: PICKS, accountId: CZK.id }))?.mapping,
    ).toEqual(PICKS)
  })
})

describe('asking None again', () => {
  const accounts = [CZK, EUR]
  const NONES: Draft = {
    date: 'Date',
    amount: 'Amount',
    description: 'Description',
    currency: null,
    answeredNone: ['currency', 'paid', 'fee', 'status'],
  }
  const STATE = 'Date,Amount,Description,Status'
  const DONE = [STATE, '2026-07-03,-120.00,Bakery,DONE', '2026-07-05,-40.00,Tram,DONE'].join('\n')
  const FAILED = [STATE, '2026-07-03,-120.00,Bakery,DONE', '2026-07-05,-900.00,Rent,FAILED'].join(
    '\n',
  )
  const S1 = openedOf('s.csv', DONE)
  const S2 = openedOf('s.csv', FAILED)
  const S3 = openedOf('s.csv', DONE)
  const LEFT = { opened: S1, mapping: NONES, accountId: CZK.id }
  const NOTE = 'Date,Amount,Description,Note'
  const N1 = [NOTE, '2026-07-01,-1.00,Tea,x', '2026-07-02,-2.00,Bun,x'].join('\n')
  const N2 = [NOTE, '2026-08-01,-1.00,Tea,', '2026-08-02,-2.00,Bun,'].join('\n')
  const N3 = [NOTE, '2026-09-01,-1.00,Tea,X', '2026-09-02,-2.00,Bun,'].join('\n')

  test('asks every None again when a column nobody picked says what it never said', async () => {
    const result = await carrying(formatsAnswering([]))(S2, accounts, LEFT)
    expect(result?.mapping).not.toHaveProperty('answeredNone')
    expect(result?.mapping.date).toBe('Date')
    expect(result?.said).toBe(INTO)
    expect(result?.ask).toBe('import-currency')
  })

  test('opens on the first None asked again in the setup’s order, not the answers’', async () => {
    const result = await carrying(formatsAnswering([]))(S2, accounts, {
      ...LEFT,
      mapping: { ...NONES, answeredNone: ['status', 'fee', 'paid', 'currency'] },
    })
    expect(result?.ask).toBe('import-currency')
  })

  test('asks a new In or out word before the None answers asked again', async () => {
    const first = [
      'Date,Amount,Description,Type,Status',
      '2026-07-03,-120.00,Bakery,OUT,DONE',
      '2026-07-05,40.00,Gift,IN,DONE',
    ].join('\n')
    const next = `${first}\n2026-07-06,-9.00,Swap,SWAP,FAILED`
    const result = await carrying(formatsAnswering([]))(openedOf('t.csv', next), accounts, {
      opened: openedOf('t.csv', first),
      mapping: { ...NONES, direction: 'Type', outWord: 'OUT', inWord: 'IN' },
      accountId: CZK.id,
    })
    expect(result?.mapping).not.toHaveProperty('answeredNone')
    expect(result?.ask).toBe('import-out')
    expect(result?.said).toBe(
      `${INTO}. ${copy.imports.kept.fresh(copy.imports.columns.direction, ['SWAP'])}`,
    )
  })

  test('asks again when an empty column nobody picked gains a value', async () => {
    const CHARGE = 'Date,Amount,Description,Charge'
    const left = [CHARGE, '2026-06-03,-120.00,Bakery,', '2026-06-05,-40.00,Tram,'].join('\n')
    const dropped = [CHARGE, '2026-07-03,-120.00,Bakery,2.00', '2026-07-05,-40.00,Tram,'].join('\n')
    const result = await carrying(formatsAnswering([]))(openedOf('c.csv', dropped), accounts, {
      opened: openedOf('c.csv', left),
      mapping: NONES,
      accountId: CZK.id,
    })
    expect(result?.mapping).not.toHaveProperty('answeredNone')
    expect(result?.ask).toBe('import-currency')
  })

  test('asks again when a column of one currency nobody picked holds another', async () => {
    const FEES = 'Date,Amount,Description,Charge,Charge in'
    const left = [
      FEES,
      '2026-07-03,-120.00,Bakery,2.00,CZK',
      '2026-07-05,-40.00,Tram,1.00,CZK',
    ].join('\n')
    const dropped = [
      FEES,
      '2026-07-03,-120.00,Bakery,2.00,CZK',
      '2026-07-04,-15.00,Museum,0.40,EUR',
    ].join('\n')
    const result = await carrying(formatsAnswering([]))(openedOf('f.csv', dropped), accounts, {
      opened: openedOf('f.csv', left),
      mapping: {
        ...NONES,
        fee: 'Charge',
        feeOn: 'top',
        answeredNone: ['currency', 'paid', 'feeIn', 'status'],
      },
      accountId: CZK.id,
    })
    expect(result?.mapping).not.toHaveProperty('answeredNone')
    expect(result?.mapping.fee).toBe('Charge')
    expect(result?.ask).toBe('import-currency')
  })

  test('asks nothing again when a column differs only by case, spaces or an empty cell', async () => {
    const dropped = [STATE, '2026-07-08,-120.00,Bakery, done ', '2026-07-09,-40.00,Tram,'].join(
      '\n',
    )
    const result = await carrying(formatsAnswering([]))(openedOf('s.csv', dropped), accounts, LEFT)
    expect(result?.mapping.answeredNone).toEqual(LEFT.mapping.answeredNone)
    expect(result?.ask).toBeNull()
    expect(result?.said).toBe(INTO)
  })

  test('asks nothing again for the file with rows cut out', async () => {
    const dropped = [STATE, '2026-07-03,-120.00,Bakery,DONE'].join('\n')
    const result = await carrying(formatsAnswering([]))(openedOf('s.csv', dropped), accounts, LEFT)
    expect(result?.mapping.answeredNone).toEqual(LEFT.mapping.answeredNone)
    expect(result?.ask).toBeNull()
  })

  test('asks nothing again about a column that said two things already', async () => {
    const varied = [STATE, '2026-07-03,-120.00,Bakery,DONE', '2026-07-05,-40.00,Tram,HELD'].join(
      '\n',
    )
    const result = await carrying(formatsAnswering([]))(S2, accounts, {
      ...LEFT,
      opened: openedOf('s.csv', varied),
    })
    expect(result?.mapping.answeredNone).toEqual(NONES.answeredNone)
  })

  test('compares with the file left behind through a file of other columns', async () => {
    const carry = carrying(formatsAnswering([]))
    expect(await carry(B, accounts, LEFT)).toBeNull()
    const result = await carry(S2, accounts, { opened: B, mapping: {}, accountId: null })
    expect(result?.mapping).not.toHaveProperty('answeredNone')
  })

  test('compares with every file the None answers stood for', async () => {
    const carry = carrying(formatsAnswering([]))
    const n1 = openedOf('n.csv', N1)
    const n2 = openedOf('n.csv', N2)
    const n3 = openedOf('n.csv', N3)
    const r2 = await carry(n2, accounts, { opened: n1, mapping: NONES, accountId: CZK.id })
    if (r2 === null) throw new Error('expected carried picks')
    expect(r2.mapping.answeredNone).toEqual(NONES.answeredNone)
    const r3 = await carry(n3, accounts, {
      opened: n2,
      mapping: r2.mapping,
      accountId: CZK.id,
    })
    expect(r3?.mapping.answeredNone).toEqual(r2.mapping.answeredNone)
  })

  test('compares a None answered on the file left with that file alone', async () => {
    const carry = carrying(formatsAnswering([]))
    const n1 = openedOf('n.csv', N1)
    const n2 = openedOf('n.csv', N2)
    const r2 = await carry(n2, accounts, {
      opened: n1,
      mapping: { ...NONES, answeredNone: ['currency', 'paid', 'fee'] },
      accountId: CZK.id,
    })
    expect(r2?.ask).toBe('import-status')
    const r3 = await carry(openedOf('n.csv', N1), accounts, {
      opened: n2,
      mapping: NONES,
      accountId: CZK.id,
    })
    expect(r3?.mapping).not.toHaveProperty('answeredNone')
  })

  test('asks the None answers again on the next file when they were asked and left', async () => {
    const carry = carrying(formatsAnswering([]))
    const r2 = await carry(S2, accounts, LEFT)
    if (r2 === null) throw new Error('expected carried picks')
    const result = await carry(S3, accounts, {
      opened: S2,
      mapping: r2.mapping,
      accountId: CZK.id,
    })
    expect(result?.mapping).not.toHaveProperty('answeredNone')
    expect(result?.ask).toBe('import-currency')
  })

  test('compares a None asked again and answered again with that file alone', async () => {
    const HEAD = 'Date,Amount,Description,Status,Note'
    const rows = (status: string, note: string) =>
      openedOf(
        'n.csv',
        [HEAD, `2026-07-01,-1.00,Tea,DONE,${note}`, `2026-07-02,-2.00,Bun,${status},${note}`].join(
          '\n',
        ),
      )
    const carry = carrying(formatsAnswering([]))
    const failed = rows('FAILED', '')
    const r2 = await carry(failed, accounts, { ...LEFT, opened: rows('DONE', 'x') })
    if (r2 === null) throw new Error('expected carried picks')
    expect(r2.mapping).not.toHaveProperty('answeredNone')
    const result = await carry(rows('DONE', 'x'), accounts, {
      opened: failed,
      mapping: { ...r2.mapping, answeredNone: ['currency', 'paid', 'fee', 'status'] },
      accountId: CZK.id,
    })
    expect(result?.mapping).not.toHaveProperty('answeredNone')
    expect(result?.ask).toBe('import-currency')
  })

  test('compares a saved setup’s None answers, changed by hand, with the file left alone', async () => {
    const carry = carrying(formatsAnswering([aFormat({ header: STATE.split(',') })]))
    const R = await carry(S1, accounts, { opened: null, mapping: {}, accountId: null })
    if (R === null) throw new Error('expected a recall')
    expect(R.mapping.answeredNone).toContain('status')
    const result = await carry(S2, accounts, {
      opened: S1,
      mapping: R.mapping,
      accountId: EUR.id,
    })
    expect(result?.accountId).toBe(EUR.id)
    expect(result?.mapping).not.toHaveProperty('answeredNone')
  })

  test('reads every unnamed column as one nobody picked', async () => {
    const BLANK = 'Date,Amount,Description,,'
    const left = [BLANK, '2026-07-01,-1.00,Tea,,', '2026-07-02,-2.00,Bun,,'].join('\n')
    const dropped = [BLANK, '2026-08-01,-1.00,Tea,,', '2026-08-02,-2.00,Bun,,7'].join('\n')
    const result = await carrying(formatsAnswering([]))(openedOf('b.csv', dropped), accounts, {
      opened: openedOf('b.csv', left),
      mapping: NONES,
      accountId: CZK.id,
    })
    expect(result?.mapping).not.toHaveProperty('answeredNone')
  })
})

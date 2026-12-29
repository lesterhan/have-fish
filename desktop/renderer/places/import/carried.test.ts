import { type CsvTable, readCsv } from '@have-fish/core/csv'
import type { BankFormatDoc } from '@have-fish/core/documents'
import { describe, expect, test } from 'vitest'
import { copy } from '../../../copy'
import type { Bridge } from '../../../shared/commands'
import { carriedOf, carrying, intoOf, sameColumns, samePicks } from './carried'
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
const tableOf = (text: string): CsvTable => {
  const parsed = readCsv(text)
  if (!parsed.ok) throw new Error('expected a table')
  return parsed.table
}

describe('intoOf', () => {
  test('finds Into by its id while it is listed', () => {
    expect(intoOf([CZK, EUR], EUR.id)).toBe(EUR)
  })

  test('takes the only account listed when Into is not picked or is gone', () => {
    expect(intoOf([CZK], null)).toBe(CZK)
    expect(intoOf([CZK], 'wise:gone')).toBe(CZK)
  })

  test('finds no Into among several accounts when none is picked', () => {
    expect(intoOf([CZK, EUR], null)).toBeNull()
  })
})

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
  function formatsAnswering(docs: BankFormatDoc[]) {
    const bridge = {
      invoke: async () => ({ ok: true, value: docs }),
      onChanged: () => () => {},
    } as unknown as Pick<Bridge, 'invoke' | 'onChanged'>
    const formats = formatsQuery(bridge)
    formats.show(true)
    return formats
  }

  const NONE = { opened: null, mapping: {}, accountId: null }
  const A = openedOf('july.csv', FIRST)
  const A2 = openedOf('july.csv', TRIMMED)
  const A3 = openedOf('july.csv', FIRST)
  const B = openedOf('other.csv', 'Posted,Value,Payee\n2026-07-14,-3.00,Tea')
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
})

// The rows that could be a transfer the ledger holds: the question in each row, the answers given
// under one ask, and what shows under the rows.

import type { StatementRead, StatementRow } from '@have-fish/core/statement'
import { describe, expect, test } from 'vitest'
import { copy } from '../../../copy'
import type { ImportKnown, InputOf } from '../../../shared/commands'
import { keepingMoved } from './confirming'
import { account } from './importing.fixtures'
import {
  answeredWith,
  answersFor,
  forgotten,
  type Given,
  type JoinAnswers,
  type Joining,
  joinedOf,
  joiningOf,
  landingOf,
  refusalOf,
  underRows,
  withJoins,
} from './joining'
import { answeredFor, askedAlike, type Known, listedFor } from './known'
import type { Wait } from './preview'
import type { WithinMove } from './within'

const TODAY = '2026-12-29'
const NAMED = new Map([
  ['w', 'wise:cad'],
  ['c', 'bank:chequing'],
  ['s', 'bank:savings'],
  ['j', 'wise:jar'],
  ['v', 'visa'],
])

const into = account('c', 'CAD')
const fromWise = account('w', 'CAD')
const fromCzk = account('z', 'CZK')

const W3 = {
  id: '00000000-0000-4000-8000-000000000001',
  accountId: 'w',
  date: '2026-07-03',
  description: 'To L. Example chequing',
}
const W7 = { ...W3, id: '00000000-0000-4000-8000-000000000002', date: '2026-07-07' }
const S5 = {
  id: '00000000-0000-4000-8000-000000000003',
  accountId: 's',
  date: '2026-07-05',
  description: 'From savings',
}
const C3 = { ...W3, id: '00000000-0000-4000-8000-000000000004', accountId: 'c' }
const C8 = {
  id: '00000000-0000-4000-8000-000000000005',
  accountId: 'c',
  date: '2026-07-08',
  description: 'To chequing',
}
const W30 = { ...W3, id: '00000000-0000-4000-8000-000000000006', date: '2026-06-30' }
const C15 = { ...C8, id: '00000000-0000-4000-8000-000000000007', date: '2026-07-15' }
const C17 = { ...C8, id: '00000000-0000-4000-8000-000000000008', date: '2026-07-17' }
const J15 = {
  id: '00000000-0000-4000-8000-00000000000a',
  accountId: 'j',
  date: '2026-07-15',
  description: 'From Wise',
}

type Preview = NonNullable<Parameters<typeof joiningOf>[1]>
type Candidate = ImportKnown['transfers'][number]['candidates'][number]

const rowOf = (
  line: number,
  date: string,
  amount: string,
  description: string,
  fields: Partial<StatementRow> = {},
): StatementRow => ({ line, date, amount, description, currency: 'CAD', ...fields })

const readOf = (rows: StatementRow[]): StatementRead => ({ ok: true, rows, neither: [] })

const previewOf = (
  result: StatementRead,
  fields: Partial<Pick<Preview, 'byCurrency' | 'named' | 'owed' | 'within'>> = {},
): Preview => ({
  result,
  byCurrency: fields.byCurrency ?? [],
  named: fields.named ?? NAMED,
  owed: fields.owed ?? new Set<string>(),
  within: fields.within ?? [],
})

const MOVE_ROW = rowOf(4, '2026-07-14', '-200.00', 'To my jar', {
  move: { amount: '200.00', currency: 'CAD' },
})

const moveIn = (chosen: string | null): WithinMove => ({
  line: 4,
  date: '2026-07-14',
  amount: '200.00',
  description: 'To my jar',
  currency: 'CAD',
  options: [
    { id: 'j', name: 'wise:jar' },
    { id: 'v', name: 'visa' },
  ],
  chosen,
})

const listedOf = (...entries: ImportKnown['transfers']): ImportKnown['transfers'] => entries

const among = (...candidates: Candidate[]): string =>
  candidates.map((candidate) => `${candidate.id}@${candidate.date}`).join(' ')

const givenOf = (
  line: number,
  id: string | null,
  candidates: Candidate[],
): ReadonlyMap<number, Given> => new Map([[line, { id, among: among(...candidates) }]])

const ONE = readOf([rowOf(2, '2026-07-06', '500.00', 'WISE PAYMENTS')])
const CHEQUING = readOf([
  rowOf(2, '2026-07-06', '500.00', 'WISE PAYMENTS'),
  rowOf(3, '2026-07-07', '-12.00', 'Coffee'),
])
const TWO = readOf([
  rowOf(2, '2026-07-06', '500.00', 'WISE PAYMENTS'),
  rowOf(3, '2026-07-08', '500.00', 'WISE PAYMENTS'),
])

const ASK: InputOf<'import.known'> = {
  file: 'chequing.csv',
  bytes: new Uint8Array(),
  accountId: 'c',
  mapping: {
    date: 'Date',
    amount: { kind: 'signed', column: 'Amount' },
    description: 'Description',
    currency: null,
  },
}

const open = { stop: null, waits: [] }

describe('the question in each row that could be a transfer', () => {
  test('asks a row with one transfer from its other account, at Choose, and waits for its answer', () => {
    const result = joiningOf(
      listedOf({ line: 2, candidates: [W3] }),
      previewOf(CHEQUING),
      into,
      new Map(),
      TODAY,
    )

    expect(result?.questions.get(2)).toEqual({
      line: 2,
      name: 'Is 500.00 CAD on Mon 6 Jul, “WISE PAYMENTS”, a transfer you have',
      options: [{ id: W3.id, words: 'Fri 3 Jul, from wise:cad' }],
      chosen: undefined,
      twice: null,
    })
    expect(result?.waiting).toEqual([2])
    expect(result?.joins).toEqual([])
  })

  test('asks nothing of a row the ledger lists no transfer for', () => {
    const result = joiningOf(
      listedOf({ line: 2, candidates: [W3] }),
      previewOf(CHEQUING),
      into,
      new Map(),
      TODAY,
    )

    expect(result?.questions.has(3)).toBe(false)
  })

  test('asks nothing and joins nothing for a file main lists no transfers for, and returns the ask itself', () => {
    const result = joiningOf([], previewOf(ONE), into, new Map(), TODAY)

    expect(result?.questions.size).toBe(0)
    expect(result?.waiting).toEqual([])
    expect(result?.joins).toEqual([])
    expect(withJoins(ASK, result)).toBe(ASK)
  })

  test('answers nothing until main has listed the transfers', () => {
    expect(joiningOf(null, previewOf(ONE), into, new Map(), TODAY)).toBeNull()
    expect(underRows(false, open, null, true)).toBeNull()
  })

  test('sends a yes with the import, and draws nothing twice', () => {
    const result = joiningOf(
      listedOf({ line: 2, candidates: [W3] }),
      previewOf(CHEQUING),
      into,
      givenOf(2, W3.id, [W3]),
      TODAY,
    )
    const question = result?.questions.get(2)

    expect(question?.chosen).toBe(W3.id)
    expect(question?.twice).toBeNull()
    expect(result?.waiting).toEqual([])
    expect(result?.joins).toEqual([{ line: 2, id: W3.id }])
    expect(withJoins(ASK, result)).toEqual({ ...ASK, joins: [{ line: 2, id: W3.id }] })
  })

  test('shows the words of a no under the picker and sends it with the import', () => {
    const result = joiningOf(
      listedOf({ line: 2, candidates: [W3] }),
      previewOf(CHEQUING),
      into,
      givenOf(2, null, [W3]),
      TODAY,
    )
    const question = result?.questions.get(2)

    expect(question?.chosen).toBeNull()
    expect(question?.twice).toBe(
      'Then bank:chequing holds 500.00 CAD twice: once from wise:cad’s transfer, once from this row',
    )
    expect(result?.joins).toEqual([{ line: 2, id: null }])
  })

  test('offers two transfers from one account in main’s order', () => {
    const result = joiningOf(
      listedOf({ line: 2, candidates: [W3, W7] }),
      previewOf(ONE),
      into,
      new Map(),
      TODAY,
    )

    expect(result?.questions.get(2)?.options.map((option) => option.words)).toEqual([
      'Fri 3 Jul, from wise:cad',
      'Tue 7 Jul, from wise:cad',
    ])
  })

  test('names the transfer generically in a no when two accounts are offered', () => {
    const result = joiningOf(
      listedOf({ line: 2, candidates: [W3, S5] }),
      previewOf(ONE),
      into,
      givenOf(2, null, [W3, S5]),
      TODAY,
    )

    expect(result?.questions.get(2)?.twice).toBe(
      'Then bank:chequing holds 500.00 CAD twice: once from the transfer, once from this row',
    )
  })

  test('takes the transfer another row picked out of this row’s options', () => {
    const result = joiningOf(
      listedOf({ line: 2, candidates: [W3, W7] }, { line: 3, candidates: [W3, W7] }),
      previewOf(TWO),
      into,
      givenOf(2, W3.id, [W3, W7]),
      TODAY,
    )

    expect(result?.questions.get(3)?.options).toEqual([
      { id: W7.id, words: 'Tue 7 Jul, from wise:cad' },
    ])
    expect(result?.waiting).toEqual([3])
  })

  test('stops asking a row whose every transfer another row picked, and sends it as its own', () => {
    const result = joiningOf(
      listedOf({ line: 2, candidates: [W3] }, { line: 3, candidates: [W3] }),
      previewOf(TWO),
      into,
      givenOf(2, W3.id, [W3]),
      TODAY,
    )

    expect(result?.questions.has(3)).toBe(false)
    expect(result?.waiting).toEqual([])
    expect(result?.joins).toEqual([
      { line: 2, id: W3.id },
      { line: 3, id: null },
    ])
  })

  test('asks that row again, from Choose, when the other row stops taking its transfer', () => {
    const result = joiningOf(
      listedOf({ line: 2, candidates: [W3] }, { line: 3, candidates: [W3] }),
      previewOf(TWO),
      into,
      givenOf(2, null, [W3]),
      TODAY,
    )

    expect(result?.questions.get(3)?.options).toEqual([
      { id: W3.id, words: 'Fri 3 Jul, from wise:cad' },
    ])
    expect(result?.questions.get(3)?.chosen).toBeUndefined()
    expect(result?.waiting).toEqual([3])
  })

  test('names only the transfer its row still offers in a no after another row took one', () => {
    const given = new Map<number, Given>([
      [2, { id: S5.id, among: among(W3, S5) }],
      [3, { id: null, among: among(W3, S5) }],
    ])
    const result = joiningOf(
      listedOf({ line: 2, candidates: [W3, S5] }, { line: 3, candidates: [W3, S5] }),
      previewOf(TWO),
      into,
      given,
      TODAY,
    )
    const question = result?.questions.get(3)

    expect(question?.options).toEqual([{ id: W3.id, words: 'Fri 3 Jul, from wise:cad' }])
    expect(question?.twice).toBe(
      'Then bank:chequing holds 500.00 CAD twice: once from wise:cad’s transfer, once from this row',
    )
  })

  test('words a row out to the account its transfer arrived in, and its no the other way', () => {
    const result = joiningOf(
      listedOf({ line: 2, candidates: [C8] }),
      previewOf(readOf([rowOf(2, '2026-07-06', '-500.00', 'To L. Example chequing')])),
      fromWise,
      givenOf(2, null, [C8]),
      TODAY,
    )
    const question = result?.questions.get(2)

    expect(question?.options).toEqual([{ id: C8.id, words: 'Wed 8 Jul, to bank:chequing' }])
    expect(question?.twice).toBe(
      'Then 500.00 CAD leaves wise:cad twice: once in the transfer to bank:chequing, once in this row',
    )
  })

  test('names a row out by its full amount and its no by what the transfer moved', () => {
    const result = joiningOf(
      listedOf({ line: 2, candidates: [C8] }),
      previewOf(
        readOf([
          rowOf(2, '2026-07-06', '-501.50', 'To L. Example chequing', {
            fee: { amount: '1.50', on: 'part' },
          }),
        ]),
      ),
      fromWise,
      givenOf(2, null, [C8]),
      TODAY,
    )
    const question = result?.questions.get(2)

    expect(question?.name).toBe(
      'Is 501.50 CAD on Mon 6 Jul, “To L. Example chequing”, a transfer you have',
    )
    expect(question?.twice).toBe(
      'Then 500.00 CAD leaves wise:cad twice: once in the transfer to bank:chequing, once in this row',
    )
  })

  test('names the account a currency’s own row is read into, and the other account in its no', () => {
    const named = new Map([...NAMED, ['z', 'wise:czk']])
    const result = joiningOf(
      listedOf({ line: 2, candidates: [C3] }),
      previewOf(readOf([rowOf(2, '2026-07-06', '500.00', 'WISE PAYMENTS')]), {
        byCurrency: [{ currency: 'CAD', accountId: 'w' }],
        named,
      }),
      fromCzk,
      givenOf(2, null, [C3]),
      TODAY,
    )

    expect(result?.questions.get(2)?.twice).toBe(
      'Then wise:cad holds 500.00 CAD twice: once from bank:chequing’s transfer, once from this row',
    )
  })

  test('names an account the named list lacks as another account', () => {
    const result = joiningOf(
      listedOf({ line: 2, candidates: [{ ...W3, accountId: 'u' }] }),
      previewOf(ONE),
      into,
      new Map(),
      TODAY,
    )

    expect(result?.questions.get(2)?.options[0]?.words).toBe('Fri 3 Jul, from another account')
  })

  test('writes the year of a day outside today’s', () => {
    const result = joiningOf(
      listedOf({ line: 2, candidates: [W3] }),
      previewOf(ONE),
      into,
      new Map(),
      '2027-01-04',
    )

    expect(result?.questions.get(2)?.options[0]?.words).toBe('Fri 3 Jul 2026, from wise:cad')
  })

  test('tells apart two transfers from one account on one day', () => {
    const result = joiningOf(
      listedOf({
        line: 2,
        candidates: [W3, { ...W3, id: '00000000-0000-4000-8000-000000000006' }],
      }),
      previewOf(ONE),
      into,
      new Map(),
      TODAY,
    )

    expect(result?.questions.get(2)?.options.map((option) => option.words)).toEqual([
      'Fri 3 Jul, from wise:cad',
      'Fri 3 Jul, from wise:cad (2)',
    ])
  })

  test('numbers twin rows’ names as it numbers twin transfers', () => {
    const twinRows = readOf([
      rowOf(2, '2026-07-06', '500.00', 'WISE PAYMENTS'),
      rowOf(3, '2026-07-06', '500.00', 'WISE PAYMENTS'),
    ])
    const result = joiningOf(
      listedOf({ line: 2, candidates: [W3, W7] }, { line: 3, candidates: [W3, W7] }),
      previewOf(twinRows),
      into,
      new Map(),
      TODAY,
    )

    expect(result?.questions.get(2)?.name).toBe(
      'Is 500.00 CAD on Mon 6 Jul, “WISE PAYMENTS”, a transfer you have',
    )
    expect(result?.questions.get(3)?.name).toBe(
      'Is 500.00 CAD on Mon 6 Jul, “WISE PAYMENTS”, a transfer you have (2)',
    )
  })

  test('keeps each twin row’s name when another twin stops asking', () => {
    const name = 'Is 500.00 CAD on Mon 6 Jul, “WISE PAYMENTS”, a transfer you have'
    const threeRows = readOf([
      rowOf(2, '2026-07-06', '500.00', 'WISE PAYMENTS'),
      rowOf(3, '2026-07-06', '500.00', 'WISE PAYMENTS'),
      rowOf(4, '2026-07-06', '500.00', 'WISE PAYMENTS'),
    ])
    const given = new Map([
      [3, { id: W3.id, among: among(W3, W7) }],
      [4, { id: W7.id, among: among(W3, W7) }],
    ])
    const result = joiningOf(
      listedOf(
        { line: 2, candidates: [W3, W7] },
        { line: 3, candidates: [W3, W7] },
        { line: 4, candidates: [W3, W7] },
      ),
      previewOf(threeRows),
      into,
      given,
      TODAY,
    )

    expect(result?.questions.has(2)).toBe(false)
    expect(result?.questions.get(3)?.name).toBe(`${name} (2)`)
    expect(result?.questions.get(4)?.name).toBe(`${name} (3)`)
  })

  test('says an account owed on is paid twice in a No on a row in, and holds twice when not owed', () => {
    const visa = account('v', 'CAD', 'card')
    const named = new Map([...NAMED, ['v', 'visa']])
    const row = readOf([rowOf(2, '2026-07-16', '300.00', 'Card paid')])
    const result = joiningOf(
      listedOf({ line: 2, candidates: [C15] }),
      previewOf(row, { named, owed: new Set(['v']) }),
      visa,
      givenOf(2, null, [C15]),
      TODAY,
    )

    expect(result?.questions.get(2)?.twice).toBe(
      'Then visa is paid 300.00 CAD twice: once by bank:chequing’s transfer, once by this row',
    )
    const owedEmpty = joiningOf(
      listedOf({ line: 2, candidates: [C15] }),
      previewOf(row, { named }),
      visa,
      givenOf(2, null, [C15]),
      TODAY,
    )
    expect(owedEmpty?.questions.get(2)?.twice).toBe(
      'Then visa holds 300.00 CAD twice: once from bank:chequing’s transfer, once from this row',
    )
  })

  test('says an account owed on is charged twice in a No on a row out', () => {
    const visa = account('v', 'CAD', 'card')
    const named = new Map([...NAMED, ['v', 'visa']])
    const result = joiningOf(
      listedOf({ line: 2, candidates: [C17] }),
      previewOf(readOf([rowOf(2, '2026-07-16', '-300.00', 'Cash out')]), {
        named,
        owed: new Set(['v']),
      }),
      visa,
      givenOf(2, null, [C17]),
      TODAY,
    )

    expect(result?.questions.get(2)?.twice).toBe(
      'Then visa is charged 300.00 CAD twice: once in the transfer to bank:chequing, once in this row',
    )
  })

  test('asks a move within one currency, once its Went to is chosen, whether it is a transfer', () => {
    const result = joiningOf(
      listedOf({ line: 4, candidates: [J15] }),
      previewOf(readOf([MOVE_ROW]), { within: [moveIn('j')] }),
      fromWise,
      new Map(),
      TODAY,
    )

    expect(result?.questions.get(4)).toEqual({
      line: 4,
      name: 'Is 200.00 CAD on Tue 14 Jul, “To my jar”, a transfer you have',
      options: [{ id: J15.id, words: 'Wed 15 Jul, to wise:jar' }],
      chosen: undefined,
      twice: null,
    })
    expect(result?.waiting).toEqual([4])
    expect(result?.joins).toEqual([])
  })

  test('says a move left as its own holds the reached account twice and sends it as its own', () => {
    const result = joiningOf(
      listedOf({ line: 4, candidates: [J15] }),
      previewOf(readOf([MOVE_ROW]), { within: [moveIn('j')] }),
      fromWise,
      givenOf(4, null, [J15]),
      TODAY,
    )

    expect(result?.questions.get(4)?.twice).toBe(
      'Then wise:jar holds 200.00 CAD twice: once from wise:cad’s transfer, once from this row',
    )
    expect(result?.joins).toEqual([{ line: 4, id: null }])
  })

  test('says a move into an account owed on is paid twice', () => {
    const candidate = { ...J15, accountId: 'v' }
    const result = joiningOf(
      listedOf({ line: 4, candidates: [candidate] }),
      previewOf(readOf([MOVE_ROW]), { within: [moveIn('v')], owed: new Set(['v']) }),
      fromWise,
      givenOf(4, null, [candidate]),
      TODAY,
    )

    expect(result?.questions.get(4)?.twice).toBe(
      'Then visa is paid 200.00 CAD twice: once by wise:cad’s transfer, once by this row',
    )
  })

  test('joins a move to the transfer its row is', () => {
    const result = joiningOf(
      listedOf({ line: 4, candidates: [J15] }),
      previewOf(readOf([MOVE_ROW]), { within: [moveIn('j')] }),
      fromWise,
      givenOf(4, J15.id, [J15]),
      TODAY,
    )

    expect(result?.questions.get(4)?.chosen).toBe(J15.id)
    expect(result?.waiting).toEqual([])
    expect(result?.joins).toEqual([{ line: 4, id: J15.id }])
  })

  test('asks nothing of a move whose Went to is unchosen, and sends nothing for it', () => {
    const result = joiningOf(
      listedOf({ line: 4, candidates: [J15] }),
      previewOf(readOf([MOVE_ROW]), { within: [moveIn(null)] }),
      fromWise,
      new Map(),
      TODAY,
    )

    expect(result?.questions.has(4)).toBe(false)
    expect(result?.waiting).toEqual([])
    expect(result?.joins).toEqual([])
  })

  test('asks nothing of a move between currencies, which never joins a transfer', () => {
    const row = rowOf(5, '2026-07-14', '-200.00', 'To my euros', {
      move: { amount: '100.00', currency: 'CZK' },
    })
    const result = joiningOf(
      listedOf({ line: 5, candidates: [J15] }),
      previewOf(readOf([row])),
      fromWise,
      new Map(),
      TODAY,
    )

    expect(result?.questions.has(5)).toBe(false)
  })

  test('numbers alike move and plain rows together', () => {
    const plain = rowOf(3, '2026-07-14', '-200.00', 'To my jar')
    const result = joiningOf(
      listedOf({ line: 3, candidates: [W3] }, { line: 4, candidates: [J15] }),
      previewOf(readOf([plain, MOVE_ROW]), { within: [moveIn('j')] }),
      fromWise,
      new Map(),
      TODAY,
    )
    const name = 'Is 200.00 CAD on Tue 14 Jul, “To my jar”, a transfer you have'

    expect(result?.questions.get(3)?.name).toBe(name)
    expect(result?.questions.get(4)?.name).toBe(copy.imports.joins.again(name, 2))
  })

  test('gives a plain row the transfer it and a move both list, the move going in as its own', () => {
    const plain = rowOf(3, '2026-07-15', '-200.00', 'To my jar')
    const listed = listedOf({ line: 3, candidates: [J15] }, { line: 4, candidates: [J15] })
    const result = joiningOf(
      listed,
      previewOf(readOf([plain, MOVE_ROW]), { within: [moveIn('j')] }),
      fromWise,
      givenOf(3, J15.id, [J15]),
      TODAY,
    )

    expect(result?.questions.has(4)).toBe(false)
    expect(result?.joins).toEqual([
      { line: 3, id: J15.id },
      { line: 4, id: null },
    ])
  })

  test('gives a move the transfer it and a plain row both list, the plain row going in as its own', () => {
    const plain = rowOf(3, '2026-07-15', '-200.00', 'To my jar')
    const listed = listedOf({ line: 3, candidates: [J15] }, { line: 4, candidates: [J15] })
    const result = joiningOf(
      listed,
      previewOf(readOf([plain, MOVE_ROW]), { within: [moveIn('j')] }),
      fromWise,
      givenOf(4, J15.id, [J15]),
      TODAY,
    )

    expect(result?.questions.has(3)).toBe(false)
    expect(result?.joins).toEqual([
      { line: 3, id: null },
      { line: 4, id: J15.id },
    ])
  })
})

describe('the answers given under one ask', () => {
  test('keeps an answer under its ask, and drops it for another file, account or mapping', () => {
    const empty: JoinAnswers = { of: null, by: new Map() }
    const listed = listedOf({ line: 2, candidates: [W3] })
    const kept = answeredWith(empty, ASK, 2, W3.id, listed)

    expect(answersFor(kept, ASK).get(2)?.id).toBe(W3.id)
    const others: InputOf<'import.known'>[] = [
      { ...ASK, bytes: new Uint8Array() },
      { ...ASK, accountId: '00000000-0000-4000-8000-0000000000d2' },
      { ...ASK, mapping: { ...ASK.mapping, description: 'Memo' } },
    ]
    for (const other of others) expect(answersFor(kept, other).size).toBe(0)
  })

  test('drops an answer when its row’s listed transfers or days change', () => {
    const given = givenOf(2, W3.id, [W3])
    const more = joiningOf(
      listedOf({ line: 2, candidates: [W3, W7] }),
      previewOf(ONE),
      into,
      given,
      TODAY,
    )
    const moved = joiningOf(
      listedOf({ line: 2, candidates: [{ ...W3, date: '2026-07-02' }] }),
      previewOf(ONE),
      into,
      given,
      TODAY,
    )

    expect(more?.questions.get(2)?.chosen).toBeUndefined()
    expect(more?.waiting).toEqual([2])
    expect(moved?.questions.get(2)?.chosen).toBeUndefined()
  })

  test('keeps an answer when its row’s listed transfers come back as they were', () => {
    const given = givenOf(2, W3.id, [W3])
    const result = joiningOf(
      listedOf({ line: 2, candidates: [{ ...W3 }] }),
      previewOf(ONE),
      into,
      given,
      TODAY,
    )

    expect(result?.questions.get(2)?.chosen).toBe(W3.id)
  })

  test('a yes drops another row’s waiting yes for that transfer, so an undo brings back only the row that took it', () => {
    const first = listedOf({ line: 2, candidates: [W3, W30] }, { line: 3, candidates: [W3] })
    const afterDelete = listedOf({ line: 2, candidates: [W3] }, { line: 3, candidates: [W3] })
    const pair = previewOf(
      readOf([
        rowOf(2, '2026-07-06', '500.00', 'WISE PAYMENTS'),
        rowOf(3, '2026-07-09', '500.00', 'WISE PAYMENTS'),
      ]),
    )
    let answers = answeredWith({ of: null, by: new Map() }, ASK, 2, W3.id, first)
    const deleted = joiningOf(afterDelete, pair, into, answersFor(answers, ASK), TODAY)

    expect(deleted?.questions.get(2)?.chosen).toBeUndefined()
    expect(deleted?.questions.get(3)?.options).toEqual([
      { id: W3.id, words: 'Fri 3 Jul, from wise:cad' },
    ])
    answers = answeredWith(answers, ASK, 3, W3.id, afterDelete)
    const back = joiningOf(first, pair, into, answersFor(answers, ASK), TODAY)
    const second = back?.questions.get(2)

    expect(second?.chosen).toBeUndefined()
    expect(second?.options).toEqual([{ id: W30.id, words: 'Tue 30 Jun, from wise:cad' }])
    expect(back?.waiting).toEqual([2])
    expect(back?.questions.get(3)?.chosen).toBe(W3.id)
    expect(back?.joins).toEqual([{ line: 3, id: W3.id }])
    expect(
      [...answersFor(answers, ASK).values()].filter((given) => given.id === W3.id),
    ).toHaveLength(1)
  })

  test('forgets one row’s answer, keeps the rest, and gives the same map when it has none', () => {
    const listed = listedOf({ line: 3, candidates: [J15] }, { line: 4, candidates: [J15] })
    const answers = answeredWith(
      answeredWith({ of: ASK, by: new Map() }, ASK, 3, null, listed),
      ASK,
      4,
      J15.id,
      listed,
    )
    const less = forgotten(answers, 4)

    expect(answersFor(less, ASK).has(3)).toBe(true)
    expect(answersFor(less, ASK).has(4)).toBe(false)
    expect(forgotten(answers, 7)).toBe(answers)
  })

  test('forgetting a move’s yes frees its transfer for the plain row again', () => {
    const plain = rowOf(3, '2026-07-15', '-200.00', 'To my jar')
    const listed = listedOf({ line: 3, candidates: [J15] }, { line: 4, candidates: [J15] })
    const answers: JoinAnswers = { of: ASK, by: givenOf(4, J15.id, [J15]) }
    const result = joiningOf(
      listed,
      previewOf(readOf([plain, MOVE_ROW]), { within: [moveIn('j')] }),
      fromWise,
      answersFor(forgotten(answers, 4), ASK),
      TODAY,
    )

    expect(result?.questions.get(3)?.options).toEqual([
      { id: J15.id, words: 'Wed 15 Jul, to wise:jar' },
    ])
    expect(result?.questions.get(3)?.chosen).toBeUndefined()
  })

  test('asks a move again from Choose when its Went to is picked again after answering', () => {
    const listed = listedOf({ line: 4, candidates: [J15] })
    const answers = answeredWith({ of: ASK, by: new Map() }, ASK, 4, J15.id, listed)
    const result = joiningOf(
      listed,
      previewOf(readOf([MOVE_ROW]), { within: [moveIn('j')] }),
      fromWise,
      answersFor(forgotten(answers, 4), ASK),
      TODAY,
    )

    expect(result?.questions.get(4)?.chosen).toBeUndefined()
    expect(result?.waiting).toEqual([4])
  })
})

describe('what shows under the rows', () => {
  const waiting: Joining = { questions: new Map(), waiting: [2], joins: [] }

  test('shows the moves’ line while a move waits, the transfers’ line while a row waits, else Import', () => {
    expect(underRows(true, open, null, true)).toBe('moves')
    expect(underRows(false, open, waiting, true)).toBe('joins')
    expect(underRows(false, open, { ...waiting, waiting: [] }, true)).toBe('confirm')
  })

  test('shows a stop or a wait before main answers, without reading joining’s null first', () => {
    const stop: Wait = { words: copy.imports.moves.waiting(1), answer: null }
    const wait: Wait = { words: copy.imports.joins.waiting(1), answer: null }

    expect(underRows(false, { stop, waits: [] }, null, true)).toBe('confirm')
    expect(underRows(false, { stop: null, waits: [wait] }, null, true)).toBe('confirm')
  })

  test('shows nothing under the rows until main has answered the ask with every Went to', () => {
    const done: Joining = { questions: new Map(), waiting: [], joins: [] }

    expect(underRows(false, open, done, false)).toBeNull()
    expect(underRows(false, open, done, true)).toBe('confirm')
    expect(underRows(true, open, null, false)).toBe('moves')
  })

  test('puts the cursor on the first row still waiting, else leaves it to the rows’ list', () => {
    const two: Joining = { questions: new Map(), waiting: [3, 5], joins: [] }

    expect(landingOf('joins', two, [])).toBe('import-joined-3')
    expect(landingOf('moves', null, [{ line: 4 }, { line: 7 }])).toBe('import-moved-4')
    expect(landingOf('confirm', two, [])).toBeNull()
    expect(landingOf(null, null, [])).toBeNull()
  })

  test('says main changed the ledger on a refusal of the answers, else the failure’s own words', () => {
    expect(
      refusalOf({
        ok: false,
        error: 'INPUT_MALFORMED',
        detail: { path: 'joins', issue: '2' },
      }),
    ).toBe(copy.imports.joins.changed)
    expect(
      refusalOf({
        ok: false,
        error: 'INPUT_MALFORMED',
        detail: { path: 'movedTo', issue: '2' },
      }),
    ).toBe(copy.errors.codes.INPUT_MALFORMED)
  })

  test('counts the yeses a write will send, and none for a null', () => {
    expect(
      joinedOf({
        ...ASK,
        joins: [
          { line: 2, id: W3.id },
          { line: 3, id: null },
        ],
      }),
    ).toBe(1)
    expect(joinedOf(ASK)).toBe(0)
  })

  test('counts a joined move as a move, not as joined, in the written words', () => {
    expect(
      joinedOf({
        ...ASK,
        movedTo: [{ line: 4, accountId: 'j' }],
        joins: [
          { line: 2, id: W3.id },
          { line: 4, id: J15.id },
        ],
      }),
    ).toBe(1)
    expect(
      copy.imports.written('wise.csv', 'wise:cad', {
        written: 3,
        skipped: 0,
        other: 0,
        moves: 1,
        joined: 1,
      }),
    ).toBe(
      'wise.csv: 3 rows written into wise:cad with 1 move and 1 joined to a transfer, 1 left to sort',
    )
  })
})

describe('the window’s part of one Went to pick over 3,000 moves', () => {
  test('costs the window one pass over the moves, timed warm', () => {
    const COUNT = 3000
    const rows: StatementRow[] = []
    const moves: WithinMove[] = []
    const listed: ImportKnown['transfers'] = []
    const movedAll: { line: number; accountId: string }[] = []
    for (let n = 1; n <= COUNT; n += 1) {
      const line = n + 2
      const amount = `${n}.00`
      rows.push(
        rowOf(line, '2026-07-14', `-${amount}`, `To my jar ${n}`, {
          move: { amount, currency: 'CAD' },
        }),
      )
      moves.push({
        line,
        date: '2026-07-14',
        amount,
        description: `To my jar ${n}`,
        currency: 'CAD',
        options: [{ id: 'j', name: 'wise:jar' }],
        chosen: 'j',
      })
      const candidate = {
        id: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`,
        accountId: 'j',
        date: '2026-07-15',
        description: 'From Wise',
      }
      listed.push({ line, candidates: [candidate] })
      movedAll.push({ line, accountId: 'j' })
    }
    const movedOne = movedAll.map((entry, index) =>
      index === COUNT - 1 ? { ...entry, accountId: 'v' } : entry,
    )
    const before: InputOf<'import.known'> = { ...ASK, movedTo: movedAll }
    const after: InputOf<'import.known'> = { ...ASK, movedTo: movedOne }
    const answer: Known = { asked: before, lines: new Set(), transfers: listed }
    const given: JoinAnswers = {
      of: before,
      by: new Map(
        listed.map((entry) => {
          const candidate = entry.candidates[0]
          return [
            entry.line,
            {
              id: candidate?.id ?? null,
              among: `${candidate?.id ?? ''}@${candidate?.date ?? ''}`,
            },
          ]
        }),
      ),
    }
    const preview = previewOf(readOf(rows), { within: moves })
    const pick = () => {
      const started = performance.now()
      const keep = keepingMoved()
      keep(before)
      const kept = keep(after)
      const alike = askedAlike(before, after)
      const entries = listedFor(answer, after)
      const heard = answeredFor(answer, after)
      const joining = joiningOf(entries, preview, fromWise, answersFor(given, before), TODAY)
      const took = performance.now() - started
      return { kept, alike, entries, heard, joining, took }
    }
    pick()
    const { kept, alike, entries, heard, joining, took } = pick()

    expect(kept).toBe(after)
    expect(alike).toBe(true)
    expect(entries).toHaveLength(2999)
    expect(heard).toBe(false)
    expect(joining?.questions.size).toBe(2999)
    // About 17 ms warm, bounded at 150 ms, seven times that rounded up to 50 ms.
    expect(took).toBeLessThan(150)
  })
})

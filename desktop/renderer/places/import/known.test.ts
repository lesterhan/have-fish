import type { StatementRow } from '@have-fish/core/statement'
import { describe, expect, test } from 'vitest'
import { copy } from '../../../copy'
import type { Bridge, ImportKnown, InputOf, Wire } from '../../../shared/commands'
import type { QueryState } from '../../ledger/query'
import {
  answeredFor,
  askedAlike,
  countKnown,
  dueFor,
  type Known,
  knownQuery,
  linesFor,
  listedFor,
  refusedFor,
  roomFor,
  stateOf,
  summaryOf,
} from './known'

const ROWS: StatementRow[] = [
  {
    line: 2,
    date: '2026-07-14',
    amount: '-12.50',
    description: 'Coffee',
    currency: 'CZK',
  },
  {
    line: 3,
    date: '2026-07-15',
    amount: '1500',
    description: 'Salary',
    currency: 'CZK',
  },
  {
    line: 4,
    date: '2026-07-16',
    amount: '-20.00',
    description: 'Tea',
    currency: 'EUR',
  },
]

/** A bridge whose answers wait until the test gives them, so one can be held back. */
function heldBridge() {
  const waiting: ((answer: Wire<ImportKnown>) => void)[] = []
  const bridge = {
    invoke: () =>
      new Promise<Wire<ImportKnown>>((resolve) => {
        waiting.push(resolve)
      }),
    onChanged: () => () => {},
  } as unknown as Pick<Bridge, 'invoke' | 'onChanged'>
  return { bridge, waiting }
}

const ASKED: InputOf<'import.known'> = {
  file: 'july.csv',
  bytes: new Uint8Array(),
  accountId: '00000000-0000-4000-8000-0000000000a1',
  mapping: {
    date: 'Date',
    amount: { kind: 'signed', column: 'Amount' },
    description: 'Description',
    currency: null,
  },
}

/** The same file, asked about another account. */
const OTHER: InputOf<'import.known'> = {
  ...ASKED,
  accountId: '00000000-0000-4000-8000-0000000000b2',
}

const DUE = {
  id: '00000000-0000-4000-8000-0000000000d1',
  onId: 'c',
  amount: '500.00',
  currency: 'CAD',
  accountId: 'w',
  date: '2026-07-03',
}

const J = '00000000-0000-4000-8000-0000000000b1'
const S = '00000000-0000-4000-8000-0000000000b2'
const MOVED_J: InputOf<'import.known'> = { ...ASKED, movedTo: [{ line: 4, accountId: J }] }
const MOVED_S: InputOf<'import.known'> = { ...ASKED, movedTo: [{ line: 4, accountId: S }] }
const CANDIDATE: ImportKnown['transfers'][number]['candidates'][number] = {
  id: '00000000-0000-4000-8000-0000000000c1',
  accountId: '00000000-0000-4000-8000-0000000000c2',
  date: '2026-07-03',
  description: 'Transfer',
}

describe('known rows in the preview', () => {
  test('counts every row not known as fresh, whatever its currency', () => {
    expect(countKnown(ROWS, new Set([2]), 0)).toEqual({ known: 1, fresh: 2 })
  })

  test('uses the plain summary until main answers', () => {
    expect(summaryOf('july.csv', ROWS, null, 0, 0)).toBe(
      copy.imports.preview.summary('july.csv', 3),
    )
  })

  test('uses the plain summary when no row is known', () => {
    expect(summaryOf('july.csv', ROWS, new Set(), 0, 0)).toBe(
      copy.imports.preview.summary('july.csv', 3),
    )
  })

  test('counts the imported rows in the summary', () => {
    expect(summaryOf('july.csv', ROWS, new Set([2]), 0, 0)).toBe(
      copy.imports.preview.someKnown('july.csv', 3, 1),
    )
  })

  test('says nothing is new when every row is known', () => {
    expect(summaryOf('july.csv', ROWS, new Set([2, 3, 4]), 0, 0)).toBe(
      copy.imports.preview.nothingNew('july.csv', 3),
    )
  })

  test('adds the left-out rows to the plain summary', () => {
    expect(summaryOf('july.csv', ROWS, null, 1, 0)).toBe(
      copy.imports.preview.withNeither(copy.imports.preview.summary('july.csv', 3), 1),
    )
  })

  test('adds the left-out rows to a summary with known rows', () => {
    expect(summaryOf('july.csv', ROWS, new Set([2]), 1, 0)).toBe(
      copy.imports.preview.withNeither(copy.imports.preview.someKnown('july.csv', 3, 1), 1),
    )
  })

  test('counts left-out rows beside a nothing-new summary', () => {
    expect(summaryOf('july.csv', ROWS, new Set([2, 3, 4]), 1, 0)).toBe(
      copy.imports.preview.withNeither(copy.imports.preview.nothingNew('july.csv', 3), 1),
    )
  })

  test('counts a move waiting for its currency as fresh', () => {
    expect(countKnown(ROWS, new Set([2, 3, 4]), 1)).toEqual({ known: 3, fresh: 1 })
    expect(stateOf(ROWS, new Set([2, 3, 4]), 1)).toEqual({ state: 'some-known', known: 3 })
    expect(stateOf(ROWS, new Set([2, 3, 4]), 0)).toEqual({ state: 'nothing-new', known: 3 })
  })

  test('counts a move waiting for its currency as a row, not as left out', () => {
    expect(summaryOf('july.csv', ROWS, new Set([2, 3, 4]), 1, 1)).toBe(
      copy.imports.preview.someKnown('july.csv', 4, 3),
    )
    expect(summaryOf('july.csv', ROWS, null, 2, 1)).toBe(
      copy.imports.preview.withNeither(copy.imports.preview.summary('july.csv', 4), 1),
    )
  })

  test('says a null answer is unanswered, with no rows known', () => {
    expect(stateOf(ROWS, null, 0)).toEqual({ state: 'unanswered', known: 0 })
  })

  test('says an empty answer is none known', () => {
    expect(stateOf(ROWS, new Set(), 0)).toEqual({ state: 'none-known', known: 0 })
  })

  test('says a partial answer is some known, with its count', () => {
    expect(stateOf(ROWS, new Set([2]), 0)).toEqual({ state: 'some-known', known: 1 })
  })

  test('says a file whose only fresh row is in another currency is some known', () => {
    expect(stateOf(ROWS, new Set([2, 3]), 0)).toEqual({ state: 'some-known', known: 2 })
  })

  test('draws the very lines of the answer whose asked is this input', () => {
    const answer: Known = { asked: ASKED, lines: new Set([2]), transfers: [], due: [] }
    expect(linesFor(answer, ASKED)).toBe(answer.lines)
  })

  test('draws no lines of an answer for another account', () => {
    expect(
      linesFor({ asked: ASKED, lines: new Set([2]), transfers: [], due: [] }, OTHER),
    ).toBeNull()
  })

  test('draws no lines with no answer or no ask', () => {
    expect(linesFor(null, ASKED)).toBeNull()
    expect(linesFor({ asked: ASKED, lines: new Set([2]), transfers: [], due: [] }, null)).toBeNull()
  })

  test('draws the due transfers only from main’s answer to the very ask', () => {
    const answer: Known = { asked: ASKED, lines: new Set(), transfers: [], due: [DUE] }

    expect(dueFor(answer, ASKED)).toBe(answer.due)
    expect(dueFor(answer, { ...ASKED, movedTo: [{ line: 4, accountId: 'j' }] })).toBeNull()
    expect(dueFor(answer, OTHER)).toBeNull()
    const refused: Known = {
      asked: ASKED,
      refused: { ok: false, error: 'UNEXPECTED', detail: undefined },
    }
    expect(dueFor(refused, ASKED)).toBeNull()
    expect(dueFor(null, ASKED)).toBeNull()
    expect(dueFor(answer, null)).toBeNull()
  })

  test('keeps the count’s room from the last alike answer that lists a transfer', () => {
    const answer: Known = { asked: ASKED, lines: new Set(), transfers: [], due: [DUE] }

    expect(roomFor(answer, ASKED)).toBe(true)
    expect(roomFor(answer, { ...ASKED, movedTo: [{ line: 4, accountId: 'j' }] })).toBe(true)
    expect(roomFor({ ...answer, due: [] }, ASKED)).toBe(false)
    expect(roomFor(answer, OTHER)).toBe(false)
    const refused: Known = {
      asked: ASKED,
      refused: { ok: false, error: 'UNEXPECTED', detail: undefined },
    }
    expect(roomFor(refused, ASKED)).toBe(false)
    expect(roomFor(null, ASKED)).toBe(false)
    expect(roomFor(answer, null)).toBe(false)
  })

  test('keeps the due transfers main answered with the very ask', async () => {
    const q = askedQuery()
    q.ask(ASKED)
    q.waiting.shift()?.({ ok: true, value: { lines: [2], transfers: [], due: [DUE] } })
    await q.caughtUp()
    const latest = q.latest()
    if (latest === null || !('due' in latest)) throw new Error('expected an answer')

    expect(latest.due).toEqual([DUE])
  })

  test('puts aside an answer for another account while the new one is asked', async () => {
    const { bridge, waiting } = heldBridge()
    const query = knownQuery(bridge)
    let latest: QueryState<Known> = { value: null, failure: null }
    query.subscribe((state) => {
      latest = state
    })

    query.set(ASKED)
    query.show(true)
    waiting.shift()?.({ ok: true, value: { lines: [2], transfers: [], due: [] } })
    await query.caughtUp()
    expect(linesFor(latest.value, ASKED)).toEqual(new Set([2]))

    query.set(OTHER)
    expect(linesFor(latest.value, OTHER)).toBeNull()
    waiting.shift()?.({ ok: true, value: { lines: [], transfers: [], due: [] } })
    await query.caughtUp()
    expect(linesFor(latest.value, OTHER)).toEqual(new Set())
  })

  test('answers with the very input that was asked for, with its lines', async () => {
    const { bridge, waiting } = heldBridge()
    const query = knownQuery(bridge)
    let latest: QueryState<Known> = { value: null, failure: null }
    query.subscribe((state) => {
      latest = state
    })

    query.set(ASKED)
    query.show(true)
    waiting.shift()?.({
      ok: true,
      value: {
        lines: [2],
        transfers: [
          {
            line: 3,
            candidates: [
              {
                id: '00000000-0000-4000-8000-0000000000c1',
                accountId: '00000000-0000-4000-8000-0000000000c2',
                date: '2026-07-03',
                description: 'Transfer',
              },
            ],
          },
        ],
        due: [],
      },
    })
    await query.caughtUp()

    expect(latest.value?.asked).toBe(ASKED)
    if (latest.value === null || !('lines' in latest.value)) throw new Error('expected an answer')
    expect(latest.value.lines).toEqual(new Set([2]))
  })

  function askedQuery() {
    const { bridge, waiting } = heldBridge()
    const query = knownQuery(bridge)
    let latest: QueryState<Known> = { value: null, failure: null }
    query.subscribe((state) => {
      latest = state
    })
    return {
      waiting,
      latest: () => latest.value,
      ask(input: InputOf<'import.known'>) {
        query.set(input)
        query.show(true)
      },
      caughtUp: () => query.caughtUp(),
    }
  }

  test('keeps the transfers main listed for the answer’s ask, and offers none for another ask', async () => {
    const q = askedQuery()
    const transfers: ImportKnown['transfers'] = [
      {
        line: 3,
        candidates: [
          {
            id: '00000000-0000-4000-8000-0000000000c1',
            accountId: '00000000-0000-4000-8000-0000000000c2',
            date: '2026-07-03',
            description: 'Transfer',
          },
        ],
      },
    ]

    q.ask(ASKED)
    q.waiting.shift()?.({ ok: true, value: { lines: [2], transfers, due: [] } })
    await q.caughtUp()

    expect(listedFor(q.latest(), ASKED)).toBe(transfers)
    expect(listedFor(q.latest(), OTHER)).toBeNull()
  })

  test('keeps main’s refusal with the ask it answered, and offers no lines or transfers with it', async () => {
    const q = askedQuery()

    q.ask(ASKED)
    q.waiting.shift()?.({ ok: false, error: 'UNEXPECTED', detail: undefined })
    await q.caughtUp()

    expect(refusedFor(q.latest(), ASKED)).toBe(copy.errors.codes.UNEXPECTED)
    expect(linesFor(q.latest(), ASKED)).toBeNull()
    expect(listedFor(q.latest(), ASKED)).toBeNull()
  })

  test('never shows an old refusal over a new ask on its way, and a good answer clears it', async () => {
    const q = askedQuery()

    q.ask(ASKED)
    q.waiting.shift()?.({ ok: false, error: 'UNEXPECTED', detail: undefined })
    await q.caughtUp()

    q.ask(OTHER)
    expect(refusedFor(q.latest(), OTHER)).toBeNull()
    q.waiting.shift()?.({ ok: true, value: { lines: [], transfers: [], due: [] } })
    await q.caughtUp()
    expect(refusedFor(q.latest(), OTHER)).toBeNull()
    expect(linesFor(q.latest(), OTHER)).toEqual(new Set())
  })

  test('clears a refusal when the same ask is answered well after it', async () => {
    const q = askedQuery()

    q.ask(ASKED)
    q.waiting.shift()?.({ ok: false, error: 'UNEXPECTED', detail: undefined })
    await q.caughtUp()
    expect(refusedFor(q.latest(), ASKED)).toBe(copy.errors.codes.UNEXPECTED)

    q.ask(ASKED)
    q.waiting.shift()?.({ ok: true, value: { lines: [2], transfers: [], due: [] } })
    await q.caughtUp()
    expect(refusedFor(q.latest(), ASKED)).toBeNull()
    expect(linesFor(q.latest(), ASKED)).toEqual(new Set([2]))
  })
})

describe('main’s answer across a Went to pick', () => {
  test('draws the answer’s lines for an ask that differs only in Went to', () => {
    const answer: Known = { asked: MOVED_J, lines: new Set([2]), transfers: [], due: [] }

    expect(linesFor(answer, MOVED_S)).toBe(answer.lines)
  })

  test('draws no lines of a refusal for another Went to', () => {
    const answer: Known = {
      asked: MOVED_J,
      refused: { ok: false, error: 'UNEXPECTED', detail: undefined },
    }

    expect(linesFor(answer, MOVED_S)).toBeNull()
  })

  test('offers each other row’s transfers while a Went to changes, and drops the changed row’s', () => {
    const transfers: ImportKnown['transfers'] = [
      { line: 2, candidates: [CANDIDATE] },
      { line: 4, candidates: [CANDIDATE] },
    ]
    const answer: Known = { asked: MOVED_J, lines: new Set(), transfers, due: [] }

    expect(listedFor(answer, MOVED_S)).toEqual([transfers[0]])
    expect(listedFor(answer, ASKED)).toEqual([transfers[0]])
    expect(listedFor(answer, { ...ASKED, movedTo: [{ line: 4, accountId: J }] })).toEqual(transfers)
  })

  test('keeps a refusal for the very ask with its Went to, and says nothing over another', () => {
    const refusal: Known = {
      asked: MOVED_J,
      refused: { ok: false, error: 'UNEXPECTED', detail: undefined },
    }

    expect(refusedFor(refusal, MOVED_J)).toBe(copy.errors.codes.UNEXPECTED)
    expect(refusedFor(refusal, MOVED_S)).toBeNull()
    expect(refusedFor(refusal, ASKED)).toBeNull()
  })

  test('offers the answer’s very transfers for its own ask and none for another account', () => {
    const transfers: ImportKnown['transfers'] = [{ line: 2, candidates: [CANDIDATE] }]
    const answer = { asked: ASKED, lines: new Set<number>(), transfers, due: [] }

    expect(listedFor(answer, answer.asked)).toBe(transfers)
    expect(listedFor(answer, OTHER)).toBeNull()
  })

  test('counts only the very ask as answered or refused', () => {
    const answer: Known = { asked: ASKED, lines: new Set(), transfers: [], due: [] }
    const refusal: Known = {
      asked: ASKED,
      refused: { ok: false, error: 'UNEXPECTED', detail: undefined },
    }

    expect(answeredFor(answer, answer.asked)).toBe(true)
    expect(answeredFor(refusal, ASKED)).toBe(true)
    expect(answeredFor(answer, { ...answer.asked })).toBe(false)
    expect(answeredFor(null, ASKED)).toBe(false)
    expect(answeredFor(answer, null)).toBe(false)
  })

  test('tells two asks apart by file, bytes, account, mapping and the accounts by currency, not by Went to', () => {
    expect(askedAlike(ASKED, { ...ASKED, movedTo: [{ line: 4, accountId: J }] })).toBe(true)
    expect(askedAlike(ASKED, OTHER)).toBe(false)
    expect(askedAlike(ASKED, { ...ASKED, bytes: new Uint8Array() })).toBe(false)
    expect(askedAlike(ASKED, { ...ASKED, file: 'august.csv' })).toBe(false)
    expect(askedAlike(ASKED, { ...ASKED, mapping: { ...ASKED.mapping, date: 'Day' } })).toBe(false)
    expect(askedAlike(ASKED, { ...ASKED, byCurrency: [{ currency: 'EUR', accountId: S }] })).toBe(
      false,
    )
  })
})

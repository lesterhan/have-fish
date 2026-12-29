import type { StatementRow } from '@have-fish/core/statement'
import { describe, expect, test } from 'vitest'
import { copy } from '../../../copy'
import type { Bridge, ImportKnown, InputOf, Wire } from '../../../shared/commands'
import type { QueryState } from '../../ledger/query'
import {
  countKnown,
  type Known,
  knownQuery,
  linesFor,
  listedFor,
  refusedFor,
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
    const answer: Known = { asked: ASKED, lines: new Set([2]), transfers: [] }
    expect(linesFor(answer, ASKED)).toBe(answer.lines)
  })

  test('draws no lines of an answer for another account', () => {
    expect(linesFor({ asked: ASKED, lines: new Set([2]), transfers: [] }, OTHER)).toBeNull()
  })

  test('draws no lines with no answer or no ask', () => {
    expect(linesFor(null, ASKED)).toBeNull()
    expect(linesFor({ asked: ASKED, lines: new Set([2]), transfers: [] }, null)).toBeNull()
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
    waiting.shift()?.({ ok: true, value: { lines: [2], transfers: [] } })
    await query.caughtUp()
    expect(linesFor(latest.value, ASKED)).toEqual(new Set([2]))

    query.set(OTHER)
    expect(linesFor(latest.value, OTHER)).toBeNull()
    waiting.shift()?.({ ok: true, value: { lines: [], transfers: [] } })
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
      },
    })
    await query.caughtUp()

    expect(latest.value?.asked).toBe(ASKED)
    if (latest.value === null || !('lines' in latest.value)) throw new Error('expected an answer')
    expect(latest.value.lines).toEqual(new Set([2]))
  })

  test('keeps the transfers main listed for the answer’s ask, and offers none for another ask', async () => {
    const { bridge, waiting } = heldBridge()
    const query = knownQuery(bridge)
    let latest: QueryState<Known> = { value: null, failure: null }
    query.subscribe((state) => {
      latest = state
    })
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

    query.set(ASKED)
    query.show(true)
    waiting.shift()?.({ ok: true, value: { lines: [2], transfers } })
    await query.caughtUp()

    expect(listedFor(latest.value, ASKED)).toBe(transfers)
    expect(listedFor(latest.value, OTHER)).toBeNull()
  })

  test('keeps main’s refusal with the ask it answered, and shows none of its words yet', async () => {
    const { bridge, waiting } = heldBridge()
    const query = knownQuery(bridge)
    let latest: QueryState<Known> = { value: null, failure: null }
    query.subscribe((state) => {
      latest = state
    })

    query.set(ASKED)
    query.show(true)
    waiting.shift()?.({ ok: false, error: 'UNEXPECTED', detail: undefined })
    await query.caughtUp()

    expect(refusedFor(latest.value, ASKED)).toBe(copy.errors.codes.UNEXPECTED)
    expect(linesFor(latest.value, ASKED)).toBeNull()
    expect(listedFor(latest.value, ASKED)).toBeNull()
  })

  test('never shows an old refusal over a new ask on its way, and a good answer clears it', async () => {
    const { bridge, waiting } = heldBridge()
    const query = knownQuery(bridge)
    let latest: QueryState<Known> = { value: null, failure: null }
    query.subscribe((state) => {
      latest = state
    })

    query.set(ASKED)
    query.show(true)
    waiting.shift()?.({ ok: false, error: 'UNEXPECTED', detail: undefined })
    await query.caughtUp()

    query.set(OTHER)
    expect(refusedFor(latest.value, OTHER)).toBeNull()
    waiting.shift()?.({ ok: true, value: { lines: [], transfers: [] } })
    await query.caughtUp()
    expect(refusedFor(latest.value, OTHER)).toBeNull()
    expect(linesFor(latest.value, OTHER)).toEqual(new Set())
  })

  test('clears a refusal when the same ask is answered well after it', async () => {
    const { bridge, waiting } = heldBridge()
    const query = knownQuery(bridge)
    let latest: QueryState<Known> = { value: null, failure: null }
    query.subscribe((state) => {
      latest = state
    })

    query.set(ASKED)
    query.show(true)
    waiting.shift()?.({ ok: false, error: 'UNEXPECTED', detail: undefined })
    await query.caughtUp()
    expect(refusedFor(latest.value, ASKED)).toBe(copy.errors.codes.UNEXPECTED)

    query.set(ASKED)
    waiting.shift()?.({ ok: true, value: { lines: [2], transfers: [] } })
    await query.caughtUp()
    expect(refusedFor(latest.value, ASKED)).toBeNull()
    expect(linesFor(latest.value, ASKED)).toEqual(new Set([2]))
  })
})

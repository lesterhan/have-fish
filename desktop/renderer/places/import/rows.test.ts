import { describe, expect, test } from 'vitest'
import type { Bridge, ListedTransaction } from '../../../shared/commands'
import type { Ask } from '../../ledger/query'
import { rowsLeft } from './rows'

const ID = '00000000-0000-0000-0000-000000000001'
const refused = { ok: false, error: 'UNEXPECTED', detail: undefined } as const

function aRow(id: string): ListedTransaction {
  return {
    id,
    date: '2026-07-14',
    description: id,
    shape: 'spend',
    amounts: [{ amount: '1.00', currency: 'CZK' }],
    simple: { amount: '1.00', currency: 'CZK' },
    from: 'wise',
    to: 'unsorted',
    fromPath: 'assets:wise:czk',
    toPath: 'expenses:unsorted',
    legs: [],
    origin: { source: 'import', at: 0, here: true, file: 'july.csv', line: 2 },
  }
}

function answering(
  ids: { ok: true; value: string[] } | typeof refused,
  page: (requested: string[]) => { ok: true; value: ListedTransaction[] } | typeof refused = (
    requested,
  ) => ({ ok: true, value: requested.map(aRow) }),
) {
  const asked: { name: string; input: unknown }[] = []
  const bridge = {
    async invoke(name: string, input: unknown) {
      asked.push({ name, input })
      if (name === 'import.rows') return ids
      const { ids: requested } = input as { ids: string[] }
      return page(requested)
    },
    onChanged: () => () => {},
  } as unknown as Bridge
  const ask: Ask<'import.rows' | 'transaction.get'> = bridge.invoke
  return {
    ask,
    asked,
    pages: () => asked.filter((one) => one.name === 'transaction.get').map((one) => one.input),
  }
}

describe('rowsLeft', () => {
  test('asks in MAX_IDS pages and joins them in order', async () => {
    const ids = Array.from({ length: 2500 }, (_, i) => `row-${i}`)
    const { ask, pages } = answering({ ok: true, value: ids })

    expect(await rowsLeft(ask, ID)).toEqual({
      ok: true,
      value: { id: ID, rows: ids.map(aRow) },
    })
    expect(pages()).toEqual([
      { ids: ids.slice(0, 1000) },
      { ids: ids.slice(1000, 2000) },
      { ids: ids.slice(2000, 2500) },
    ])
  })

  test('asks once for exactly MAX_IDS ids', async () => {
    const ids = Array.from({ length: 1000 }, (_, i) => `row-${i}`)
    const { ask, pages } = answering({ ok: true, value: ids })

    expect(await rowsLeft(ask, ID)).toEqual({
      ok: true,
      value: { id: ID, rows: ids.map(aRow) },
    })
    expect(pages()).toHaveLength(1)
  })

  test('no ids asks no transaction.get', async () => {
    const { ask, pages } = answering({ ok: true, value: [] })

    expect(await rowsLeft(ask, ID)).toEqual({ ok: true, value: { id: ID, rows: [] } })
    expect(pages()).toEqual([])
  })

  test('import.rows refused is the answer and the pages are not asked', async () => {
    const { ask, pages } = answering(refused)

    expect(await rowsLeft(ask, ID)).toEqual(refused)
    expect(pages()).toEqual([])
  })

  test('the second page refused is the answer', async () => {
    const ids = Array.from({ length: 1500 }, (_, i) => `row-${i}`)
    const { ask } = answering({ ok: true, value: ids }, (requested) =>
      requested[0] === 'row-1000' ? refused : { ok: true, value: requested.map(aRow) },
    )

    expect(await rowsLeft(ask, ID)).toEqual(refused)
  })
})

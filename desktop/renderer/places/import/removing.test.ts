import { describe, expect, test } from 'vitest'
import { copy } from '../../../copy'
import { aBridge } from '../../ledger/bridge.fixtures'
import { removeAsked } from './removing'

describe('removeAsked', () => {
  test('sends import.remove with the id and changed count', async () => {
    const { bridge, sent } = aBridge({ ok: true, value: { ids: [], rows: 0, accounts: [] } })

    await removeAsked(bridge, 'a', 0)

    expect(sent).toEqual([['import.remove', { id: 'a', changed: 0 }]])
  })

  test('hands back what the removal took', async () => {
    const value = { ids: ['a'], rows: 2, accounts: ['wise:czk'] }
    const { bridge } = aBridge({ ok: true, value })

    await expect(removeAsked(bridge, 'a', 0)).resolves.toEqual({ removed: value })
  })

  test('hands back the changed rows to ask about', async () => {
    const { bridge } = aBridge({
      ok: false,
      error: 'IMPORT_ROWS_CHANGED',
      detail: { changed: 3, accounts: ['wise:czk'] },
    })

    await expect(removeAsked(bridge, 'a', 0)).resolves.toEqual({
      ask: { changed: 3, accounts: ['wise:czk'] },
    })
  })

  test('hands back the refusal words', async () => {
    const { bridge } = aBridge({
      ok: false,
      error: 'IMPORT_NOT_FOUND',
      detail: { id: 'a' },
    })

    await expect(removeAsked(bridge, 'a', 0)).resolves.toEqual({
      words: copy.errors.codes.IMPORT_NOT_FOUND,
    })
  })
})

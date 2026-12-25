// The room cut from Statement: the ask sent to import.known, nothing new, the confirm's input
// and account, and the groups a reason holds open.

import { describe, expect, test } from 'vitest'
import { askingOf, confirmingOf, holdsOf, nothingNewOf } from './confirming'
import { type Draft, openFile } from './importing'
import { account, DRAFT } from './importing.fixtures'
import { previewOf } from './preview'

const JULY = 'Date,Amount,Description\n2026-07-14,-12.50,Coffee\n2026-07-15,1500,Salary'
const IN = 'Date,Amount,Description\n2026-07-14,12.50,Coffee\n2026-07-15,40.00,Gift'
const MIXED =
  'Date,Amount,Description,Currency\n2026-07-14,-10.00,Coffee,CZK\n2026-07-15,-20.00,Tea,EUR'

const CZK = account('wise:czk', 'CZK')
const bytesOf = (text: string): Uint8Array<ArrayBuffer> => new TextEncoder().encode(text)
const previewFor = (text = JULY, draft: Draft = DRAFT) => {
  const opened = openFile('july.csv', bytesOf(text))
  if (!('table' in opened)) throw new Error('expected a table')
  const preview = previewOf(opened, draft, false, 'CZK')
  if (preview === null) throw new Error('expected a preview')
  return preview
}
const linesOf = (text = JULY): Set<number> => {
  const preview = previewFor(text)
  if (!preview.result.ok) throw new Error('expected a readable statement')
  return new Set(preview.result.rows.map((row) => row.line))
}

describe('askingOf', () => {
  test('asks with the file, bytes, picked account and mapping', () => {
    const preview = previewFor()
    const asked = askingOf(preview, CZK.id)
    expect(asked).toEqual({
      file: 'july.csv',
      bytes: preview.bytes,
      accountId: CZK.id,
      mapping: preview.mapping,
    })
    expect(asked).not.toHaveProperty('byCurrency')
  })

  test('names each other currency picked beside the account', () => {
    const preview = previewFor(MIXED, { ...DRAFT, currency: 'Currency', to: { EUR: 'wise:eur' } })
    expect(askingOf(preview, CZK.id)).toMatchObject({
      byCurrency: [{ currency: 'EUR', accountId: 'wise:eur' }],
    })
  })

  test('asks nothing without a preview, an account or a readable statement', () => {
    expect(askingOf(null, CZK.id)).toBeNull()
    expect(askingOf(previewFor(), null)).toBeNull()
    const bad = 'Date,Amount,Description\n2026-13-40,-1.00,Coffee'
    expect(askingOf(previewFor(bad), CZK.id)).toBeNull()
  })
})

describe('nothingNewOf', () => {
  test('knows nothing new when every row is known and none waits', () => {
    expect(nothingNewOf(previewFor(), linesOf())).toBe(true)
  })

  test('leaves one row new as an import to offer', () => {
    const [first] = linesOf()
    if (first === undefined) throw new Error('expected a row')
    expect(nothingNewOf(previewFor(), new Set([first]))).toBe(false)
  })

  test('is not nothing new before main answers or without a preview', () => {
    expect(nothingNewOf(previewFor(), null)).toBe(false)
    expect(nothingNewOf(null, new Set())).toBe(false)
  })
})

describe('confirmingOf', () => {
  test('offers Import with the ask and the picked account', () => {
    const preview = previewFor()
    const asking = askingOf(preview, CZK.id)
    expect(confirmingOf(asking, CZK, false)).toEqual({ asking, picked: CZK })
  })

  test('offers nothing when nothing is new, no ask or no account', () => {
    const asking = askingOf(previewFor(), CZK.id)
    expect(confirmingOf(asking, CZK, true)).toBeNull()
    expect(confirmingOf(null, CZK, false)).toBeNull()
    expect(confirmingOf(asking, null, false)).toBeNull()
  })
})

describe('holdsOf', () => {
  test('holds the stop with a group open alone', () => {
    const preview = previewFor(MIXED)
    const asking = askingOf(preview, CZK.id)
    const confirming = confirmingOf(asking, CZK, false)
    expect(holdsOf(preview, confirming, linesOf(MIXED))).toEqual(['currencies'])
  })

  test('holds the groups of the waits a question waits on', () => {
    const preview = previewFor(IN)
    const asking = askingOf(preview, CZK.id)
    const confirming = confirmingOf(asking, CZK, false)
    expect(holdsOf(preview, confirming, linesOf(IN))).toEqual(['direction'])
  })

  test('holds nothing before main answers, without a reason or without a preview', () => {
    const preview = previewFor(IN)
    const asking = askingOf(preview, CZK.id)
    const confirming = confirmingOf(asking, CZK, false)
    expect(holdsOf(preview, confirming, null)).toEqual([])
    expect(holdsOf(preview, null, linesOf(IN))).toEqual([])
    expect(holdsOf(null, confirming, linesOf(IN))).toEqual([])
  })
})

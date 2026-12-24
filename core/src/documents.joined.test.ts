import { describe, expect, it } from 'vitest'
import { DOCUMENT_TYPES, readDocument, type TransactionDoc } from './documents'

const W = JSON.parse(
  '{"type":"transaction","id":"5e8c3a1d-2f60-4d7b-8c95-1a4f6b2e9d55","date":"2026-07-03","description":"To L. Example chequing","postings":[{"accountId":"1f0a9c3e-7b42-4d1a-8e55-6c2b9d0f4a11","amount":"-500.00","currency":"CAD"},{"accountId":"2e7b4d10-93c5-4f8a-b1d2-0a6e5c3f7b22","amount":"500.00","currency":"CAD","date":"2026-07-06"}],"ruleId":null,"deletedAt":null,"origin":{"source":"import","createdAt":1783155600000,"deviceId":"a1b2c3d4e5f60718","file":"wise.csv","line":14,"text":"To L. Example chequing","importId":"3c9e1f2a-5d74-4b0c-9f13-7e8a2d4c6b33"}}',
) as TransactionDoc

const C = JSON.parse(
  '{"type":"transaction","id":"6f1d4b2e-3a71-4e8c-9da6-2b5a7c3f0e66","date":"2026-07-06","description":"WISE PAYMENTS","postings":[],"ruleId":null,"deletedAt":1783449000000,"joinedInto":"5e8c3a1d-2f60-4d7b-8c95-1a4f6b2e9d55","origin":{"source":"import","createdAt":1783449000000,"deviceId":"a1b2c3d4e5f60718","file":"chequing.csv","line":31,"text":"WISE PAYMENTS","importId":"4d2a6b8c-1e95-4c3f-a7d4-9b0e3f5a8c44"}}',
) as TransactionDoc

const transaction = (result: ReturnType<typeof readDocument>): TransactionDoc => {
  if (!result.ok) throw new Error(JSON.stringify(result.failure))
  if (result.value.type !== 'transaction') throw new Error('not a transaction')
  return result.value
}

describe('a posting’s own day and a joined row', () => {
  it('keeps a posting its own day, and its JSON text', () => {
    const result = readDocument(W)
    const doc = transaction(result)
    expect(doc.postings[1]?.date).toBe('2026-07-06')
    expect(JSON.stringify(result.ok ? result.value : null)).toBe(JSON.stringify(W))
  })

  it('drops a posting day equal to its transaction day', () => {
    const same = {
      ...W,
      postings: W.postings.map((p) =>
        p.accountId === W.postings[1]?.accountId ? { ...p, date: '2026-07-03' } : p,
      ),
    }
    const doc = transaction(readDocument(same))
    expect(doc.postings[1]).not.toHaveProperty('date')
  })

  it('refuses a posting own day that is not a calendar date', () => {
    const bad = {
      ...W,
      postings: W.postings.map((p, i) => (i === 1 ? { ...p, date: '2026-02-30' } : p)),
    }
    expect(readDocument(bad)).toEqual({
      ok: false,
      failure: { code: 'DATE_INVALID', details: { date: '2026-02-30' } },
    })
  })

  it('reads a deleted row joined into a transfer', () => {
    const result = readDocument(C)
    const doc = transaction(result)
    expect(doc.joinedInto).toBe('5e8c3a1d-2f60-4d7b-8c95-1a4f6b2e9d55')
    expect(JSON.stringify(result.ok ? result.value : null)).toBe(JSON.stringify(C))
  })

  it('refuses a live row that names a transfer', () => {
    const live = { ...C, deletedAt: null, postings: W.postings }
    expect(readDocument(live)).toEqual({
      ok: false,
      failure: {
        code: 'JOINED_NOT_DELETED',
        details: { id: '6f1d4b2e-3a71-4e8c-9da6-2b5a7c3f0e66' },
      },
    })
  })

  it('refuses a joinedInto that is not a uuid', () => {
    const malformed = { ...C, joinedInto: 'not-a-uuid' }
    const result = readDocument(malformed)
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.failure.code).toBe('DOCUMENT_MALFORMED')
      expect(result.failure.details).toMatchObject({ path: 'joinedInto' })
    }
  })

  it('takes joinedInto off a tombstone', () => {
    const tombstone = DOCUMENT_TYPES.transaction.tombstone(C, 1783500000000)
    const expected = { ...C, postings: [], deletedAt: 1783500000000 }
    delete expected.joinedInto
    expect(tombstone).toEqual(expected)
    expect('joinedInto' in tombstone).toBe(false)
  })
})

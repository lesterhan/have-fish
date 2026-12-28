import type { Mapping } from '@have-fish/core/statement'
import { describe, expect, test } from 'vitest'
import { runCommand } from '../../commands/run'
import { applyLocal, applyReceived } from '../../ledger/apply'
import { aBankFormat } from '../../ledger/bank-formats.fixtures'
import { anAccount, NOW, ok } from '../../ledger/fixtures'
import { getDocument } from '../../ledger/store'
import { redoLast, undoLast } from '../../undo/steps'
import { liveFormats } from './formats'
import {
  addBank,
  bytesOf,
  call,
  EACH_M,
  EACH_TEXT,
  idOf,
  importDoc,
  inputOf,
  log,
  M,
  refused,
  removal,
  withCzk,
  writeJuly,
  written,
} from './statement.fixtures'

const AUG_TEXT = 'Date,Amount,Description\n2026-08-02,-3.00,Tea'
const AUG = bytesOf(AUG_TEXT)
const AUG_M: Mapping = {
  ...M,
  amount: { kind: 'liability', column: 'Amount' },
}
const ID1 = '10000000-0000-4000-8000-000000000011'
const ID2 = '10000000-0000-4000-8000-000000000012'
const ID3 = '10000000-0000-4000-8000-000000000013'
const OTHER_DEVICE = { wallMs: 1_000, counter: 0, deviceId: 'c0ffee00c0ffee00' }

function versionOf(ledger: ReturnType<typeof withCzk>['ledger'], id: string) {
  const stored = getDocument(ledger.db, 'bankFormat', id)
  if (stored === null) throw new Error('expected a bank format')
  return stored.version
}

describe('the format a write keeps', () => {
  test('keeps the format July was read with, and gives it to the import', () => {
    const { ledger, ctx, czk } = withCzk()
    const answer = writeJuly(ctx, czk.id)
    const formats = liveFormats(ledger.db)

    expect(formats).toHaveLength(1)
    expect(importDoc(ledger, answer.id).formatId).toBe(formats[0]?.id)
    expect(formats[0]).toMatchObject({
      accountId: czk.id,
      header: ['Date', 'Amount', 'Description'],
      amount: { kind: 'signed', column: 'Amount' },
      currency: null,
      status: null,
      paid: null,
      fee: null,
      byCurrency: [],
      origin: { source: 'manual' },
    })
  })

  test('keeps nothing for a write the ledger refuses', () => {
    const { ledger, ctx, czk } = withCzk()
    refused(
      ctx,
      {
        file: 'each.csv',
        bytes: bytesOf(EACH_TEXT),
        accountId: czk.id,
        mapping: EACH_M,
      },
      'INPUT_MALFORMED',
    )
    expect(liveFormats(ledger.db)).toEqual([])
  })

  test('keeps no format the checks would refuse, and still writes the rows', () => {
    const { ledger, ctx, czk } = withCzk()
    const answer = call(
      ctx,
      inputOf(czk.id, { mapping: { ...M, fee: { amount: 'Amount', currency: null, on: 'top' } } }),
    )
    expect(answer.ok).toBe(true)
    if (!answer.ok) return
    expect(liveFormats(ledger.db)).toEqual([])
    expect(importDoc(ledger, answer.value.id).formatId).toBeNull()
  })

  test('keeps the same version when the next file reads the same way', () => {
    const { ledger, ctx, czk } = withCzk()
    const first = writeJuly(ctx, czk.id)
    const format = liveFormats(ledger.db)[0]
    if (format === undefined) throw new Error('expected a format')
    const version = versionOf(ledger, format.id)
    const second = written(ctx, inputOf(czk.id, { file: 'aug.csv', bytes: AUG }))

    expect(liveFormats(ledger.db)).toHaveLength(1)
    expect(versionOf(ledger, format.id)).toEqual(version)
    expect(importDoc(ledger, second.id).formatId).toBe(format.id)
    expect(importDoc(ledger, first.id).formatId).toBe(format.id)
  })

  test('writes the same format at a new version when the mapping changes', () => {
    const { ledger, ctx, czk } = withCzk()
    writeJuly(ctx, czk.id)
    const format = liveFormats(ledger.db)[0]
    if (format === undefined) throw new Error('expected a format')
    const version = versionOf(ledger, format.id)
    written(ctx, inputOf(czk.id, { file: 'aug.csv', bytes: AUG, mapping: AUG_M }))

    const formats = liveFormats(ledger.db)
    expect(formats).toHaveLength(1)
    expect(formats[0]?.id).toBe(format.id)
    expect(formats[0]?.amount).toEqual({ kind: 'liability', column: 'Amount' })
    expect(versionOf(ledger, format.id)).not.toEqual(version)
  })

  test('keeps one format for each account a layout goes into', () => {
    const { ledger, ctx, czk } = withCzk()
    const second = addBank(ledger, 'assets:wise:czk2', 'CZK')
    writeJuly(ctx, czk.id)
    written(ctx, inputOf(second.id, { file: 'aug.csv', bytes: AUG }))

    const formats = liveFormats(ledger.db)
    expect(formats.map((format) => format.accountId).sort()).toEqual([czk.id, second.id].sort())
  })

  test('keeps nothing on a file that writes nothing new', () => {
    const { ledger, ctx, czk } = withCzk()
    const text =
      'Date,Amount,Description,Status\n2026-07-14,-1.00,Coffee,DONE\n2026-07-15,-2.00,Tea,DONE'
    const bytes = bytesOf(text)
    written(ctx, inputOf(czk.id, { file: 'july.csv', bytes }))
    const format = liveFormats(ledger.db)[0]
    if (format === undefined) throw new Error('expected a format')
    const version = versionOf(ledger, format.id)
    const answer = call(
      ctx,
      inputOf(czk.id, {
        file: 'july.csv',
        bytes,
        mapping: { ...M, status: { column: 'Status', through: ['DONE'] } },
      }),
    )

    expect(answer).toMatchObject({
      ok: true,
      value: { id: null, written: 0, skipped: 2 },
    })
    expect(liveFormats(ledger.db)[0]?.status).toBeNull()
    expect(versionOf(ledger, format.id)).toEqual(version)
  })

  test('keeps the format through undo and redo of its import', () => {
    const { ledger, ctx, czk } = withCzk()
    const answer = writeJuly(ctx, czk.id)
    const format = liveFormats(ledger.db)[0]
    if (format === undefined) throw new Error('expected a format')
    const version = versionOf(ledger, format.id)

    ok(undoLast(ctx))
    expect(importDoc(ledger, answer.id).deletedAt).not.toBeNull()
    expect(versionOf(ledger, format.id)).toEqual(version)
    ok(redoLast(ctx))
    expect(importDoc(ledger, answer.id).deletedAt).toBeNull()
    expect(versionOf(ledger, format.id)).toEqual(version)
  })

  test('keeps the format when its import is removed', () => {
    const { ledger, ctx, czk } = withCzk()
    const answer = writeJuly(ctx, czk.id)
    const format = liveFormats(ledger.db)[0]
    if (format === undefined) throw new Error('expected a format')
    const version = versionOf(ledger, format.id)

    expect(removal(ctx, { id: idOf(answer), changed: 0 }).ok).toBe(true)
    expect(liveFormats(ledger.db)).toHaveLength(1)
    expect(versionOf(ledger, format.id)).toEqual(version)
  })

  test('drops a deleted account’s currency from the format', () => {
    const { ledger, ctx, czk } = withCzk()
    const eur = anAccount({ path: 'assets:wise:eur', kind: 'bank', currency: 'EUR' })
    ok(applyLocal(ledger, [eur], NOW))
    written(
      ctx,
      inputOf(czk.id, { file: 'july.csv', byCurrency: [{ currency: 'EUR', accountId: eur.id }] }),
    )
    ok(applyLocal(ledger, [{ ...eur, deletedAt: NOW }], NOW))

    written(ctx, inputOf(czk.id, { file: 'aug.csv', bytes: AUG }))
    expect(liveFormats(ledger.db)[0]?.byCurrency).toEqual([])
  })

  test('writes the deleted account out once, not on every write', () => {
    const { ledger, ctx, czk } = withCzk()
    const eur = anAccount({ path: 'assets:wise:eur', kind: 'bank', currency: 'EUR' })
    ok(applyLocal(ledger, [eur], NOW))
    written(
      ctx,
      inputOf(czk.id, { file: 'july.csv', byCurrency: [{ currency: 'EUR', accountId: eur.id }] }),
    )
    ok(applyLocal(ledger, [{ ...eur, deletedAt: NOW }], NOW))
    written(ctx, inputOf(czk.id, { file: 'aug.csv', bytes: AUG }))
    const format = liveFormats(ledger.db)[0]
    if (format === undefined) throw new Error('expected a format')
    const version = versionOf(ledger, format.id)

    ok(undoLast(ctx))
    written(ctx, inputOf(czk.id, { file: 'aug.csv', bytes: AUG }))
    expect(liveFormats(ledger.db)[0]?.byCurrency).toEqual([])
    expect(versionOf(ledger, format.id)).toEqual(version)
  })

  test('keeps an old currency’s account this month’s file didn’t hold', () => {
    const { ledger, ctx, czk } = withCzk()
    const eur = addBank(ledger, 'assets:wise:eur', 'EUR')
    const usd = addBank(ledger, 'assets:wise:usd', 'USD')
    const header = 'Date,Amount,Currency,Description'
    const mapping: Mapping = { ...M, currency: 'Currency' }
    written(
      ctx,
      inputOf(czk.id, {
        file: 'july.csv',
        bytes: bytesOf(`${header}\n2026-07-14,-1.00,USD,Coffee`),
        mapping,
        byCurrency: [
          { currency: 'EUR', accountId: eur.id },
          { currency: 'USD', accountId: usd.id },
        ],
      }),
    )
    written(
      ctx,
      inputOf(czk.id, {
        file: 'aug.csv',
        bytes: bytesOf(`${header}\n2026-08-01,-2.00,USD,Tea`),
        mapping,
        byCurrency: [{ currency: 'USD', accountId: usd.id }],
      }),
    )
    expect(liveFormats(ledger.db)[0]?.byCurrency).toEqual([
      { currency: 'EUR', accountId: eur.id },
      { currency: 'USD', accountId: usd.id },
    ])
  })

  test('keeps the version when the words just come in another order', () => {
    const { ledger, ctx, czk } = withCzk()
    const header = 'Date,Amount,Description,Status'
    const mapping: Mapping = { ...M, status: { column: 'Status', through: ['DONE'] } }
    written(
      ctx,
      inputOf(czk.id, {
        file: 'july.csv',
        bytes: bytesOf(
          `${header}\n2026-07-14,-1.00,Coffee,DONE\n2026-07-15,-2.00,Tea,VOID\n2026-07-16,-3.00,Bus,HELD`,
        ),
        mapping,
      }),
    )
    const format = liveFormats(ledger.db)[0]
    if (format === undefined) throw new Error('expected a format')
    const version = versionOf(ledger, format.id)
    const second = written(
      ctx,
      inputOf(czk.id, {
        file: 'aug.csv',
        bytes: bytesOf(
          `${header}\n2026-08-01,-4.00,New,HELD\n2026-08-02,-5.00,Newer,VOID\n2026-08-03,-6.00,Newest,DONE`,
        ),
        mapping,
      }),
    )

    expect(versionOf(ledger, format.id)).toEqual(version)
    expect(importDoc(ledger, second.id).formatId).toBe(format.id)
  })

  test('keeps the version when the currencies just come in another order', () => {
    const { ledger, ctx, czk } = withCzk()
    const eur = addBank(ledger, 'assets:wise:eur', 'EUR')
    const usd = addBank(ledger, 'assets:wise:usd', 'USD')
    const header = 'Date,Amount,Currency,Description'
    const mapping: Mapping = { ...M, currency: 'Currency' }
    written(
      ctx,
      inputOf(czk.id, {
        file: 'july.csv',
        bytes: bytesOf(`${header}\n2026-07-14,-1.00,USD,Coffee`),
        mapping,
        byCurrency: [
          { currency: 'EUR', accountId: eur.id },
          { currency: 'USD', accountId: usd.id },
        ],
      }),
    )
    const format = liveFormats(ledger.db)[0]
    if (format === undefined) throw new Error('expected a format')
    const version = versionOf(ledger, format.id)
    written(
      ctx,
      inputOf(czk.id, {
        file: 'aug.csv',
        bytes: bytesOf(`${header}\n2026-08-01,-2.00,USD,Tea`),
        mapping,
        byCurrency: [{ currency: 'USD', accountId: usd.id }],
      }),
    )

    expect(versionOf(ledger, format.id)).toEqual(version)
  })

  test('a changed write updates the newer of two devices’ formats and leaves the older', () => {
    const { ledger, ctx, czk } = withCzk()
    writeJuly(ctx, czk.id)
    const newer = liveFormats(ledger.db)[0]
    if (newer === undefined) throw new Error('expected a format')
    const version = versionOf(ledger, newer.id)
    const other = aBankFormat(czk.id, { id: ID2, header: ['Date', 'Amount', 'Description'] })
    const applied = applyReceived(
      ledger,
      [{ doc: other, version: { ...OTHER_DEVICE, wallMs: 1_000 } }],
      NOW,
    )
    expect(applied.written).toHaveLength(1)

    written(ctx, inputOf(czk.id, { file: 'aug.csv', bytes: AUG, mapping: AUG_M }))
    expect(versionOf(ledger, newer.id)).not.toEqual(version)
    expect(versionOf(ledger, ID2)).toEqual({ ...OTHER_DEVICE, wallMs: 1_000 })
    expect(liveFormats(ledger.db)).toHaveLength(2)
  })

  test('lists the live formats newest first and answers import.formats the same', () => {
    const { ledger, ctx, czk } = withCzk()
    const first = aBankFormat(czk.id, { id: ID1 })
    const second = aBankFormat(czk.id, { id: ID2 })
    const gone = aBankFormat(czk.id, { id: ID3, deletedAt: NOW })
    const applied = applyReceived(
      ledger,
      [
        { doc: first, version: { ...OTHER_DEVICE, wallMs: 1_000 } },
        { doc: second, version: { ...OTHER_DEVICE, wallMs: 2_000 } },
        { doc: gone, version: { ...OTHER_DEVICE, wallMs: 3_000 } },
      ],
      NOW,
    )
    expect(applied.refused).toEqual([])
    expect(liveFormats(ledger.db).map((format) => format.id)).toEqual([ID2, ID1])
    expect(runCommand(ctx, 'import.formats', {}, log)).toEqual({
      ok: true,
      value: liveFormats(ledger.db),
    })
  })
})

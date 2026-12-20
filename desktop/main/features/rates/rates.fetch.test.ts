// The rates feature: fetching — what a fetch writes, misses and refusals before anything is sent, through the edge, and the rates a fetch answers it wrote.

import { addDays } from '@have-fish/core/calendar-date'
import type { RateDoc } from '@have-fish/core/documents'
import { failure } from '@have-fish/core/outcome'
import { describe, expect, test } from 'vitest'
import { rateInputs } from '../../../shared/commands'
import { runCommand } from '../../commands/run'
import { NOW, ok, SYSTEM } from '../../ledger/fixtures'
import { rateId } from '../../ledger/rate-id'
import type { PublishedRate } from '../../rate-source'
import { undoItems } from '../../undo/menu'
import { redoLast, undoLast } from '../../undo/steps'
import { addAccount } from '../accounts/accounts'
import { chooseHome } from '../home/home'
import { writeSpend } from '../spends/spends'
import { fetchRates, writeRate } from './rates'
import { aLog, day, refusal, setup } from './rates.fixtures'

describe('fetching rates', () => {
  test('writes the rate the service published, on the day asked, into the home currency', async () => {
    const { ctx, stored } = setup({ JPY: [{ date: '2026-11-05', rate: '0.0091' }] })

    const { ids } = ok(await fetchRates(ctx, { days: [day('2026-11-05')] }))
    const id = ids[0] as string

    expect(stored(id)).toEqual<RateDoc>({
      type: 'rate',
      id,
      date: '2026-11-05',
      from: 'JPY',
      to: 'CAD',
      rate: '0.0091',
      published: '2026-11-05',
      deletedAt: null,
      origin: { source: 'system', createdAt: NOW, deviceId: ctx.ledger.meta.deviceId },
    })
  })

  test("takes the fetched id from the rate's source, day and pair", async () => {
    const { ctx } = setup({ JPY: [{ date: '2026-11-05', rate: '0.0091' }] })

    const { ids } = ok(await fetchRates(ctx, { days: [day('2026-11-05')] }))

    expect(ids[0]).toBe(rateId({ date: '2026-11-05', from: 'JPY', to: 'CAD', origin: SYSTEM }))
  })

  test('asks the service for the home currency the ledger chose', async () => {
    const { ctx, asks } = setup({ GBP: [] })
    ok(chooseHome(ctx, { currency: 'EUR' }))

    await fetchRates(ctx, { days: [day('2026-11-05', 'GBP')] })

    expect(asks.map((ask) => ask.to)).toEqual(['EUR'])
  })

  test('stores the fetched rate into the home currency the ledger chose', async () => {
    const { ctx, stored } = setup({ GBP: [{ date: '2026-11-05', rate: '1.17' }] })
    ok(chooseHome(ctx, { currency: 'EUR' }))

    const { ids } = ok(await fetchRates(ctx, { days: [day('2026-11-05', 'GBP')] }))
    const doc = stored(ids[0] as string)

    expect(doc.to).toBe('EUR')
  })

  test('asks nothing for a day in the home currency the ledger chose', async () => {
    const { ctx, asks } = setup()
    ok(chooseHome(ctx, { currency: 'EUR' }))

    expect(refusal(await fetchRates(ctx, { days: [day('2026-11-05', 'EUR')] }))).toEqual({
      code: 'RATE_SAME_CURRENCY',
      details: { currency: 'EUR' },
    })
    expect(asks).toEqual([])
  })

  test('asks one range, from a week before the earliest day to the latest', async () => {
    const { ctx, asks } = setup({ JPY: [] })

    await fetchRates(ctx, { days: [day('2026-11-07'), day('2026-11-05')] })

    expect(asks).toEqual([{ from: 'JPY', to: 'CAD', start: '2026-10-29', end: '2026-11-07' }])
  })

  test('asks once for each currency, a week before its own first day', async () => {
    const { ctx, asks } = setup({ JPY: [], GBP: [] })

    await fetchRates(ctx, {
      days: [day('2026-11-05'), day('2026-11-06', 'GBP'), day('2026-11-06')],
    })

    expect(asks).toEqual([
      { from: 'JPY', to: 'CAD', start: '2026-10-29', end: '2026-11-06' },
      { from: 'GBP', to: 'CAD', start: '2026-10-30', end: '2026-11-06' },
    ])
  })

  test('a day the service published nothing for takes the last rate before it', async () => {
    const { ctx, stored } = setup({
      JPY: [
        { date: '2026-11-06', rate: '0.0090' },
        { date: '2026-11-09', rate: '0.0092' },
      ],
    })

    const { ids } = ok(await fetchRates(ctx, { days: [day('2026-11-07')] }))
    const doc = stored(ids[0] as string)

    expect({ date: doc.date, published: doc.published, rate: doc.rate }).toEqual({
      date: '2026-11-07',
      published: '2026-11-06',
      rate: '0.0090',
    })
  })

  test('a weekend spend that borrowed Friday’s rate reads estimate once its day is fetched', async () => {
    const { ctx, gbpSpend, week } = setup({ GBP: [{ date: '2026-11-06', rate: '1.80' }] })
    ok(writeRate(ctx, { date: '2026-11-06', currency: 'GBP', rate: '1.75' }))
    gbpSpend('2026-11-07')

    expect(week().spent[0]?.mark).toBe('borrowed')

    ok(await fetchRates(ctx, { days: [day('2026-11-07', 'GBP')] }))

    expect(week().spent[0]?.mark).toBe('estimate')
  })

  test('the latest published day on or before the one asked, whatever order it came in', async () => {
    const { ctx, stored } = setup({
      JPY: [
        { date: '2026-11-04', rate: '0.0090' },
        { date: '2026-11-05', rate: '0.0091' },
        { date: '2026-11-03', rate: '0.0089' },
      ],
    })

    const { ids } = ok(await fetchRates(ctx, { days: [day('2026-11-06')] }))
    const doc = stored(ids[0] as string)

    expect({ published: doc.published, rate: doc.rate }).toEqual({
      published: '2026-11-05',
      rate: '0.0091',
    })
  })

  test('a day with nothing published on or before it gets no rate and writes nothing', async () => {
    const { ctx, count } = setup({ JPY: [{ date: '2026-11-06', rate: '0.0092' }] })

    expect(await fetchRates(ctx, { days: [day('2026-11-05')] })).toEqual({
      ok: true,
      value: {
        ids: [],
        fetched: [],
        missed: [{ date: '2026-11-05', currency: 'JPY', why: 'none', offer: null }],
      },
    })
    expect(count('rates')).toBe(0)
  })

  test('a fetch that got nothing records no step', async () => {
    const { ctx } = setup({ JPY: [{ date: '2026-11-06', rate: '0.0092' }] })

    await fetchRates(ctx, { days: [day('2026-11-05')] })

    expect(ctx.history.nextUndo()).toBeUndefined()
  })

  test('a currency the service does not quote is left as it was, and the others are written', async () => {
    const { ctx, count } = setup({ JPY: [{ date: '2026-11-05', rate: '0.0091' }] })

    const { ids } = ok(
      await fetchRates(ctx, { days: [day('2026-11-05'), day('2026-11-05', 'NTD')] }),
    )

    expect(ids).toEqual([rateId({ date: '2026-11-05', from: 'JPY', to: 'CAD', origin: SYSTEM })])
    expect(count('rates')).toBe(1)
  })

  test('answers the ids in the order the days came', async () => {
    const { ctx } = setup({
      JPY: [
        { date: '2026-11-05', rate: '0.0091' },
        { date: '2026-11-06', rate: '0.0092' },
      ],
      GBP: [{ date: '2026-11-05', rate: '1.71' }],
    })

    const { ids } = ok(
      await fetchRates(ctx, {
        days: [day('2026-11-05'), day('2026-11-05', 'GBP'), day('2026-11-06')],
      }),
    )

    expect(ids).toEqual([
      rateId({ date: '2026-11-05', from: 'JPY', to: 'CAD', origin: SYSTEM }),
      rateId({ date: '2026-11-05', from: 'GBP', to: 'CAD', origin: SYSTEM }),
      rateId({ date: '2026-11-06', from: 'JPY', to: 'CAD', origin: SYSTEM }),
    ])
  })

  test('leaves the rate I typed for that day as it was', async () => {
    const { ctx, stored } = setup({ GBP: [{ date: '2026-11-05', rate: '1.80' }] })
    const { id } = ok(writeRate(ctx, { date: '2026-11-05', currency: 'GBP', rate: '1.72' }))
    const before = stored(id)

    await fetchRates(ctx, { days: [day('2026-11-05', 'GBP')] })

    expect(stored(id)).toEqual(before)
  })

  test("a fetched rate marks the week's spend an estimate", async () => {
    const { ctx, gbpSpend, week } = setup({ GBP: [{ date: '2026-11-05', rate: '1.80' }] })
    gbpSpend()
    expect(week().spent[0]?.mark).toBe('missing')

    await fetchRates(ctx, { days: [day('2026-11-05', 'GBP')] })

    expect(week().spent[0]?.mark).toBe('estimate')
  })

  test('one undo takes every rate the fetch wrote', async () => {
    const { ctx, stored } = setup({
      JPY: [{ date: '2026-11-05', rate: '0.0091' }],
      GBP: [{ date: '2026-11-05', rate: '1.71' }],
    })
    const { ids } = ok(
      await fetchRates(ctx, { days: [day('2026-11-05'), day('2026-11-05', 'GBP')] }),
    )

    undoLast(ctx)

    for (const id of ids) expect(stored(id).deletedAt).not.toBeNull()
  })

  test('one redo puts them back', async () => {
    const { ctx, stored } = setup({
      JPY: [{ date: '2026-11-05', rate: '0.0091' }],
      GBP: [{ date: '2026-11-05', rate: '1.71' }],
    })
    const { ids } = ok(
      await fetchRates(ctx, { days: [day('2026-11-05'), day('2026-11-05', 'GBP')] }),
    )
    undoLast(ctx)

    redoLast(ctx)

    for (const id of ids) expect(stored(id).deletedAt).toBeNull()
  })

  test('one step names how many rates it fetched', async () => {
    const { ctx } = setup({
      JPY: [{ date: '2026-11-05', rate: '0.0091' }],
      GBP: [{ date: '2026-11-05', rate: '1.71' }],
    })
    await fetchRates(ctx, { days: [day('2026-11-05'), day('2026-11-05', 'GBP')] })

    expect(undoItems(ctx.history, { undo: false, redo: false }).undo.label).toBe(
      'Undo 2 fetched rates',
    )
  })

  test("a fetch again after an undo keeps the tombstone's origin", async () => {
    const book: Record<string, readonly PublishedRate[] | null> = {
      JPY: [{ date: '2026-11-05', rate: '0.0091' }],
    }
    const { ctx, stored, later } = setup(book)
    const first = ok(await fetchRates(ctx, { days: [day('2026-11-05')] })).ids[0] as string
    undoLast(ctx)
    later()
    book.JPY = [{ date: '2026-11-05', rate: '0.0093' }]

    const again = ok(await fetchRates(ctx, { days: [day('2026-11-05')] })).ids[0] as string

    expect(again).toBe(first)
    expect(stored(again)).toMatchObject({
      rate: '0.0093',
      deletedAt: null,
      origin: { createdAt: NOW },
    })
  })

  test('an undo of fetched rates leaves the window where it is', async () => {
    const { ctx } = setup({
      JPY: [{ date: '2026-11-05', rate: '0.0091' }],
      GBP: [{ date: '2026-11-05', rate: '1.71' }],
    })
    await fetchRates(ctx, { days: [day('2026-11-05'), day('2026-11-05', 'GBP')] })

    expect(undoLast(ctx)).toEqual({ ok: true, value: { spends: [], accounts: [] } })
  })

  test('nothing is written until the last wait is over', async () => {
    const { ctx, count, hold } = setup({ JPY: [{ date: '2026-11-05', rate: '0.0091' }] })
    const release = hold()

    const fetching = fetchRates(ctx, { days: [day('2026-11-05')] })
    expect(count('rates')).toBe(0)
    release()
    await fetching

    expect(count('rates')).toBe(1)
  })

  test('the schema refuses a day and currency twice', () => {
    const twice = { days: [day('2026-11-05'), day('2026-11-05')] }

    expect(rateInputs['rate.fetch'].safeParse(twice).success).toBe(false)
  })

  test('the schema takes two days of one currency', () => {
    const days = { days: [day('2026-11-05'), day('2026-11-06')] }

    expect(rateInputs['rate.fetch'].safeParse(days).success).toBe(true)
  })

  test('the schema refuses no days', () => {
    expect(rateInputs['rate.fetch'].safeParse({ days: [] }).success).toBe(false)
  })

  test('the schema takes 200 days', () => {
    expect(rateInputs['rate.fetch'].safeParse({ days: manyDays(200) }).success).toBe(true)
  })

  test('the schema refuses 201 days', () => {
    expect(rateInputs['rate.fetch'].safeParse({ days: manyDays(201) }).success).toBe(false)
  })
})

/** `count` days of JPY, from 1 January 2026, each once. */
const manyDays = (count: number) =>
  Array.from({ length: count }, (_, i) => day(addDays('2026-01-01', i)))

describe('a fetch that missed', () => {
  test('a currency the service refused misses its day, and the other is written', async () => {
    const { ctx } = setup({ JPY: [{ date: '2026-11-05', rate: '0.0091' }], GBP: null })

    const { missed } = ok(
      await fetchRates(ctx, { days: [day('2026-11-05'), day('2026-11-05', 'GBP')] }),
    )

    expect(missed).toEqual([
      { date: '2026-11-05', currency: 'GBP', why: 'RATES_NOT_FETCHED', offer: null },
    ])
  })

  test('and the day that came is written', async () => {
    const { ctx, count } = setup({ JPY: [{ date: '2026-11-05', rate: '0.0091' }], GBP: null })

    const { ids } = ok(
      await fetchRates(ctx, { days: [day('2026-11-05'), day('2026-11-05', 'GBP')] }),
    )

    expect(ids).toEqual([rateId({ date: '2026-11-05', from: 'JPY', to: 'CAD', origin: SYSTEM })])
    expect(count('rates')).toBe(1)
  })

  test.each([
    [null, 'RATES_NOT_FETCHED'],
    ['unread', 'RATES_UNREADABLE'],
  ] as const)('a refused ask misses its day, %s', async (answer, why) => {
    const { ctx } = setup({ JPY: [{ date: '2026-11-05', rate: '0.0091' }], GBP: answer })

    const { missed } = ok(
      await fetchRates(ctx, { days: [day('2026-11-05'), day('2026-11-05', 'GBP')] }),
    )

    expect(missed).toEqual([{ date: '2026-11-05', currency: 'GBP', why, offer: null }])
  })

  test('an answer the service never gave is ok, every day missed in the days’ order', async () => {
    const { ctx } = setup({ GBP: null, JPY: null })

    expect(await fetchRates(ctx, { days: [day('2026-11-05', 'GBP'), day('2026-11-05')] })).toEqual({
      ok: true,
      value: {
        ids: [],
        fetched: [],
        missed: [
          { date: '2026-11-05', currency: 'GBP', why: 'RATES_NOT_FETCHED', offer: null },
          { date: '2026-11-05', currency: 'JPY', why: 'RATES_NOT_FETCHED', offer: null },
        ],
      },
    })
  })

  test('and nothing was written', async () => {
    const { ctx, count } = setup({ GBP: null, JPY: null })

    await fetchRates(ctx, { days: [day('2026-11-05', 'GBP'), day('2026-11-05')] })

    expect(count('rates')).toBe(0)
  })

  test('a fetch that wrote nothing adds no step', async () => {
    const { ctx } = setup({ GBP: null, JPY: null })
    ok(writeRate(ctx, { date: '2026-11-04', currency: 'GBP', rate: '1.72' }))

    await fetchRates(ctx, { days: [day('2026-11-05', 'GBP'), day('2026-11-05')] })

    expect(undoItems(ctx.history, { undo: false, redo: false }).undo.label).toBe(
      'Undo GBP rate for 2026-11-04',
    )
  })

  test('missed lists the days in the order they came, across currencies', async () => {
    const { ctx } = setup({ GBP: null, JPY: [] })

    const { missed } = ok(
      await fetchRates(ctx, {
        days: [day('2026-11-05', 'GBP'), day('2026-11-03'), day('2026-11-03', 'GBP')],
      }),
    )

    expect(missed.map((one) => `${one.date} ${one.currency}`)).toEqual([
      '2026-11-05 GBP',
      '2026-11-03 JPY',
      '2026-11-03 GBP',
    ])
  })

  test('a day takes only a rate published in the week before it', async () => {
    const { ctx, stored } = setup({ JPY: [{ date: '2026-10-29', rate: '0.0089' }] })

    const { ids, missed } = ok(
      await fetchRates(ctx, { days: [day('2026-11-01'), day('2026-11-20')] }),
    )

    const doc = stored(ids[0] as string)
    expect([doc.date, doc.rate]).toEqual(['2026-11-01', '0.0089'])
    expect(missed).toEqual([{ date: '2026-11-20', currency: 'JPY', why: 'none', offer: null }])
  })

  test('the last day is asked only for a currency with nothing in its week', async () => {
    const { ctx, lastDays } = setup({ JPY: [{ date: '2026-11-05', rate: '0.0091' }] })

    await fetchRates(ctx, { days: [day('2026-11-05')] })

    expect(lastDays).toEqual([])
  })

  test('a day the service has nothing for, before its last day, offers that last rate', async () => {
    const { ctx } = setup({ JPY: [{ date: '2022-02-28', rate: '0.0091' }] }, { JPY: '2022-02-28' })

    const { missed } = ok(await fetchRates(ctx, { days: [day('2026-11-05')] }))

    expect(missed).toEqual([
      {
        date: '2026-11-05',
        currency: 'JPY',
        why: 'none',
        offer: { date: '2022-02-28', rate: '0.0091' },
      },
    ])
  })

  test('the offer is written by nothing', async () => {
    const { ctx, count } = setup(
      { JPY: [{ date: '2022-02-28', rate: '0.0091' }] },
      { JPY: '2022-02-28' },
    )

    await fetchRates(ctx, { days: [day('2026-11-05')] })

    expect(count('rates')).toBe(0)
  })

  test('the last day, then the rate on it, are asked for the currency', async () => {
    const { ctx, asks, lastDays } = setup(
      { JPY: [{ date: '2022-02-28', rate: '0.0091' }] },
      { JPY: '2022-02-28' },
    )

    await fetchRates(ctx, { days: [day('2026-11-05')] })

    expect(lastDays).toEqual([{ from: 'JPY', to: 'CAD' }])
    expect(asks.at(-1)).toEqual({
      from: 'JPY',
      to: 'CAD',
      start: '2022-02-28',
      end: '2022-02-28',
    })
  })

  test('two days with nothing in their weeks share one last day and one rate', async () => {
    const { ctx, asks, lastDays } = setup(
      { JPY: [{ date: '2022-02-28', rate: '0.0091' }] },
      { JPY: '2022-02-28' },
    )

    const { missed } = ok(await fetchRates(ctx, { days: [day('2026-11-03'), day('2026-11-05')] }))

    expect(lastDays).toHaveLength(1)
    expect(asks).toHaveLength(2)
    expect(missed.map((one) => one.offer)).toEqual([
      { date: '2022-02-28', rate: '0.0091' },
      { date: '2022-02-28', rate: '0.0091' },
    ])
  })

  test('an end eight days before the day is offered', async () => {
    const { ctx } = setup({ JPY: [{ date: '2026-10-28', rate: '0.0089' }] }, { JPY: '2026-10-28' })

    const { missed } = ok(await fetchRates(ctx, { days: [day('2026-11-05')] }))

    expect(missed[0]?.offer).toEqual({ date: '2026-10-28', rate: '0.0089' })
  })

  test('a currency with no last day is missed, with no offer', async () => {
    const { ctx } = setup({ JPY: [] })

    const { missed } = ok(await fetchRates(ctx, { days: [day('2026-11-05')] }))

    expect(missed).toEqual([{ date: '2026-11-05', currency: 'JPY', why: 'none', offer: null }])
  })

  test('and its week is the only ask', async () => {
    const { ctx, asks } = setup({ JPY: [] })

    await fetchRates(ctx, { days: [day('2026-11-05')] })

    expect(asks).toHaveLength(1)
  })

  test('an end after the day is no offer', async () => {
    const { ctx } = setup({ JPY: [{ date: '2026-11-20', rate: '0.0095' }] }, { JPY: '2026-11-20' })

    const { missed } = ok(await fetchRates(ctx, { days: [day('2026-11-05')] }))

    expect(missed).toEqual([{ date: '2026-11-05', currency: 'JPY', why: 'none', offer: null }])
  })

  test('an end after the day asks nothing more', async () => {
    const { ctx, asks } = setup({ JPY: [] }, { JPY: '2026-11-20' })

    await fetchRates(ctx, { days: [day('2026-11-05')] })

    expect(asks).toHaveLength(1)
  })

  test('a last day with no rate on it is no offer', async () => {
    const { ctx } = setup({ JPY: [{ date: '2022-02-25', rate: '0.0089' }] }, { JPY: '2022-02-28' })

    const { missed } = ok(await fetchRates(ctx, { days: [day('2026-11-05')] }))

    expect(missed).toEqual([{ date: '2026-11-05', currency: 'JPY', why: 'none', offer: null }])
  })

  test('asks the service for the last day into the home currency the ledger chose', async () => {
    const { ctx, asks, lastDays } = setup({ GBP: [] }, { GBP: '2022-02-28' })
    ok(chooseHome(ctx, { currency: 'EUR' }))

    await fetchRates(ctx, { days: [day('2026-11-05', 'GBP')] })

    expect(lastDays).toEqual([{ from: 'GBP', to: 'EUR' }])
    expect(asks.map((ask) => ask.to)).toEqual(['EUR', 'EUR'])
  })

  test('a refused last day misses the day with its code', async () => {
    const { ctx } = setup({ JPY: [] }, { JPY: 'refused' })

    const { missed } = ok(await fetchRates(ctx, { days: [day('2026-11-05')] }))

    expect(missed).toEqual([
      { date: '2026-11-05', currency: 'JPY', why: 'RATES_NOT_FETCHED', offer: null },
    ])
  })

  test('with last, the offer’s day is written at its rate, from the service', async () => {
    const { ctx, stored } = setup(
      { JPY: [{ date: '2022-02-28', rate: '0.0091' }] },
      { JPY: '2022-02-28' },
    )

    const { ids } = ok(await fetchRates(ctx, { days: [day('2026-11-05')], last: true }))
    const doc = stored(ids[0] as string)

    expect({
      date: doc.date,
      rate: doc.rate,
      published: doc.published,
      origin: doc.origin.source,
    }).toEqual({
      date: '2026-11-05',
      rate: '0.0091',
      published: '2022-02-28',
      origin: 'system',
    })
  })

  test('and nothing is missed', async () => {
    const { ctx } = setup({ JPY: [{ date: '2022-02-28', rate: '0.0091' }] }, { JPY: '2022-02-28' })

    const { missed } = ok(await fetchRates(ctx, { days: [day('2026-11-05')], last: true }))

    expect(missed).toEqual([])
  })

  test('with last, a day its week covered still takes that rate', async () => {
    const { ctx, stored } = setup({ JPY: [{ date: '2026-11-04', rate: '0.0092' }] })

    const { ids } = ok(await fetchRates(ctx, { days: [day('2026-11-05')], last: true }))
    const doc = stored(ids[0] as string)

    expect([doc.rate, doc.published]).toEqual(['0.0092', '2026-11-04'])
  })

  test('and no last day is asked for it', async () => {
    const { ctx, lastDays } = setup({ JPY: [{ date: '2026-11-04', rate: '0.0092' }] })

    await fetchRates(ctx, { days: [day('2026-11-05')], last: true })

    expect(lastDays).toEqual([])
  })

  test('one fetched rate is one step', async () => {
    const { ctx } = setup({ JPY: [{ date: '2022-02-28', rate: '0.0091' }] }, { JPY: '2022-02-28' })
    await fetchRates(ctx, { days: [day('2026-11-05')], last: true })

    expect(undoItems(ctx.history, { undo: false, redo: false }).undo.label).toBe(
      'Undo 1 fetched rate',
    )
  })

  test('a rate fetched from an older day marks the week an estimate', async () => {
    const { ctx, week } = setup(
      { JPY: [{ date: '2022-02-28', rate: '0.0091' }] },
      { JPY: '2022-02-28' },
    )
    const wallet = ok(addAccount(ctx, { name: 'cash:jpy', kind: 'cash', currency: 'JPY' })).id
    ok(
      writeSpend(ctx, {
        amount: '1500',
        description: '',
        to: { category: 'food' },
        from: wallet,
        date: '2026-11-05',
      }),
    )
    expect(week().spent[0]?.mark).toBe('missing')

    await fetchRates(ctx, { days: [day('2026-11-05')], last: true })

    expect(week().spent[0]?.mark).toBe('estimate')
  })

  test('with last, two missed days of a currency are both written', async () => {
    const { ctx, stored } = setup(
      { JPY: [{ date: '2022-02-28', rate: '0.0091' }] },
      { JPY: '2022-02-28' },
    )

    const { ids } = ok(
      await fetchRates(ctx, { days: [day('2026-11-03'), day('2026-11-05')], last: true }),
    )

    expect(
      ids.map((id) => {
        const doc = stored(id)
        return [doc.date, doc.rate, doc.published]
      }),
    ).toEqual([
      ['2026-11-03', '0.0091', '2022-02-28'],
      ['2026-11-05', '0.0091', '2022-02-28'],
    ])
  })

  test('nothing is written until the last day has answered', async () => {
    const { ctx, count, hold, lastDays } = setup(
      { JPY: [{ date: '2026-11-05', rate: '0.0091' }] },
      { GBP: '2022-02-28' },
    )
    const release = hold('lastDay')

    const fetching = fetchRates(ctx, { days: [day('2026-11-05'), day('2026-11-05', 'GBP')] })
    await expect.poll(() => lastDays.length).toBe(1)
    expect(count('rates')).toBe(0)

    release()
    ok(await fetching)
    expect(count('rates')).toBe(1)
  })

  test('the schema takes last with the days', () => {
    const last = { days: [day('2026-11-05')], last: true }

    expect(rateInputs['rate.fetch'].safeParse(last).success).toBe(true)
  })

  test('the schema refuses last false', () => {
    const notLast = { days: [day('2026-11-05')], last: false }

    expect(rateInputs['rate.fetch'].safeParse(notLast).success).toBe(false)
  })
})

describe('a fetch refused before anything is sent', () => {
  test('a code that is no currency is refused before anything is sent', async () => {
    const { ctx } = setup()

    expect(await fetchRates(ctx, { days: [day('2026-11-05', 'XYZ')] })).toEqual(
      failure('UNSUPPORTED_CURRENCY', { currency: 'XYZ' }),
    )
  })

  test('the home currency is refused', async () => {
    const { ctx } = setup()

    expect(await fetchRates(ctx, { days: [day('2026-11-05', 'CAD')] })).toEqual(
      failure('RATE_SAME_CURRENCY', { currency: 'CAD' }),
    )
  })

  test('a day that is no day is refused', async () => {
    const { ctx } = setup()

    expect(await fetchRates(ctx, { days: [day('2026-02-30')] })).toEqual(
      failure('DATE_INVALID', { date: '2026-02-30' }),
    )
  })

  test.each([
    ['XYZ', '2026-11-05'],
    ['CAD', '2026-11-05'],
    ['JPY', '2026-02-30'],
  ])('%s on %s is never sent', async (currency, date) => {
    const { ctx, asks } = setup({ [currency]: [] })

    await fetchRates(ctx, { days: [day(date, currency)] })

    expect(asks).toEqual([])
  })

  test('with no home, a fetch is refused before anything is sent', async () => {
    const { ctx, asks } = setup()
    ok(chooseHome(ctx, { currency: null }))

    expect(await fetchRates(ctx, { days: [day('2026-11-05')] })).toEqual(failure('HOME_NOT_CHOSEN'))
    expect(asks).toEqual([])
  })
})

describe('fetching through the edge', () => {
  test('rate.fetch answers a Promise', async () => {
    const { ctx } = setup({ JPY: [{ date: '2026-11-05', rate: '0.0091' }] })
    const { log } = aLog()

    const answer = runCommand(ctx, 'rate.fetch', { days: [day('2026-11-05')] }, log)

    expect(answer).toBeInstanceOf(Promise)
    await answer
  })

  test('and the rate it fetched crosses as ok', async () => {
    const { ctx } = setup({ JPY: [{ date: '2026-11-05', rate: '0.0091' }] })
    const { log } = aLog()

    const answer = await runCommand(ctx, 'rate.fetch', { days: [day('2026-11-05')] }, log)

    expect(answer).toEqual({
      ok: true,
      value: {
        ids: [rateId({ date: '2026-11-05', from: 'JPY', to: 'CAD', origin: SYSTEM })],
        fetched: [{ date: '2026-11-05', currency: 'JPY', rate: '0.0091', published: '2026-11-05' }],
        missed: [],
      },
    })
  })

  test('its log line holds no day or currency', async () => {
    const { ctx } = setup({ JPY: [{ date: '2026-11-05', rate: '0.0091' }] })
    const { log, info, error } = aLog()

    await runCommand(ctx, 'rate.fetch', { days: [day('2026-11-05')] }, log)

    expect([...info, ...error].filter((line) => /JPY|2026-11-05/.test(line))).toEqual([])
  })

  test('a fetch that missed logs no day or currency', async () => {
    const { ctx } = setup({ JPY: null })
    const { log, info, error } = aLog()

    await runCommand(ctx, 'rate.fetch', { days: [day('2026-11-05')] }, log)

    expect([...info, ...error].filter((line) => /JPY|2026-11-05/.test(line))).toEqual([])
  })

  test('a fetch that missed logs no error', async () => {
    const { ctx } = setup({ JPY: null })
    const { log, error } = aLog()

    await runCommand(ctx, 'rate.fetch', { days: [day('2026-11-05')] }, log)

    expect(error).toEqual([])
  })
})

describe('the rates a fetch answers it wrote', () => {
  test('a day fetched answers its rate, one of its currency in home, published that day', async () => {
    const { ctx } = setup({ JPY: [{ date: '2026-11-05', rate: '0.0091' }] })

    const { fetched } = ok(await fetchRates(ctx, { days: [day('2026-11-05')] }))

    expect(fetched).toEqual([
      { date: '2026-11-05', currency: 'JPY', rate: '0.0091', published: '2026-11-05' },
    ])
  })

  test('a Saturday answers the rate published the Friday before, and that Friday', async () => {
    const { ctx } = setup({ JPY: [{ date: '2026-11-06', rate: '0.0092' }] })

    const { fetched } = ok(await fetchRates(ctx, { days: [day('2026-11-07')] }))

    expect(fetched).toEqual([
      { date: '2026-11-07', currency: 'JPY', rate: '0.0092', published: '2026-11-06' },
    ])
  })

  test('with last, the offer’s day answers the older rate and the day it was published', async () => {
    const { ctx } = setup({ JPY: [{ date: '2022-02-28', rate: '0.0091' }] }, { JPY: '2022-02-28' })

    const { fetched } = ok(await fetchRates(ctx, { days: [day('2026-11-05')], last: true }))

    expect(fetched).toEqual([
      { date: '2026-11-05', currency: 'JPY', rate: '0.0091', published: '2022-02-28' },
    ])
  })

  test('a day missed is not among them', async () => {
    const { ctx } = setup({ JPY: [{ date: '2026-11-05', rate: '0.0091' }], GBP: null })

    const { fetched } = ok(
      await fetchRates(ctx, { days: [day('2026-11-05'), day('2026-11-05', 'GBP')] }),
    )

    expect(fetched.map((one) => `${one.date} ${one.currency}`)).toEqual(['2026-11-05 JPY'])
  })

  test('they come in the order the days did, across currencies, as the ids do', async () => {
    const { ctx } = setup({
      GBP: [
        { date: '2026-11-03', rate: '1.71' },
        { date: '2026-11-05', rate: '1.72' },
      ],
      JPY: [{ date: '2026-11-03', rate: '0.0091' }],
    })

    const { fetched } = ok(
      await fetchRates(ctx, {
        days: [day('2026-11-05', 'GBP'), day('2026-11-03'), day('2026-11-03', 'GBP')],
      }),
    )

    expect(fetched.map((one) => `${one.date} ${one.currency}`)).toEqual([
      '2026-11-05 GBP',
      '2026-11-03 JPY',
      '2026-11-03 GBP',
    ])
  })
})

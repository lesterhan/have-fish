import { addDays } from '@have-fish/core/calendar-date'
import type { RateDoc } from '@have-fish/core/documents'
import { failure } from '@have-fish/core/outcome'
import { describe, expect, test } from 'vitest'
import { rateInputs } from '../../../shared/commands'
import { runCommand } from '../../commands/run'
import type { Context } from '../../context'
import { MANUAL, NOW, ok } from '../../ledger/fixtures'
import { rateId } from '../../ledger/rate-id'
import { getDocument } from '../../ledger/store'
import { undoItems } from '../../undo/menu'
import { redoLast, undoLast } from '../../undo/steps'
import { chooseHome } from '../home/home'
import { fetchRates, removeRate, writeAllRates, writeRate } from './rates'
import { aLog, day, refusal, setup } from './rates.fixtures'

/** A UUID no rate in these tests has. */
const NOWHERE = '00000000-0000-4000-8000-000000000001'

describe('writing a rate', () => {
  test('writes the rate I typed for its day, into the home currency', () => {
    const { ctx, stored } = setup()

    const { id } = ok(writeRate(ctx, { date: '2026-11-05', currency: 'GBP', rate: '1.72' }))

    expect(stored(id)).toEqual<RateDoc>({
      type: 'rate',
      id,
      date: '2026-11-05',
      from: 'GBP',
      to: 'CAD',
      rate: '1.72',
      published: null,
      deletedAt: null,
      origin: { source: 'manual', createdAt: NOW, deviceId: ctx.ledger.meta.deviceId },
    })
  })

  test('writes the rate into the home currency the ledger chose', () => {
    const { ctx, stored } = setup()
    ok(chooseHome(ctx, { currency: 'EUR' }))

    const { id } = ok(writeRate(ctx, { date: '2026-11-05', currency: 'GBP', rate: '1.17' }))

    expect(stored(id).to).toBe('EUR')
  })

  test("takes the id from the rate's source, day and pair", () => {
    const { ctx } = setup()

    const { id } = ok(writeRate(ctx, { date: '2026-11-05', currency: 'GBP', rate: '1.72' }))

    expect(id).toBe(rateId({ date: '2026-11-05', from: 'GBP', to: 'CAD', origin: MANUAL }))
  })

  test('keeps the rate as I typed it, a trailing zero and all', () => {
    const { ctx, stored } = setup()

    const { id } = ok(writeRate(ctx, { date: '2026-11-05', currency: 'GBP', rate: '1.50' }))

    expect(stored(id).rate).toBe('1.50')
  })

  test('drops the space around the rate I typed', () => {
    const { ctx, stored } = setup()

    const { id } = ok(writeRate(ctx, { date: '2026-11-05', currency: 'GBP', rate: ' 1.72 ' }))

    expect(stored(id).rate).toBe('1.72')
  })

  test('writes a rate I typed with no whole part with its 0', () => {
    const { ctx, stored } = setup()

    const { id } = ok(writeRate(ctx, { date: '2026-11-05', currency: 'GBP', rate: '.72' }))

    expect(stored(id).rate).toBe('0.72')
  })

  test("is a new version of the day's rate when I type it again", () => {
    const { ctx, stored, count } = setup()

    const { id } = ok(writeRate(ctx, { date: '2026-11-05', currency: 'GBP', rate: '1.71' }))
    ok(writeRate(ctx, { date: '2026-11-05', currency: 'GBP', rate: '1.72' }))

    expect(count('rates')).toBe(1)
    expect(stored(id).rate).toBe('1.72')
  })

  test('keeps the origin the day first got when I type it again later', () => {
    const { ctx, stored, later } = setup()

    const { id } = ok(writeRate(ctx, { date: '2026-11-05', currency: 'GBP', rate: '1.71' }))
    later()
    ok(writeRate(ctx, { date: '2026-11-05', currency: 'GBP', rate: '1.72' }))

    expect(stored(id).rate).toBe('1.72')
    expect(stored(id).origin.createdAt).toBe(NOW)
  })

  test('is a document of its own on another day', () => {
    const { ctx, count } = setup()

    const first = ok(writeRate(ctx, { date: '2026-11-05', currency: 'GBP', rate: '1.71' })).id
    const second = ok(writeRate(ctx, { date: '2026-11-06', currency: 'GBP', rate: '1.72' })).id

    expect(count('rates')).toBe(2)
    expect(first).not.toBe(second)
  })

  test('converts the week at the rate I typed on its day', () => {
    const { ctx, week, gbpSpend } = setup()
    const id = gbpSpend()

    ok(writeRate(ctx, { date: '2026-11-05', currency: 'GBP', rate: '1.72' }))

    expect(week().spent).toEqual([
      {
        id,
        category: 'food',
        amount: '7.22',
        mark: 'mine',
        used: { date: '2026-11-05', currency: 'GBP', rate: '1.72' },
      },
    ])
  })
})

describe('writing a rate from home', () => {
  test('writes the rate as typed, from home into the currency', () => {
    const { ctx, stored } = setup()

    const { id } = ok(
      writeRate(ctx, { date: '2026-11-05', currency: 'GBP', rate: '0.58', fromHome: true }),
    )

    expect(stored(id)).toEqual<RateDoc>({
      type: 'rate',
      id,
      date: '2026-11-05',
      from: 'CAD',
      to: 'GBP',
      rate: '0.58',
      published: null,
      deletedAt: null,
      origin: { source: 'manual', createdAt: NOW, deviceId: ctx.ledger.meta.deviceId },
    })
  })

  test("takes the id of the day's typed rate into home", () => {
    const { ctx } = setup()

    const { id } = ok(
      writeRate(ctx, { date: '2026-11-05', currency: 'GBP', rate: '0.58', fromHome: true }),
    )

    expect(id).toBe(rateId({ date: '2026-11-05', from: 'GBP', to: 'CAD', origin: MANUAL }))
  })

  test("the day's rate typed the other way round is one document, its origin kept", () => {
    const { ctx, stored, later } = setup()

    const first = ok(writeRate(ctx, { date: '2026-11-05', currency: 'GBP', rate: '1.72' }))
    later()
    const second = ok(
      writeRate(ctx, { date: '2026-11-05', currency: 'GBP', rate: '0.58', fromHome: true }),
    )

    expect(second.id).toBe(first.id)
    expect(stored(first.id)).toMatchObject({
      from: 'CAD',
      to: 'GBP',
      rate: '0.58',
      origin: { createdAt: NOW },
    })
  })

  test('undoing the change puts the rate back as it was stored', () => {
    const { ctx, stored, later } = setup()

    const first = ok(writeRate(ctx, { date: '2026-11-05', currency: 'GBP', rate: '1.72' }))
    later()
    ok(writeRate(ctx, { date: '2026-11-05', currency: 'GBP', rate: '0.58', fromHome: true }))

    undoLast(ctx)

    expect(stored(first.id)).toMatchObject({ from: 'GBP', to: 'CAD', rate: '1.72' })
  })

  test('converts the week at the rate typed from home', () => {
    const { ctx, week, gbpSpend } = setup()
    const id = gbpSpend()

    ok(writeRate(ctx, { date: '2026-11-05', currency: 'GBP', rate: '0.5', fromHome: true }))

    expect(week().spent).toEqual([
      {
        id,
        category: 'food',
        amount: '8.40',
        mark: 'mine',
        used: { date: '2026-11-05', currency: 'GBP', rate: '2' },
      },
    ])
  })

  test('writes from the home the ledger chose', () => {
    const { ctx, stored } = setup()
    ok(chooseHome(ctx, { currency: 'EUR' }))

    const { id } = ok(
      writeRate(ctx, { date: '2026-11-05', currency: 'GBP', rate: '0.86', fromHome: true }),
    )

    expect(stored(id).from).toBe('EUR')
    expect(stored(id).to).toBe('GBP')
  })

  test('fromHome is true or absent, never false', () => {
    const input = { date: '2026-11-05', currency: 'GBP', rate: '1.72' }

    expect(rateInputs['rate.write'].safeParse({ ...input, fromHome: false }).success).toBe(false)
    expect(rateInputs['rate.write'].safeParse({ ...input, fromHome: true }).success).toBe(true)
    expect(rateInputs['rate.write'].safeParse(input).success).toBe(true)
  })
})

describe('a rate the ledger refuses', () => {
  test('is text that is not a rate, said with what it got', () => {
    const { ctx } = setup()

    expect(refusal(writeRate(ctx, { date: '2026-11-05', currency: 'GBP', rate: '1.7x' }))).toEqual({
      code: 'RATE_INVALID',
      details: { rate: '1.7x' },
    })
  })

  test('writes nothing', () => {
    const { ctx, count } = setup()

    expect(
      refusal(writeRate(ctx, { date: '2026-11-05', currency: 'GBP', rate: '1.7x' })),
    ).toMatchObject({ code: 'RATE_INVALID' })

    expect(count('rates')).toBe(0)
  })

  test('is a negative rate', () => {
    const { ctx } = setup()

    expect(refusal(writeRate(ctx, { date: '2026-11-05', currency: 'GBP', rate: '-1.72' }))).toEqual(
      { code: 'RATE_INVALID', details: { rate: '-1.72' } },
    )
  })

  test('is an exponent', () => {
    const { ctx } = setup()

    expect(refusal(writeRate(ctx, { date: '2026-11-05', currency: 'GBP', rate: '1e2' }))).toEqual({
      code: 'RATE_INVALID',
      details: { rate: '1e2' },
    })
  })

  test('is an empty rate', () => {
    const { ctx } = setup()

    expect(refusal(writeRate(ctx, { date: '2026-11-05', currency: 'GBP', rate: '' }))).toEqual({
      code: 'RATE_INVALID',
      details: { rate: '' },
    })
  })

  test('is zero', () => {
    const { ctx } = setup()

    expect(refusal(writeRate(ctx, { date: '2026-11-05', currency: 'GBP', rate: '0' }))).toEqual({
      code: 'RATE_INVALID',
      details: { rate: '0' },
    })
  })

  test('is the home currency as its own pair, and writes nothing', () => {
    const { ctx, count } = setup()

    expect(refusal(writeRate(ctx, { date: '2026-11-05', currency: 'CAD', rate: '1.72' }))).toEqual({
      code: 'RATE_SAME_CURRENCY',
      details: { currency: 'CAD' },
    })
    expect(count('rates')).toBe(0)
  })

  test('is a currency the app does not hold, and writes nothing', () => {
    const { ctx, count } = setup()

    expect(refusal(writeRate(ctx, { date: '2026-11-05', currency: 'XYZ', rate: '1.72' }))).toEqual({
      code: 'UNSUPPORTED_CURRENCY',
      details: { currency: 'XYZ' },
    })
    expect(count('rates')).toBe(0)
  })

  test('is a day that is no day, and writes nothing', () => {
    const { ctx, count } = setup()

    expect(
      refusal(writeRate(ctx, { date: '2026-02-30', currency: 'GBP', rate: '1.72' })),
    ).toMatchObject({ code: 'DATE_INVALID' })
    expect(count('rates')).toBe(0)
  })
})

describe('undoing a rate', () => {
  test('takes the rate out', () => {
    const { ctx, stored } = setup()

    const { id } = ok(writeRate(ctx, { date: '2026-11-05', currency: 'GBP', rate: '1.72' }))
    undoLast(ctx)

    expect(stored(id).deletedAt).not.toBeNull()
  })

  test('takes the rate out, and the week counts the spend as missing', () => {
    const { ctx, week, gbpSpend } = setup()
    const id = gbpSpend()
    ok(writeRate(ctx, { date: '2026-11-05', currency: 'GBP', rate: '1.72' }))

    undoLast(ctx)

    expect(week().spent).toEqual([
      {
        id,
        category: 'food',
        amount: '0.00',
        mark: 'missing',
        guess: { date: '2026-11-05', currency: 'GBP', from: null },
        uncounted: { amount: '4.20', currency: 'GBP' },
      },
    ])
  })

  test('puts the rate back on redo', () => {
    const { ctx, stored } = setup()

    const { id } = ok(writeRate(ctx, { date: '2026-11-05', currency: 'GBP', rate: '1.72' }))
    undoLast(ctx)
    expect(stored(id).deletedAt).not.toBeNull()

    redoLast(ctx)

    expect(stored(id).rate).toBe('1.72')
    expect(stored(id).deletedAt).toBeNull()
  })

  test('from a second rate on the day puts the first back', () => {
    const { ctx, stored } = setup()

    const { id } = ok(writeRate(ctx, { date: '2026-11-05', currency: 'GBP', rate: '1.71' }))
    ok(writeRate(ctx, { date: '2026-11-05', currency: 'GBP', rate: '1.72' }))
    expect(stored(id).rate).toBe('1.72')

    undoLast(ctx)

    expect(stored(id).rate).toBe('1.71')
    expect(stored(id).deletedAt).toBeNull()
  })

  test("then a rate typed again keeps the tombstone's origin", () => {
    const { ctx, stored, later } = setup()

    const { id } = ok(writeRate(ctx, { date: '2026-11-05', currency: 'GBP', rate: '1.72' }))
    undoLast(ctx)
    later()

    ok(writeRate(ctx, { date: '2026-11-05', currency: 'GBP', rate: '1.73' }))

    expect(stored(id).rate).toBe('1.73')
    expect(stored(id).deletedAt).toBeNull()
  })

  test('records no step for a refused rate', () => {
    const { ctx } = setup()

    ok(writeRate(ctx, { date: '2026-11-05', currency: 'GBP', rate: '1.71' }))
    expect(
      refusal(writeRate(ctx, { date: '2026-11-06', currency: 'GBP', rate: '1.7x' })),
    ).toMatchObject({ code: 'RATE_INVALID' })

    expect(undoItems(ctx.history, { undo: false, redo: false }).undo.label).toBe(
      'Undo GBP rate for 2026-11-05',
    )
  })

  test('leaves the window where it is', () => {
    const { ctx, stored } = setup()

    const { id } = ok(writeRate(ctx, { date: '2026-11-05', currency: 'GBP', rate: '1.72' }))
    const moved = undoLast(ctx)
    expect(stored(id).deletedAt).not.toBeNull()

    expect(moved).toEqual({ ok: true, value: { spends: [], accounts: [] } })
  })

  test('names the step for the rate', () => {
    const { ctx } = setup()

    ok(writeRate(ctx, { date: '2026-11-05', currency: 'GBP', rate: '1.72' }))

    expect(undoItems(ctx.history, { undo: false, redo: false }).undo.label).toBe(
      'Undo GBP rate for 2026-11-05',
    )
  })
})

describe('removing a rate', () => {
  /** The 1.72 GBP rate typed for 5 November, its id, and the document as it was stored. */
  const typedGbp = (ctx: Context, stored: (id: string) => RateDoc) => {
    const { id } = ok(writeRate(ctx, { date: '2026-11-05', currency: 'GBP', rate: '1.72' }))
    return { id, before: stored(id) }
  }

  test('leaves a tombstone that keeps every field the rate had', () => {
    const { ctx, stored } = setup()
    const { id, before } = typedGbp(ctx, stored)

    ok(removeRate(ctx, { id }))

    expect(stored(id)).toEqual({ ...before, deletedAt: NOW })
  })

  test('answers the rate’s id, as a spend’s removal does', () => {
    const { ctx, stored } = setup()
    const { id } = typedGbp(ctx, stored)

    expect(removeRate(ctx, { id })).toEqual({ ok: true, value: { id } })
  })

  test('removes a fetched rate as a typed one', async () => {
    const { ctx, stored } = setup({ GBP: [{ date: '2026-11-05', rate: '1.80' }] })
    const { ids } = ok(await fetchRates(ctx, { days: [day('2026-11-05', 'GBP')] }))
    const id = ids[0] as string

    ok(removeRate(ctx, { id }))

    expect(stored(id).deletedAt).toBe(NOW)
  })

  test('a spend takes the fetched rate left on the day when the typed one goes', async () => {
    const { ctx, stored, gbpSpend, week } = setup({
      GBP: [{ date: '2026-11-05', rate: '1.80' }],
    })
    const id = gbpSpend()
    ok(await fetchRates(ctx, { days: [day('2026-11-05', 'GBP')] }))
    const typed = typedGbp(ctx, stored)

    expect(week().spent).toEqual([
      {
        id,
        category: 'food',
        amount: '7.22',
        mark: 'mine',
        used: { date: '2026-11-05', currency: 'GBP', rate: '1.72' },
      },
    ])

    ok(removeRate(ctx, { id: typed.id }))

    expect(week().spent).toEqual([
      {
        id,
        category: 'food',
        amount: '7.56',
        mark: 'estimate',
        used: { date: '2026-11-05', currency: 'GBP', rate: '1.8' },
      },
    ])
  })

  test('a spend borrows the nearest day’s rate when the day’s own goes', () => {
    const { ctx, stored, gbpSpend, week } = setup()
    const id = gbpSpend()
    const { id: typed } = typedGbp(ctx, stored)
    ok(writeRate(ctx, { date: '2026-11-04', currency: 'GBP', rate: '1.70' }))

    ok(removeRate(ctx, { id: typed }))

    expect(week().spent).toEqual([
      {
        id,
        category: 'food',
        amount: '7.14',
        mark: 'borrowed',
        guess: { date: '2026-11-05', currency: 'GBP', from: { date: '2026-11-04', rate: '1.7' } },
      },
    ])
  })

  test('a spend counts nothing when the day’s only rate goes', () => {
    const { ctx, stored, gbpSpend, week } = setup()
    const id = gbpSpend()
    const { id: typed } = typedGbp(ctx, stored)

    ok(removeRate(ctx, { id: typed }))

    expect(week().spent).toEqual([
      {
        id,
        category: 'food',
        amount: '0.00',
        mark: 'missing',
        guess: { date: '2026-11-05', currency: 'GBP', from: null },
        uncounted: { amount: '4.20', currency: 'GBP' },
      },
    ])
  })

  test('undo puts the rate back as it was', () => {
    const { ctx, stored } = setup()
    const { id, before } = typedGbp(ctx, stored)
    ok(removeRate(ctx, { id }))

    ok(undoLast(ctx))

    expect(stored(id)).toEqual(before)
  })

  test('undoing a removal leaves the window where it is', () => {
    const { ctx, stored } = setup()
    const { id } = typedGbp(ctx, stored)
    ok(removeRate(ctx, { id }))

    expect(undoLast(ctx)).toEqual({ ok: true, value: { spends: [], accounts: [] } })
  })

  test('names the step for the rate that went', () => {
    const { ctx, stored } = setup()
    const { id } = typedGbp(ctx, stored)

    ok(removeRate(ctx, { id }))

    expect(undoItems(ctx.history, { undo: false, redo: false }).undo.label).toBe(
      'Undo remove GBP rate for 2026-11-05',
    )
  })

  test('names the currency that isn’t home, where the rate is stored from home', () => {
    const { ctx, stored } = setup()
    const { id } = ok(
      writeRate(ctx, { date: '2026-11-05', currency: 'GBP', rate: '0.58', fromHome: true }),
    )

    ok(removeRate(ctx, { id }))

    expect(undoItems(ctx.history, { undo: false, redo: false }).undo.label).toBe(
      'Undo remove GBP rate for 2026-11-05',
    )
    expect(stored(id).from).toBe('CAD')
  })

  test('refuses a rate this ledger doesn’t hold', () => {
    const { ctx } = setup()

    expect(refusal(removeRate(ctx, { id: NOWHERE }))).toEqual({
      code: 'RATE_NOT_FOUND',
      details: { id: NOWHERE },
    })
  })

  test('refuses a rate already removed', () => {
    const { ctx, stored } = setup()
    const { id } = typedGbp(ctx, stored)
    ok(removeRate(ctx, { id }))

    expect(refusal(removeRate(ctx, { id }))).toEqual({
      code: 'RATE_NOT_FOUND',
      details: { id },
    })
  })

  test('writes nothing and adds no step when it refuses a second removal', () => {
    const { ctx, stored, later } = setup()
    const { id } = typedGbp(ctx, stored)
    ok(removeRate(ctx, { id }))
    const version = getDocument(ctx.ledger.db, 'rate', id)?.version
    const step = ctx.history.nextUndo()
    later()

    removeRate(ctx, { id })

    expect(getDocument(ctx.ledger.db, 'rate', id)?.version).toEqual(version)
    expect(ctx.history.nextUndo()).toBe(step)
  })

  test('takes a rate’s id only, as a UUID', () => {
    expect(rateInputs['rate.remove'].safeParse({ id: 'abc' }).success).toBe(false)
    expect(rateInputs['rate.remove'].safeParse({ id: NOWHERE }).success).toBe(true)
  })
})

describe('writing several rates', () => {
  /** The input writing each of `rates` on `date`, as the command takes them. */
  const ratesOn = (date: string, rates: readonly { currency: string; rate: string }[]) => ({
    rates: rates.map((one) => ({ date, ...one })),
  })

  /** `days` rates of GBP, one a day from 2026-01-01 on. */
  const manyRates = (days: number) => ({
    rates: Array.from({ length: days }, (_, at) => ({
      date: addDays('2026-01-01', at),
      currency: 'GBP',
      rate: '1.71',
    })),
  })

  test('writes every rate of the batch into the home currency the ledger chose', () => {
    const { ctx, stored } = setup()
    ok(chooseHome(ctx, { currency: 'EUR' }))

    const { ids } = ok(
      writeAllRates(
        ctx,
        ratesOn('2026-11-05', [
          { currency: 'GBP', rate: '1.17' },
          { currency: 'JPY', rate: '0.0062' },
        ]),
      ),
    )

    expect(ids.map((id) => stored(id).to)).toEqual(['EUR', 'EUR'])
  })

  test('writes every rate of the batch, each into the home currency', () => {
    const { ctx, stored } = setup()

    const answer = ok(
      writeAllRates(
        ctx,
        ratesOn('2026-11-05', [
          { currency: 'GBP', rate: '1.71' },
          { currency: 'JPY', rate: '0.0091' },
        ]),
      ),
    )

    expect(
      answer.ids
        .map((id) => stored(id))
        .map((one) => [one.from, one.to, one.rate, one.origin.source]),
    ).toEqual([
      ['GBP', 'CAD', '1.71', 'manual'],
      ['JPY', 'CAD', '0.0091', 'manual'],
    ])
  })

  test("answers each rate's id, in the order the rates came", () => {
    const { ctx } = setup()

    const answer = ok(
      writeAllRates(
        ctx,
        ratesOn('2026-11-05', [
          { currency: 'JPY', rate: '0.0091' },
          { currency: 'GBP', rate: '1.71' },
        ]),
      ),
    )

    expect(answer.ids).toEqual([
      rateId({ date: '2026-11-05', from: 'JPY', to: 'CAD', origin: MANUAL }),
      rateId({ date: '2026-11-05', from: 'GBP', to: 'CAD', origin: MANUAL }),
    ])
  })

  test('trims each rate as it writes it', () => {
    const { ctx, stored } = setup()

    const answer = ok(
      writeAllRates(ctx, ratesOn('2026-11-05', [{ currency: 'GBP', rate: ' 1.72 ' }])),
    )

    expect(answer.ids.map((id) => stored(id).rate)).toEqual(['1.72'])
  })

  test('keeps the origin a day already had when the batch writes it again', () => {
    const { ctx, stored, later } = setup()
    ok(writeRate(ctx, { date: '2026-11-05', currency: 'GBP', rate: '1.71' }))
    later()

    const answer = ok(
      writeAllRates(ctx, ratesOn('2026-11-05', [{ currency: 'GBP', rate: '1.80' }])),
    )

    expect(answer.ids.map((id) => stored(id).origin.createdAt)).toEqual([NOW])
  })

  test('refuses the batch with the rate it could not read', () => {
    const { ctx } = setup()

    expect(
      refusal(
        writeAllRates(
          ctx,
          ratesOn('2026-11-05', [
            { currency: 'GBP', rate: '1.71' },
            { currency: 'JPY', rate: '1.7x' },
          ]),
        ),
      ),
    ).toEqual({ code: 'RATE_INVALID', details: { rate: '1.7x' } })
  })

  test('writes none of the batch when one rate is refused', () => {
    const { ctx, count } = setup()

    refusal(
      writeAllRates(
        ctx,
        ratesOn('2026-11-05', [
          { currency: 'GBP', rate: '1.71' },
          { currency: 'JPY', rate: '1.7x' },
        ]),
      ),
    )

    expect(count('rates')).toBe(0)
  })

  test('takes every rate of the batch out on one undo', () => {
    const { ctx, stored } = setup()
    const answer = ok(
      writeAllRates(
        ctx,
        ratesOn('2026-11-05', [
          { currency: 'GBP', rate: '1.71' },
          { currency: 'JPY', rate: '0.0091' },
        ]),
      ),
    )

    undoLast(ctx)

    expect(answer.ids.map((id) => stored(id).deletedAt !== null)).toEqual([true, true])
  })

  test('puts every rate of the batch back on one redo', () => {
    const { ctx, stored } = setup()
    const answer = ok(
      writeAllRates(
        ctx,
        ratesOn('2026-11-05', [
          { currency: 'GBP', rate: '1.71' },
          { currency: 'JPY', rate: '0.0091' },
        ]),
      ),
    )
    undoLast(ctx)

    redoLast(ctx)

    expect(answer.ids.map((id) => stored(id).deletedAt)).toEqual([null, null])
  })

  test('names the step by how many rates it holds', () => {
    const { ctx } = setup()

    ok(
      writeAllRates(
        ctx,
        ratesOn('2026-11-05', [
          { currency: 'GBP', rate: '1.71' },
          { currency: 'JPY', rate: '0.0091' },
        ]),
      ),
    )

    expect(undoItems(ctx.history, { undo: false, redo: false }).undo.label).toBe('Undo 2 rates')
  })

  test('marks the week mine once the rate for its day is written', () => {
    const { ctx, week, gbpSpend } = setup()
    const id = gbpSpend()
    ok(writeRate(ctx, { date: '2026-11-02', currency: 'GBP', rate: '1.75' }))
    expect(week().spent).toEqual([
      {
        id,
        category: 'food',
        amount: '7.35',
        mark: 'borrowed',
        guess: { date: '2026-11-05', currency: 'GBP', from: { date: '2026-11-02', rate: '1.75' } },
      },
    ])

    ok(writeAllRates(ctx, ratesOn('2026-11-05', [{ currency: 'GBP', rate: '1.71' }])))

    expect(week().spent).toEqual([
      {
        id,
        category: 'food',
        amount: '7.18',
        mark: 'mine',
        used: { date: '2026-11-05', currency: 'GBP', rate: '1.71' },
      },
    ])
  })

  test('refuses a batch that writes one day and currency twice', () => {
    const parsed = rateInputs['rate.writeAll'].safeParse(
      ratesOn('2026-11-05', [
        { currency: 'GBP', rate: '1.71' },
        { currency: 'GBP', rate: '1.72' },
      ]),
    )

    expect(parsed.success).toBe(false)
  })

  test('allows the same currency on two days', () => {
    const parsed = rateInputs['rate.writeAll'].safeParse({
      rates: [
        { date: '2026-11-05', currency: 'GBP', rate: '1.71' },
        { date: '2026-11-06', currency: 'GBP', rate: '1.72' },
      ],
    })

    expect(parsed.success).toBe(true)
  })

  test('refuses a batch of no rates', () => {
    expect(rateInputs['rate.writeAll'].safeParse({ rates: [] }).success).toBe(false)
  })

  test('allows a batch of a hundred rates', () => {
    expect(rateInputs['rate.writeAll'].safeParse(manyRates(100)).success).toBe(true)
  })

  test('refuses a batch of a hundred and one', () => {
    expect(rateInputs['rate.writeAll'].safeParse(manyRates(101)).success).toBe(false)
  })

  test('adds no step for a refused batch', () => {
    const { ctx } = setup()
    ok(writeRate(ctx, { date: '2026-11-05', currency: 'GBP', rate: '1.71' }))

    refusal(
      writeAllRates(
        ctx,
        ratesOn('2026-11-06', [
          { currency: 'GBP', rate: '1.80' },
          { currency: 'JPY', rate: '1.7x' },
        ]),
      ),
    )

    expect(undoItems(ctx.history, { undo: false, redo: false }).undo.label).toBe(
      'Undo GBP rate for 2026-11-05',
    )
  })

  test('leaves the window where it is when the batch is undone', () => {
    const { ctx } = setup()
    ok(
      writeAllRates(
        ctx,
        ratesOn('2026-11-05', [
          { currency: 'GBP', rate: '1.71' },
          { currency: 'JPY', rate: '0.0091' },
        ]),
      ),
    )

    expect(undoLast(ctx)).toEqual({ ok: true, value: { spends: [], accounts: [] } })
  })
})

describe('with no home currency', () => {
  test('writing a rate is refused, and writes nothing', () => {
    const { ctx, count } = setup()
    ok(chooseHome(ctx, { currency: null }))

    expect(writeRate(ctx, { date: '2026-11-05', currency: 'GBP', rate: '1.72' })).toEqual(
      failure('HOME_NOT_CHOSEN'),
    )
    expect(count('rates')).toBe(0)
  })

  test('a refused write adds no step', () => {
    const { ctx } = setup()
    ok(chooseHome(ctx, { currency: null }))
    writeRate(ctx, { date: '2026-11-05', currency: 'GBP', rate: '1.72' })
    const { log } = aLog()

    expect(runCommand(ctx, 'ledger.steps', {}, log)).toEqual({
      ok: true,
      value: { undo: { action: 'chooseHome' }, redo: null },
    })
  })

  test('writing several rates at once is refused, and writes nothing', () => {
    const { ctx, count } = setup()
    ok(chooseHome(ctx, { currency: null }))

    expect(
      writeAllRates(ctx, {
        rates: [
          { date: '2026-11-05', currency: 'GBP', rate: '1.72' },
          { date: '2026-11-06', currency: 'GBP', rate: '1.73' },
        ],
      }),
    ).toEqual(failure('HOME_NOT_CHOSEN'))
    expect(count('rates')).toBe(0)
  })
})

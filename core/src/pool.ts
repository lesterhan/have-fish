// What each currency I hold cost me in home cents, day by day: the average of what arrived at a
// known cost, money I didn't buy at its day's rate among it. Derived each time, never stored.

import { type AccountKind, isAddable } from './account-kind'
import { firstAfter } from './calendar-date'
import { convert, gcd, type Rate, ratio } from './rates'
import { type ShapeLeg, shapeOf } from './shapes'

/** A transaction as the pool reads it: its day, and its legs. */
export type PoolTransaction = { readonly date: string; readonly legs: readonly ShapeLeg[] }

/** A transaction with its id kept, so the row it makes can name it. */
export type IdentifiedTransaction = PoolTransaction & { readonly id: string }

/** What a cent of money I didn't buy is worth in home cents, and the day whose rate says so. */
export type Worth = { readonly rate: Rate; readonly day: string }

/** The worth of `currency` that arrived unbought on `date`; null where no day has a rate. */
export type WorthOn = (currency: string, date: string) => Worth | null

/** Money in an average worth another day's rate: its currency, its day, and the rate it took. */
export type BorrowedWorth = {
  readonly currency: string
  /** The day it arrived, which has no rate of its own. */
  readonly arrived: string
  /** The nearest day that has one, whose rate it took. */
  readonly from: string
  readonly rate: Rate
}

/** What one currency held and cost me after a day it moved. */
export type PoolDay = {
  readonly date: string
  /** What one cent of it cost in home cents; null until any of it has a known cost. */
  readonly rate: Rate | null
  /** Cents held at a known cost. */
  readonly known: number
  /** Cents held of unknown cost; below zero once more went out than came in. */
  readonly unknown: number
  /** The first money in the average worth another day's rate; absent when there is none. */
  readonly borrowed?: BorrowedWorth
  /** The day the first money I didn't buy still held came, while no day has its rate. */
  readonly unpriced?: string
  /** Its rate is of worth no longer held, so the next move out clears it; absent otherwise. */
  readonly lapsed?: true
}

/** Each currency but the home one, by code: a day for each day it moved, in order. */
export type Pools = ReadonlyMap<string, readonly PoolDay[]>

/** One arrival as its currency's cost lists it: what came, what it cost, and whether it weighs. */
export type CostRow = {
  /** The transaction it arrived in. */
  readonly id: string
  readonly date: string
  /** What arrived of this currency. */
  readonly got: { readonly currency: string; readonly cents: number }
  /** What it cost, as the transaction wrote it; null for money I didn't buy. */
  readonly paid: { readonly currency: string; readonly cents: number } | null
  /** What money I didn't buy was worth in home cents; absent for any other arrival. */
  readonly worth?: {
    readonly cents: number
    /** The day whose rate it took, where not its own; null where it was. */
    readonly from: string | null
  }
  /** A starting balance's. */
  readonly start: boolean
  /** Whether it arrived at a known cost, so it weighs the rate. */
  readonly costed: boolean
}

// The cost in millionths of a cent: exact fractions grow with every conversion.
const SCALE = 1_000_000n

/** What one currency holds as the pool goes: the figures its PoolDay will hold. */
type Running = {
  rate: Rate | null
  known: number
  unknown: number
  borrowed: BorrowedWorth | null
  /** The day the first money I didn't buy came, of what is held with no worth; null when none. */
  unpriced: string | null
  /** Whether the average holds money I bought, or a debt's typed cost: either keeps its rate
   * once spent. */
  bought: boolean
}

/**
 * What moves on a day, in one of its three phases: one currency, or two when one is carried into
 * another.
 */
type Move =
  | {
      phase: 1
      kind: 'arrive'
      currency: string
      cents: number
      /** What it cost, as the transaction wrote it; null for money I didn't buy. */
      paid: { currency: string; cents: number } | null
      /** Whether it is a starting balance. */
      start: boolean
      /** What money I didn't buy was worth, where some day has a rate; null for any other. */
      worth: { rate: Rate; borrowed: BorrowedWorth | null } | null
    }
  | { phase: 2; kind: 'carry'; from: string; to: string; out: number; into: number }
  | { phase: 3; kind: 'depart'; currency: string; cents: number }
  | {
      phase: 3
      kind: 'debt'
      currency: string
      cents: number
      paid: { currency: string; cents: number }
      rate: Rate
    }

/** What a move left behind that a row reads. */
type Landed = {
  /** The currency it describes: the one that arrived in, or the one that left. */
  readonly currency: string
  /** Cents of the arrival still held above what is owed, of that currency. */
  readonly held: number
  /** Whether it came at a known cost, so it weighs the rate. */
  readonly costed: boolean
  /** Whether that currency's rate started over at it, so the rows it came from start too. */
  readonly restart: boolean
}

/** One move as it landed, and the transaction it came from. */
type Step<T extends PoolTransaction> = { readonly transaction: T; readonly move: Move }

/** Each currency's days, from the transactions, whatever order they come in. */
export function poolsOf(
  transactions: readonly PoolTransaction[],
  kindOf: (accountId: string) => AccountKind | undefined,
  home: string,
  worthOn: WorthOn,
): Pools {
  const pools = new Map<string, PoolDay[]>()
  walk(transactions, kindOf, home, worthOn, {
    closed(date, steps, running) {
      for (const currency of new Set(steps.flatMap((step) => currenciesOf(step.move)))) {
        const figures = running.get(currency)
        if (figures === undefined) continue
        const day: PoolDay = {
          date,
          rate: figures.rate,
          known: figures.known,
          unknown: figures.unknown,
          ...(figures.borrowed === null ? {} : { borrowed: figures.borrowed }),
          ...(figures.rate === null && figures.unpriced !== null
            ? { unpriced: figures.unpriced }
            : {}),
          ...(figures.rate !== null && worthGone(figures) ? { lapsed: true } : {}),
        }
        const days = pools.get(currency)
        if (days === undefined) pools.set(currency, [day])
        else days.push(day)
      }
    },
  })
  return pools
}

/** What `currency`'s rate on `date` averages, and its unknown-cost money held, oldest first. */
export function costRowsOf(
  transactions: readonly IdentifiedTransaction[],
  kindOf: (accountId: string) => AccountKind | undefined,
  home: string,
  worthOn: WorthOn,
  currency: string,
  date: string,
): CostRow[] {
  const known: { row: CostRow; at: number }[] = []
  const unknown: { row: CostRow; at: number }[] = []
  let at = 0
  walk(
    transactions,
    kindOf,
    home,
    worthOn,
    {
      landed(day, { transaction, move }, landed, running) {
        if (!touches(move, currency)) return
        const figures = running.get(currency)
        if (figures === undefined) return
        // The known rows last until the average they explain starts over.
        if (landed.restart && landed.currency === currency) known.length = 0
        // Worth spent to nothing explains no rate, so its rows go with it.
        if (worthGone(figures)) known.length = 0
        if (figures.unknown <= 0) unknown.length = 0
        const row = rowOf(day, transaction.id, move, landed, currency)
        if (row === null) return
        at += 1
        if (row.costed) known.push({ row, at })
        else unknown.push({ row, at })
      },
    },
    date,
  )
  return [...known, ...unknown].sort((a, b) => a.at - b.at).map((held) => held.row)
}

/** The last day the currency moved on or before `date`: what it costs on a day it didn't. */
export function costOn(pools: Pools, currency: string, date: string): PoolDay | null {
  const days = pools.get(currency)
  if (days === undefined) return null
  return days[firstAfter(days, date) - 1] ?? null
}

/**
 * Each day of `transactions`, its moves in the order they apply, each applied to the running
 * figures: `landed` sees each move as it lands, `closed` the day once they all have. It walks no
 * day past `until`, when given: nothing after it can change what was held on it.
 */
function walk<T extends PoolTransaction>(
  transactions: readonly T[],
  kindOf: (accountId: string) => AccountKind | undefined,
  home: string,
  worthOn: WorthOn,
  hooks: {
    landed?: (date: string, step: Step<T>, landed: Landed, running: Map<string, Running>) => void
    closed?: (date: string, steps: readonly Step<T>[], running: Map<string, Running>) => void
  },
  until?: string,
): void {
  const ordered = [...transactions].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
  const byDay: { date: string; transactions: T[] }[] = []
  for (const transaction of ordered) {
    const last = byDay.at(-1)
    if (last !== undefined && last.date === transaction.date) last.transactions.push(transaction)
    else byDay.push({ date: transaction.date, transactions: [transaction] })
  }

  const running = new Map<string, Running>()
  for (const { date, transactions: sameDay } of byDay) {
    if (until !== undefined && date > until) return
    const steps = sameDay.flatMap((transaction) =>
      movesOf(transaction.legs, kindOf, home, transaction.date, worthOn).map((move) => ({
        transaction,
        move,
      })),
    )
    // Within a day every arrival comes before every departure, whatever order they were written
    // in: home-cost arrivals, then exchanges from another currency, then departures.
    steps.sort((a, b) => a.move.phase - b.move.phase)
    for (const step of steps) {
      const landed = apply(step.move, running, date)
      hooks.landed?.(date, step, landed, running)
    }
    hooks.closed?.(date, steps, running)
  }
}

/** Whether `move` moves `currency` at all. */
function touches(move: Move, currency: string): boolean {
  return move.kind === 'carry'
    ? move.from === currency || move.to === currency
    : move.currency === currency
}

/** The row `move` makes for `currency`, when it is one that currency's rate comes from. */
function rowOf(
  date: string,
  id: string,
  move: Move,
  landed: Landed,
  currency: string,
): CostRow | null {
  if (move.kind === 'debt') {
    if (move.currency !== currency || !landed.restart) return null
    return {
      id,
      date,
      got: { currency, cents: move.cents },
      paid: move.paid,
      start: true,
      costed: true,
    }
  }
  if (landed.held <= 0 && !landed.restart) return null
  if (move.kind === 'arrive' && move.currency === currency) {
    return {
      id,
      date,
      got: { currency, cents: move.cents },
      paid: move.paid,
      start: move.start,
      costed: landed.costed,
      ...(move.worth === null
        ? {}
        : {
            worth: {
              cents: convert(move.cents, move.worth.rate),
              from: move.worth.borrowed?.from ?? null,
            },
          }),
    }
  }
  if (move.kind === 'carry' && move.to === currency) {
    return {
      id,
      date,
      got: { currency, cents: move.into },
      paid: { currency: move.from, cents: move.out },
      start: false,
      costed: landed.costed,
    }
  }
  return null
}

/** What the transaction moves, by the shape it takes and the kinds of its accounts. */
function movesOf(
  legs: readonly ShapeLeg[],
  kindOf: (accountId: string) => AccountKind | undefined,
  home: string,
  date: string,
  worthOn: WorthOn,
): Move[] {
  const throughConversion = legs.some((leg) => kindOf(leg.accountId) === 'conversion')
  const shape = legs.length === 4 && throughConversion ? shapeOf(legs, kindOf) : null

  if (shape !== null && shape.shape === 'exchange' && shape.to.currency !== home) {
    const { from, to } = shape
    if (from.currency === home) {
      return [
        {
          phase: 1,
          kind: 'arrive',
          currency: to.currency,
          cents: to.cents,
          paid: { currency: from.currency, cents: -from.cents },
          start: false,
          worth: null,
        },
      ]
    }
    return [
      {
        phase: 2,
        kind: 'carry',
        from: from.currency,
        to: to.currency,
        out: -from.cents,
        into: to.cents,
      },
    ]
  }

  if (shape !== null && shape.shape === 'start' && shape.via !== undefined) {
    const { account, opening } = shape
    if (account.currency === home) return []
    if (account.cents > 0) {
      return [
        {
          phase: 1,
          kind: 'arrive',
          currency: account.currency,
          cents: account.cents,
          paid: { currency: opening.currency, cents: -opening.cents },
          start: true,
          worth: null,
        },
      ]
    }
    return [
      {
        phase: 3,
        kind: 'debt',
        currency: account.currency,
        cents: -account.cents,
        paid: { currency: opening.currency, cents: opening.cents },
        rate: ratio(-account.cents, opening.cents),
      },
    ]
  }

  return netted(legs, kindOf, home, date, worthOn)
}

/** What a transaction that bought nothing moves, by the net of its own accounts' legs. */
function netted(
  legs: readonly ShapeLeg[],
  kindOf: (accountId: string) => AccountKind | undefined,
  home: string,
  date: string,
  worthOn: WorthOn,
): Move[] {
  const start = legs.some((leg) => kindOf(leg.accountId) === 'opening')
  const nets = new Map<string, number>()
  for (const leg of legs) {
    const kind = kindOf(leg.accountId)
    if (kind === undefined || !isAddable(kind) || leg.currency === home) continue
    nets.set(leg.currency, (nets.get(leg.currency) ?? 0) + leg.cents)
  }
  const moves: Move[] = []
  for (const [currency, cents] of nets) {
    if (cents > 0) {
      const found = worthOn(currency, date)
      moves.push({
        phase: 1,
        kind: 'arrive',
        currency,
        cents,
        paid: null,
        start,
        worth:
          found === null
            ? null
            : {
                rate: found.rate,
                borrowed:
                  found.day === date
                    ? null
                    : { currency, arrived: date, from: found.day, rate: found.rate },
              },
      })
    }
    if (cents < 0) moves.push({ phase: 3, kind: 'depart', currency, cents: -cents })
  }
  return moves
}

/** The currencies a move touches, so a day is written for each of them. */
function currenciesOf(move: Move): string[] {
  return move.kind === 'carry' ? [move.from, move.to] : [move.currency]
}

function apply(move: Move, running: Map<string, Running>, date: string): Landed {
  switch (move.kind) {
    case 'arrive': {
      const figures = runningOf(running, move.currency)
      endWorth(figures)
      const open = figures.rate === null
      const empty = figures.known === 0
      let held: number
      if (move.paid !== null) {
        const paid = move.paid
        held = arriveAtCost(
          running,
          move.currency,
          move.cents,
          BigInt(paid.cents) * SCALE,
          null,
          true,
        )
      } else if (move.worth !== null) {
        const { rate, borrowed } = move.worth
        const cost = half(BigInt(move.cents) * SCALE * rate.num, rate.den)
        held = arriveAtCost(running, move.currency, move.cents, cost, borrowed, false)
      } else {
        figures.unknown += move.cents
        if (figures.unknown > 0) figures.unpriced ??= date
        // Only what it holds above what is owed: a refund that settles a debt holds nothing.
        return {
          currency: move.currency,
          held: Math.max(0, Math.min(move.cents, figures.unknown)),
          costed: false,
          restart: false,
        }
      }
      return {
        currency: move.currency,
        held,
        costed: true,
        // It sets the rate over none, or sets the average over what it holds alone.
        restart: (open && figures.rate !== null) || (empty && held > 0),
      }
    }
    case 'carry': {
      // The two currencies move in one step: the share of what arrived bought with known-cost
      // money carries its cost, and the rest is of unknown cost.
      const from = runningOf(running, move.from)
      endWorth(from)
      const taken = Math.min(move.out, from.known)
      from.known -= taken
      from.unknown -= move.out - taken
      endUnpriced(from)
      const bought = Number(half(BigInt(move.into) * BigInt(taken), BigInt(move.out)))
      const rate = from.rate
      const to = runningOf(running, move.to)
      endWorth(to)
      const open = to.rate === null
      const empty = to.known === 0
      const kept =
        bought > 0 && rate !== null
          ? arriveAtCost(
              running,
              move.to,
              bought,
              half(BigInt(taken) * SCALE * rate.num, rate.den),
              from.borrowed,
              from.bought,
            )
          : 0
      const share = move.into - bought
      to.unknown += share
      const weighs = bought > 0 && rate !== null && (kept > 0 || (open && to.rate !== null))
      return {
        currency: move.to,
        held: kept + Math.max(0, Math.min(share, to.unknown)),
        costed: weighs,
        restart: weighs && empty,
      }
    }
    case 'depart': {
      depart(running, move.currency, move.cents)
      return { currency: move.currency, held: 0, costed: false, restart: false }
    }
    case 'debt': {
      // A start I owe lowers what is held like a spend, and sets the rate only where the
      // currency has none: a debt never weighs the next conversion's average.
      const figures = runningOf(running, move.currency)
      depart(running, move.currency, move.cents)
      // Worth this debt spent to nothing is no rate: the debt's cost sets it.
      endWorth(figures)
      const open = figures.rate === null
      if (open) {
        figures.rate = move.rate
        // A cost I typed, so its rate outlives what is owed, as bought money's does.
        figures.bought = true
      }
      return { currency: move.currency, held: 0, costed: false, restart: open }
    }
  }
}

/**
 * `cents` at a known `cost`, in millionths: what the currency owes is paid off first, and the rest
 * sets the new average over what it now holds. A `borrowed` worth marks it until it starts over.
 * Answers the cents still held.
 */
function arriveAtCost(
  running: Map<string, Running>,
  currency: string,
  cents: number,
  cost: bigint,
  borrowed: BorrowedWorth | null,
  bought: boolean,
): number {
  const figures = runningOf(running, currency)
  const owed = figures.unknown < 0 ? Math.min(cents, -figures.unknown) : 0
  figures.unknown += owed
  const left = cents - owed

  if (left === 0) {
    // All of it paid off what I owed, so none of it is held: money I bought sets the rate where
    // the currency has none, as a debt's start does; money I didn't buy sets none.
    if (figures.rate === null && bought) {
      const bottom = BigInt(cents) * SCALE
      const divisor = gcd(cost, bottom)
      figures.rate = { num: cost / divisor, den: bottom / divisor }
      figures.borrowed = borrowed
      figures.bought = true
    }
    return 0
  }

  const share = half(cost * BigInt(left), BigInt(cents))
  const rate = figures.rate
  // With nothing held at a known cost, the average starts over at what arrives.
  const startsOver = rate === null || figures.known === 0
  const before = startsOver ? 0n : half(BigInt(figures.known) * SCALE * rate.num, rate.den)
  const top = before + share
  const bottom = BigInt(figures.known + left) * SCALE
  const divisor = gcd(top, bottom)
  figures.rate = { num: top / divisor, den: bottom / divisor }
  // A borrowed worth marks the average while it is in it, the first one named.
  figures.borrowed = startsOver ? borrowed : (figures.borrowed ?? borrowed)
  figures.bought = startsOver ? bought : figures.bought || bought
  figures.known += left
  return left
}

/** An average made only of money I didn't buy ends once none is held: its rate and mark go. */
function endWorth(figures: Running): void {
  if (worthGone(figures)) {
    figures.rate = null
    figures.borrowed = null
  }
}

/** Whether the average is made only of money I didn't buy, and none of it is held. */
function worthGone(figures: Running): boolean {
  return figures.known === 0 && !figures.bought
}

/** Money of unknown cost all gone, so no arrival waits on a rate. */
function endUnpriced(figures: Running): void {
  if (figures.unknown <= 0) figures.unpriced = null
}

/** `cents` leave: what is of known cost first, then what is of unknown cost. */
function depart(running: Map<string, Running>, currency: string, cents: number): void {
  const figures = runningOf(running, currency)
  endWorth(figures)
  const taken = Math.min(cents, figures.known)
  figures.known -= taken
  figures.unknown -= cents - taken
  endUnpriced(figures)
}

/** The currency's figures, started empty the first time it moves. */
function runningOf(running: Map<string, Running>, currency: string): Running {
  const found = running.get(currency)
  if (found !== undefined) return found
  const started: Running = {
    rate: null,
    known: 0,
    unknown: 0,
    borrowed: null,
    unpriced: null,
    bought: false,
  }
  running.set(currency, started)
  return started
}

/** `n` over `d`, rounded half up: both at or above zero, and `d` above it. */
function half(n: bigint, d: bigint): bigint {
  const whole = n / d
  return (n % d) * 2n >= d ? whole + 1n : whole
}

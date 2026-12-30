// The stand-in for `window.haveFish`, so the real window runs in a browser tab: reads are
// answered from a recorded fixture, and anything else is refused as a command the bridge
// doesn't know, which the window already has words for. Nothing here writes.

import { addDays } from '@have-fish/core/calendar-date'
import type {
  Bridge,
  CommandName,
  DayNet,
  InputOf,
  ListedTransaction,
  Values,
  Wire,
  WireFailure,
} from '../shared/commands'
import type { Density } from '../shared/density'
import type { Fixture } from './fixture'
import type { Rates } from './scenes'

/** The bridge, plus what only a scene needs: `act` sends an action as the menu would. */
export type Replay = Bridge & { act(id: string): void }

type Reply<N extends CommandName> = (input: InputOf<N>) => Wire<Values[N]>

/** The commands a scene answers from the fixture; every other command is refused. */
const ANSWERED = [
  'transaction.page',
  'transaction.position',
  'transaction.days',
  'transaction.get',
  'account.list',
  'path.list',
  'import.list',
  'import.rows',
  'import.known',
  'import.formats',
  'report.spending',
  'report.costs',
  'report.costRows',
  'report.dayRates',
  'home.get',
  'spend.assumedFrom',
  'ledger.steps',
  'settings.density.get',
  'settings.density.set',
  'settings.rates.get',
  'settings.updates.get',
  'settings.theme.set',
  'clipboard.copy',
  'file.where',
] as const satisfies readonly CommandName[]
type Answered = (typeof ANSWERED)[number]

/** The writes: refused as unknown, since the stand-in doesn't know how to save. */
const REFUSED = [
  'spend.write',
  'spend.edit',
  'spend.remove',
  'balanceCheck.write',
  'balanceCheck.remove',
  'balanceCheck.meet',
  'account.add',
  'account.start',
  'account.cost',
  'rate.write',
  'rate.writeAll',
  'rate.fetch',
  'rate.remove',
  'home.choose',
  'ledger.undo',
  'ledger.redo',
  'settings.rates.set',
  'settings.updates.set',
  'file.backUp',
  'import.write',
  'import.remove',
] as const satisfies readonly CommandName[]
type Refused = (typeof REFUSED)[number]

// Every command is answered or refused: one added to `inputs` is in neither list, and this
// stops compiling until it joins one. Exported so it is a used name.
export const handled: Record<Exclude<CommandName, Answered | Refused>, never> = {}

/** The bridge over `fixture`: the window can't tell it from main. */
export function replayBridge(
  fixture: Fixture,
  options?: { density?: Density | undefined; rates?: Rates | undefined },
): Replay {
  const rates = options?.rates ?? {}
  let density: Density = options?.density ?? 'regular'
  const actionListeners = new Set<(id: string) => void>()

  const answers: { [N in Answered]?: Reply<N> } = {
    'transaction.page': ({ from, limit }) => {
      const rows = fixture.rows.slice(from, from + limit)
      return {
        ok: true,
        value: { total: fixture.rows.length, from, rows, nets: netsOn(fixture, rows) },
      }
    },
    'transaction.position': ({ id }) => {
      const at = fixture.rows.findIndex((row) => row.id === id)
      return { ok: true, value: { at: at === -1 ? null : at } }
    },
    'transaction.get': ({ ids }) => ({
      ok: true,
      value: fixture.rows.filter((row) => ids.includes(row.id)),
    }),
    'transaction.days': () => ({ ok: true, value: fixture.days }),
    'account.list': () => ({ ok: true, value: fixture.accounts }),
    'path.list': () => ({ ok: true, value: fixture.paths }),
    'import.list': () => ({ ok: true, value: [] }),
    'import.rows': () => ({ ok: true, value: [] }),
    'import.known': () => ({ ok: true, value: { lines: [], transfers: [], due: [] } }),
    'import.formats': () => ({ ok: true, value: [] }),
    'spend.assumedFrom': () => ({ ok: true, value: { id: fixture.assumedFrom } }),
    'report.spending': ({ start }) => ({
      ok: true,
      value: fixture.reports[start] ?? { currency: fixture.currency, spent: [] },
    }),
    'report.costs': () => ({ ok: true, value: { costs: [] } }),
    'report.costRows': () => ({ ok: true, value: { rows: [] } }),
    'report.dayRates': () => ({ ok: true, value: { rates: [] } }),
    'home.get': () => ({ ok: true, value: { currency: fixture.currency } }),
    'ledger.steps': () => ({ ok: true, value: { undo: null, redo: null } }),
    'settings.density.get': () => ({ ok: true, value: { density } }),
    'settings.density.set': ({ density: next }) => {
      density = next
      return { ok: true, value: { density: next } }
    },
    'settings.theme.set': ({ theme }) => ({ ok: true, value: { theme } }),
    'settings.rates.get': () => ({ ok: true, value: { on: rates.on ?? false } }),
    'settings.updates.get': () => ({ ok: true, value: { on: true } }),
    'clipboard.copy': () => ({ ok: true, value: null }),
    'file.where': () => ({
      ok: true,
      value: { path: '/home/you/.local/share/have-fish/ledger.sqlite' },
    }),
  }

  return {
    invoke(name, input) {
      // tsc can't tie `input` to `name`'s own reply; the two lists above did.
      if (name === 'rate.fetch' && rates.fetch !== undefined) {
        const fetched = fetchAs(rates.fetch, input as InputOf<'rate.fetch'>)
        // A fetch that waits leaves the popover busy, as a slow network would. tsc can't tie
        // `name` to the fetch's reply; the check above did.
        return (fetched === null ? new Promise(() => {}) : Promise.resolve(fetched)) as never
      }
      if (name === 'rate.write' && rates.typed === 'invalid') {
        const { rate } = input as InputOf<'rate.write'>
        return Promise.resolve({ ok: false, error: 'RATE_INVALID', detail: { rate } } as never)
      }
      if (name === 'rate.write' && rates.typed === 'saved') {
        return Promise.resolve({ ok: true, value: { id: 'scene-rate' } } as never)
      }
      const reply = (answers as Partial<{ [N in CommandName]: Reply<N> }>)[name]
      return Promise.resolve(reply === undefined ? unknown(name) : reply(input))
    },
    onChanged: () => () => {},
    onAction: (listener) => {
      actionListeners.add(listener)
      return () => actionListeners.delete(listener)
    },
    setTyping: () => {},
    act: (id) => {
      for (const listener of actionListeners) listener(id)
    },
  }
}

/** What a scene's fetch answers for `input`; null for one that never does. */
function fetchAs(
  fetch: NonNullable<Rates['fetch']>,
  input: InputOf<'rate.fetch'>,
): Wire<Values['rate.fetch']> | null {
  if (fetch === 'waits') return null
  if (fetch === 'refused') return { ok: false, error: 'RATES_NOT_FETCHED', detail: undefined }
  const missed = input.days.map(({ date, currency }) => ({
    date,
    currency,
    why: fetch === 'offer' ? ('none' as const) : fetch,
    offer: fetch === 'offer' ? { date: addDays(date, -7), rate: '0.0432' } : null,
  }))
  return { ok: true, value: { ids: [], fetched: [], missed } }
}

/** The nets of the days these rows fall on, in the fixture's order; no other day's. */
function netsOn(fixture: Fixture, rows: readonly ListedTransaction[]): DayNet[] {
  const dates = new Set(rows.map((row) => row.date))
  return fixture.nets.filter((net) => dates.has(net.date))
}

/** The refusal a write gets, in the shape the window already has words for. */
const unknown = (name: string): WireFailure => ({
  ok: false,
  error: 'COMMAND_UNKNOWN',
  detail: { name },
})

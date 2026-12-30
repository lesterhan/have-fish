import { addDays } from '@have-fish/core/calendar-date'
import { describe, expect, test } from 'vitest'
import type { ListedAccount, ListedPath, ListedTransaction, Wire } from '../shared/commands'
import { type Replay, replayBridge } from './bridge'
import { EMPTY, type Fixture, SCENE_TODAY } from './fixture'
import type { Rates } from './scenes'

// The fixture the bridge is tested over, written here rather than recorded: 250 rows on ten
// days (the page examples slice it), three accounts, and two recorded weeks.

const aRow = (at: number): ListedTransaction => ({
  id: `row-${at}`,
  date: addDays(SCENE_TODAY, -Math.floor(at / 25)),
  description: `spend ${at}`,
  shape: 'spend',
  amounts: [{ amount: '1.00', currency: 'CAD' }],
  simple: { amount: '1.00', currency: 'CAD' },
  from: 'chequing',
  to: 'food',
  fromPath: 'assets:chequing',
  toPath: 'expenses:food',
  legs: [
    { amount: '-1.00', currency: 'CAD', path: 'assets:chequing' },
    { amount: '1.00', currency: 'CAD', path: 'expenses:food' },
  ],
  origin: { source: 'manual', at, here: true, file: null, line: null },
})

function aFixture(): Fixture {
  const rows = Array.from({ length: 250 }, (_, at) => aRow(at))
  const days = Array.from({ length: 10 }, (_, day) => ({
    date: addDays(SCENE_TODAY, -day),
    count: 25,
  }))
  const accounts: ListedAccount[] = [
    {
      id: 'acc-chequing',
      name: 'chequing',
      kind: 'bank',
      currency: 'CAD',
      start: null,
      balance: [{ amount: '100.00', currency: 'CAD' }],
      awaiting: [],
    },
    {
      id: 'acc-visa',
      name: 'visa',
      kind: 'card',
      currency: 'CAD',
      start: null,
      balance: [{ amount: '-40.00', currency: 'CAD' }],
      awaiting: [],
    },
    {
      id: 'acc-wallet',
      name: 'wallet',
      kind: 'cash',
      currency: null,
      start: null,
      balance: [],
      awaiting: [],
    },
  ]
  const paths: ListedPath[] = [
    { id: 'acc-chequing', path: 'assets:chequing', kind: 'bank', lastUsed: null },
    { id: 'cat-food', path: 'expenses:food', kind: 'category', lastUsed: null },
    { id: 'src-salary', path: 'income:salary', kind: 'income', lastUsed: null },
  ]
  return {
    profile: 'test',
    seed: '1',
    today: SCENE_TODAY,
    currency: 'CAD',
    rows,
    days,
    nets: days.map(({ date }) => ({
      date,
      net: [{ amount: '-25.00', currency: 'CAD' }],
      checks: [],
    })),
    accounts,
    paths,
    assumedFrom: 'acc-chequing',
    reports: {
      '2026-11-03': {
        currency: 'CAD',
        spent: [{ id: 'row-0', category: 'food', amount: '1.00', mark: 'exact' }],
      },
      '2026-10-27': { currency: 'CAD', spent: [] },
    },
  }
}

/** invoke without the types, as the page at runtime could send anything. */
const wire = (bridge: Replay) =>
  bridge.invoke as (name: string, input: unknown) => Promise<Wire<unknown>>

describe('transaction.page', () => {
  test('a page of the list, with the nets of the days it falls on and no other', async () => {
    const fixture = aFixture()
    const bridge = replayBridge(fixture)
    const page = await bridge.invoke('transaction.page', { from: 0, limit: 100 })
    expect(page).toEqual({
      ok: true,
      value: {
        total: 250,
        from: 0,
        rows: fixture.rows.slice(0, 100),
        nets: fixture.nets.slice(0, 4),
      },
    })
  })

  test('the last page is short, and one past the end is empty', async () => {
    const fixture = aFixture()
    const bridge = replayBridge(fixture)
    const last = await bridge.invoke('transaction.page', { from: 200, limit: 100 })
    expect(last).toEqual({
      ok: true,
      value: { total: 250, from: 200, rows: fixture.rows.slice(200), nets: fixture.nets.slice(8) },
    })
    const past = await bridge.invoke('transaction.page', { from: 300, limit: 100 })
    expect(past).toEqual({ ok: true, value: { total: 250, from: 300, rows: [], nets: [] } })
  })
})

describe('transaction.position', () => {
  test('where a row sits, and null for one that is not there', async () => {
    const bridge = replayBridge(aFixture())
    await expect(bridge.invoke('transaction.position', { id: 'row-7' })).resolves.toEqual({
      ok: true,
      value: { at: 7 },
    })
    await expect(bridge.invoke('transaction.position', { id: 'row-999' })).resolves.toEqual({
      ok: true,
      value: { at: null },
    })
  })
})

describe('transaction.get', () => {
  test("the live ones in the list's order, and nothing for a stranger", async () => {
    const fixture = aFixture()
    const bridge = replayBridge(fixture)
    const got = await bridge.invoke('transaction.get', {
      ids: ['row-5', 'row-2', 'row-999'],
    })
    expect(got).toEqual({ ok: true, value: [fixture.rows[2], fixture.rows[5]] })
  })
})

describe('the plain reads', () => {
  test('days, accounts, paths, assumedFrom and undo steps come straight from the fixture', async () => {
    const fixture = aFixture()
    const bridge = replayBridge(fixture)
    await expect(bridge.invoke('transaction.days', {})).resolves.toEqual({
      ok: true,
      value: fixture.days,
    })
    await expect(bridge.invoke('account.list', {})).resolves.toEqual({
      ok: true,
      value: fixture.accounts,
    })
    await expect(bridge.invoke('path.list', {})).resolves.toEqual({
      ok: true,
      value: fixture.paths,
    })
    await expect(bridge.invoke('spend.assumedFrom', {})).resolves.toEqual({
      ok: true,
      value: { id: 'acc-chequing' },
    })
    await expect(bridge.invoke('ledger.steps', {})).resolves.toEqual({
      ok: true,
      value: { undo: null, redo: null },
    })
  })
})

describe('import.list', () => {
  test('replays import.list as an empty list', async () => {
    await expect(replayBridge(aFixture()).invoke('import.list', {})).resolves.toEqual({
      ok: true,
      value: [],
    })
  })
})

describe('import.rows', () => {
  test('replays import.rows as an empty list', async () => {
    await expect(
      replayBridge(aFixture()).invoke('import.rows', {
        id: '00000000-0000-0000-0000-000000000001',
      }),
    ).resolves.toEqual({
      ok: true,
      value: [],
    })
  })
})

describe('import.known', () => {
  test('replays import.known as nothing known', async () => {
    await expect(
      replayBridge(aFixture()).invoke('import.known', {
        file: 'july.csv',
        bytes: new Uint8Array(),
        accountId: '00000000-0000-4000-8000-000000000001',
        mapping: {
          date: 'Date',
          amount: { kind: 'signed', column: 'Amount' },
          description: 'Description',
          currency: null,
        },
      }),
    ).resolves.toEqual({
      ok: true,
      value: { lines: [], transfers: [], due: [] },
    })
  })
})

describe('report.spending', () => {
  test('a recorded week answers its report; one not recorded, an empty one', async () => {
    const fixture = aFixture()
    const bridge = replayBridge(fixture)
    await expect(
      bridge.invoke('report.spending', { start: '2026-11-03', end: '2026-11-09' }),
    ).resolves.toEqual({ ok: true, value: fixture.reports['2026-11-03'] })
    await expect(
      bridge.invoke('report.spending', { start: '2026-10-20', end: '2026-10-26' }),
    ).resolves.toEqual({ ok: true, value: { currency: 'CAD', spent: [] } })
  })
})

describe('settings and the clipboard', () => {
  test('density is regular unless the scene says otherwise, and set changes it', async () => {
    const plain = replayBridge(aFixture())
    await expect(plain.invoke('settings.density.get', {})).resolves.toEqual({
      ok: true,
      value: { density: 'regular' },
    })
    const compact = replayBridge(aFixture(), { density: 'compact' })
    await expect(compact.invoke('settings.density.get', {})).resolves.toEqual({
      ok: true,
      value: { density: 'compact' },
    })
    await compact.invoke('settings.density.set', { density: 'large' })
    await expect(compact.invoke('settings.density.get', {})).resolves.toEqual({
      ok: true,
      value: { density: 'large' },
    })
  })

  test('theme.set answers with the theme, clipboard.copy with null', async () => {
    const bridge = replayBridge(aFixture())
    await expect(
      bridge.invoke('settings.theme.set', { theme: 'catppuccin-mocha' }),
    ).resolves.toEqual({
      ok: true,
      value: { theme: 'catppuccin-mocha' },
    })
    await expect(bridge.invoke('clipboard.copy', { text: 'x' })).resolves.toEqual({
      ok: true,
      value: null,
    })
  })

  test('no scene looks rates up', async () => {
    await expect(replayBridge(aFixture()).invoke('settings.rates.get', {})).resolves.toEqual({
      ok: true,
      value: { on: false },
    })
  })

  test('a scene checks for updates', async () => {
    await expect(replayBridge(aFixture()).invoke('settings.updates.get', {})).resolves.toEqual({
      ok: true,
      value: { on: true },
    })
  })

  test('a scene’s file.where answers a stand-in path', async () => {
    await expect(replayBridge(aFixture()).invoke('file.where', {})).resolves.toEqual({
      ok: true,
      value: { path: '/home/you/.local/share/have-fish/ledger.sqlite' },
    })
  })

  test('a scene’s home.get answers the fixture’s currency', async () => {
    await expect(replayBridge(aFixture()).invoke('home.get', {})).resolves.toEqual({
      ok: true,
      value: { currency: 'CAD' },
    })
  })

  test('a scene’s report.costs answers no costs', async () => {
    await expect(
      replayBridge(aFixture()).invoke('report.costs', { date: SCENE_TODAY }),
    ).resolves.toEqual({
      ok: true,
      value: { costs: [] },
    })
  })

  test('a scene’s report.costRows answers no rows', async () => {
    await expect(
      replayBridge(aFixture()).invoke('report.costRows', {
        currency: 'EUR',
        date: SCENE_TODAY,
      }),
    ).resolves.toEqual({
      ok: true,
      value: { rows: [] },
    })
  })

  test('a scene’s report.dayRates answers no rates', async () => {
    await expect(
      replayBridge(aFixture()).invoke('report.dayRates', { currency: 'EUR', date: '2026-11-03' }),
    ).resolves.toEqual({
      ok: true,
      value: { rates: [] },
    })
  })
})

describe('writes', () => {
  const WRITES = [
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
  ] as const

  test.each(WRITES)('%s is refused as unknown, and the fixture is as it was', async (name) => {
    const fixture = aFixture()
    const before = structuredClone(fixture)
    const result = await wire(replayBridge(fixture))(name, {})
    expect(result).toEqual({ ok: false, error: 'COMMAND_UNKNOWN', detail: { name } })
    expect(fixture).toEqual(before)
  })

  test('a name that is no command gets the same refusal, naming it', async () => {
    const result = await wire(replayBridge(aFixture()))('spend.frobnicate', {})
    expect(result).toEqual({
      ok: false,
      error: 'COMMAND_UNKNOWN',
      detail: { name: 'spend.frobnicate' },
    })
  })
})

describe("a scene's rates", () => {
  const days = [
    { date: '2026-10-23', currency: 'EUR' },
    { date: '2026-10-25', currency: 'NTD' },
  ]
  const fetchWith = (fetch: NonNullable<Rates['fetch']>) =>
    replayBridge(aFixture(), { rates: { fetch } }).invoke('rate.fetch', { days })

  test('lookup is off unless the scene turns it on', async () => {
    const on = replayBridge(aFixture(), { rates: { on: true } })
    await expect(on.invoke('settings.rates.get', {})).resolves.toEqual({
      ok: true,
      value: { on: true },
    })
  })

  test('with no fetch named, a fetch is refused as unknown', async () => {
    const off = replayBridge(aFixture(), { rates: { on: true } })
    await expect(off.invoke('rate.fetch', { days })).resolves.toMatchObject({
      error: 'COMMAND_UNKNOWN',
    })
  })

  test('refused: the service unreachable', async () => {
    await expect(fetchWith('refused')).resolves.toEqual({
      ok: false,
      error: 'RATES_NOT_FETCHED',
      detail: undefined,
    })
  })

  test.each(['RATES_NOT_FETCHED', 'RATES_UNREADABLE', 'none'] as const)(
    '%s misses every day asked, with no offer',
    async (why) => {
      await expect(fetchWith(why)).resolves.toEqual({
        ok: true,
        value: { ids: [], fetched: [], missed: days.map((day) => ({ ...day, why, offer: null })) },
      })
    },
  )

  test("offer misses every day, each offered the service's rate a week before", async () => {
    const answered = await fetchWith('offer')
    expect(answered).toEqual({
      ok: true,
      value: {
        ids: [],
        fetched: [],
        missed: [
          { ...days[0], why: 'none', offer: { date: '2026-10-16', rate: '0.0432' } },
          { ...days[1], why: 'none', offer: { date: '2026-10-18', rate: '0.0432' } },
        ],
      },
    })
  })

  test("typed invalid: a typed rate refused as main refuses one that isn't a number", async () => {
    const typed = replayBridge(aFixture(), { rates: { typed: 'invalid' } })
    await expect(
      typed.invoke('rate.write', { date: '2026-10-23', currency: 'EUR', rate: 'abc' }),
    ).resolves.toEqual({ ok: false, error: 'RATE_INVALID', detail: { rate: 'abc' } })
  })

  test('typed saved: a typed rate answered as written', async () => {
    const typed = replayBridge(aFixture(), { rates: { typed: 'saved' } })

    await expect(
      typed.invoke('rate.write', { date: '2026-10-23', currency: 'EUR', rate: '1.5' }),
    ).resolves.toEqual({ ok: true, value: { id: 'scene-rate' } })
  })

  test('waits: never answers', async () => {
    const waited = await Promise.race([
      fetchWith('waits').then(() => 'answered'),
      new Promise((resolve) => setTimeout(() => resolve('waiting'), 20)),
    ])
    expect(waited).toBe('waiting')
  })
})

describe('the listeners', () => {
  test('onChanged is never called, whatever is invoked, and returns an unsubscribe', async () => {
    const bridge = replayBridge(aFixture())
    let calls = 0
    const off = bridge.onChanged(() => {
      calls += 1
    })
    await bridge.invoke('transaction.page', { from: 0, limit: 100 })
    await wire(bridge)('spend.write', {})
    expect(calls).toBe(0)
    expect(typeof off).toBe('function')
    off()
  })

  test('act sends the action to each onAction listener, less the unsubscribed', () => {
    const bridge = replayBridge(aFixture())
    const got: string[] = []
    const off = bridge.onAction((id) => got.push(`first:${id}`))
    bridge.onAction((id) => got.push(`second:${id}`))
    off()
    bridge.act('showReports')
    expect(got).toEqual(['second:showReports'])
  })

  test('setTyping is accepted and does nothing', () => {
    const bridge = replayBridge(aFixture())
    expect(() => bridge.setTyping({ undo: true, redo: false })).not.toThrow()
  })
})

describe('EMPTY', () => {
  test('a bridge over it holds nothing', async () => {
    const bridge = replayBridge(EMPTY)
    await expect(bridge.invoke('transaction.page', { from: 0, limit: 100 })).resolves.toEqual({
      ok: true,
      value: { total: 0, from: 0, rows: [], nets: [] },
    })
    await expect(bridge.invoke('transaction.days', {})).resolves.toEqual({
      ok: true,
      value: [],
    })
    await expect(bridge.invoke('account.list', {})).resolves.toEqual({
      ok: true,
      value: [],
    })
    await expect(bridge.invoke('spend.assumedFrom', {})).resolves.toEqual({
      ok: true,
      value: { id: null },
    })
  })
})

import { randomUUID } from 'node:crypto'
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { addDays, weekOf } from '@have-fish/core/calendar-date'
import { minorUnits } from '@have-fish/core/currencies'
import { cents } from '@have-fish/core/money'
import { shapeOf } from '@have-fish/core/shapes'
import { drizzle } from 'drizzle-orm/better-sqlite3'
import { describe, expect, onTestFinished, test } from 'vitest'
import { balancesQuery } from '../../main/features/accounts/accounts'
import { spendingIn } from '../../main/features/reports/reports'
import { applyLocal } from '../../main/ledger/apply'
import { ok } from '../../main/ledger/fixtures'
import { homeCurrencyIn } from '../../main/ledger/home-currency'
import { rateId } from '../../main/ledger/rate-id'
import { settingId } from '../../main/ledger/setting-id'
import { getDocument } from '../../main/ledger/store'
import { sumText } from '../../renderer/places/reports/report'
import { DAY_MS, dayMs, type Shape } from './book'
import { asksHelp, profileNamed, seedInto, seedsFirst, topUp } from './commands'
import { money, SHAPES } from './guide'
import { checkSandbox } from './journal'
import { CASH, FX, WISE_HOLDS, wise } from './moves'
import { PROFILES } from './profiles'
import {
  hasLedger,
  ledgerPath,
  open,
  realFolders,
  restore,
  sandbox,
  snap,
  type Where,
  write,
} from './sandbox'

const TODAY = '2026-11-08'
const NOW = Date.UTC(2026, 10, 9, 3)
const at = { seed: '1', today: TODAY, nowMs: NOW }

/** A sandbox under a temp folder, deleted when the test finishes. */
function aSandbox(profile = 'year'): Where {
  const base = mkdtempSync(join(tmpdir(), 'havefish-seed-'))
  onTestFinished(() => rmSync(base, { recursive: true, force: true }))
  return sandbox(profile, base)
}

function build(name: string, options = at) {
  const built = PROFILES[name]?.build({ ...options, deviceId: '0123456789abcdef' })
  if (!built) throw new Error(`${name} built nothing`)
  return built.book
}

/** What the ledger file holds: each live account's balances as the guide prints them. */
function ledgerBalances(where: Where): Map<string, string> {
  const ledger = open(where, NOW)
  try {
    const paths = new Map(
      ledger.db
        .prepare<[], { id: string; path: string }>('SELECT id, path FROM accounts')
        .all()
        .map((a) => [a.id, a.path]),
    )
    const held = new Map<string, string[]>()
    for (const { accountId, currency, cents: c } of balancesQuery(drizzle(ledger.db)).all()) {
      if (c === 0) continue
      const path = paths.get(accountId) ?? accountId
      held.set(path, [...(held.get(path) ?? []), `${currency}:${money(c, currency)}`])
    }
    return new Map(
      [...paths.values()].map((p) => [
        p,
        (held.get(p) ?? [])
          .sort()
          .map((s) => s.slice(4))
          .join(' · ') || '0',
      ]),
    )
  } finally {
    ledger.close()
  }
}

/** The guide's balance table, by account. */
function guideBalances(where: Where): Map<string, string> {
  const guide = readFileSync(join(where.root, 'GUIDE.md'), 'utf8')
  const table = guide.slice(guide.indexOf('## Every balance'), guide.indexOf('## What to look for'))
  const rows = table
    .split('\n')
    .filter((l) => /^\| (assets|liabilities|expenses|income|equity)/.test(l))
  return new Map(
    rows.map((row) => {
      const [, path = '', , shown = ''] = row.split('|').map((c) => c.trim())
      const sorted =
        shown === '0'
          ? '0'
          : shown
              .split(' · ')
              .sort((a, b) => a.slice(-3).localeCompare(b.slice(-3)))
              .join(' · ')
      return [path.replace(' (deleted)', ''), sorted]
    }),
  )
}

const liveCount = (where: Where) => {
  const ledger = open(where, NOW)
  try {
    return ledger.db
      .prepare('SELECT count(*) FROM transactions WHERE deletedAt IS NULL')
      .pluck()
      .get()
  } finally {
    ledger.close()
  }
}

/** The home currency the ledger in `where` chose. */
function homeIn(where: Where): string | null {
  const ledger = open(where, NOW)
  try {
    return homeCurrencyIn(ledger.db)
  } finally {
    ledger.close()
  }
}

describe('a seeded year', () => {
  test('the same seed and today give the same ledger, and another seed a different one', () => {
    const docs = (seed: string) =>
      JSON.stringify(build('year', { ...at, seed }).entries.map((e) => [e.doc, e.final]))
    expect(docs('1')).toBe(docs('1'))
    expect(docs('2')).not.toBe(docs('1'))
  })

  test('is written whole, and the guide states every balance the ledger holds', () => {
    const where = aSandbox()
    const report = seedInto(where, 'year', at)

    expect(report.transactions).toBeGreaterThan(1_200)
    expect(guideBalances(where)).toEqual(ledgerBalances(where))
  })

  test('has every shape the guide describes, but the odd cases', () => {
    const found = new Set(build('year').entries.map((e) => e.shape))
    const all = Object.keys(SHAPES).filter((s) => s !== 'edge') as Shape[]

    expect(all.filter((s) => !found.has(s))).toEqual([])
  })

  test('a spend Wise half-converts draws on two balances and balances in each currency', () => {
    const book = build('year')
    const mixed = book.entries.filter(
      (e) => e.shape === 'wise-mixed' && e.doc.postings.length === 6,
    )
    const ids = new Map([...book.accounts.values()].map((a) => [a.id, a.path]))

    expect(mixed.length).toBeGreaterThan(0)
    for (const { doc } of mixed) {
      const wises = doc.postings.filter((p) => ids.get(p.accountId)?.startsWith('assets:wise:'))
      expect(new Set(wises.map((p) => p.currency)).size).toBe(2)
      const sums = new Map<string, number>()
      for (const p of doc.postings)
        sums.set(p.currency, (sums.get(p.currency) ?? 0) + cents(p.amount))
      expect([...sums.values()].every((c) => c === 0)).toBe(true)
    }
  })

  test('leaves no Wise balance or wallet currency below zero, and yen whole', () => {
    const book = build('year')
    const balances = book.finalBalances()
    const kept = [CASH, ...WISE_HOLDS.map(wise)]

    for (const path of kept) {
      for (const [, c] of balances.get(path) ?? []) expect(c).toBeGreaterThanOrEqual(0)
    }
    const whole = book.entries
      .flatMap((e) => e.final.postings)
      .filter((p) => minorUnits(p.currency) === 0)
    expect(whole.length).toBeGreaterThan(0)
    expect(whole.filter((p) => cents(p.amount) % 100 !== 0)).toEqual([])
  })

  test('dates nothing after today', () => {
    const latest = build('year')
      .entries.map((e) => e.doc.date)
      .sort()
      .at(-1)
    expect(latest).toBe(TODAY)
  })

  test('each card statement is one import, and no two share one', () => {
    const byFile = new Map<string, string>()
    for (const { final } of build('year').entries) {
      const { origin } = final
      if (origin.source !== 'import') continue
      const kept = byFile.get(origin.file)
      if (kept === undefined) byFile.set(origin.file, origin.importId)
      else expect(origin.importId).toBe(kept)
    }

    expect(byFile.size).toBeGreaterThan(0)
    expect(new Set(byFile.values()).size).toBe(byFile.size)
    expect([...byFile.values()]).not.toContain('00000000-0000-0000-0000-000000000000')
  })

  test('charges each monthly bill once a month, and stops the one cancelled', () => {
    const book = build('year')
    const times = (series: string) => book.entries.filter((e) => e.series === series).length

    for (const series of ['Netflix', 'Spotify', 'Internet', 'Phone', 'Hydro', 'Family support']) {
      expect(times(series), series).toBe(12)
    }
    expect(times('Disney+')).toBeLessThan(6)
  })

  test('tags.json lists live transactions, each carrying its tag', () => {
    const where = aSandbox()
    seedInto(where, 'year', at)
    const { tags } = JSON.parse(readFileSync(join(where.root, 'tags.json'), 'utf8'))
    const book = build('year')
    const byId = new Map(book.entries.map((e) => [e.final.id, e]))

    expect(Object.keys(tags)).toEqual(
      expect.arrayContaining([
        '#taiwan2026',
        '#china2026',
        '#fix-car',
        '#ottawa-move-2026',
        '#prague-cousin-wedding-2027',
      ]),
    )
    for (const [tag, ids] of Object.entries(tags as Record<string, string[]>)) {
      for (const id of ids) {
        const e = byId.get(id)
        expect(e?.final.deletedAt).toBeNull()
        expect(e?.tags).toContain(tag)
      }
    }
  })

  test('a seeded ledger chose CAD', () => {
    const where = aSandbox()
    seedInto(where, 'year', at)

    expect(homeIn(where)).toBe('CAD')
  })
})

describe('a top-up', () => {
  test('carries a ledger forward to what a full seed from the same start holds', () => {
    const where = aSandbox()
    seedInto(where, 'year', { ...at, today: '2026-10-08', nowMs: Date.UTC(2026, 9, 9, 3) })
    const start = JSON.parse(readFileSync(join(where.root, 'seed.json'), 'utf8')).start
    const added = topUp(where, { today: TODAY, nowMs: NOW })
    const full = PROFILES.year?.build({ ...at, deviceId: '0123456789abcdef' }, start)
    const live = full?.book.entries.filter((e) => e.final.deletedAt === null).length

    expect(added.transactions).toBeGreaterThan(50)
    expect(liveCount(where)).toBe(live)
    // The guide is written from that full seed.
    expect(guideBalances(where)).toEqual(ledgerBalances(where))
  })

  test('keeps the home chosen since', () => {
    const where = aSandbox()
    seedInto(where, 'year', { ...at, today: '2026-10-08', nowMs: Date.UTC(2026, 9, 9, 3) })
    const ledger = open(where, NOW)
    const stored = getDocument(ledger.db, 'setting', settingId('homeCurrency'))
    if (stored === null) throw new Error('the seed chose no home')
    // As Settings writes it: the setting it read, with the code chosen now, its origin kept.
    ok(applyLocal(ledger, [{ ...stored.doc, chosen: 'EUR' }], NOW))
    ledger.close()

    topUp(where, { today: TODAY, nowMs: NOW })

    expect(homeIn(where)).toBe('EUR')
  })

  test('adds nothing when the ledger already reaches today', () => {
    const where = aSandbox()
    seedInto(where, 'year', at)

    expect(topUp(where, { today: TODAY, nowMs: NOW }).transactions).toBe(0)
  })
})

describe('the other profiles', () => {
  test('edge has its odd cases, and the guide states their balances', () => {
    const where = aSandbox('edge')
    seedInto(where, 'edge', at)

    expect(build('edge').entries.filter((e) => e.shape === 'edge').length).toBeGreaterThan(50)
    expect(guideBalances(where)).toEqual(ledgerBalances(where))
  })

  test('starter has balances and nothing spent', () => {
    const shapes = new Set(build('starter').entries.map((e) => e.shape))
    expect([...shapes]).toEqual(['opening'])
  })

  test('empty writes no ledger file', () => {
    const where = aSandbox('empty')
    seedInto(where, 'empty', at)
    expect(() => readFileSync(ledgerPath(where))).toThrow()
  })

  test('the decade reaches the performance budget', () => {
    const n = build('decade').entries.length
    expect(n).toBeGreaterThan(45_000)
    expect(n).toBeLessThan(55_000)
  })
})

/** A traveller seeded at `today`, and the same book built again: another device, same entry ids. */
function seededTraveller(today = TODAY) {
  const where = aSandbox('traveller')
  seedInto(where, 'traveller', { ...at, today })
  return { where, book: build('traveller', { ...at, today }) }
}

/** The spends Reports counts from `start` to `end`, in the ledger `where` holds. */
function spentIn(where: Where, { start, end }: { start: string; end: string }) {
  const ledger = open(where, NOW)
  try {
    const report = spendingIn(ledger.db, { start, end })
    if (!report.ok) throw new Error(`no report: ${JSON.stringify(report.failure)}`)
    return report.value.spent
  } finally {
    ledger.close()
  }
}

/** Each placed spend's line in its week's report, by description. */
function placedLines({ where, book }: ReturnType<typeof seededTraveller>) {
  const lines = new Map<string, ReturnType<typeof spentIn>[number] | undefined>()
  for (const { entry } of book.placed) {
    if (entry === null) continue
    const spent = spentIn(where, weekOf(entry.final.date))
    lines.set(
      entry.final.description,
      spent.find((s) => s.id === entry.final.id),
    )
  }
  return lines
}

/** Each placed spend's line in its week's report, by description, with today `today`. */
const spendsAt = (today: string) => placedLines(seededTraveller(today))

const MARKS = {
  'Airport express': 'exact',
  'Dinner in Roma Norte': 'exact',
  'Market in Coyoacán': 'estimate',
  'Hotel in Roma Norte': 'mine',
  'Souvenir paid in euros': 'cost',
  Museum: 'borrowed',
  'Manga paid in leftover yen': 'missing',
  'Ferry paid in kuna': 'missing',
  'Bakery paid in kuna': 'missing',
  'Ramen paid in yen': 'missing',
  'Market paid in kuna': 'missing',
  'Bubble tea paid in NTD': 'missing',
}

describe('a seeded traveller', () => {
  test('the same seed and today give the same entries and rates, and another seed other entries', () => {
    const entries = (seed: string) =>
      JSON.stringify(build('traveller', { ...at, seed }).entries.map((e) => [e.doc, e.final]))
    const rates = (seed: string) => JSON.stringify(build('traveller', { ...at, seed }).rates)

    expect(entries('1')).toBe(entries('1'))
    expect(rates('1')).toBe(rates('1'))
    expect(entries('2')).not.toBe(entries('1'))
  })

  test('is written whole, and the ledger check finds it sound', () => {
    const where = aSandbox('traveller')
    seedInto(where, 'traveller', at)

    expect(checkSandbox(where)).toEqual({ faults: [], pending: 0 })
  })

  test('its guide states every balance the ledger holds', () => {
    const where = aSandbox('traveller')
    seedInto(where, 'traveller', at)

    expect(guideBalances(where)).toEqual(ledgerBalances(where))
  })
})

describe("a traveller's placed spends", () => {
  test.each([
    ['a Sunday', '2026-11-08'],
    ['a Monday', '2026-11-09'],
  ])('each reads its mark with today %s', (_, today) => {
    const marks = Object.fromEntries([...spendsAt(today)].map(([name, line]) => [name, line?.mark]))
    expect(marks).toEqual(MARKS)
  })

  test('the Museum borrows the Friday before it, not the Monday after', () => {
    expect(spendsAt(TODAY).get('Museum')?.guess?.from?.date).toBe('2026-10-30')
  })

  test.each([
    ['a Sunday', '2026-11-08'],
    ['a Monday', '2026-11-09'],
  ])('a trip’s spends read no borrowed mark with today %s', (_, today) => {
    const seeded = seededTraveller(today)
    const trips = ['Lunch in Lisbon', 'Noodles in Chengdu', 'Lunch in London']
    const lines = seeded.book.entries
      .filter((entry) => trips.includes(entry.final.description))
      .map((entry) => ({
        description: entry.final.description,
        mark: spentIn(seeded.where, weekOf(entry.final.date)).find((s) => s.id === entry.final.id)
          ?.mark,
      }))

    expect(lines.length).toBeGreaterThan(0)
    for (const { description, mark } of lines) expect(mark, description).not.toBe('borrowed')
  })

  test('the week before last asks an HRK rate for each of its two days', () => {
    const seeded = seededTraveller()
    const spent = placedLines(seeded)
    const dayOf = (name: string) =>
      seeded.book.placed.find(({ entry }) => entry?.final.description === name)?.entry?.final.date
    const asks = ['Ferry paid in kuna', 'Bakery paid in kuna'].map((name) => [
      spent.get(name)?.guess?.date,
      dayOf(name),
    ])

    for (const [asked, day] of asks) expect(asked).toBe(day)
    expect(asks[0]?.[0]).not.toBe(asks[1]?.[0])
  })

  test('this week’s kuna market asks the day its cash came, last Monday', () => {
    const guess = spendsAt(TODAY).get('Market paid in kuna')?.guess

    expect(guess).toMatchObject({ date: weekOf(addDays(TODAY, -7)).start, came: true })
  })

  test('the hotel counts 2,400.00 MXN at the typed 0.0742', () => {
    expect(spendsAt(TODAY).get('Hotel in Roma Norte')?.amount).toBe('178.08')
  })

  test('the dinner counts what the CAD card was charged', () => {
    expect(spendsAt(TODAY).get('Dinner in Roma Norte')?.amount).toBe('63.40')
  })

  test('the last three weeks hold only the placed spends', () => {
    const { where, book } = seededTraveller()
    const placed = book.placed.flatMap(({ entry }) => (entry === null ? [] : [entry.final.id]))
    const found = spentIn(where, { start: '2026-10-19', end: TODAY }).map((s) => s.id)

    expect(placed).toHaveLength(12)
    expect(found.sort()).toEqual(placed.sort())
  })

  test('gives each placed spend a row of its own in its week, but the HRK pair one on two days', () => {
    const seeded = seededTraveller()
    const spent = placedLines(seeded)
    const finals = seeded.book.placed.flatMap(({ entry }) => (entry === null ? [] : [entry.final]))
    const rows = Map.groupBy(
      finals,
      (f) => `${weekOf(f.date).start} ${spent.get(f.description)?.category}`,
    )
    const shared = [...rows].filter(([, held]) => held.length > 1)
    const dayOf = (name: string) => finals.find((f) => f.description === name)?.date ?? ''
    const [ferry, bakery] = [dayOf('Ferry paid in kuna'), dayOf('Bakery paid in kuna')]

    expect(finals).toHaveLength(12)
    expect(shared.map(([row, held]) => [row, held.map((f) => f.description)])).toEqual([
      ['2026-10-19 fun', ['Ferry paid in kuna', 'Bakery paid in kuna']],
    ])
    expect(ferry).not.toBe(bakery)
    expect(weekOf(ferry)).toEqual(weekOf(bakery))
  })
})

describe("a traveller's rates", () => {
  test('come only from the codes the service quotes: no JPY, HRK or NTD', () => {
    const codes = [...new Set(build('traveller').rates.map((r) => r.from))].sort()
    expect(codes).toEqual(['CNY', 'EUR', 'GBP', 'MXN', 'USD'])
  })

  test.each([
    ['a Sunday', '2026-11-08', '2025-11-09', '2026-11-06'],
    ['a Monday', '2026-11-09', '2025-11-10', '2026-11-09'],
  ])(
    'are fetched every weekday of the year to today %s, for each code, published that day',
    (_, today, first, last) => {
      const weekdays: string[] = []
      for (let date = first; date <= today; date = addDays(date, 1)) {
        if (date < addDays(weekOf(date).start, 5)) weekdays.push(date)
      }
      const fetched = build('traveller', { ...at, today }).rates.filter(
        (r) => r.origin.source === 'system',
      )

      expect([weekdays[0], weekdays.at(-1)]).toEqual(['2025-11-10', last])
      for (const code of ['USD', 'EUR', 'CNY', 'GBP', 'MXN']) {
        const ofCode = fetched.filter((r) => r.from === code)
        expect(
          ofCode.map((r) => r.date),
          code,
        ).toEqual(weekdays)
        expect(
          ofCode.filter((r) => r.published !== r.date),
          code,
        ).toEqual([])
      }
    },
  )

  test("one is typed: MXN on the hotel's day", () => {
    const typed = build('traveller').rates.filter((r) => r.origin.source === 'manual')
    expect(
      typed.map(({ from, date, rate, published }) => ({ from, date, rate, published })),
    ).toEqual([{ from: 'MXN', date: '2026-10-29', rate: '0.0742', published: null }])
  })

  test('each goes into CAD', () => {
    const rates = build('traveller').rates
    expect(rates.length).toBeGreaterThan(0)
    expect(rates.filter((r) => r.to !== 'CAD')).toEqual([])
  })

  test('each has the id the app would give it', () => {
    const rates = build('traveller').rates
    expect(rates.length).toBeGreaterThan(0)
    expect(rates.filter((r) => r.id !== rateId(r))).toEqual([])
  })

  test('a write after a day leaves out the rates on or before it', () => {
    const where = aSandbox('traveller')
    const book = build('traveller')
    const ledger = open(where, NOW)
    try {
      write(ledger, book, '2026-10-30')
      const written = ledger.db.prepare('SELECT count(*) FROM rates').pluck().get()
      const onTheDay = ledger.db
        .prepare('SELECT count(*) FROM rates WHERE date = ?')
        .pluck()
        .get('2026-10-30')
      const after = book.rates.filter((r) => r.date > '2026-10-30').length

      expect(after).toBeGreaterThan(0)
      expect(written).toBe(after)
      expect(onTheDay).toBe(0)
    } finally {
      ledger.close()
    }
  })
})

describe("a traveller's accounts", () => {
  test('take no wallet below zero', () => {
    const balances = build('traveller').finalBalances()
    const wallets = [...balances].filter(([path]) => path.startsWith('assets:cash:'))

    expect(wallets.length).toBeGreaterThan(0)
    for (const [path, held] of wallets) {
      for (const [cur, c] of held) expect(c, `${path} ${cur}`).toBeGreaterThanOrEqual(0)
    }
  })

  test('hold pounds as cash and owe them on the card at once', () => {
    const balances = build('traveller').finalBalances()

    expect(balances.get('assets:cash:gbp')?.get('GBP')).toBeGreaterThan(0)
    expect(balances.get('liabilities:card:gbp')?.get('GBP')).toBeLessThan(0)
  })

  test('start the euros at a known cost, through the conversion account', () => {
    const book = build('traveller')
    const kinds = new Map([...book.accounts.values()].map((a) => [a.id, a.kind]))
    const euros = book.accounts.get('assets:cash:eur')?.id
    const first = book.entries.find((e) => e.final.postings.some((p) => p.accountId === euros))
    const legs = (first?.final.postings ?? []).map((p) => ({
      accountId: p.accountId,
      cents: cents(p.amount),
      currency: p.currency,
    }))

    expect(shapeOf(legs, (id) => kinds.get(id))).toMatchObject({
      shape: 'start',
      via: book.accounts.get(FX)?.id,
      opening: { cents: -16_250, currency: 'CAD' },
    })
  })
})

describe("a traveller's guide", () => {
  test('has a Rates row for each placed state, in the week, day and row the ledger shows it', () => {
    const seeded = seededTraveller()
    const lines = readFileSync(join(seeded.where.root, 'GUIDE.md'), 'utf8').split('\n')
    const spent = placedLines(seeded)
    const WEEKS = ['This week', 'Last week', 'The week before last']
    const weeksBack = (date: string) =>
      (dayMs(weekOf(TODAY).start) - dayMs(weekOf(date).start)) / (7 * DAY_MS)
    const spends = seeded.book.placed.flatMap(({ entry, state, look }) => {
      if (entry === null) return []
      const day = entry.final.date
      const { start, end } = weekOf(day)
      const week = `${WEEKS[weeksBack(day)]}, ${start} to ${end}`
      const row = spent.get(entry.final.description)?.category
      return [`| ${week} | ${day} | ${row} | ${state} | ${look} |`]
    })
    const accounts = [
      '| Accounts | 2025-11-09 | assets:cash:eur | cost known: 130.00 EUR started at a cost of 162.50 CAD | A euro spend reads as cost: see Souvenir paid in euros |',
      '| Accounts | 2025-11-09 | assets:cash:jpy | no cost: 50,000 JPY started with none, and no JPY rate in the ledger | A yen spend has no rate: see Ramen paid in yen |',
      '| Accounts | 2025-11-09 | assets:cash:gbp and liabilities:card:gbp | cash and owed at once | Both under Every balance: the wallet above zero, the card owing |',
    ]
    const museum = seeded.book.placed.find((p) => p.entry?.final.description === 'Museum')

    expect(spends).toHaveLength(12)
    expect([...accounts, ...spends].filter((l) => !lines.includes(l))).toEqual([])
    expect(museum?.look).toContain(`${spent.get('Museum')?.guess?.from?.date}'s rate`)
  })

  test('says the looks of a figure with nothing counted in the words the app gives it', () => {
    const seeded = seededTraveller()
    const spent = placedLines(seeded)
    const looks = ['Manga paid in leftover yen', 'Ramen paid in yen'].map((name) => {
      const placed = seeded.book.placed.find((p) => p.entry?.final.description === name)
      const uncounted = spent.get(name)?.uncounted
      if (placed === undefined || uncounted === undefined) throw new Error(`no ${name}`)
      const one = { currency: uncounted.currency, cents: cents(uncounted.amount) }
      return { look: placed.look, said: `\`${sumText(0, [one], 'CAD')}\` alone` }
    })

    expect(looks).toHaveLength(2)
    for (const { look, said } of looks) expect(look.startsWith(said), look).toBe(true)
  })

  test('a year has no rate and no Rates section', () => {
    const book = build('year')
    const where = aSandbox()
    seedInto(where, 'year', at)

    expect(book.rates).toEqual([])
    expect(book.placed).toEqual([])
    expect(readFileSync(join(where.root, 'GUIDE.md'), 'utf8')).not.toContain('## Rates')
  })
})

/** A settings file in `where`'s app folder, as the app leaves one. */
function settingsIn(where: Where): string {
  mkdirSync(where.config, { recursive: true })
  const file = join(where.config, 'settings.json')
  writeFileSync(file, '{"theme":"dark"}')
  return file
}

describe('a profile that starts fresh', () => {
  test('traveller and empty do, and no other', () => {
    const fresh = Object.entries(PROFILES).filter(([, p]) => p.fresh)
    expect(fresh.map(([name]) => name)).toEqual(['traveller', 'empty'])
  })

  test('its seed leaves no settings and no install id', () => {
    const where = aSandbox('empty')
    const settings = settingsIn(where)
    writeFileSync(join(where.config, 'install-id'), 'an old one')

    seedInto(where, 'empty', at)

    expect(existsSync(settings)).toBe(false)
    expect(existsSync(join(where.config, 'install-id'))).toBe(false)
  })

  test('and no ledger the app made last time', () => {
    const where = aSandbox('empty')
    mkdirSync(where.data, { recursive: true })
    writeFileSync(ledgerPath(where), 'the last try')

    seedInto(where, 'empty', at)

    expect(existsSync(ledgerPath(where))).toBe(false)
  })

  test("the traveller's seed leaves no settings and a new install id, and writes a ledger", () => {
    const where = aSandbox('traveller')
    const settings = settingsIn(where)
    const installId = join(where.config, 'install-id')
    const planted = randomUUID()
    writeFileSync(installId, `${planted}\n`)

    seedInto(where, 'traveller', at)

    expect(existsSync(settings)).toBe(false)
    expect(readFileSync(installId, 'utf8').trim()).not.toBe(planted)
    expect(hasLedger(where)).toBe(true)
  })

  test('a top-up refuses the traveller', () => {
    const where = aSandbox('traveller')
    seedInto(where, 'traveller', at)

    expect(() => topUp(where, { today: TODAY, nowMs: NOW })).toThrow(/traveller has no days to add/)
  })

  test('another profile keeps its settings', () => {
    const where = aSandbox('starter')
    const settings = settingsIn(where)

    seedInto(where, 'starter', at)

    expect(readFileSync(settings, 'utf8')).toBe('{"theme":"dark"}')
  })

  test("the real folder keeps the app's own settings", () => {
    const home = mkdtempSync(join(tmpdir(), 'havefish-real-'))
    onTestFinished(() => rmSync(home, { recursive: true, force: true }))
    // Its notes go under the temp folder, not desktop/.sandbox/real.
    const real = {
      ...realFolders({ XDG_DATA_HOME: join(home, 'data'), XDG_CONFIG_HOME: join(home, 'config') }),
      root: join(home, 'notes'),
    }
    const settings = settingsIn(real)

    seedInto(real, 'empty', at)

    expect(readFileSync(settings, 'utf8')).toBe('{"theme":"dark"}')
  })
})

describe('when try seeds first', () => {
  test.each([
    ['a fresh profile, seeded before', 'empty', false, true, true],
    ['a fresh profile with a ledger, seeded before', 'traveller', false, true, true],
    ['another, seeded before', 'year', false, true, false],
    ['another, seeded before, with --fresh', 'year', true, true, true],
    ['another, never seeded', 'year', false, false, true],
  ])('%s', (_, name, fresh, seeded, seeds) => {
    expect(seedsFirst(profileNamed(name), { fresh, seeded })).toBe(seeds)
  })
})

describe('asking for help', () => {
  test.each([[[]], [['help']], [['--help']], [['-h']], [['year', '--help']], [['empty', '-h']]])(
    '%j is help',
    (argv) => {
      expect(asksHelp(argv)).toBe(true)
    },
  )

  test.each([[['year']], [['journal', 'help']], [['year', '--fresh']], [['helpful']]])(
    '%j is not',
    (argv) => {
      expect(asksHelp(argv)).toBe(false)
    },
  )
})

describe('safety', () => {
  test('refuses while the app has the folder open', () => {
    const where = aSandbox()
    mkdirSync(join(where.env.XDG_CONFIG_HOME, 'have-fish'), { recursive: true })
    symlinkSync(
      `somehost-${process.pid}`,
      join(where.env.XDG_CONFIG_HOME, 'have-fish', 'SingletonLock'),
    )

    expect(() => seedInto(where, 'year', at)).toThrow(/has this ledger open/)
  })

  test('refuses the real folder when a ledger is already there', () => {
    const home = mkdtempSync(join(tmpdir(), 'havefish-real-'))
    onTestFinished(() => rmSync(home, { recursive: true, force: true }))
    const real = realFolders({
      XDG_DATA_HOME: join(home, 'data'),
      XDG_CONFIG_HOME: join(home, 'config'),
    })
    mkdirSync(real.data, { recursive: true })
    writeFileSync(ledgerPath(real), 'mine')

    expect(() => seedInto(real, 'starter', at)).toThrow(/already a ledger/)
    expect(readFileSync(ledgerPath(real), 'utf8')).toBe('mine')
  })

  test('snap and restore bring back the ledger as it was', () => {
    const where = aSandbox('edge')
    seedInto(where, 'edge', at)
    const before = ledgerBalances(where)
    snap(where, 'kept')
    seedInto(where, 'starter', at)
    expect(ledgerBalances(where)).not.toEqual(before)

    restore(where, 'kept')
    expect(ledgerBalances(where)).toEqual(before)
  })
})

// A year of travel ending today: home in CAD, pay in CAD and USD, four trips, and
// rates fetched each weekday. Its last three weeks hold only the rate states placed on
// purpose, each a row of the guide's Rates section, so a report shows each one alone.

import type { AccountKind } from '@have-fish/core/account-kind'
import { nameOf } from '@have-fish/core/account-path'
import { addDays, weekOf } from '@have-fish/core/calendar-date'
import { type Book, DAY_MS, dayMs, type Entry, type Leg, type Shape } from './book'
import { CHEQUING, FX, OPENING_PATH, spend, VISA } from './moves'
import { convert, type Rated, rateOn } from './rates'

/** The wallet that holds `currency`. */
const cash = (currency: string) => `assets:cash:${currency.toLowerCase()}`

const USD_BANK = 'assets:bank:usd'
const EUR_CASH = cash('EUR')
const JPY_CASH = cash('JPY')
const GBP_CASH = cash('GBP')
const GBP_CARD = 'liabilities:card:gbp'
const MXN_CARD = 'liabilities:card:mxn'
const HRK_CASH = cash('HRK')
const HRK_CARD = 'liabilities:card:hrk'
const NTD_CASH = cash('NTD')

/** Each account, its kind and currency, and what it started with: null for nothing. */
const ACCOUNTS: [path: string, kind: AccountKind, currency: string, start: number | null][] = [
  [CHEQUING, 'bank', 'CAD', 300_000],
  [VISA, 'card', 'CAD', null],
  [USD_BANK, 'bank', 'USD', 100_000],
  // Started at a cost, below.
  [EUR_CASH, 'cash', 'EUR', null],
  [cash('CNY'), 'cash', 'CNY', null],
  [JPY_CASH, 'cash', 'JPY', 5_000_000],
  [GBP_CASH, 'cash', 'GBP', null],
  [GBP_CARD, 'card', 'GBP', null],
  // MXN is spent on a card and never held, so the pool has no rate for it: Reports reads the book.
  [MXN_CARD, 'card', 'MXN', null],
  // Started last week, below: the pair before it then holds no HRK, so each asks its own day.
  [HRK_CASH, 'cash', 'HRK', null],
  [HRK_CARD, 'card', 'HRK', null],
  [NTD_CASH, 'cash', 'NTD', 200_000],
]

/** The codes the rate service quotes here, fetched each weekday. */
const FETCHED = ['USD', 'EUR', 'CNY', 'GBP', 'MXN'] as const satisfies readonly Rated[]

type Trip = {
  currency: Rated
  /** Its first day, a Monday, in days from the week before last's Monday. */
  from: number
  cents: number
  description: string
}

const TRIPS: Trip[] = [
  { currency: 'EUR', from: -273, cents: 4_500, description: 'Lunch in Lisbon' },
  { currency: 'CNY', from: -203, cents: 30_000, description: 'Noodles in Chengdu' },
  { currency: 'JPY', from: -133, cents: 300_000, description: 'Lunch in Osaka' },
  { currency: 'GBP', from: -63, cents: 4_000, description: 'Lunch in London' },
]

const EVERYDAY = [
  ['expenses:food', 'Groceries'],
  ['expenses:food', 'Lunch'],
  ['expenses:transit', 'Transit'],
] as const

/** A year of travel ending `today`, each rate state placed on purpose. Answers its first day. */
export function travel(book: Book, today: string): string {
  const start = addDays(today, -364)
  const thisWeek = weekOf(today).start
  const lastWeek = addDays(thisWeek, -7)
  const before = addDays(thisWeek, -14)

  openTravellerAccounts(book, start)
  liveUntil(book, start, before)
  weekdayRates(book, start, today)
  placeWeekBefore(book, before)
  startKuna(book, lastWeek)
  placeLastWeek(book, lastWeek)
  placeThisWeek(book, today)
  return start
}

function openTravellerAccounts(book: Book, start: string) {
  for (const [path, kind, currency, cents] of ACCOUNTS) {
    book.open(path, kind, currency, start)
    if (cents === null) continue
    book.add(
      start,
      'Starting balance',
      [
        [path, cents, currency],
        [OPENING_PATH, -cents, currency],
      ],
      { shape: 'opening' },
    )
  }
  // 130.00 EUR that cost 162.50 CAD, through the conversion account as the app starts one.
  book.add(
    start,
    'Starting balance',
    [
      [EUR_CASH, 13_000, 'EUR'],
      [FX, -13_000, 'EUR'],
      [FX, 16_250, 'CAD'],
      [OPENING_PATH, -16_250, 'CAD'],
    ],
    { shape: 'opening' },
  )
  const accounts = (row: string, state: string, look: string) =>
    book.placed.push({ week: 'Accounts', day: start, row, state, look, entry: null })
  accounts(
    EUR_CASH,
    'cost known: 130.00 EUR started at a cost of 162.50 CAD',
    'A euro spend reads as cost: see Souvenir paid in euros',
  )
  accounts(
    JPY_CASH,
    'no cost: 50,000 JPY started with none, and no JPY rate in the ledger',
    'A yen spend has no rate: see Ramen paid in yen',
  )
  accounts(
    `${GBP_CASH} and ${GBP_CARD}`,
    'cash and owed at once',
    'Both under Every balance: the wallet above zero, the card owing',
  )
}

/** 200.00 HRK in cash with no cost, after the week before last's kuna spends. */
function startKuna(book: Book, day: string) {
  book.add(
    day,
    'Starting balance',
    [
      [HRK_CASH, 20_000, 'HRK'],
      [OPENING_PATH, -20_000, 'HRK'],
    ],
    { shape: 'opening' },
  )
  book.placed.push({
    week: 'Last week',
    day,
    row: HRK_CASH,
    state: 'no cost: 200.00 HRK started this Monday with none, and no HRK rate in the ledger',
    look: "A kuna spend after it asks this day's rate: see Market paid in kuna",
    entry: null,
  })
}

/** Pay, rent, the card paid off, a spend each day at home, and the trips: up to `before`. */
function liveUntil(book: Book, start: string, before: string) {
  for (let date = start; date < before; date = addDays(date, 1)) {
    const day = Number(date.slice(8, 10))
    if (day === 1) {
      book.add(date, 'Pay', [
        [CHEQUING, 240_000, 'CAD'],
        ['income:salary', -240_000, 'CAD'],
      ])
      book.add(date, 'Pay from the US client', [
        [USD_BANK, 60_000, 'USD'],
        ['income:us', -60_000, 'USD'],
      ])
      book.add(date, 'Rent', [
        ['expenses:rent', 165_000, 'CAD'],
        [CHEQUING, -165_000, 'CAD'],
      ])
    }
    if (day === 15) {
      book.add(date, 'Pay', [
        [CHEQUING, 240_000, 'CAD'],
        ['income:salary', -240_000, 'CAD'],
      ])
    }
    if (day === 22) {
      const owed = -book.balance(VISA, 'CAD')
      if (owed > 0) {
        book.add(
          date,
          'Card payment',
          [
            [VISA, owed, 'CAD'],
            [CHEQUING, -owed, 'CAD'],
          ],
          { shape: 'card-payoff' },
        )
      }
    }
    const fromBefore = (dayMs(date) - dayMs(before)) / DAY_MS
    const trip = TRIPS.find((t) => t.from <= fromBefore && fromBefore <= t.from + 6)
    if (trip === undefined) everyday(book, date)
    else onTrip(book, trip, date, fromBefore - trip.from)
  }
}

function everyday(book: Book, date: string) {
  const r = book.rng(date, 'traveller')
  const [category, description] = r.pick(EVERYDAY)
  spend(book, date, VISA, category, r.cents(4, 60), description)
}

/** A trip's day `n`: money changed on its first two days, then lunch, from wallet or card. */
function onTrip(book: Book, trip: Trip, date: string, n: number) {
  const { currency } = trip
  const wallet = cash(currency)
  // The yen trip draws on the yen it started with, so yen never has a known cost. Every other
  // trip changes CAD alone: the US account started with no cost on a Sunday, so money changed
  // from it borrows a day's rate.
  if (currency !== 'JPY' && n === 0)
    exchange(book, date, [CHEQUING, 70_000, 'CAD'], [wallet, currency])
  const onCard = currency === 'GBP' && n % 2 === 1
  const from = onCard ? GBP_CARD : wallet
  const legs = spendLegs(from, 'expenses:travel', trip.cents, currency)
  book.add(date, trip.description, legs, { shape: onCard ? 'spend' : 'cash-foreign' })
}

/** Money changed between two of my accounts, through the conversion account. */
function exchange(
  book: Book,
  date: string,
  [fromPath, cents, currency]: [string, number, Rated],
  [toPath, toCurrency]: [string, Rated],
) {
  const into = convert(currency, toCurrency, cents, date)
  book.add(
    date,
    'Exchange',
    [
      [fromPath, -cents, currency],
      [FX, cents, currency],
      [FX, -into, toCurrency],
      [toPath, into, toCurrency],
    ],
    { shape: 'transfer' },
  )
}

/** Each quoted code's rate on each weekday, as the service publishes them. */
function weekdayRates(book: Book, start: string, today: string) {
  for (let date = start; date <= today; date = addDays(date, 1)) {
    if (date >= addDays(weekOf(date).start, 5)) continue
    for (const code of FETCHED) book.addRate(date, code, rateOn(code, date).toFixed(6), 'system')
  }
}

/** What the guide says of a placed spend: its week, its state, and what the app shows. */
type Said = { week: string; state: string; look: string }

/** A spend placed on purpose: `entry`, in `category`'s row of the guide. */
function place(book: Book, entry: Entry, category: string, { week, state, look }: Said) {
  book.placed.push({ week, day: entry.final.date, row: nameOf(category), state, look, entry })
}

/** A spend of one currency, shaped as a wallet's spend unless it says otherwise. */
type Spend = {
  date: string
  description: string
  from: string
  category: string
  cents: number
  currency: string
  shape?: Shape
}

/** Adds `spend` and places it as `said`. */
function placeSpend(book: Book, spend: Spend, said: Said) {
  const { date, description, from, category, cents, currency, shape = 'cash-foreign' } = spend
  const legs = spendLegs(from, category, cents, currency)
  place(book, book.add(date, description, legs, { shape }), category, said)
}

/** A spend's two legs: into the category, out of what paid it. */
function spendLegs(from: string, category: string, cents: number, currency: string): Leg[] {
  return [
    [category, cents, currency],
    [from, -cents, currency],
  ]
}

function placeWeekBefore(book: Book, before: string) {
  const week = 'The week before last'
  placeSpend(
    book,
    {
      date: addDays(before, 1),
      description: 'Ferry paid in kuna',
      from: HRK_CARD,
      category: 'expenses:fun',
      cents: 4_000,
      currency: 'HRK',
    },
    {
      week,
      state: 'missing: HRK on two days of one week',
      look:
        "The week's figure: an HRK line for each day. Fetch rates, then Allow this once: each " +
        'says `The closest HRK rate is …, from ….`, with its own Use it, which writes its day',
    },
  )
  placeSpend(
    book,
    {
      date: addDays(before, 3),
      description: 'Bakery paid in kuna',
      from: HRK_CARD,
      category: 'expenses:fun',
      cents: 1_200,
      currency: 'HRK',
    },
    { week, state: 'missing: the second HRK day', look: 'A line of its own, after the ferry’s' },
  )
}

function placeLastWeek(book: Book, lastWeek: string) {
  const week = 'Last week'
  const day = (n: number) => addDays(lastWeek, n)
  placeSpend(
    book,
    {
      date: lastWeek,
      description: 'Airport express',
      from: VISA,
      category: 'expenses:transit',
      cents: 2_400,
      currency: 'CAD',
      shape: 'spend',
    },
    { week, state: 'exact: in CAD', look: '24.00, with no line under it' },
  )
  const dinner = book.add(
    day(1),
    'Dinner in Roma Norte',
    [
      ['expenses:dining', 85_000, 'MXN'],
      [FX, -85_000, 'MXN'],
      [FX, 6_340, 'CAD'],
      [VISA, -6_340, 'CAD'],
    ],
    { shape: 'card-foreign' },
  )
  place(book, dinner, 'expenses:dining', {
    week,
    state: 'exact: 850.00 MXN on the CAD card, charged 63.40 CAD',
    look: '63.40, with no line under it',
  })
  placeSpend(
    book,
    {
      date: day(2),
      description: 'Market in Coyoacán',
      from: MXN_CARD,
      category: 'expenses:groceries',
      cents: 38_000,
      currency: 'MXN',
      shape: 'spend',
    },
    {
      week,
      state: 'estimate: the rate fetched that day',
      look: 'A dotted line, muted, and a click opens the rates it used',
    },
  )
  book.addRate(day(3), 'MXN', '0.0742', 'manual')
  placeSpend(
    book,
    {
      date: day(3),
      description: 'Hotel in Roma Norte',
      from: MXN_CARD,
      category: 'expenses:lodging',
      cents: 240_000,
      currency: 'MXN',
      shape: 'spend',
    },
    {
      week,
      state: 'mine: 0.0742, typed for that day',
      look: '178.08, with a dotted line, muted; clicked, the rate I typed',
    },
  )
  placeSpend(
    book,
    {
      date: day(4),
      description: 'Souvenir paid in euros',
      from: EUR_CASH,
      category: 'expenses:gifts',
      cents: 1_250,
      currency: 'EUR',
    },
    {
      week,
      state: 'cost: what the euros cost',
      look: "A dotted line, muted; clicked, the euros' average rate",
    },
  )
  placeSpend(
    book,
    {
      date: day(5),
      description: 'Museum',
      from: MXN_CARD,
      category: 'expenses:fun',
      cents: 12_000,
      currency: 'MXN',
      shape: 'spend',
    },
    {
      week,
      state: 'borrowed: no rate on a Saturday',
      look: `A wavy line in the error's colour; clicked, it borrows ${day(4)}'s rate`,
    },
  )
  placeSpend(
    book,
    {
      date: day(6),
      description: 'Manga paid in leftover yen',
      from: JPY_CASH,
      category: 'expenses:books',
      cents: 120_000,
      currency: 'JPY',
    },
    {
      week,
      state: 'missing: no JPY rate on any day',
      look:
        "`1,200 JPY` alone, with nothing counted, wavy in the error's colour; clicked, " +
        '`JPY · no rate on any day`',
    },
  )
}

function placeThisWeek(book: Book, today: string) {
  const week = 'This week'
  placeSpend(
    book,
    {
      date: today,
      description: 'Ramen paid in yen',
      from: JPY_CASH,
      category: 'expenses:dining',
      cents: 150_000,
      currency: 'JPY',
    },
    {
      week,
      state: 'missing: no JPY rate on any day',
      look:
        "`1,500 JPY` alone, with nothing counted, wavy in the error's colour. Fetch rates, Allow " +
        'this once with the network off: `Something went wrong when fetching the rate. Try ' +
        'again later, or enter one instead.` Type 0.0091 for JPY: 13.65',
    },
  )
  placeSpend(
    book,
    {
      date: today,
      description: 'Market paid in kuna',
      from: HRK_CASH,
      category: 'expenses:groceries',
      cents: 7_500,
      currency: 'HRK',
    },
    {
      week,
      state: 'missing: the service stopped HRK at the end of 2022',
      look: 'Fetch rates, Allow this once: `The closest HRK rate is …, from ….`, with Use it under it',
    },
  )
  placeSpend(
    book,
    {
      date: today,
      description: 'Bubble tea paid in NTD',
      from: NTD_CASH,
      category: 'expenses:snacks',
      cents: 30_000,
      currency: 'NTD',
    },
    {
      week,
      state: 'missing: the service never quotes NTD',
      look:
        'Fetch rates, Allow this once: `The ECB has no NTD rate for this day. Enter a rate.`, ' +
        'and no Use it',
    },
  )
}

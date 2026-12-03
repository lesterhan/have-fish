// A year of travel ending today: home in CAD, pay in CAD and USD, four trips, and
// rates fetched each weekday. Its last three weeks hold only the rate states placed on
// purpose, each a row of the guide's Rates section, so a report shows each one alone.

import type { AccountKind } from '@have-fish/core/account-kind'
import { nameOf } from '@have-fish/core/account-path'
import { addDays, weekOf } from '@have-fish/core/calendar-date'
import type { Book, Leg, Meta, Placed } from './book'
import { CHEQUING, FX, OPENING_PATH, VISA } from './moves'
import { convert, type Rated, rateOn } from './rates'

const USD_BANK = 'assets:bank:usd'
const EUR_CASH = 'assets:cash:eur'
const JPY_CASH = 'assets:cash:jpy'
const GBP_CASH = 'assets:cash:gbp'
const GBP_CARD = 'liabilities:card:gbp'
const MXN_CASH = 'assets:cash:mxn'
const HRK_CASH = 'assets:cash:hrk'
const NTD_CASH = 'assets:cash:ntd'

/** Each account, its kind and currency, and what it started with: null for nothing. */
const ACCOUNTS: [path: string, kind: AccountKind, currency: string, start: number | null][] = [
  [CHEQUING, 'bank', 'CAD', 300_000],
  [VISA, 'card', 'CAD', null],
  [USD_BANK, 'bank', 'USD', 100_000],
  // Started at a cost, below.
  [EUR_CASH, 'cash', 'EUR', null],
  ['assets:cash:cny', 'cash', 'CNY', null],
  [JPY_CASH, 'cash', 'JPY', 5_000_000],
  [GBP_CASH, 'cash', 'GBP', null],
  [GBP_CARD, 'card', 'GBP', null],
  [MXN_CASH, 'cash', 'MXN', null],
  [HRK_CASH, 'cash', 'HRK', 20_000],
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

const CASH_FOREIGN: Meta = { shape: 'cash-foreign' }

/** A year of travel ending `today`, each rate state placed on purpose. Answers its first day. */
export function travel(book: Book, today: string): string {
  const start = addDays(today, -364)
  const thisWeek = weekOf(today).start
  const lastWeek = addDays(thisWeek, -7)
  const before = addDays(thisWeek, -14)

  openAccounts(book, start)
  live(book, start, before)
  fetchRates(book, start, today)
  placeWeekBefore(book, before)
  placeLastWeek(book, lastWeek)
  placeThisWeek(book, today)
  return start
}

function openAccounts(book: Book, start: string) {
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
      [OPENING_PATH, -16_250, 'CAD'],
      [FX, -13_000, 'EUR'],
      [FX, 16_250, 'CAD'],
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

/** Pay, rent, the card paid off, a spend each day at home, and the trips: up to `before`. */
function live(book: Book, start: string, before: string) {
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
    const trip = TRIPS.find((t) => {
      const first = addDays(before, t.from)
      return first <= date && date <= addDays(first, 6)
    })
    if (trip === undefined) everyday(book, date)
    else onTrip(book, trip, date, addDays(before, trip.from))
  }
}

function everyday(book: Book, date: string) {
  const r = book.rng(date, 'traveller')
  const [category, description] = r.pick(EVERYDAY)
  const cents = r.cents(4, 60)
  book.add(date, description, [
    [category, cents, 'CAD'],
    [VISA, -cents, 'CAD'],
  ])
}

/** A trip's day: money changed on its first two days, then lunch, from the wallet or the card. */
function onTrip(book: Book, trip: Trip, date: string, first: string) {
  const { currency } = trip
  const wallet = `assets:cash:${currency.toLowerCase()}`
  const n = (Date.parse(date) - Date.parse(first)) / 86_400_000
  // The yen trip draws on the yen it started with, so yen never has a known cost.
  if (currency !== 'JPY' && n === 0)
    exchange(book, date, [CHEQUING, 40_000, 'CAD'], [wallet, currency])
  if (currency !== 'JPY' && n === 1)
    exchange(book, date, [USD_BANK, 20_000, 'USD'], [wallet, currency])
  const onCard = currency === 'GBP' && n % 2 === 1
  const from = onCard ? GBP_CARD : wallet
  book.add(
    date,
    trip.description,
    [
      ['expenses:travel', trip.cents, currency],
      [from, -trip.cents, currency],
    ],
    onCard ? { shape: 'spend' } : CASH_FOREIGN,
  )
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
function fetchRates(book: Book, start: string, today: string) {
  for (let date = start; date <= today; date = addDays(date, 1)) {
    if (date >= addDays(weekOf(date).start, 5)) continue
    for (const code of FETCHED) book.addRate(date, code, rateOn(code, date).toFixed(6), 'system')
  }
}

/** A spend placed on purpose, and its row in the guide. */
function place(
  book: Book,
  week: string,
  [date, description, legs, meta]: [string, string, readonly Leg[], Meta],
  state: string,
  look: string,
) {
  const entry = book.add(date, description, legs, meta)
  const category = legs[0]?.[0] ?? ''
  const placed: Placed = { week, day: date, row: nameOf(category), state, look, entry }
  book.placed.push(placed)
}

/** A spend from a wallet into a category, in the wallet's currency. */
const fromWallet = (
  date: string,
  description: string,
  wallet: string,
  category: string,
  cents: number,
  currency: string,
): [string, string, readonly Leg[], Meta] => [
  date,
  description,
  [
    [category, cents, currency],
    [wallet, -cents, currency],
  ],
  CASH_FOREIGN,
]

function placeWeekBefore(book: Book, before: string) {
  const week = 'The week before last'
  place(
    book,
    week,
    fromWallet(addDays(before, 1), 'Ferry paid in kuna', HRK_CASH, 'expenses:fun', 4_000, 'HRK'),
    'missing: HRK on two days of one week',
    "The week's figure: Fetch rates, then Allow this once: one HRK line names both days, " +
      '`The service has no HRK rate within a week of …`, with Use it; Use it writes both',
  )
  place(
    book,
    week,
    fromWallet(addDays(before, 3), 'Bakery paid in kuna', HRK_CASH, 'expenses:fun', 1_200, 'HRK'),
    'missing: the second HRK day',
    'Named with the ferry, in one line',
  )
}

function placeLastWeek(book: Book, lastWeek: string) {
  const week = 'Last week'
  const day = (n: number) => addDays(lastWeek, n)
  exchange(book, lastWeek, [USD_BANK, 30_000, 'USD'], [MXN_CASH, 'MXN'])
  place(
    book,
    week,
    [
      lastWeek,
      'Airport express',
      [
        ['expenses:transit', 2_400, 'CAD'],
        [VISA, -2_400, 'CAD'],
      ],
      { shape: 'spend' },
    ],
    'exact: in CAD',
    '24.00, with no line under it',
  )
  place(
    book,
    week,
    [
      day(1),
      'Dinner in Roma Norte',
      [
        ['expenses:dining', 85_000, 'MXN'],
        [FX, -85_000, 'MXN'],
        [FX, 6_340, 'CAD'],
        [VISA, -6_340, 'CAD'],
      ],
      { shape: 'card-foreign' },
    ],
    'exact: 850.00 MXN on the CAD card, charged 63.40 CAD',
    '63.40, with no line under it',
  )
  place(
    book,
    week,
    fromWallet(day(2), 'Market in Coyoacán', MXN_CASH, 'expenses:groceries', 38_000, 'MXN'),
    'estimate: the rate fetched that day',
    'A dashed line, muted',
  )
  book.addRate(day(3), 'MXN', '0.0742', 'manual')
  place(
    book,
    week,
    fromWallet(day(3), 'Hotel in Roma Norte', MXN_CASH, 'expenses:lodging', 240_000, 'MXN'),
    'mine: 0.0742, typed for that day',
    '178.08, with no line under it',
  )
  place(
    book,
    week,
    fromWallet(day(4), 'Souvenir paid in euros', EUR_CASH, 'expenses:gifts', 1_250, 'EUR'),
    'cost: what the euros cost',
    'No line under it',
  )
  place(
    book,
    week,
    fromWallet(day(5), 'Museum', MXN_CASH, 'expenses:fun', 12_000, 'MXN'),
    'borrowed: no rate on a Saturday',
    `A wavy line in the error's colour; clicked, it borrows ${day(4)}'s rate`,
  )
  place(
    book,
    week,
    fromWallet(day(6), 'Manga paid in leftover yen', JPY_CASH, 'expenses:books', 120_000, 'JPY'),
    'missing: no JPY rate on any day',
    '`+ 1,200 JPY` under it, and nothing counted; clicked, `JPY · no rate on any day`',
  )
}

function placeThisWeek(book: Book, today: string) {
  const week = 'This week'
  place(
    book,
    week,
    fromWallet(today, 'Ramen paid in yen', JPY_CASH, 'expenses:dining', 150_000, 'JPY'),
    'missing: no JPY rate on any day',
    "`+ 1,500 JPY` under it. Fetch rates, Allow this once with the network off: `The app couldn't " +
      'reach the rate service. Try again later, or type it.` Type 0.0091 for JPY: 13.65',
  )
  place(
    book,
    week,
    fromWallet(today, 'Market paid in kuna', HRK_CASH, 'expenses:groceries', 7_500, 'HRK'),
    'missing: the service stopped HRK at the end of 2022',
    'Fetch rates, Allow this once: `The service has no HRK rate within a week of …. Its last, ' +
      'from …, is ….`, with Use it under it',
  )
  place(
    book,
    week,
    fromWallet(today, 'Bubble tea paid in NTD', NTD_CASH, 'expenses:snacks', 30_000, 'NTD'),
    'missing: the service never quotes NTD',
    'Fetch rates, Allow this once: `The service has no NTD rate for this day. Type it.`, and no ' +
      'Use it',
  )
}

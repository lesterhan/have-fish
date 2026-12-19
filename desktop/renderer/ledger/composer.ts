// The composer's rules, without a DOM: the parts in the order you think of them, which it shows,
// where Tab goes, and the days its date list offers for what's typed. `Composer.svelte` draws them.

import { addDays } from '@have-fish/core/calendar-date'
import { splitCode } from '@have-fish/core/money'
import { dateFrom } from '@have-fish/core/typed-date'
import type { From, ListedAccount, To } from '../../shared/commands'
import { present } from '../../shared/present'

/** The parts, in the order you think of them. */
export const PARTS = ['from', 'date', 'amount', 'charged', 'description', 'to', 'arrived'] as const

export type Part = (typeof PARTS)[number]

/** The parts the line shows: Charged and Arrived only while it asks for each. */
export const partsShown = (charging: boolean, arriving = false): readonly Part[] =>
  PARTS.filter((p) => (p !== 'charged' || charging) && (p !== 'arrived' || arriving))

const placeOf = (part: Part) => PARTS.indexOf(part)

/**
 * The part Tab goes to next, wrapping round at the end. From a part that has just gone, the next
 * shown after where it was.
 */
export const after = (part: Part, shown: readonly Part[] = partsShown(false)): Part =>
  shown.find((p) => placeOf(p) > placeOf(part)) ?? shown[0] ?? part

/** The part Shift+Tab goes to, wrapping round at the start. */
export const before = (part: Part, shown: readonly Part[] = partsShown(false)): Part =>
  shown.findLast((p) => placeOf(p) < placeOf(part)) ?? shown.at(-1) ?? part

/** The part the line starts in: the first one with nothing in it, else the amount. */
export function startPart(
  values: Readonly<Record<Part, string>>,
  shown: readonly Part[] = partsShown(false),
): Part {
  return shown.find((part) => values[part].trim() === '') ?? 'amount'
}

/**
 * The part carrying the Tab key. An empty part being typed in says where Tab would bring you;
 * a filled one passes the mark to the next still-empty part after it. None once they're all full.
 */
export function tabMark(
  active: Part,
  values: Readonly<Record<Part, string>>,
  shown: readonly Part[] = partsShown(false),
): Part | null {
  if (values[active].trim() === '') return active
  return shown.find((part) => placeOf(part) > placeOf(active) && values[part].trim() === '') ?? null
}

/**
 * The currency the account paying is kept to, when the amount is typed in another and goes to a
 * category: what the line asks it was charged in. Null for income, an account holding any
 * currency, no code typed, or To an account of mine.
 */
export function chargedIn(
  accounts: readonly ListedAccount[],
  from: From,
  to: To,
  amount: string,
): string | null {
  if ('account' in to) return null
  const account = typeof from === 'string' ? accounts.find((a) => a.id === from) : undefined
  const typed = splitCode(amount).currency
  const keptTo = account?.currency ?? null
  return keptTo !== null && typed !== undefined && typed !== keptTo ? keptTo : null
}

/** What the line asks arrived in: To's code, or null where To holds any currency. */
export type Arrival = { code: string | null }

/**
 * What the line asks arrived, where main exchanges: To an account of mine kept to a currency other
 * than the amount's, or the account it comes from holding any, with a code typed. From null is the
 * wallet main makes, which holds any. Null for income, To a category, and the rest.
 */
export function arrivedIn(
  accounts: readonly ListedAccount[],
  from: From,
  to: To,
  amount: string,
): Arrival | null {
  if (!('account' in to) || (typeof from === 'object' && from !== null)) return null
  const paying = accounts.find((a) => a.id === from)
  const getting = accounts.find((a) => a.id === to.account)
  const typed = splitCode(amount).currency
  const currency = typed ?? paying?.currency ?? getting?.currency
  if (to.account === from) {
    return paying?.currency === null && typed !== undefined ? { code: null } : null
  }
  const keptTo = getting?.currency ?? null
  return keptTo !== null && keptTo !== currency ? { code: keptTo } : null
}

/** The currency a bare amount is in, as main reads it: From's, else To's, else home. */
export function writtenIn(
  accounts: readonly ListedAccount[],
  from: From,
  to: To,
  amount: string,
  home: string | null,
): string | null {
  const paying = typeof from === 'string' ? accounts.find((a) => a.id === from) : undefined
  const getting = 'account' in to ? accounts.find((a) => a.id === to.account) : undefined
  if (splitCode(amount).currency !== undefined) return null
  return paying?.currency ?? getting?.currency ?? home
}

/** A day the date list offers: the shorthand, and the day it means. */
export type DayChoice = { typed: string; date: string }

/** What an empty date field offers first: today, yesterday, and the shorthand to learn. */
const COMMON = ['today', 'y', '-2', 'mon', '10-31'] as const

/** Each weekday's shortest shorthand, Monday first. */
const WEEKDAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const

/**
 * The days the date list offers for `typed`, nearest first. An empty field teaches the common
 * shorthand; typing narrows them by their first letters, so `-` lists the last few days and
 * `mon` the Monday it means. The day a full date names is offered too, to confirm it.
 */
export function dateSuggestions(typed: string, today: string): DayChoice[] {
  const text = typed.trim().toLowerCase()
  if (text === '') return choices(COMMON, today)

  const found = new Map<string, DayChoice>()
  const add = (shorthand: string) => {
    const date = dateFrom(shorthand, today)
    if (date !== null && !found.has(date)) found.set(date, { typed: shorthand, date })
  }

  // What was typed, when it's already a day: `today`, `-3`, `mon`, `10-31`, `2026-11-09`.
  const typedDate = dateFrom(text, today)
  const direct = typedDate === null ? undefined : { typed: text, date: typedDate }
  if (direct !== undefined) found.set(direct.date, direct)

  // Every shorthand that starts with what's typed, over the last year, nearest first.
  for (const shorthand of COMMON) if (shorthand.startsWith(text)) add(shorthand)
  for (let n = 1; n <= 7; n++) if (`-${n}`.startsWith(text)) add(`-${n}`)
  for (let back = 0; back < 7; back++) {
    const date = addDays(today, -back)
    const shorthand = present(WEEKDAYS[weekdayOf(date)], 'WEEKDAYS[weekdayOf(date)]')
    if (shorthand.startsWith(text)) add(shorthand)
  }
  for (let back = 0; back < 366; back++) {
    const date = addDays(today, -back)
    const shorthand = shortMonthDay(date)
    if (shorthand.startsWith(text)) add(shorthand)
  }

  return [...found.values()]
    .filter((choice) => choice.date <= today)
    .sort((a, b) => (a.date === b.date ? 0 : a.date < b.date ? 1 : -1))
    .sort((a, b) => (a === direct ? -1 : b === direct ? 1 : 0))
    .slice(0, 5)
}

/** Choices for these shorthands, dropping ones that aren't a day or repeat another's. */
function choices(shorthands: readonly string[], today: string): DayChoice[] {
  const seen = new Set<string>()
  const list: DayChoice[] = []
  for (const typed of shorthands) {
    const date = dateFrom(typed, today)
    if (date === null || seen.has(date)) continue
    seen.add(date)
    list.push({ typed, date })
  }
  return list
}

/** 0 for Monday, as `WEEKDAYS` counts. */
function weekdayOf(date: string): number {
  // UTC, so the weekday doesn't move with the machine's zone.
  return (new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7
}

/** `11-9`, without the leading zeros a typed date doesn't need. */
function shortMonthDay(date: string): string {
  return `${Number(date.slice(5, 7))}-${Number(date.slice(8, 10))}`
}

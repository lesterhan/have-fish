// The scenes: each names one state of the window — a fixture, a density, and the steps that get
// there. The eight to start: the ledger empty, on the starter accounts, a year in, a year in at
// Compact, and with a spend open; Accounts a year in; Reports a year in, and with a category
// open. Then the six design argues about: the palette, a path picker, a refused write, a chip
// being changed, the account pane adding, and a line half written. Then the cases a fix keeps:
// a refile in an open row.

import { PLACES, type Place } from '../renderer/shell/places'
import type { WindowActionId } from '../shared/actions'
import type { Missed } from '../shared/commands/rates'
import type { Density } from '../shared/density'

/**
 * One move in a scene: an action as the menu would send it, a key on whatever has the cursor,
 * a click on the first element a CSS selector finds, or text typed into the first field one
 * finds.
 */
export type Step =
  | { action: WindowActionId }
  | { key: string }
  | { click: string }
  | { fill: string; text: string }

/**
 * What the stand-in says of rates: whether this computer looks them up (off unless set), and
 * what a fetch answers. `waits` never answers; `refused` is the service unreachable; a `why`
 * misses every day asked for that reason; `offer` misses each with the service's last rate a
 * week before. With no fetch named, a fetch is refused as a write is. `typed: 'invalid'` refuses
 * a typed rate as main refuses one that isn't a number; `typed: 'saved'` answers it as written.
 */
export type Rates = {
  on?: boolean
  fetch?: 'waits' | 'refused' | Missed['why'] | 'offer'
  typed?: 'invalid' | 'saved'
}

/** The rates popover's stands: which lines it is drawn on. */
export type Stand = 'rates' | 'rates-many' | 'rates-sure'

export type Scene = {
  /** `<place>/<state>`. */
  name: string
  /** What it shows, for the index. */
  about: string
  fixture: 'empty' | 'starter' | 'year'
  density?: Density
  rates?: Rates
  /**
   * Draw one part alone, held open, rather than the window: the rates popover, `rates` on a
   * borrowed line and a missing one, `rates-many` on a long week of both and sure rates,
   * `rates-sure` a sure figure's own popover.
   */
  stand?: Stand
  steps: readonly Step[]
}

/** The line that writes a spend, as a step's selector finds it. */
export const COMPOSER = 'form[aria-label="Write down a spend"]'

/** The rates popover, as a step's selector finds it. */
const LAYER = '[role=dialog][aria-label="The rates this amount guessed"]'

/** Fetch rates with lookup on: the foot's Fetch that fetches at once, before the nearest rates. */
const FETCH = `${LAYER} .foot > button:first-child:not([data-asks])`

/** Fetch rates? with lookup off: the foot's Fetch that opens the ask. */
const ASK = `${LAYER} .foot > button[data-asks]`

export const SCENES: readonly Scene[] = [
  {
    name: 'ledger/empty',
    about: 'First run: the composer line open on nothing',
    fixture: 'empty',
    steps: [],
  },
  {
    name: 'ledger/starter',
    about: "The starter accounts' opening balances",
    fixture: 'starter',
    steps: [],
  },
  {
    name: 'ledger/year',
    about: 'A year of spends, the window as it mostly looks',
    fixture: 'year',
    steps: [],
  },
  {
    name: 'ledger/compact',
    about: 'The year at Compact density',
    fixture: 'year',
    density: 'compact',
    steps: [],
  },
  {
    name: 'ledger/spend-open',
    about: "A spend's details open, Enter on the first row",
    fixture: 'year',
    steps: [{ key: 'Enter' }],
  },
  {
    name: 'ledger/refile-open',
    about: 'A spend open and refiled: its into chip changing',
    fixture: 'year',
    // The second row, a spend (the first is a refund, whose To can't move), opened, then R.
    steps: [{ key: 'ArrowDown' }, { key: 'Enter' }, { action: 'refile' }],
  },
  {
    name: 'ledger/palette',
    about: 'The action palette open',
    fixture: 'year',
    steps: [{ action: 'palette' }],
  },
  {
    name: 'ledger/path-picker',
    about: "The composer's From picker open, emptied",
    fixture: 'year',
    // Emptied and a key down: the field opens the list of every account and income source.
    steps: [
      { action: 'newSpend' },
      { fill: `${COMPOSER} input[name=from]`, text: '' },
      { key: 'ArrowDown' },
    ],
  },
  {
    name: 'ledger/refused',
    about: "A spend written and refused: the line says it wasn't saved",
    fixture: 'year',
    // The stand-in bridge can't write, so the line says it wasn't saved.
    steps: [
      { action: 'newSpend' },
      { fill: `${COMPOSER} input[name=amount]`, text: '12.50' },
      { fill: `${COMPOSER} input[name=description]`, text: 'Lunch' },
      { key: 'Enter' },
    ],
  },
  {
    name: 'ledger/chip-changing',
    about: 'A spend open, its amount being changed',
    fixture: 'year',
    steps: [{ key: 'Enter' }, { click: 'button[aria-label=Amount]' }],
  },
  {
    name: 'ledger/composer-typing',
    about: 'A line half written: 12.50, Lunch',
    fixture: 'year',
    steps: [
      { action: 'newSpend' },
      { fill: `${COMPOSER} input[name=amount]`, text: '12.50' },
      { fill: `${COMPOSER} input[name=description]`, text: 'Lunch' },
    ],
  },
  {
    name: 'accounts/year',
    about: 'Accounts, a year in',
    fixture: 'year',
    steps: [{ action: 'showAccounts' }],
  },
  {
    name: 'accounts/adding',
    about: 'The account pane open on a new account',
    fixture: 'year',
    steps: [{ action: 'showAccounts' }, { action: 'addAccount' }],
  },
  {
    name: 'reports/year',
    about: "Reports on the fixture's last week",
    fixture: 'year',
    steps: [{ action: 'showReports' }],
  },
  {
    name: 'reports/category-open',
    about: 'A category open, its spends beside',
    fixture: 'year',
    // One click picks the first row that opens; the second opens it.
    steps: [
      { action: 'showReports' },
      { click: '[role=treeitem][aria-expanded]' },
      { click: '[role=treeitem][aria-expanded]' },
    ],
  },
  {
    name: 'reports/rates-popover',
    about: 'The rates popover, lookup off: a borrowed line and a missing one',
    fixture: 'empty',
    stand: 'rates',
    steps: [],
  },
  {
    name: 'reports/rates-many',
    about: 'The rates popover on a long week: missing and borrowed lines, and sure rates',
    fixture: 'empty',
    stand: 'rates-many',
    steps: [],
  },
  {
    name: 'reports/rates-sure',
    about: "A sure figure's popover: every rate it used, and Close",
    fixture: 'empty',
    stand: 'rates-sure',
    steps: [],
  },
  {
    name: 'reports/rates-asking',
    about: 'Fetch clicked with lookup off: the ask fills the popover, with its three buttons',
    fixture: 'empty',
    stand: 'rates',
    steps: [{ click: ASK }],
  },
  {
    name: 'reports/rates-on',
    about: 'The popover with lookup on: Fetch rates fetches at once',
    fixture: 'empty',
    stand: 'rates',
    rates: { on: true },
    steps: [],
  },
  {
    name: 'reports/rates-waiting',
    about: 'A fetch asked for, waiting on the network',
    fixture: 'empty',
    stand: 'rates',
    rates: { on: true, fetch: 'waits' },
    steps: [{ click: FETCH }],
  },
  {
    name: 'reports/rates-refused',
    about: "A fetch refused: the service couldn't be reached",
    fixture: 'empty',
    stand: 'rates',
    rates: { on: true, fetch: 'refused' },
    steps: [{ click: FETCH }],
  },
  {
    name: 'reports/rates-not-fetched',
    about: "A fetch that missed every day: a card's page saying not fetched",
    fixture: 'empty',
    stand: 'rates',
    rates: { on: true, fetch: 'RATES_NOT_FETCHED' },
    steps: [{ click: FETCH }, { click: `${LAYER} [data-card="2026-10-23-EUR"] button` }],
  },
  {
    name: 'reports/rates-unreadable',
    about: "A fetch that missed every day: a card's page saying the answer couldn't be read",
    fixture: 'empty',
    stand: 'rates',
    rates: { on: true, fetch: 'RATES_UNREADABLE' },
    steps: [{ click: FETCH }, { click: `${LAYER} [data-card="2026-10-23-EUR"] button` }],
  },
  {
    name: 'reports/rates-none',
    about: "A fetch that missed every day: a card's page saying none published, and none before",
    fixture: 'empty',
    stand: 'rates',
    rates: { on: true, fetch: 'none' },
    steps: [{ click: FETCH }, { click: `${LAYER} [data-card="2026-10-23-EUR"] button` }],
  },
  {
    name: 'reports/rates-offer',
    about: "A fetch that missed every day: a card's page offering the service's last rate",
    fixture: 'empty',
    stand: 'rates',
    rates: { on: true, fetch: 'offer' },
    steps: [{ click: FETCH }, { click: `${LAYER} [data-card="2026-10-23-EUR"] button` }],
  },
  {
    name: 'reports/rates-typed-refused',
    about: "A typed rate refused: it isn't a number",
    fixture: 'empty',
    stand: 'rates',
    rates: { typed: 'invalid' },
    steps: [
      { click: `${LAYER} [data-card="2026-10-23-EUR"] button` },
      { fill: `${LAYER} [data-line="2026-10-23-EUR"] input`, text: 'abc' },
      { key: 'Enter' },
    ],
  },
  {
    name: 'reports/rates-saved',
    about: 'A typed rate saved: its page stays, Saved ✓ under its field',
    fixture: 'empty',
    stand: 'rates',
    rates: { typed: 'saved' },
    steps: [
      { click: `${LAYER} [data-card="2026-10-23-EUR"] button` },
      { fill: `${LAYER} [data-line="2026-10-23-EUR"] input`, text: '1.5' },
      { key: 'Enter' },
    ],
  },
  {
    name: 'reports/rates-done',
    about: 'Every line saved: the foot is Done',
    fixture: 'empty',
    stand: 'rates',
    rates: { typed: 'saved' },
    steps: [
      { click: `${LAYER} [data-card="2026-10-23-EUR"] button` },
      { fill: `${LAYER} [data-line="2026-10-23-EUR"] input`, text: '1.5' },
      { key: 'Enter' },
      { click: `${LAYER} [data-back]` },
      { click: `${LAYER} [data-card="2026-10-25-NTD"] button` },
      { fill: `${LAYER} [data-line="2026-10-25-NTD"] input`, text: '0.0432' },
      { key: 'Enter' },
      { click: `${LAYER} [data-back]` },
    ],
  },
]

/** The scenes by place, in the app's order of places and each in SCENES' order. */
export function scenesByPlace(): { place: Place; scenes: Scene[] }[] {
  return PLACES.map((place) => ({
    place,
    scenes: SCENES.filter((scene) => scene.name.startsWith(`${place}/`)),
  }))
}

/** The scene called `name`; null for none, or for one that isn't. */
export function sceneNamed(name: string | null): Scene | null {
  return SCENES.find((scene) => scene.name === name) ?? null
}

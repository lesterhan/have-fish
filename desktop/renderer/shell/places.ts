// The app's places down the left.

import { copy } from '../../copy'
import type { KeyedActionId, WindowActionId } from '../../shared/actions'
import type { Moved } from '../../shared/commands'
import { showToast } from '../parts/toast'
import { TYPING, windowKeyOf } from '../shortcuts'

export const PLACES = ['ledger', 'accounts', 'reports', 'import', 'settings'] as const
export type Place = (typeof PLACES)[number]

/** What App asks of every place. */
export type PlaceView = {
  /** Puts the cursor in it. */
  focus(): void
  /** Selects the item with this id: `stepped` when an undo or redo moved it there. */
  show(id: string, stepped: boolean): Promise<void>
  /** Says why an undo or redo changed nothing. */
  refused(words: string): void
}

/** A place that lists the ledger's spends: Remove, Refile and Show postings act there. */
export type SpendView = PlaceView & {
  remove(): Promise<void>
  /** The selected spend's To, as a path picker in its row. */
  refile(): void
  /** The open spend's postings, shown or hidden. */
  postings(): void
}

/** Reports, which opens the guessed rates behind its selected row too. */
type ReportsView = SpendView & {
  /** The selected row's guessed rates, as a click on its change opens them; if none, says so. */
  fixGuesses(): void
  /** The spend list's amounts, as paid or in the home currency. */
  flipAmounts(): void
}

/** The action that goes to each place, so the sidebar can show its shortcut. */
export const SHOW = {
  ledger: 'showLedger',
  accounts: 'showAccounts',
  reports: 'showReports',
  import: 'showImport',
  settings: 'showSettings',
} as const satisfies Record<Place, WindowActionId & KeyedActionId>

/** The places that list spends: the Ledger, Reports and Import. */
const SPEND_PLACES = ['ledger', 'reports', 'import'] as const satisfies readonly Place[]

export const listsSpends = (place: Place): place is (typeof SPEND_PLACES)[number] =>
  (SPEND_PLACES as readonly Place[]).includes(place)

type ShowAction = (typeof SHOW)[Place]

/** A handler for each place's action in SHOW, going to that place. */
export function showHandlers(go: (place: Place) => void): Record<ShowAction, () => void> {
  // fromEntries types its keys as string; PLACES and SHOW name every one.
  return Object.fromEntries(PLACES.map((p) => [SHOW[p], () => go(p)])) as Record<
    ShowAction,
    () => void
  >
}

/** The places whose lists the actions below reach. */
type Listing = {
  /** What checkBalance and changeCheck ask of the Ledger: its form afresh, or on a check. */
  ledger: SpendView & { checkBalance(way?: 'new' | 'selected'): void }
  reports: ReportsView
  import: SpendView
}

/**
 * A handler for each action on what a place lists: Remove, Refile and Show postings where spends
 * show and nowhere else, the amounts' flip in Reports alone, and Fix guessed rates in Reports,
 * which elsewhere says there is nothing to fix.
 */
export function placeHandlers(
  here: () => Place,
  views: Listing,
  go: (place: Place) => Promise<void>,
) {
  const whereSpendsShow = (act: (p: SpendView) => unknown) => () => {
    const place = here()
    if (listsSpends(place)) void act(views[place])
  }
  return {
    remove: whereSpendsShow((p) => p.remove()),
    postings: whereSpendsShow((p) => p.postings()),
    refile: whereSpendsShow((p) => p.refile()),
    checkBalance: async () => {
      await go('ledger')
      views.ledger.checkBalance()
    },
    changeCheck: () => {
      if (here() === 'ledger') views.ledger.checkBalance('selected')
    },
    fixGuesses: () => {
      if (here() === 'reports') views.reports.fixGuesses()
      else showToast(copy.app.toast.nothingToFix)
    },
    flipAmounts: () => {
      if (here() === 'reports') views.reports.flipAmounts()
    },
  }
}

/** G where no list took it and the cursor doesn't type: Fix guessed rates, from any place. */
export function gAnywhere(fix: () => void) {
  return (
    event: Pick<
      KeyboardEvent,
      'key' | 'ctrlKey' | 'metaKey' | 'altKey' | 'defaultPrevented' | 'target'
    >,
  ): void => {
    if (event.defaultPrevented || windowKeyOf(event) !== 'fixGuesses') return
    const target = event.target as Element | null
    if (target?.closest(TYPING) !== null) return
    fix()
  }
}

/**
 * Where an undo or redo's change is, and what to select there; null if it changed nothing. A
 * spend shows where I am when that's Reports, or Import while sorting an import, else the Ledger.
 */
export function shownBy(
  moved: Moved,
  here: Place,
  sorting: boolean,
): { place: Place; id: string } | null {
  const [spend] = moved.spends
  if (spend !== undefined) {
    const place = here === 'reports' || (here === 'import' && sorting) ? here : 'ledger'
    return { place, id: spend }
  }
  const [account] = moved.accounts
  if (account !== undefined) return { place: 'accounts', id: account }
  return null
}

// What each command is: whether it writes to the ledger, and what its answer reads. The window
// loads this at run time, so it imports only types and never zod.

import type { DocumentTypeName } from '@have-fish/core/documents'
import type { CommandName } from './commands'

export type Traits = {
  /**
   * Whether it writes documents to the ledger; the machine's settings and the clipboard aren't
   * the ledger.
   */
  writes: boolean
  /**
   * The types of document whose change can change its answer: never fewer than its SQL reads, or
   * than a write moves outside the ledger, as a spend moves the account used last.
   */
  reads: readonly DocumentTypeName[]
  /** Its handler waits, on the network: it answers a Promise. Left out, it doesn't. */
  waits?: true
}

/** Every type of document: core's `DOCUMENT_TYPES` is a value, so this can't import it. */
export const ALL_TYPES: readonly DocumentTypeName[] = [
  'transaction',
  'account',
  'rate',
  'setting',
  'import',
  'bankFormat',
  'balanceCheck',
]

export type TraitsTable = { [N in CommandName]: Traits }

const TRAITS = {
  'spend.write': { writes: true, reads: ALL_TYPES },
  'spend.edit': { writes: true, reads: ALL_TYPES },
  'spend.remove': { writes: true, reads: ALL_TYPES },
  // A spend from another account moves the machine's last account.
  'spend.assumedFrom': { writes: false, reads: ALL_TYPES },
  'transaction.page': { writes: false, reads: ALL_TYPES },
  'transaction.position': { writes: false, reads: ALL_TYPES },
  'transaction.days': { writes: false, reads: ALL_TYPES },
  'transaction.get': { writes: false, reads: ALL_TYPES },
  'balanceCheck.write': { writes: true, reads: ALL_TYPES },
  'balanceCheck.remove': { writes: true, reads: ALL_TYPES },
  'balanceCheck.meet': { writes: true, reads: ALL_TYPES },

  'account.add': { writes: true, reads: ALL_TYPES },
  'account.start': { writes: true, reads: ALL_TYPES },
  'account.cost': { writes: true, reads: ALL_TYPES },
  'account.list': { writes: false, reads: ALL_TYPES },

  'path.list': { writes: false, reads: ALL_TYPES },

  // A category's name is an account's path.
  'report.spending': { writes: false, reads: ALL_TYPES },
  // What each currency cost me reads every kind, as the week does.
  'report.costs': { writes: false, reads: ALL_TYPES },
  // The arrivals a currency's cost comes from read every kind too.
  'report.costRows': { writes: false, reads: ALL_TYPES },
  // A currency's day rates, and the days its spends and the money I didn't buy had none: every
  // kind, as the cost rows read.
  'report.dayRates': { writes: false, reads: ALL_TYPES },

  'rate.write': { writes: true, reads: ALL_TYPES },
  'rate.writeAll': { writes: true, reads: ALL_TYPES },
  // It asks frankfurter.dev for the published rates, so it waits.
  'rate.fetch': { writes: true, reads: ALL_TYPES, waits: true },
  'rate.remove': { writes: true, reads: ALL_TYPES },

  // The ledger's home currency.
  'home.get': { writes: false, reads: ['setting'] },
  'home.choose': { writes: true, reads: ALL_TYPES },

  'ledger.undo': { writes: true, reads: ALL_TYPES },
  'ledger.redo': { writes: true, reads: ALL_TYPES },
  // The undo history, which any local write changes.
  'ledger.steps': { writes: false, reads: ALL_TYPES },

  'settings.theme.set': { writes: false, reads: [] },
  'settings.density.get': { writes: false, reads: [] },
  'settings.density.set': { writes: false, reads: [] },
  'settings.rates.get': { writes: false, reads: [] },
  'settings.rates.set': { writes: false, reads: [] },
  'settings.updates.get': { writes: false, reads: [] },
  'settings.updates.set': { writes: false, reads: [] },

  'clipboard.copy': { writes: false, reads: [] },

  // The ledger's file: a copy of it is never a write to it.
  'file.where': { writes: false, reads: [] },
  'file.backUp': { writes: false, reads: [] },

  // A statement's rows, its import and the unsorted accounts they need.
  'import.write': { writes: true, reads: ALL_TYPES },
  'import.list': { writes: false, reads: ALL_TYPES },
  'import.rows': { writes: false, reads: ALL_TYPES },
  'import.known': { writes: false, reads: ALL_TYPES },
  'import.formats': { writes: false, reads: ['bankFormat'] },
  'import.remove': { writes: true, reads: ALL_TYPES },
} satisfies TraitsTable

/** Every command's traits, as main and the window read them at run time. */
export const traits: TraitsTable = TRAITS

/** Whether `N`'s traits say it waits, as tsc reads them. */
export type Waits<N extends CommandName> = (typeof TRAITS)[N] extends { waits: true } ? true : false

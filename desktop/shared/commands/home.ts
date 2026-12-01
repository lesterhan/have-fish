// What the ledger's home currency asks of main: reading the choice, and making it.

import { z } from 'zod'

export const homeInputs = {
  /** The home currency this ledger chose, CAD where it chose none. */
  'home.get': z.strictObject({}),
  /** The currency reports total in: a code core knows, or one it refuses. */
  'home.choose': z.strictObject({ currency: z.string() }),
}

export interface HomeValues {
  /** The ledger's home currency, CAD where none was chosen. */
  'home.get': { currency: string }
  /** The currency the ledger now reads as its home. */
  'home.choose': { currency: string }
}

/** What an undo step of choosing a home currency is called. */
export type HomeStep = { action: 'chooseHome' }

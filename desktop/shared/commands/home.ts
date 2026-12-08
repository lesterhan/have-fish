// What the ledger's home currency asks of main: reading the choice, and making it.

import { z } from 'zod'

export const homeInputs = {
  /** This ledger's home currency: CAD where it never chose one, null where it chose none. */
  'home.get': z.strictObject({}),
  /** The currency reports total in, or null for none: a code core knows, or one it refuses. */
  'home.choose': z.strictObject({ currency: z.string().nullable() }),
}

export interface HomeValues {
  /** The ledger's home currency: CAD where it never chose one, null where it chose none. */
  'home.get': { currency: string | null }
  /** The currency the ledger now reads as its home, or null for none. */
  'home.choose': { currency: string | null }
}

/** What an undo step of choosing a home currency is called. */
export type HomeStep = { action: 'chooseHome' }

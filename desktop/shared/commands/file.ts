// What the ledger's file asks of main: where it is, and a copy of it saved where I choose.

import { z } from 'zod'

export const fileInputs = {
  /** Where the open ledger's file is: its whole path. */
  'file.where': z.strictObject({}),
  /** Saves a dated copy of the ledger where I choose. It writes nothing to the ledger. */
  'file.backUp': z.strictObject({}),
}

export interface FileValues {
  'file.where': { path: string }
  /** Where the copy was saved; null when I cancelled. */
  'file.backUp': { path: string | null }
}

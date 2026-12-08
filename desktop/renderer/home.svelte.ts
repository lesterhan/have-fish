// The ledger's home currency, as the window reads it: main says it, and every importer shares it.

import { HOME_CURRENCY } from '../shared/currency'

/** The ledger’s home currency, as main last said; null where it chose none. main.ts keeps it. */
export const homeCurrency = $state<{ code: string | null }>({ code: HOME_CURRENCY })

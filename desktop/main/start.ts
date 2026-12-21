// Opens the ledger at start, and asks before making a new one where a ledger has gone.

import { existsSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Outcome } from '@have-fish/core/outcome'
import { type Ledger, type OpenOptions, openLedger } from './db/ledger'

const OPENED = 'ledger-opened'

export type Answer = 'quit' | 'new'

export function startLedger(
  options: OpenOptions & { configDir: string; ask: (path: string) => Answer },
): Outcome<Ledger> | 'quit' {
  const { configDir, ask, ...open } = options
  const known = existsSync(join(configDir, OPENED))
  let opened = openLedger({ ...open, mustExist: known })
  if (!opened.ok && opened.failure.code === 'LEDGER_MISSING') {
    if (ask(opened.failure.details.path) === 'quit') return 'quit'
    opened = openLedger(open)
  }
  if (opened.ok && !known) {
    try {
      writeFileSync(join(configDir, OPENED), '', { mode: 0o600 })
    } catch (e) {
      opened.value.close()
      throw e
    }
  }
  return opened
}

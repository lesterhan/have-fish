// Asking main to remove an import's file, and reading its answer.

import type { FailureDetails } from '@have-fish/core/outcome'
import type { Bridge, ImportRemoved } from '../../../shared/commands'
import { wordsFor } from '../../ledger/refusals'

/** Asks to remove an import's file: what it took, the sorted rows to ask about, or why not. */
export async function removeAsked(
  bridge: Pick<Bridge, 'invoke'>,
  id: string,
  changed: number,
): Promise<
  { removed: ImportRemoved } | { ask: FailureDetails['IMPORT_ROWS_CHANGED'] } | { words: string }
> {
  const answer = await bridge.invoke('import.remove', { id, changed })
  if (answer.ok) return { removed: answer.value }
  if (answer.error === 'IMPORT_ROWS_CHANGED') return { ask: answer.detail }
  return { words: wordsFor(answer) }
}

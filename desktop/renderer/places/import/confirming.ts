// Whether Import can be offered for the preview main has answered, and with what: the ask sent
// to import.known, its answer, and the groups a reason holds open.

import type { InputOf, ListedAccount } from '../../../shared/commands'
import type { Group } from './fields'
import { stateOf } from './known'
import type { previewOf } from './preview'

type Preview = NonNullable<ReturnType<typeof previewOf>>
export type Asking = InputOf<'import.known'>
export type Confirming = { asking: Asking; picked: ListedAccount }

/** The ask sent to import.known for the preview read, or null while it can't read yet. */
export function askingOf(preview: Preview | null, pickedId: string | null): Asking | null {
  if (preview === null || !preview.result.ok || pickedId === null) return null
  return {
    file: preview.file,
    bytes: preview.bytes,
    accountId: pickedId,
    mapping: preview.mapping,
    ...(preview.byCurrency.length === 0 ? {} : { byCurrency: preview.byCurrency }),
  }
}

/** Whether main's answer leaves nothing new to write for the preview. */
export function nothingNewOf(preview: Preview | null, lines: ReadonlySet<number> | null): boolean {
  if (preview === null || !preview.result.ok) return false
  return stateOf(preview.result.rows, lines, preview.movesWaiting).state === 'nothing-new'
}

/** The confirm's input and account, or null when Import can't be offered. */
export function confirmingOf(
  asking: Asking | null,
  picked: ListedAccount | null,
  nothingNew: boolean,
): Confirming | null {
  return asking !== null && picked !== null && !nothingNew ? { asking, picked } : null
}

/** The groups a reason under the rows holds open, in the order drawn. */
export function holdsOf(
  preview: Preview | null,
  confirming: Confirming | null,
  lines: ReadonlySet<number> | null,
): readonly Group[] {
  if (preview === null || confirming === null) return []
  if (lines === null) return []
  if (preview.stop !== null) {
    return preview.stop.group === null ? [] : [preview.stop.group]
  }
  return preview.waits.flatMap((wait) => (wait.group === null ? [] : [wait.group]))
}

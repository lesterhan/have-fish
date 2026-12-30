// Whether Import can be offered for the preview main has answered, and with what: the ask sent
// to import.known and its answer.

import type { InputOf, ListedAccount } from '../../../shared/commands'
import { askedAlike, stateOf } from './known'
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
  return stateOf(preview.result.rows, lines, preview.holding.size).state === 'nothing-new'
}

/** The ask with where each move went, or the ask itself when none did. */
export function withMovedTo(
  asking: Asking | null,
  movedTo: readonly { line: number; accountId: string }[],
): Asking | null {
  if (asking === null) return null
  if (movedTo.length === 0) return asking
  return { ...asking, movedTo: movedTo.map((entry) => ({ ...entry })) }
}

function same(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b)
}

/** The last ask again while the new one asks the same, so a pick keeps main's known lines. */
export function keepingAsk(): (asking: Asking | null) => Asking | null {
  let last: Asking | null = null
  return (asking) => {
    if (asking === null) {
      last = null
      return null
    }
    if (
      last !== null &&
      last.file === asking.file &&
      last.bytes === asking.bytes &&
      last.accountId === asking.accountId &&
      same(last.mapping, asking.mapping) &&
      same(last.byCurrency ?? [], asking.byCurrency ?? [])
    ) {
      return last
    }
    last = asking
    return asking
  }
}

/** The last ask with moves again while the new one asks the same: main is asked once a Went to. */
export function keepingMoved(): (asking: Asking | null) => Asking | null {
  let last: Asking | null = null
  return (asking) => {
    if (asking === null) {
      last = null
      return null
    }
    if (
      last !== null &&
      askedAlike(last, asking) &&
      same(last.movedTo ?? [], asking.movedTo ?? [])
    ) {
      return last
    }
    last = asking
    return asking
  }
}

/** The confirm's input and account, or null when Import can't be offered. */
export function confirmingOf(
  asking: Asking | null,
  picked: ListedAccount | null,
  nothingNew: boolean,
): Confirming | null {
  return asking !== null && picked !== null && !nothingNew ? { asking, picked } : null
}

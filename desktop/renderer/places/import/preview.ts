// What the preview shows of an opened file: its rows read through the mapping, and its stop.

import { readStatement } from '@have-fish/core/statement'
import { complete, type Draft, type Opened } from './importing'

export function previewOf(
  opened: Opened | null,
  draft: Draft,
  liability: boolean,
  held: string | null,
) {
  if (opened === null || !('table' in opened)) return null
  if (held === null) return null
  const done = complete(draft, liability)
  if (done === null) return null
  return {
    file: opened.file,
    held,
    bytes: opened.bytes,
    mapping: done,
    result: readStatement(opened.table, done, held),
  }
}

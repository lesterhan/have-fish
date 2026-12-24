// What the setup screen still waits on, and which picker changes a reason under the rows.

import { copy } from '../../../copy'
import type { ListedAccount } from '../../../shared/commands'
import { COLUMNS } from './fields'
import { type Draft, directionOf, feeOf, statusOf } from './importing'
import type { Wait } from './preview'

export type PickerName = { id: string; label: string }

type Role = (typeof COLUMNS)[number]['role']

function pickerOfRole(role: Role): PickerName {
  const found = COLUMNS.find((column) => column.role === role)
  if (found === undefined) throw new Error('expected a picker')
  return { id: found.id, label: found.label }
}

/** What no row can be read without, in the order drawn. */
export function missingOf(draft: Draft, account: ListedAccount | null): PickerName[] {
  const missing: PickerName[] = []
  if (account === null) {
    missing.push({ id: 'import-account', label: copy.imports.account.label })
  }
  if (draft.date === undefined) missing.push(pickerOfRole('date'))
  if (draft.amount === undefined) missing.push(pickerOfRole('amount'))
  if (draft.description === undefined) missing.push(pickerOfRole('description'))
  if (draft.fee !== undefined && feeOf(draft) === null) {
    missing.push({ id: 'import-fee-on', label: copy.imports.fee.label })
  }
  if (draft.direction !== undefined && directionOf(draft) === null) {
    if (draft.outWord === undefined) {
      missing.push({ id: 'import-out', label: copy.imports.direction.out })
    } else if (draft.inWord === undefined) {
      missing.push({ id: 'import-in', label: copy.imports.direction.in })
    }
  }
  if (draft.status !== undefined && statusOf(draft) === null) {
    if (draft.sorts === undefined) {
      missing.push(pickerOfRole('status'))
    } else {
      for (const [index, sort] of draft.sorts.entries()) {
        if (sort.went === null) {
          missing.push({
            id: `import-status-${index}`,
            label: copy.imports.setup.word(sort.word),
          })
        }
      }
    }
  }
  return missing
}

/** The picker that changes a reason under the rows, by its answer's kind. */
export function pickerOf(wait: Wait, waiting: readonly string[]): PickerName {
  if (wait.answer === null) {
    const code = waiting[0]
    if (code === undefined) throw new Error('expected a waiting currency')
    return { id: `import-to-${code.toLowerCase()}`, label: copy.imports.to.row(code) }
  }
  switch (wait.answer.given.kind) {
    case 'keepNone':
      return pickerOfRole('currency')
    case 'mixedFees':
      return pickerOfRole('feeIn')
    case 'side':
      return pickerOfRole('direction')
    case 'noMoney':
      return { id: 'import-out', label: copy.imports.direction.out }
  }
}

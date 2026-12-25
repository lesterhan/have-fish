// What the setup screen waits on, which step holds each picker, and which picker changes a reason
// under the rows.

import { copy } from '../../../copy'
import type { ListedAccount } from '../../../shared/commands'
import { COLUMNS, SETUP_STEPS, type SetupStep } from './fields'
import { type Draft, directionOf, feeOf, type Role, statusOf } from './importing'
import type { Wait } from './preview'

export type PickerName = { id: string; label: string }

function pickerOfRole(role: Role): PickerName {
  const found = COLUMNS.find((column) => column.role === role)
  if (found === undefined) throw new Error('expected a picker')
  return { id: found.id, label: found.label }
}

/** The step that holds a control, by its element id. */
export function stepOf(id: string): SetupStep {
  const column = COLUMNS.find((one) => one.id === id)
  if (column !== undefined) return column.step
  if (id === 'import-account') return 'basics'
  if (
    id === 'import-liability' ||
    id === 'import-out' ||
    id === 'import-in' ||
    id === 'import-move'
  ) {
    return 'direction'
  }
  if (id === 'import-fee-on') return 'currencies'
  if (/^import-status-\d+$/.test(id)) return 'status'
  if (id.startsWith('import-to-')) return 'accounts'
  throw new Error('expected a setup control')
}

/** The steps shown, without accounts while the rows read no other currency. */
export function stepsFor(found: readonly string[]): readonly SetupStep[] {
  return found.length === 0 ? SETUP_STEPS.filter((step) => step !== 'accounts') : SETUP_STEPS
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
  if (draft.direction !== undefined && directionOf(draft) === null) {
    if (draft.outWord === undefined) {
      missing.push({ id: 'import-out', label: copy.imports.direction.out })
    } else if (draft.inWord === undefined) {
      missing.push({ id: 'import-in', label: copy.imports.direction.in })
    }
  }
  if (draft.fee !== undefined && feeOf(draft) === null) {
    missing.push({ id: 'import-fee-on', label: copy.imports.fee.label })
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

/** The picks missing on this step or an earlier one. */
export function missingTo(
  step: SetupStep,
  draft: Draft,
  account: ListedAccount | null,
): PickerName[] {
  const at = SETUP_STEPS.indexOf(step)
  return missingOf(draft, account).filter((pick) => SETUP_STEPS.indexOf(stepOf(pick.id)) <= at)
}

/** The label of the picker other than `role` holding `column`, or null. */
export function holderOf(draft: Draft, role: Role, column: string): string | null {
  for (const picker of COLUMNS) {
    if (picker.role === role) continue
    if (draft[picker.role] === column) return picker.label
  }
  return null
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

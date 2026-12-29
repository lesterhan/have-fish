// What the setup screen waits on, which step holds each picker, which picker changes a reason
// under the rows, and the press each step offers.

import { copy } from '../../../copy'
import type { ListedAccount } from '../../../shared/commands'
import { COLUMNS, SETUP_STEPS, type SetupStep } from './fields'
import { ASKING, type Draft, directionOf, feeOf, pickNone, type Role, statusOf } from './importing'
import type { Mixed, Wait } from './preview'

export type PickerName = { id: string; label: string }

export type Offer =
  | { kind: 'held'; held: string }
  | { kind: 'rest' }
  | { kind: 'mixed'; mixed: Mixed; held: string }
  | null

export const NONE_VALUE = ' '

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

/** Whether a picker is drawn: Target currency needs Target amount, and Fee in needs Fee. */
export function showsPicker(draft: Draft, role: Role): boolean {
  if (role === 'paidIn') return draft.paid !== undefined
  if (role === 'feeIn') return draft.fee !== undefined
  return true
}

/** The asking pickers drawn that have no column and no None answer yet, in COLUMNS order. */
export function unansweredOf(draft: Draft): PickerName[] {
  return ASKING.filter(
    (role) =>
      showsPicker(draft, role) &&
      typeof draft[role] !== 'string' &&
      draft.answeredNone?.includes(role) !== true,
  ).map(pickerOfRole)
}

/** The picks missing on this step or an earlier one. */
export function missingTo(
  step: SetupStep,
  draft: Draft,
  account: ListedAccount | null,
): PickerName[] {
  const at = SETUP_STEPS.indexOf(step)
  const picks = [...unansweredOf(draft), ...missingOf(draft, account)]
  const key = (pick: PickerName): number => SETUP_STEPS.indexOf(stepOf(pick.id))
  return picks.filter((pick) => key(pick) <= at).sort((a, b) => key(a) - key(b))
}

/** The press step 3 offers, or why it is not offered, or none. */
export function offerOf(draft: Draft, mixed: Mixed | null, held: string | null): Offer {
  if (held === null) return null
  if (mixed !== null && !mixed.fees) return { kind: 'mixed', mixed, held }
  if (draft.paid !== undefined || draft.fee !== undefined) return null
  if (typeof draft.currency === 'string') return { kind: 'rest' }
  if (draft.keepNone === held) return null
  return { kind: 'held', held }
}

/** The draft with the press's answers: None for each picker its kind covers. */
export function pressOffer(draft: Draft, kind: 'held' | 'rest'): Draft {
  if (kind === 'rest') return pickNone(pickNone(draft, 'paid'), 'fee')
  return pickNone(pickNone(pickNone(draft, 'currency'), 'paid'), 'fee')
}

/** The label of the picker other than `role` holding `column`, or null. */
export function holderOf(draft: Draft, role: Role, column: string): string | null {
  for (const picker of COLUMNS) {
    if (picker.role === role) continue
    if (draft[picker.role] === column) return picker.label
  }
  return null
}

/** The picker that changes a reason under the rows, by its answer’s kind; none for a stop. */
export function pickerOf(wait: Wait, waiting: readonly string[]): PickerName | null {
  if (wait.inFile) return null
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
    case 'mostlyIn':
      return { id: 'import-liability', label: copy.imports.liability.label }
  }
}

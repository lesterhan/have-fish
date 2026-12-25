// The fields the app knows, which a statement's columns are mapped onto: one column for each,
// and the step each stands on.

import { copy } from '../../../copy'
import type { NoneRole, Role } from './importing'

export type SetupStep = 'basics' | 'direction' | 'currencies' | 'status' | 'accounts'

/** A step that draws column pickers (all but accounts). */
export type ColumnStep = Exclude<SetupStep, 'accounts'>

/** The steps in the order they show; accounts is left out while the rows read no other currency. */
export const SETUP_STEPS: readonly SetupStep[] = [
  'basics',
  'direction',
  'currencies',
  'status',
  'accounts',
]

export type Column = {
  id: string
  label: string
  first: string
  /** The step the picker stands on. */
  step: ColumnStep
  /** Two tracks, for words longer than one holds. */
  wide: boolean
} & (
  | {
      role: Exclude<Role, NoneRole>
      /** The first option is a Choose placeholder and can't be chosen back. */
      placeholder: true
    }
  | { role: NoneRole; placeholder: false }
)

export const COLUMNS: readonly Column[] = [
  {
    role: 'date',
    id: 'import-date',
    label: copy.imports.columns.date,
    first: copy.imports.columns.choose,
    placeholder: true,
    step: 'basics',
    wide: false,
  },
  {
    role: 'amount',
    id: 'import-amount',
    label: copy.imports.columns.amount,
    first: copy.imports.columns.choose,
    placeholder: true,
    step: 'basics',
    wide: false,
  },
  {
    role: 'description',
    id: 'import-description',
    label: copy.imports.columns.description,
    first: copy.imports.columns.choose,
    placeholder: true,
    step: 'basics',
    wide: false,
  },
  {
    role: 'currency',
    id: 'import-currency',
    label: copy.imports.columns.currency,
    first: copy.imports.columns.noCurrency,
    placeholder: false,
    step: 'currencies',
    wide: true,
  },
  {
    role: 'paid',
    id: 'import-paid',
    label: copy.imports.columns.paid,
    first: copy.imports.columns.noPaid,
    placeholder: false,
    step: 'currencies',
    wide: true,
  },
  {
    role: 'paidIn',
    id: 'import-paid-in',
    label: copy.imports.columns.paidIn,
    first: copy.imports.columns.noPaidIn,
    placeholder: false,
    step: 'currencies',
    wide: true,
  },
  {
    role: 'fee',
    id: 'import-fee',
    label: copy.imports.columns.fee,
    first: copy.imports.columns.noFee,
    placeholder: false,
    step: 'currencies',
    wide: true,
  },
  {
    role: 'feeIn',
    id: 'import-fee-in',
    label: copy.imports.columns.feeIn,
    first: copy.imports.columns.noFeeIn,
    placeholder: false,
    step: 'currencies',
    wide: true,
  },
  {
    role: 'direction',
    id: 'import-direction',
    label: copy.imports.columns.direction,
    first: copy.imports.columns.noDirection,
    placeholder: false,
    step: 'direction',
    wide: true,
  },
  {
    role: 'status',
    id: 'import-status',
    label: copy.imports.columns.status,
    first: copy.imports.columns.noStatus,
    placeholder: false,
    step: 'status',
    wide: true,
  },
]

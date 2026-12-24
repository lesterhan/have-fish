// The Import place's groups: which pickers sit in each, the line a closed group shows, and
// whether an answer still waits, so the group may not close.

import { copy } from '../../../copy'
import { COLUMNS, type Group } from './fields'
import { type Draft, feeOf, statusOf, wantsWord } from './importing'

/** The groups, in the order drawn. */
export const GROUPS: readonly Group[] = ['currencies', 'direction', 'status']

/** The group's line: its name, then the labels of its pickers set to a column, in COLUMNS order. */
export function summaryOf(group: Group, draft: Draft): string {
  const labels = COLUMNS.filter(
    (column) => column.group === group && typeof draft[column.role] === 'string',
  ).map((column) => column.label)
  const name = copy.imports.groups[group]
  return labels.length === 0 ? name : copy.imports.groups.picked(name, labels)
}

/** Whether the group may not close: an answer in it waits, or the mixed stop shows. */
export function mustOpen(group: Group, draft: Draft, stopped: boolean): boolean {
  switch (group) {
    case 'currencies':
      return stopped || feeOf(draft) === null
    case 'direction':
      return wantsWord(draft)
    case 'status':
      return statusOf(draft) === null
  }
}

// The Import place's groups: their order, the line a closed group shows, and whether an answer
// still waits, so the group may not close.

import { copy } from '../../../copy'
import { COLUMNS, type Group } from './fields'
import { type Draft, directionOf, feeOf, statusOf } from './importing'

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

/** Whether the group may not close: a reason holds it open, or an answer in it waits. */
export function mustOpen(group: Group, draft: Draft, holds: readonly Group[]): boolean {
  if (holds.includes(group)) return true
  switch (group) {
    case 'currencies':
      return feeOf(draft) === null
    case 'direction':
      return directionOf(draft) === null
    case 'status':
      return statusOf(draft) === null
  }
}

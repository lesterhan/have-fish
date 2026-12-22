// The ledger's file: where it is, and a dated copy of it saved where I choose.

import { calendarDateAt } from '@have-fish/core/calendar-date'
import { failure, type Outcome } from '@have-fish/core/outcome'
import type { SaveDialogSyncOptions } from 'electron'
import { copy } from '../../../copy'
import type { Context } from '../../context'
import { writeCopy } from '../../db/backup'

/** Where the open ledger's file is, as main opened it. */
export function whereIs(ctx: Context): Outcome<{ path: string }> {
  return { ok: true, value: { path: ctx.ledger.db.name } }
}

/** Asks where to save a copy of the ledger, today's date in its name, and saves it there whole. */
export function backUp(ctx: Context): Outcome<{ path: string | null }> {
  const path = ctx.chooseSavePath(backUpDialog(calendarDateAt(ctx.now(), ctx.timeZone())))
  if (path === '') return { ok: true, value: { path: null } }
  try {
    writeCopy(ctx.ledger.db, path)
  } catch {
    return failure('BACKUP_NOT_WRITTEN')
  }
  return { ok: true, value: { path } }
}

/** The save dialog a backup asks through, its suggested name dated `date`. */
export function backUpDialog(date: string): SaveDialogSyncOptions {
  return {
    title: copy.dialogs.backUp.title,
    defaultPath: copy.dialogs.backUp.name(date),
    buttonLabel: copy.dialogs.backUp.button,
    filters: [{ name: copy.dialogs.backUp.filter, extensions: ['sqlite'] }],
    properties: ['createDirectory', 'showOverwriteConfirmation'],
  }
}

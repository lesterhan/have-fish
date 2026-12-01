// The ledger's home currency: what it reads now, and choosing it, as one undo step.

import type { SettingDoc } from '@have-fish/core/documents'
import type { Outcome } from '@have-fish/core/outcome'
import type { InputOf } from '../../../shared/commands'
import { outcomeOf } from '../../commands/applied'
import type { Context } from '../../context'
import { homeCurrencyIn } from '../../ledger/home-currency'
import { settingId } from '../../ledger/setting-id'
import { getDocument } from '../../ledger/store'
import { applyKeeping, record } from '../../undo/steps'

/** The home currency the ledger chose, CAD where it chose none. */
export function getHome(ctx: Context): Outcome<{ currency: string }> {
  return { ok: true, value: { currency: homeCurrencyIn(ctx.ledger.db) } }
}

/**
 * Chooses `input.currency` as the home currency, as one step: the currency the ledger reads
 * already writes nothing. It keeps the stored origin, a tombstone's too, as a rate's does.
 */
export function chooseHome(
  ctx: Context,
  input: InputOf<'home.choose'>,
): Outcome<{ currency: string }> {
  const { db } = ctx.ledger
  const chose = { ok: true, value: { currency: input.currency } } as const
  if (input.currency === homeCurrencyIn(db)) return chose
  const now = ctx.now()
  const id = settingId('homeCurrency')
  const made = { source: 'manual', createdAt: now, deviceId: ctx.ledger.meta.deviceId } as const
  const origin = getDocument(db, 'setting', id)?.doc.origin ?? made
  const doc: SettingDoc = {
    type: 'setting',
    id,
    name: 'homeCurrency',
    chosen: input.currency,
    deletedAt: null,
    origin,
  }
  const { applied, changes } = applyKeeping(ctx, [doc], now, [doc])
  record(ctx, { action: 'chooseHome' }, changes)
  return outcomeOf(applied, { currency: input.currency })
}

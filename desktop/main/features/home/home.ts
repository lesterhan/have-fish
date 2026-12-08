// The ledger's home currency: what it reads now, and choosing it, as one undo step.

import type { SettingDoc } from '@have-fish/core/documents'
import type { Outcome } from '@have-fish/core/outcome'
import type { InputOf } from '../../../shared/commands'
import { HOME_CURRENCY } from '../../../shared/currency'
import { outcomeOf } from '../../commands/applied'
import type { Context } from '../../context'
import { homeCurrencyIn } from '../../ledger/home-currency'
import { settingId } from '../../ledger/setting-id'
import { getDocument } from '../../ledger/store'
import { applyKeeping, record } from '../../undo/steps'

/** The home currency the ledger chose: CAD where it never chose one, null where it chose none. */
export function getHome(ctx: Context): Outcome<{ currency: string | null }> {
  return { ok: true, value: { currency: homeCurrencyIn(ctx.ledger.db) } }
}

/**
 * Chooses `input.currency` as the home currency, or none for null, as one step: what the ledger
 * reads already writes nothing. None is a tombstone keeping the code it held. It keeps the stored
 * origin, a tombstone's too, as a rate's does.
 */
export function chooseHome(
  ctx: Context,
  input: InputOf<'home.choose'>,
): Outcome<{ currency: string | null }> {
  const { db } = ctx.ledger
  const chose = { ok: true, value: { currency: input.currency } } as const
  if (input.currency === homeCurrencyIn(db)) return chose
  const now = ctx.now()
  const id = settingId('homeCurrency')
  const made = { source: 'manual', createdAt: now, deviceId: ctx.ledger.meta.deviceId } as const
  const stored = getDocument(db, 'setting', id)?.doc ?? null
  const doc: SettingDoc = {
    type: 'setting',
    id,
    name: 'homeCurrency',
    chosen: input.currency ?? stored?.chosen ?? HOME_CURRENCY,
    deletedAt: input.currency === null ? now : null,
    origin: stored?.origin ?? made,
  }
  const { applied, changes } = applyKeeping(ctx, [doc], now, [doc])
  // A ledger that never chose reads CAD, so undoing its first choice writes CAD back, not a
  // tombstone, which reads as none.
  const cad = { doc: { ...doc, chosen: HOME_CURRENCY, deletedAt: null }, version: null }
  const steps = stored === null ? changes.map((change) => ({ ...change, before: cad })) : changes
  record(ctx, { action: 'chooseHome' }, steps)
  return outcomeOf(applied, { currency: input.currency })
}

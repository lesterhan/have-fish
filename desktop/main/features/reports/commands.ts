// The reports' commands: what went to each category over some days, and what each currency cost me.

import type { reportInputs } from '../../../shared/commands'
import type { HandlersFor } from '../../commands/handlers'
import { heldCostRowsIn, heldCostsIn, spendingIn } from './reports'

export const handlers: HandlersFor<keyof typeof reportInputs> = {
  'report.spending': (ctx, input) => spendingIn(ctx.ledger.db, input),
  'report.costs': (ctx, input) => heldCostsIn(ctx.ledger.db, input),
  'report.costRows': (ctx, input) => heldCostRowsIn(ctx.ledger.db, input),
}

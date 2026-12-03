// The reports' commands: what went to each category over some days, what each currency cost me,
// and the rates it holds for a day.

import type { reportInputs } from '../../../shared/commands'
import type { HandlersFor } from '../../commands/handlers'
import { dayRatesIn, heldCostRowsIn, heldCostsIn, spendingIn } from './reports'

export const handlers: HandlersFor<keyof typeof reportInputs> = {
  'report.spending': (ctx, input) => spendingIn(ctx.ledger.db, input),
  'report.costs': (ctx, input) => heldCostsIn(ctx.ledger.db, input),
  'report.costRows': (ctx, input) => heldCostRowsIn(ctx.ledger.db, input),
  'report.dayRates': (ctx, input) => dayRatesIn(ctx.ledger.db, input),
}

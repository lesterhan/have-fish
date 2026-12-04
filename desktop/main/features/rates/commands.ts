// The rates' commands: writing one I typed or several as one step, fetching, and removing one.

import type { rateInputs } from '../../../shared/commands'
import type { HandlersFor } from '../../commands/handlers'
import { fetchRates, removeRate, writeAllRates, writeRate } from './rates'

export const handlers: HandlersFor<keyof typeof rateInputs> = {
  'rate.write': writeRate,
  'rate.writeAll': writeAllRates,
  'rate.fetch': fetchRates,
  'rate.remove': removeRate,
}

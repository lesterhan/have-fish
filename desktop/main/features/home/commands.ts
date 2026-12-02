// The home currency's commands: the ledger's choice, and choosing it.

import type { homeInputs } from '../../../shared/commands'
import type { HandlersFor } from '../../commands/handlers'
import { chooseHome, getHome } from './home'

export const handlers: HandlersFor<keyof typeof homeInputs> = {
  'home.get': getHome,
  'home.choose': chooseHome,
}

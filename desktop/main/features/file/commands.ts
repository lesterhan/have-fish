// The ledger file's commands: where it is, and a copy of it saved where I choose.

import type { fileInputs } from '../../../shared/commands'
import type { HandlersFor } from '../../commands/handlers'
import { backUp, whereIs } from './file'

export const handlers: HandlersFor<keyof typeof fileInputs> = {
  'file.where': whereIs,
  'file.backUp': backUp,
}

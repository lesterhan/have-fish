// Importing a bank statement: writing its rows into one account.

import type { importInputs } from '../../../shared/commands'
import type { HandlersFor } from '../../commands/handlers'
import { writeImport } from './imports'

export const handlers: HandlersFor<keyof typeof importInputs> = {
  'import.write': writeImport,
}

// Each command the window can run, by name: every feature's handler map, and undo's, assembled.
// The schemas are in `shared/commands/`.

import { handlers as accounts } from '../features/accounts/commands'
import { handlers as clipboard } from '../features/clipboard/commands'
import { handlers as file } from '../features/file/commands'
import { handlers as home } from '../features/home/commands'
import { handlers as imports } from '../features/imports/commands'
import { handlers as paths } from '../features/paths/commands'
import { handlers as rates } from '../features/rates/commands'
import { handlers as reports } from '../features/reports/commands'
import { handlers as settings } from '../features/settings/commands'
import { handlers as spends } from '../features/spends/commands'
import { handlers as undo } from '../undo/commands'
import type { Handlers } from './handlers'

export const handlers: Handlers = {
  ...spends,
  ...accounts,
  ...paths,
  ...reports,
  ...rates,
  ...home,
  ...undo,
  ...settings,
  ...clipboard,
  ...file,
  ...imports,
}

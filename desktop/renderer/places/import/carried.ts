// What the Import place carries for a file set up and not yet imported: its picks, and the setup
// a file dropped again opens with.

import type { ListedAccount } from '../../../shared/commands'

/** Into's account: the one picked while it is listed, else the only one listed. */
export function intoOf(
  accounts: readonly ListedAccount[],
  id: string | null,
): ListedAccount | null {
  return (
    accounts.find((account) => account.id === id) ??
    (accounts.length === 1 ? accounts[0] : undefined) ??
    null
  )
}

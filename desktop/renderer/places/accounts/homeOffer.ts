// The home currency offered with a ledger's first account in a currency, as a toast that asks.

import { copy } from '../../../copy'
import type { Bridge, ListedAccount } from '../../../shared/commands'
import { wordsFor } from '../../ledger/refusals'
import { showToast } from '../../parts/toast'

/** What to offer as home once an account held to `currency` is added: null for nothing. */
export const homeOffered = (
  currency: string | null,
  had: readonly Pick<ListedAccount, 'currency'>[],
  home: string | null,
): string | null =>
  home === null && currency !== null && had.every((a) => a.currency === null) ? currency : null

/** Asks whether `code` is home: Yes chooses it unless one was chosen since, or says a refusal. */
export function offerHome(
  bridge: Pick<Bridge, 'invoke'>,
  code: string,
  home: () => string | null,
  onrefused: (words: string) => void,
): void {
  showToast({
    words: copy.accounts.homeOffer.ask(code),
    yes: copy.accounts.homeOffer.yes,
    no: copy.accounts.homeOffer.no,
    onyes: () => void choose(bridge, code, home, onrefused),
  })
}

/** Yes: `code` chosen as home, unless one was chosen since the offer. */
async function choose(
  bridge: Pick<Bridge, 'invoke'>,
  code: string,
  home: () => string | null,
  onrefused: (words: string) => void,
): Promise<void> {
  if (home() !== null) return
  const chose = await bridge.invoke('home.choose', { currency: code })
  if (!chose.ok) onrefused(wordsFor(chose))
}

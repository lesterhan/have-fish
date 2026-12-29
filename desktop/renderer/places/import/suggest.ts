// The account suggested for each of a file's other currencies: the one beside Into.

import { owes, rootOf } from '@have-fish/core/account-kind'
import type { ListedAccount } from '../../../shared/commands'
import { listedTo, namesOf } from './currencies'
import type { Draft, Opened } from './importing'
import { previewOf } from './preview'

export type Reading = {
  draft: Draft
  preview:
    | (NonNullable<ReturnType<typeof previewOf>> & {
        suggested: { currency: string; name: string }[]
        own: string[]
      })
    | null
  names: string[]
}

/** Root and path up to its parent: `wise:cad` -> `assets:wise`; null for `cash`. */
function parentOf(account: ListedAccount): string | null {
  const cut = account.name.lastIndexOf(':')
  if (cut === -1) return null
  return `${rootOf(account.kind)}:${account.name.slice(0, cut)}`
}

/** The draft with each found currency's one account beside Into in to and suggested. */
export function suggestedTo(
  draft: Draft,
  into: ListedAccount,
  accounts: readonly ListedAccount[],
  found: readonly string[],
): Draft {
  const parent = parentOf(into)
  if (parent === null) return draft
  const to = { ...draft.to }
  const suggested = { ...draft.suggested }
  let changed = false
  for (const code of found) {
    if (to[code] !== undefined) continue
    const beside = accounts.filter((one) => one.currency === code && parentOf(one) === parent)
    if (beside.length !== 1) continue
    const account = beside[0]
    if (account === undefined) continue
    to[code] = account.id
    suggested[code] = account.id
    changed = true
  }
  if (!changed) return draft
  return { ...draft, to, suggested }
}

/** The draft, the preview of it and the names of the accounts it writes into, given Into. */
export function suggestedPreview(
  opened: Opened | null,
  mapping: Draft,
  liability: boolean,
  into: ListedAccount | null,
  accounts: readonly ListedAccount[],
): Reading {
  const listed = listedTo(mapping, accounts)
  if (into === null) return { draft: listed, preview: null, names: [] }
  const owing = owes(into.kind)
  let draft = listed
  let preview = previewOf(opened, draft, liability, into.currency, owing)
  while (preview !== null) {
    const next = suggestedTo(draft, into, accounts, preview.found)
    if (next === draft) break
    draft = next
    preview = previewOf(opened, draft, liability, into.currency, owing)
  }
  if (preview === null) return { draft, preview: null, names: [] }
  const suggested: { currency: string; name: string }[] = []
  const own = [into.name]
  for (const entry of preview.byCurrency) {
    const account = accounts.find((one) => one.id === entry.accountId)
    if (account === undefined) continue
    if (draft.suggested?.[entry.currency] === entry.accountId) {
      suggested.push({ currency: entry.currency, name: account.name })
    } else {
      own.push(account.name)
    }
  }
  return {
    draft,
    preview: { ...preview, suggested, own },
    names: namesOf(into, preview.byCurrency, accounts),
  }
}

/** The draft with suggestions taken out, keeping each account picked by hand. */
export function ownPicks(next: Draft): Draft {
  if (next.suggested === undefined) return next
  const { suggested, to, ...rest } = next
  if (to === undefined) return rest
  const kept = Object.entries(to).filter(([code, id]) => suggested[code] !== id)
  if (kept.length === 0) return rest
  return { ...rest, to: Object.fromEntries(kept) }
}

/** suggestedPreview, answering its last Reading again while what it reads is the same. */
export function suggesting(): typeof suggestedPreview {
  let last: {
    opened: Opened | null
    mapping: Draft
    liability: boolean
    into: ListedAccount | null
    accounts: readonly ListedAccount[]
    answer: Reading
  } | null = null
  const sameAccount = (one: ListedAccount | null, two: ListedAccount | null): boolean =>
    one === two ||
    (one !== null &&
      two !== null &&
      one.id === two.id &&
      one.kind === two.kind &&
      one.currency === two.currency &&
      one.name === two.name)
  return (opened, mapping, liability, into, accounts) => {
    const prior = last
    if (
      prior !== null &&
      prior.opened === opened &&
      prior.mapping === mapping &&
      prior.liability === liability &&
      sameAccount(prior.into, into) &&
      prior.accounts.length === accounts.length &&
      accounts.every((one, i) => sameAccount(prior.accounts[i] ?? null, one))
    ) {
      return prior.answer
    }
    const answer = suggestedPreview(opened, mapping, liability, into, accounts)
    last = { opened, mapping, liability, into, accounts, answer }
    return answer
  }
}

// A dropped file set up from the format its bank's last file was imported with.

import { columnIn, formatsFor } from '@have-fish/core/bank-format'
import type { CsvTable } from '@have-fish/core/csv'
import type { BankFormatDoc } from '@have-fish/core/documents'
import { copy } from '../../../copy'
import type { Bridge, ListedAccount } from '../../../shared/commands'
import { type Query, query } from '../../ledger/query'
import { listedTo } from './currencies'
import { COLUMNS } from './fields'
import { byHand, type Draft, type Opened, pickNone } from './importing'
import { missingTo } from './setup'
import { pickStatus, wordsOf } from './words'

export type Recalled = {
  mapping: Draft
  accountId: string | null
  said: string
  ask: string | null
}

/** The live bank formats, as main answers import.formats. */
export function formatsQuery(
  bridge: Pick<Bridge, 'invoke' | 'onChanged'>,
): Query<Record<string, never>, BankFormatDoc[]> {
  const formats = query(bridge, ['import.formats'], async (ask) => ask('import.formats', {}))
  formats.set({})
  return formats
}

/** The file's spelling of a word, when the file holds it. */
function spellingIn(words: readonly string[], word: string): string | null {
  const key = word.toLowerCase()
  return words.find((one) => one.toLowerCase() === key) ?? null
}

type DraftOutcome = { draft: Draft; renamed: string[]; fresh: string[] }

/** The draft the file opens with, read from `format`. */
function draftOf(
  table: CsvTable,
  format: BankFormatDoc,
  account: ListedAccount | null,
): DraftOutcome {
  let draft: Draft = {}
  const unplaced = new Set<string>()
  const placed = (role: string, column: string): string | null => {
    const found = columnIn(format.header, column, table.header)
    if (found === null) unplaced.add(role)
    return found
  }
  const date = placed('date', format.date.column)
  if (date !== null) draft.date = date
  const amount = placed('amount', format.amount.column)
  if (amount !== null) draft.amount = amount
  const description = placed('description', format.description)
  if (description !== null) draft.description = description
  if (format.currency === null) draft = pickNone(draft, 'currency')
  else {
    const column = placed('currency', format.currency)
    if (column !== null) draft.currency = column
  }
  if (format.paid === null) draft = pickNone(draft, 'paid')
  else {
    const paid = placed('paid', format.paid.amount)
    if (paid !== null) draft.paid = paid
    const paidIn = placed('paidIn', format.paid.currency)
    if (paidIn !== null) draft.paidIn = paidIn
  }
  if (format.fee === null) draft = pickNone(draft, 'fee')
  else {
    const fee = placed('fee', format.fee.amount)
    if (fee !== null) draft.fee = fee
    if (format.fee.currency === null) draft = pickNone(draft, 'feeIn')
    else {
      const feeIn = placed('feeIn', format.fee.currency)
      if (feeIn !== null) draft.feeIn = feeIn
    }
    draft.feeOn = format.fee.on
  }
  if (format.status === null) draft = pickNone(draft, 'status')
  else {
    const status = columnIn(format.header, format.status.column, table.header)
    if (status === null) unplaced.add('status')
    else {
      draft = pickStatus(draft, table, status)
      if (draft.sorts !== undefined) {
        const through = new Set(format.status.through.map((word) => word.toLowerCase()))
        const leftOut = new Set(format.status.leftOut.map((word) => word.toLowerCase()))
        draft.sorts = draft.sorts.map(({ word }) => {
          const key = word.toLowerCase()
          return { word, went: through.has(key) ? true : leftOut.has(key) ? false : null }
        })
      }
    }
  }
  let fresh: string[] = []
  if (format.amount.kind === 'direction') {
    const direction = columnIn(format.header, format.amount.direction, table.header)
    if (direction !== null) {
      draft.direction = direction
      const fileWords = wordsOf(table, direction, Infinity)
      const given = [
        format.amount.outWord,
        format.amount.inWord,
        format.amount.moveWord,
        ...format.amount.leftOut,
      ].filter((word): word is string => word !== null)
      const seen = new Set(given.map((word) => word.toLowerCase()))
      fresh = fileWords.filter((word) => !seen.has(word.toLowerCase()))
      if (fresh.length === 0) {
        draft.outWord = spellingIn(fileWords, format.amount.outWord) ?? format.amount.outWord
        if (format.amount.inWord === null) draft.inWord = null
        else draft.inWord = spellingIn(fileWords, format.amount.inWord) ?? format.amount.inWord
        if (format.amount.moveWord !== null) {
          draft.moveWord = spellingIn(fileWords, format.amount.moveWord) ?? format.amount.moveWord
        }
      }
      const leftOut = format.amount.leftOut.flatMap((word) => {
        const spelling = spellingIn(fileWords, word)
        return spelling === null ? [] : [spelling]
      })
      if (leftOut.length > 0) draft.noMoney = leftOut
    }
  }
  if (format.amount.kind !== 'direction') {
    if (account === null) draft.liability = format.amount.kind === 'liability'
    else draft = byHand(draft, format.amount.kind === 'liability', account)
  }
  if (format.byCurrency.length > 0) {
    draft.to = Object.fromEntries(
      format.byCurrency.map((entry) => [entry.currency, entry.accountId]),
    )
  }
  const renamed = COLUMNS.filter((column) => unplaced.has(column.role)).map(
    (column) => column.label,
  )
  return { draft, renamed, fresh }
}

/** What the file was set up with, or null when no format matches it. */
export function recall(
  opened: Opened,
  formats: readonly BankFormatDoc[],
  accounts: readonly ListedAccount[],
  into: string | null = null,
): Recalled | null {
  if (!('table' in opened)) return null
  const { table } = opened
  const matches = formatsFor(table.header, formats).filter(
    (format) =>
      format.amount.kind !== 'direction' ||
      columnIn(format.header, format.amount.direction, table.header) !== null,
  )
  if (matches.length === 0) return null

  const recallWith = (
    format: BankFormatDoc,
    accountId: string | null,
    account: ListedAccount | null,
    base: string,
  ): Recalled => {
    const { draft, renamed, fresh } = draftOf(table, format, account)
    const parts = [base]
    if (renamed.length > 0) parts.push(copy.imports.kept.renamed(renamed))
    if (fresh.length > 0) {
      parts.push(copy.imports.kept.fresh(copy.imports.columns.direction, fresh))
    }
    const said = parts.join('. ')
    const ask = missingTo('accounts', listedTo(draft, accounts), account)[0]?.id ?? null
    return { mapping: draft, accountId, said, ask }
  }

  const intoName = (account: ListedAccount): string =>
    copy.imports.kept.into(copy.imports.accounts([account.name]))

  if (into !== null) {
    const format = matches.find((one) => one.accountId === into)
    if (format === undefined) return null
    const account = accounts.find((one) => one.id === into) ?? null
    return recallWith(
      format,
      into,
      account,
      account === null ? copy.imports.kept.gone() : intoName(account),
    )
  }

  const listed: { format: BankFormatDoc; account: ListedAccount }[] = []
  const seen = new Set<string>()
  for (const format of matches) {
    const account = accounts.find((one) => one.id === format.accountId)
    if (account === undefined || seen.has(account.id)) continue
    seen.add(account.id)
    listed.push({ format, account })
  }
  const first = listed[0]
  if (first !== undefined && listed.length === 1) {
    return recallWith(first.format, first.account.id, first.account, intoName(first.account))
  }
  if (first !== undefined) {
    return recallWith(
      first.format,
      null,
      null,
      copy.imports.kept.which(listed.map((entry) => entry.account.name)),
    )
  }
  const firstMatch = matches[0]
  if (firstMatch === undefined) return null
  const only = accounts.length === 1 ? accounts[0] : undefined
  return recallWith(
    firstMatch,
    null,
    only ?? null,
    only === undefined ? copy.imports.kept.gone() : intoName(only),
  )
}

/** recall once the formats query has caught up with the latest change. */
export async function recallCaughtUp(
  formats: Query<Record<string, never>, BankFormatDoc[]>,
  opened: Opened,
  accounts: readonly ListedAccount[],
): Promise<Recalled | null> {
  await formats.caughtUp()
  let value: BankFormatDoc[] = []
  const stop = formats.subscribe((state) => {
    value = state.value ?? []
  })
  stop()
  return recall(opened, value, accounts)
}

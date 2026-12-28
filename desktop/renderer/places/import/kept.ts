// A dropped file set up from the format its bank's last file was imported with.

import { columnIn, formatsFor } from '@have-fish/core/bank-format'
import type { CsvTable } from '@have-fish/core/csv'
import type { BankFormatDoc } from '@have-fish/core/documents'
import { copy } from '../../../copy'
import type { Bridge, ListedAccount } from '../../../shared/commands'
import { type Query, query } from '../../ledger/query'
import { listedTo } from './currencies'
import { byHand, type Draft, type Opened, pickNone } from './importing'
import { missingTo } from './setup'
import { MAX_WORDS } from './words'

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

/** A column's words as first written, each once ignoring case, in the order met. */
function wordsIn(table: CsvTable, column: string): string[] {
  const at = table.header.indexOf(column)
  if (at === -1) return []
  const words: string[] = []
  const seen = new Set<string>()
  for (const row of table.rows) {
    const trimmed = (row.cells[at] ?? '').trim()
    if (trimmed === '') continue
    const key = trimmed.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    words.push(trimmed)
  }
  return words
}

/** The file's spelling of a word, when the file holds it. */
function spellingIn(words: readonly string[], word: string): string | null {
  const key = word.toLowerCase()
  return words.find((one) => one.toLowerCase() === key) ?? null
}

/** The draft the file opens with, read from `format`. */
function draftOf(table: CsvTable, format: BankFormatDoc, account: ListedAccount | null): Draft {
  let draft: Draft = {}
  const date = columnIn(format.header, format.date.column, table.header)
  if (date !== null) draft.date = date
  const amount = columnIn(format.header, format.amount.column, table.header)
  if (amount !== null) draft.amount = amount
  const description = columnIn(format.header, format.description, table.header)
  if (description !== null) draft.description = description
  if (format.currency === null) draft = pickNone(draft, 'currency')
  else {
    const column = columnIn(format.header, format.currency, table.header)
    if (column !== null) draft.currency = column
  }
  if (format.paid === null) draft = pickNone(draft, 'paid')
  else {
    const paid = columnIn(format.header, format.paid.amount, table.header)
    const paidIn = columnIn(format.header, format.paid.currency, table.header)
    if (paid !== null) draft.paid = paid
    if (paidIn !== null) draft.paidIn = paidIn
  }
  if (format.fee === null) draft = pickNone(draft, 'fee')
  else {
    const fee = columnIn(format.header, format.fee.amount, table.header)
    if (fee !== null) draft.fee = fee
    if (format.fee.currency === null) draft = pickNone(draft, 'feeIn')
    else {
      const feeIn = columnIn(format.header, format.fee.currency, table.header)
      if (feeIn !== null) draft.feeIn = feeIn
    }
    draft.feeOn = format.fee.on
  }
  if (format.status === null) draft = pickNone(draft, 'status')
  else {
    const status = columnIn(format.header, format.status.column, table.header)
    if (status !== null) {
      draft.status = status
      const words = wordsIn(table, status)
      if (words.length <= MAX_WORDS) {
        const through = new Set(format.status.through.map((word) => word.toLowerCase()))
        const leftOut = new Set(format.status.leftOut.map((word) => word.toLowerCase()))
        draft.sorts = words.map((word) => {
          const key = word.toLowerCase()
          return {
            word,
            went: through.has(key) ? true : leftOut.has(key) ? false : null,
          }
        })
      }
    }
  }
  if (format.amount.kind === 'direction') {
    const direction = columnIn(format.header, format.amount.direction, table.header)
    if (direction !== null) {
      draft.direction = direction
      const fileWords = wordsIn(table, direction)
      const given = [
        format.amount.outWord,
        format.amount.inWord,
        format.amount.moveWord,
        ...format.amount.leftOut,
      ].filter((word): word is string => word !== null)
      const seen = new Set(given.map((word) => word.toLowerCase()))
      const fresh = fileWords.filter((word) => !seen.has(word.toLowerCase()))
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
  return draft
}

/** What the file was set up with, or null when no format matches it. */
export function recall(
  opened: Opened,
  formats: readonly BankFormatDoc[],
  accounts: readonly ListedAccount[],
  into: string | null = null,
): Recalled | null {
  if (!('table' in opened)) return null
  const { table, file } = opened
  const matches = formatsFor(table.header, formats)
  if (matches.length === 0) return null

  const recallWith = (
    format: BankFormatDoc,
    accountId: string | null,
    account: ListedAccount | null,
    base: string,
    fresh: string[],
  ): Recalled => {
    const draft = draftOf(table, format, account)
    const said = [base, ...fresh].join('. ')
    const ask = missingTo('accounts', listedTo(draft, accounts), account)[0]?.id ?? null
    return { mapping: draft, accountId, said, ask }
  }

  const freshFor = (format: BankFormatDoc): string[] => {
    const fresh: string[] = []
    if (format.amount.kind === 'direction') {
      const direction = columnIn(format.header, format.amount.direction, table.header)
      if (direction !== null) {
        const fileWords = wordsIn(table, direction)
        const known = new Set(
          [
            format.amount.outWord,
            format.amount.inWord,
            format.amount.moveWord,
            ...format.amount.leftOut,
          ]
            .filter((word): word is string => word !== null)
            .map((word) => word.toLowerCase()),
        )
        const words = fileWords.filter((word) => !known.has(word.toLowerCase()))
        if (words.length > 0)
          fresh.push(copy.imports.kept.fresh(copy.imports.columns.direction, words))
      }
    }
    if (format.status !== null) {
      const status = columnIn(format.header, format.status.column, table.header)
      if (status !== null) {
        const known = new Set(
          [...format.status.through, ...format.status.leftOut].map((word) => word.toLowerCase()),
        )
        const words = wordsIn(table, status).filter((word) => !known.has(word.toLowerCase()))
        if (words.length > 0)
          fresh.push(copy.imports.kept.fresh(copy.imports.columns.status, words))
      }
    }
    return fresh
  }

  if (into !== null) {
    const format = matches.find((one) => one.accountId === into)
    if (format === undefined) return null
    const account = accounts.find((one) => one.id === into) ?? null
    return recallWith(
      format,
      into,
      account,
      copy.imports.kept.same(file, account?.name ?? ''),
      freshFor(format),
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
    return recallWith(
      first.format,
      first.account.id,
      first.account,
      copy.imports.kept.same(file, first.account.name),
      freshFor(first.format),
    )
  }
  if (first !== undefined) {
    return recallWith(
      first.format,
      null,
      null,
      copy.imports.kept.which(
        file,
        listed.map((entry) => entry.account.name),
      ),
      freshFor(first.format),
    )
  }
  const firstMatch = matches[0]
  if (firstMatch === undefined) return null
  const only = accounts.length === 1 ? accounts[0] : undefined
  return recallWith(
    firstMatch,
    null,
    only ?? null,
    only === undefined ? copy.imports.kept.gone(file) : copy.imports.kept.same(file, only.name),
    freshFor(firstMatch),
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

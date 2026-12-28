// A bank's file known again by its header, and a format built from the mapping it was read with.

import type { CsvTable } from './csv'
import type { BankFormatDoc } from './documents'
import type { Mapping } from './statement'

/** What a format says its file is read as, without the account or the document around it. */
export type BankFormatReads = Pick<
  BankFormatDoc,
  | 'header'
  | 'date'
  | 'amount'
  | 'description'
  | 'currency'
  | 'status'
  | 'paid'
  | 'fee'
  | 'byCurrency'
>

/** One column name's key: lowercase, with every bracketed part and every space left out. */
function keyOf(name: string): string {
  return name
    .toLowerCase()
    .replace(/\([^)]*\)/g, '')
    .replace(/\s/g, '')
}

/** A column's own name: lowercase, spaces left out, bracketed parts kept. */
function plainOf(name: string): string {
  return name.toLowerCase().replace(/\s/g, '')
}

/** The keys of a header's named columns, sorted; a blank name left out. */
function keysOf(header: readonly string[]): string[] {
  return header
    .filter((name) => name.trim() !== '')
    .map(keyOf)
    .sort()
}

/** Whether two headers name the same columns, in any order, case, spaces or brackets. */
export function sameLayout(a: readonly string[], b: readonly string[]): boolean {
  const left = keysOf(a)
  const right = keysOf(b)
  return left.length === right.length && left.every((name, i) => name === right[i])
}

/** The column a format's column names in the file, by name and never by position. */
export function columnIn(
  formatHeader: readonly string[],
  column: string,
  fileHeader: readonly string[],
): string | null {
  const own = plainOf(column)
  const exact = fileHeader.filter((name) => plainOf(name) === own)
  if (exact.length === 1) return exact[0] ?? null
  const key = keyOf(column)
  const inFormat = formatHeader.filter((name) => keyOf(name) === key)
  const inFile = fileHeader.filter((name) => keyOf(name) === key)
  if (inFormat.length === 1 && inFile.length === 1) return inFile[0] ?? null
  return null
}

/** The live formats whose layout matches `header`, in the order given. */
export function formatsFor(
  header: readonly string[],
  formats: readonly BankFormatDoc[],
): BankFormatDoc[] {
  return formats.filter((format) => format.deletedAt === null && sameLayout(format.header, header))
}

/** A column's words as first written, each once ignoring case, in the order met. */
function wordsIn(table: CsvTable, column: string): string[] {
  const at = table.header.indexOf(column)
  if (at === -1) return []
  const words: string[] = []
  const seen = new Set<string>()
  for (const row of table.rows) {
    const word = (row.cells[at] ?? '').trim()
    if (word === '') continue
    const key = word.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    words.push(word)
  }
  return words
}

/** Whether a word is one of `words`, ignoring case. */
function holds(words: readonly string[], word: string): boolean {
  const key = word.toLowerCase()
  return words.some((one) => one.toLowerCase() === key)
}

/** The old words this file doesn't hold and this mapping doesn't give, where the old column places. */
function keptOf(
  oldHeader: readonly string[],
  oldColumn: string,
  oldWords: readonly (string | null)[],
  fileHeader: readonly string[],
  mappingColumn: string,
  fileWords: readonly string[],
  given: readonly string[],
): string[] {
  if (columnIn(oldHeader, oldColumn, fileHeader) !== mappingColumn) return []
  return oldWords.filter((word): word is string => {
    return word !== null && !holds(fileWords, word) && !holds(given, word)
  })
}

/** The format a file was read with: this mapping's choices, and the old format's words kept. */
export function formatOf(
  table: CsvTable,
  mapping: Mapping,
  byCurrency: readonly { currency: string; accountId: string }[],
  currencies: readonly string[],
  old: BankFormatDoc | null,
): BankFormatReads {
  const layout = mapping.amount
  let amount: BankFormatReads['amount']
  if (layout.kind !== 'direction') {
    amount = { kind: layout.kind, column: layout.column }
  } else {
    const fileWords = wordsIn(table, layout.direction)
    const given = [layout.outWord, layout.inWord, layout.move?.word].filter(
      (word): word is string => word !== null && word !== undefined,
    )
    const isGiven = (word: string): boolean => holds(given, word)
    const leftOut = fileWords.filter((word) => !isGiven(word))
    const oldDirection =
      old !== null && old.amount.kind === 'direction'
        ? { header: old.header, amount: old.amount }
        : null
    const oldLeftOut =
      oldDirection === null
        ? []
        : keptOf(
            oldDirection.header,
            oldDirection.amount.direction,
            oldDirection.amount.leftOut,
            table.header,
            layout.direction,
            fileWords,
            given,
          )
    const oldMove =
      oldDirection === null
        ? []
        : keptOf(
            oldDirection.header,
            oldDirection.amount.direction,
            [oldDirection.amount.moveWord],
            table.header,
            layout.direction,
            fileWords,
            given,
          )
    const oldIn =
      oldDirection === null
        ? []
        : keptOf(
            oldDirection.header,
            oldDirection.amount.direction,
            [oldDirection.amount.inWord],
            table.header,
            layout.direction,
            fileWords,
            [layout.outWord, layout.move?.word ?? layout.inWord].filter(
              (word): word is string => word !== null,
            ),
          )
    amount = {
      kind: 'direction',
      column: layout.column,
      direction: layout.direction,
      outWord: layout.outWord,
      inWord: layout.inWord ?? oldIn[0] ?? null,
      moveWord: layout.move?.word ?? oldMove[0] ?? null,
      leftOut: [...leftOut, ...oldLeftOut],
    }
  }

  let status: BankFormatReads['status'] = null
  if (mapping.status !== undefined) {
    const fileWords = wordsIn(table, mapping.status.column)
    const oldStatus =
      old !== null && old.status !== null ? { header: old.header, status: old.status } : null
    const oldThrough =
      oldStatus === null
        ? []
        : keptOf(
            oldStatus.header,
            oldStatus.status.column,
            oldStatus.status.through,
            table.header,
            mapping.status.column,
            fileWords,
            mapping.status.through,
          )
    const through = [...mapping.status.through, ...oldThrough]
    const outside = new Set(through.map((word) => word.toLowerCase()))
    const oldLeftOut =
      oldStatus === null
        ? []
        : keptOf(
            oldStatus.header,
            oldStatus.status.column,
            oldStatus.status.leftOut,
            table.header,
            mapping.status.column,
            fileWords,
            mapping.status.through,
          )
    const leftOut = [...fileWords.filter((word) => !outside.has(word.toLowerCase())), ...oldLeftOut]
    status = { column: mapping.status.column, through, leftOut }
  }

  const oldByCurrency = oldByCurrencyOf(old, currencies)
  return {
    header: [...table.header],
    date: { kind: 'iso', column: mapping.date },
    amount,
    description: mapping.description,
    currency: mapping.currency,
    status,
    paid: mapping.paid ?? null,
    fee: mapping.fee ?? null,
    byCurrency: [...byCurrency, ...oldByCurrency],
  }
}

/** The old format's currency accounts for currencies this file didn't hold. */
function oldByCurrencyOf(
  old: BankFormatDoc | null,
  currencies: readonly string[],
): { currency: string; accountId: string }[] {
  if (old === null) return []
  return old.byCurrency.filter((entry) => !currencies.includes(entry.currency))
}

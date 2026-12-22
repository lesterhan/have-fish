// The words on the Import place: a statement dropped, its columns mapped, its rows shown
// and written.

import type { ImportWritten } from '../shared/commands'

export const imports = {
  title: 'Import',
  drop: {
    prompt: 'Drop a bank statement',
    notCsv: (file: string) => `${file} isn’t a CSV`,
    encoding: (file: string) => `${file} isn’t saved as UTF-8, so its letters can’t be read`,
    empty: (file: string) => `${file} has no rows under its header`,
    tooFew: (file: string) =>
      `${file} needs a column each for the date, the amount and the description`,
    repeated: (file: string, name: string) => `${file} has two columns named “${name}”`,
    quote: (file: string, line: number) => `${file}: the quote opened on line ${line} never closes`,
    ragged: (file: string, line: number, cells: number, columns: number) =>
      `${file}: line ${line} has ${cells} cells, and its header ${columns}`,
  },
  account: {
    label: 'Into',
    choose: 'Choose an account',
    none: 'Add an account that holds one currency, in Accounts, to import into it',
  },
  columns: {
    date: 'Date',
    amount: 'Amount',
    description: 'Description',
    currency: 'Currency',
    choose: 'Choose a column',
    noCurrency: 'None, every row is in the account’s currency',
  },
  preview: {
    label: 'The rows',
    out: 'Out',
    in: 'In',
    summary: (file: string, rows: number) =>
      `${file}: ${rows} ${rows === 1 ? 'row' : 'rows'}, nothing saved yet`,
    other: (currency: string, held: string) =>
      `In ${currency}, and this account holds ${held}: it won’t be written`,
    unread: (file: string) => `${file} has lines I can’t read, so nothing in it can be imported`,
  },
  lines: {
    date: (line: number, text: string) =>
      `Line ${line}: “${text}” isn’t a date I can read. Dates go year first, like 2026-07-14`,
    amount: (line: number, text: string) => `Line ${line}: “${text}” isn’t an amount I can read`,
    fits: (line: number, text: string, currency: string) =>
      `Line ${line}: ${currency} has no cents, and “${text}” has some`,
  },
  confirm: (account: string) => `Import into ${account}`,
  written: (
    file: string,
    account: string,
    counts: Pick<ImportWritten, 'written' | 'skipped' | 'other'>,
  ): string => {
    const { written, skipped, other } = counts
    const rows = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`
    const head =
      written === 0
        ? `${file}: nothing new written into ${account}`
        : `${file}: ${rows(written, 'row', 'rows')} written into ${account}, ${written} left to sort`
    const was =
      skipped > 0
        ? `. ${rows(skipped, 'row', 'rows')} ${skipped === 1 ? 'was' : 'were'} there already`
        : ''
    const left =
      other > 0
        ? `. ${rows(other, 'row', 'rows')} in another currency ${other === 1 ? 'was' : 'were'} left out`
        : ''
    return `${head}${was}${left}`
  },
}

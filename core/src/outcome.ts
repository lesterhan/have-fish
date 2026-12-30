export interface FailureDetails {
  TOO_FEW_POSTINGS: undefined
  DOCUMENT_MALFORMED: { path: string; issue: string }
  DATE_INVALID: { date: string }
  UNSUPPORTED_CURRENCY: { currency: string }
  AMOUNT_INVALID: { amount: string }
  POSTINGS_DO_NOT_BALANCE: { currency: string; cents: number }
  TOMBSTONE_HAS_POSTINGS: undefined
  PATH_INVALID: { path: string }
  PATH_ROOT_MISMATCH: { path: string; kind: string; expected: string }
  VERSION_MALFORMED: { path: string; issue: string }
  CLOCK_DRIFT: { remoteWallMs: number; now: number }
  LEDGER_UNREADABLE: { path: string }
  LEDGER_TOO_NEW: { path: string; unknown: string[] }
  /** A ledger this install opened before is gone, or an empty file stands in its place. */
  LEDGER_MISSING: { path: string }
  ACCOUNT_NOT_FOUND: { accountId: string }
  ACCOUNT_DELETED: { accountId: string }
  /** A statement account that holds any currency, so its rows would have none. */
  ACCOUNT_NOT_LOCKED: { accountId: string }
  /** `transactions`: how many live transactions post to it. */
  ACCOUNT_IN_USE: { accountId: string; transactions: number }
  /** A local posting in another currency than the one its account is locked to. */
  ACCOUNT_CURRENCY_LOCKED: { accountId: string; currency: string; locked: string }
  /** A local lock on an account whose live postings carry `currencies` besides it. */
  ACCOUNT_HOLDS_OTHER_CURRENCIES: { accountId: string; currencies: string[] }
  /** A local write gave an existing document another origin. */
  ORIGIN_CHANGED: { id: string }
  /** A spend of zero or less. */
  AMOUNT_NOT_POSITIVE: { amount: string }
  /** What the account paying was charged: missing, not an amount, or where nothing converts. */
  CHARGED_INVALID: { charged: string }
  /** What arrived between my accounts: missing, not an amount, or where nothing exchanges. */
  ARRIVED_INVALID: { arrived: string }
  /** What a starting balance cost: not an amount, or not above zero. */
  COST_INVALID: { cost: string }
  /** An amount with cents in a currency that has none: ¥1,500.50. */
  AMOUNT_TOO_PRECISE: { amount: string; currency: string }
  /** A spend with no code typed, no account kept to one, and no home currency to be in. */
  CURRENCY_MISSING: undefined
  /** A rate that isn't a positive decimal, or has a part past what a rate can hold. */
  RATE_INVALID: { rate: string }
  /** A rate from a currency to itself. */
  RATE_SAME_CURRENCY: { currency: string }
  /** A rate written here whose id isn't the one its source, day and pair derive. */
  RATE_ID_MISMATCH: { id: string }
  /** A setting written here whose id isn't the one its name derives. */
  SETTING_ID_MISMATCH: { id: string }
  /** A typed rate with a published day: only a fetched rate has one. */
  RATE_PUBLISHED_TYPED: { published: string }
  /** A fetched rate with no published day: every fetched rate has one. */
  RATE_PUBLISHED_MISSING: { date: string }
  /** A removal named a rate this file doesn't hold, or one already removed. */
  RATE_NOT_FOUND: { id: string }
  /** A fetch of published rates with no answer: no connection, none in time, a failed status. */
  RATES_NOT_FETCHED: undefined
  /** A fetch of published rates whose answer couldn't be read. */
  RATES_UNREADABLE: undefined
  /** A backup that couldn't be written where I chose, or would have replaced the ledger itself. */
  BACKUP_NOT_WRITTEN: undefined
  /** A rate written or fetched while the ledger has no home currency to hold it against. */
  HOME_NOT_CHOSEN: undefined
  /**
   * A command's input doesn't fit its schema, as Zod's first issue (as `DOCUMENT_MALFORMED`), or
   * a statement import.write can't write as sent: `byCurrency`, `bytes`, `movedTo` or `joins`,
   * and what.
   */
  INPUT_MALFORMED: { path: string; issue: string }
  /** The window asked for a command main doesn't have. */
  COMMAND_UNKNOWN: { name: string }
  /** Main threw while running a command. The error is in main's log, never in the window. */
  UNEXPECTED: undefined
  /** An edit, or a row joined into a transfer, named a transaction this file doesn't hold. */
  TRANSACTION_NOT_FOUND: { id: string }
  /** An edit, or a row joined into a transfer, named a transaction that has been removed. */
  TRANSACTION_DELETED: { id: string }
  /** An edit of a spend's amount on a transaction that isn't one amount between two accounts. */
  TRANSACTION_NOT_SIMPLE: { id: string }
  /** A live transaction that names a transfer: only a deleted bank row is part of one. */
  JOINED_NOT_DELETED: { id: string }
  /** A joined row names a transaction that isn't a transfer through its import's account. */
  JOINED_NOT_TRANSFER: { id: string }
  /** A posting's own day on an account that isn't mine: a category, an income source or equity. */
  POSTING_DATE_NOT_MINE: { accountId: string }
  /** An edit of a transfer's amount or currency while a bank row stays joined into it. */
  TRANSFER_JOINED: { id: string }
  /** An edit making a bank row a transfer into an account whose own rows could be that money. */
  SAME_MONEY_UNANSWERED: {
    accountId: string
    amount: string
    currency: string
    rows: { id: string; date: string; description: string; inside: string | null }[]
  }
  /** An edit taking a bank row's posting off the account its import was read into. */
  IMPORTED_ROW_MOVED: { id: string }
  /** An undo or redo of a step whose document `id` has changed since. */
  CHANGED_SINCE: { id: string }
  /** An account added with no name, or only spaces. */
  ACCOUNT_NAME_EMPTY: undefined
  /** An account added with the name of one I have, matched without regard to case. */
  ACCOUNT_NAME_TAKEN: { name: string }
  /** A starting balance for an account that already has one. */
  ACCOUNT_ALREADY_STARTED: { accountId: string }
  /** A cost with none to say: no start, no home currency, a start in the home one, or costed. */
  START_NOT_COSTABLE: { accountId: string }
  /** No starting balance in that currency on the account, to make meet a check. */
  START_MISSING: { accountId: string; currency: string }
  /** A start that cost something in another currency: only a person changes what it cost. */
  START_COSTED: { accountId: string }
  /** Money moved from an account to itself. */
  TRANSFER_TO_ITSELF: { accountId: string }
  /** Money from an income source going anywhere but an account of mine. */
  INCOME_NOT_TO_ACCOUNT: { accountId: string }
  /** A bank format's header names one column twice. */
  BANK_FORMAT_HEADER_REPEATED: { name: string }
  /** A bank format maps a column its header doesn't name. */
  BANK_FORMAT_COLUMN_MISSING: { column: string }
  /** A bank format maps one column to two roles. */
  BANK_FORMAT_COLUMN_REPEATED: { column: string }
  /** A bank format uses one word for two roles in one column, ignoring case. */
  BANK_FORMAT_WORD_REPEATED: { word: string }
  /** A bank format lists a currency or account twice, Into, or a locked Into's own currency. */
  BANK_FORMAT_ACCOUNT_REPEATED: { accountId: string }
  /** A balance check written here whose id isn't the one its account, day and currency derive. */
  BALANCE_CHECK_ID_MISMATCH: { id: string }
  /** A new check on an account with accounts under it and no postings of its own. */
  BALANCE_CHECK_PARENT_EMPTY: { accountId: string }
  /** A balance check to remove that isn't there, or is removed already. */
  BALANCE_CHECK_NOT_FOUND: { id: string }
  /** A check whose amount or held figure changed after the window showed it. */
  BALANCE_CHECK_CHANGED: { id: string }
  /** A statement file that can't be read, or a mapped column its header lacks. */
  STATEMENT_UNREADABLE: { file: string }
  /** A removal named an import this ledger doesn't hold, or one already removed. */
  IMPORT_NOT_FOUND: { id: string }
  /** A removal said another count of its file's rows sorted or renamed since than there are. */
  IMPORT_ROWS_CHANGED: { changed: number; accounts: string[] }
}

export type FailureCode = keyof FailureDetails

/** One member per code, so checking `code` narrows `details`. */
export type Failure = { [C in FailureCode]: { code: C; details: FailureDetails[C] } }[FailureCode]

export type Outcome<T> = { ok: true; value: T } | { ok: false; failure: Failure }

type DetailArgs<C extends FailureCode> = FailureDetails[C] extends undefined
  ? []
  : [FailureDetails[C]]

export function failure<C extends FailureCode>(code: C, ...details: DetailArgs<C>): Outcome<never> {
  // tsc can't match a generic C to one member of Failure; the signature already ties details to code.
  return { ok: false, failure: { code, details: details[0] } as Failure }
}

// The words for each refusal, said where a save was refused. Core and main send a code; the
// words live here. Which field shows them is the window's call (`renderer/ledger/refusals.ts`).

import type { FailureCode } from '@have-fish/core/outcome'

/** For a refusal only a bug reaches: nothing a person typed can cause it. */
const TRY_AGAIN = 'Something went wrong. Try again.'

/** Every code has words, so a new one in core fails `bun run check` until it's given some. */
const codes: { [C in FailureCode]: string } = {
  // What a person types.
  AMOUNT_INVALID: "That isn't an amount. Type a number, like 4.50.",
  AMOUNT_NOT_POSITIVE: 'A spend has to be more than zero.',
  CHARGED_INVALID: 'Type what the account paying was charged, in the currency it holds.',
  ARRIVED_INVALID: 'Type what arrived, in the currency it arrived in.',
  COST_INVALID: 'Type what it cost you, as an amount above zero.',
  AMOUNT_TOO_PRECISE: 'That currency has no cents. Type a whole amount, like 1500.',
  DATE_INVALID: "Can't read this date.",
  DOCUMENT_MALFORMED: "Some of that text can't be saved. Try typing it again.",
  RATE_INVALID: "Can't read this rate. Use a decimal number.",
  RATE_SAME_CURRENCY: "Can't have a rate between the same currency.",
  UNSUPPORTED_CURRENCY: "have-fish doesn't support this currency.",
  CURRENCY_MISSING: 'Need a currency code (eg. CAD), or choose home currency in Settings.',

  // A transaction.
  POSTINGS_DO_NOT_BALANCE: "The money in and the money out don't add up to the same amount.",
  TOO_FEW_POSTINGS: 'A transaction needs money leaving one account and arriving in another.',
  TRANSACTION_DELETED: "That spend was taken back, so it can't be changed.",
  TRANSACTION_NOT_FOUND: "That spend isn't in your ledger any more.",
  TRANSACTION_NOT_SIMPLE: "This one moves more than one amount, so it can't be changed here yet.",
  TRANSFER_JOINED: "Both banks' files have this transfer, so its amount stays as they wrote it.",
  SAME_MONEY_UNANSWERED: 'Say first whether this is money another file already has.',
  IMPORTED_ROW_MOVED:
    'This row came from a bank file, so it stays in the account that file is for. If the file went into the wrong account, remove the import and import it again.',

  // An account.
  ACCOUNT_NAME_EMPTY: 'Give it a name.',
  ACCOUNT_NAME_TAKEN: 'You already have an account with that name.',
  ACCOUNT_ALREADY_STARTED: 'That account already has a starting balance.',
  TRANSFER_TO_ITSELF: "That's the account it comes from.",
  INCOME_NOT_TO_ACCOUNT: 'Money coming in goes into one of your accounts. Pick one in To.',
  ACCOUNT_CURRENCY_LOCKED: 'That account only holds one currency, and this is a different one.',
  ACCOUNT_DELETED: 'That account was removed.',
  ACCOUNT_HOLDS_OTHER_CURRENCIES:
    "That account already holds other currencies, so it can't be kept to one.",
  ACCOUNT_IN_USE: "That account still has transactions in it, so it can't be removed.",
  ACCOUNT_NOT_FOUND: "That account isn't in your ledger any more.",
  PATH_INVALID: "That isn't a name an account can have.",
  PATH_ROOT_MISMATCH: "That account's name doesn't fit its kind.",
  BALANCE_CHECK_PARENT_EMPTY:
    'That account holds nothing of its own, only the accounts under it. Check one of those.',
  BALANCE_CHECK_NOT_FOUND: "That check isn't in your ledger any more.",
  BALANCE_CHECK_CHANGED: 'That check has changed since it was shown. Close it and open it again.',
  START_MISSING: "This account has no starting balance in the check's currency to change.",
  START_COSTED:
    'That starting balance cost something in another currency, so change it by hand: remove it, then give it again with what it cost.',

  // An import.
  IMPORT_NOT_FOUND: "That import isn't in your ledger any more.",
  IMPORT_ROWS_CHANGED: 'Rows of that import changed since. Look again before removing it.',

  // Undo and redo.
  CHANGED_SINCE: "That's been changed since, so it can't be undone.",

  // The ledger file, and other devices.
  CLOCK_DRIFT: "Another device's clock is far ahead. Check its date and time.",
  LEDGER_TOO_NEW: 'Your ledger was saved by a newer version of have-fish.',
  LEDGER_UNREADABLE: "Your ledger can't be read.",
  LEDGER_MISSING: "Your ledger isn't where it was.",

  // Fetching published rates.
  RATES_NOT_FETCHED:
    'Something went wrong when fetching the rate. Try again later, or enter one instead.',
  RATES_UNREADABLE: 'Something went wrong when reading the rate. Enter one instead.',

  // A backup.
  BACKUP_NOT_WRITTEN:
    "The backup wasn't saved. Choose a folder with room that you can save to, other than the ledger's own file.",

  // Only a bug reaches these.
  ACCOUNT_NOT_LOCKED: TRY_AGAIN,
  BALANCE_CHECK_ID_MISMATCH: TRY_AGAIN,
  BANK_FORMAT_ACCOUNT_REPEATED: TRY_AGAIN,
  BANK_FORMAT_COLUMN_MISSING: TRY_AGAIN,
  BANK_FORMAT_COLUMN_REPEATED: TRY_AGAIN,
  BANK_FORMAT_HEADER_REPEATED: TRY_AGAIN,
  BANK_FORMAT_WORD_REPEATED: TRY_AGAIN,
  COMMAND_UNKNOWN: TRY_AGAIN,
  HOME_NOT_CHOSEN: TRY_AGAIN,
  INPUT_MALFORMED: TRY_AGAIN,
  JOINED_NOT_DELETED: TRY_AGAIN,
  JOINED_NOT_TRANSFER: TRY_AGAIN,
  ORIGIN_CHANGED: TRY_AGAIN,
  POSTING_DATE_NOT_MINE: TRY_AGAIN,
  RATE_ID_MISMATCH: TRY_AGAIN,
  RATE_NOT_FOUND: TRY_AGAIN,
  RATE_PUBLISHED_MISSING: TRY_AGAIN,
  RATE_PUBLISHED_TYPED: TRY_AGAIN,
  SETTING_ID_MISMATCH: TRY_AGAIN,
  START_NOT_COSTABLE: TRY_AGAIN,
  STATEMENT_UNREADABLE: TRY_AGAIN,
  TOMBSTONE_HAS_POSTINGS: TRY_AGAIN,
  UNEXPECTED: 'Something went wrong. Try again.',
  VERSION_MALFORMED: TRY_AGAIN,
}

export const errors = {
  codes,
  /** An input longer than its field takes. */
  tooLong: "That's too long to save.",
}

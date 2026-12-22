// The words main shows itself, in its own dialogs: before the window exists, and a backup's.

import type { Failure } from '@have-fish/core/outcome'

const TITLE = "have-fish can't open your ledger"

function cannotOpen(failure: Failure): { title: string; message: string } {
  switch (failure.code) {
    case 'LEDGER_TOO_NEW':
      return {
        title: TITLE,
        message:
          `${failure.details.path} was saved by a newer version of have-fish. ` +
          'Update the app to open it. Nothing was changed.',
      }
    case 'LEDGER_UNREADABLE':
      return {
        title: TITLE,
        message:
          `${failure.details.path} isn't a have-fish ledger, or it's damaged. ` +
          'Nothing was changed.',
      }
    default:
      return { title: TITLE, message: `It was refused as ${failure.code}. Nothing was changed.` }
  }
}

function ledgerMissing(path: string): {
  title: string
  detail: string
  quit: string
  start: string
} {
  return {
    title: "Your ledger isn't here",
    detail:
      `have-fish has opened a ledger before, but the one at ${path} is missing or empty. ` +
      `If it's on a disk that isn't mounted, or in a folder that moved, quit and put it back. ` +
      `Nothing was changed.`,
    quit: 'Quit',
    start: 'Start a new ledger',
  }
}

const failedToStart = {
  title: "have-fish couldn't start",
  message: 'Something went wrong opening your ledger. Start have-fish from a terminal to see why.',
}

const backUp = {
  title: 'Back up your ledger',
  button: 'Back up',
  filter: 'have-fish ledger',
  name: (date: string) => `have-fish-${date}.sqlite`,
}

export const dialogs = { cannotOpen, ledgerMissing, failedToStart, backUp }

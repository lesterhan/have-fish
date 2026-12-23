// Test-only: a stand-in for the window's bridge, answering one answer and keeping what it sent.

import type { Bridge, CommandName } from '../../shared/commands'

/** A bridge that answers every command with `answer`, and keeps what it sent. */
export function aBridge(answer: unknown) {
  const sent: [CommandName, unknown][] = []
  const bridge = {
    async invoke(name: CommandName, input: unknown) {
      sent.push([name, input])
      return answer
    },
  } as Pick<Bridge, 'invoke'>
  return { bridge, sent }
}

import {
  DOCUMENT_TYPES,
  type DocumentTypeName,
  type LedgerDocument,
} from '@have-fish/core/documents'
import { WALLET } from '@have-fish/core/own-accounts'
import { describe, expect, test } from 'vitest'
import { type Changed, type CommandName, type InputOf, inputs } from '../../shared/commands'
import { traits } from '../../shared/traits'
import { type Context, contextFor } from '../context'
import { applyLocal } from '../ledger/apply'
import { aBalanceCheck } from '../ledger/balance-checks.fixtures'
import { aBankFormat } from '../ledger/bank-formats.fixtures'
import { anAccount, aRate, aSpend, NOW, ok, tempLedger, withHome } from '../ledger/fixtures'
import { anImport } from '../ledger/imports.fixtures'
import { type Log, runCommand } from './run'

/** An input for each command whose `reads` leaves a kind out, and for no other. */
const SAMPLES: { [N in CommandName]?: InputOf<N> } = {
  'settings.theme.set': { theme: 'system' },
  'settings.density.get': {},
  'settings.density.set': { density: 'large' },
  'settings.rates.get': {},
  'settings.rates.set': { on: true },
  'settings.updates.get': {},
  'settings.updates.set': { on: false },
  'home.get': {},
  'clipboard.copy': { text: 'Groceries 12.50' },
  'file.where': {},
  'file.backUp': {},
  'import.formats': {},
}

const KINDS = Object.keys(DOCUMENT_TYPES) as DocumentTypeName[]
const COMMANDS = Object.keys(inputs) as CommandName[]

const leftOut = (command: CommandName) =>
  KINDS.filter((kind) => !traits[command].reads.includes(kind))

const CASES = COMMANDS.flatMap((command) =>
  leftOut(command).map((kind) => [command, kind] as const),
)

const log: Log = { info: () => {}, error: () => {} }

/** A ledger with the wallet, a card, a category and one spend from the wallet to it. */
function setup() {
  const ledger = withHome(tempLedger())
  const wallet = anAccount({ path: WALLET.path, kind: WALLET.kind })
  const card = anAccount({ path: 'liabilities:visa', kind: 'card' })
  const category = anAccount({ path: 'expenses:food', kind: 'category' })
  const euros = aRate({ date: '2026-11-05', from: 'EUR', to: 'CAD', rate: '1.45' })
  ok(applyLocal(ledger, [wallet, card, category, aSpend(wallet.id, category.id), euros], NOW))
  const announced: Changed[][] = []
  const ctx = contextFor({ ledger, announce: (changed) => announced.push(changed) })
  return { ctx, wallet, card, announced }
}

/** A spend from the card: a transaction, and nothing else. */
const fromCard = (cardId: string) => ({
  amount: '5.00',
  description: 'Coffee',
  from: cardId,
  to: { category: 'food' },
})

/** Applies one document as it is, flushes it and says whether it saved. */
function applyAndFlush(ctx: Context, doc: LedgerDocument): boolean {
  const saved = ctx.apply([doc], NOW).ok
  ctx.flush()
  return saved
}

/** A new document of each kind, written as a command writes it. Says whether it was saved. */
const CHANGE: { [K in DocumentTypeName]: (ctx: Context, cardId: string) => boolean } = {
  transaction: (ctx, cardId) => runCommand(ctx, 'spend.write', fromCard(cardId), log).ok,
  account: (ctx) =>
    runCommand(ctx, 'account.add', { name: 'Savings', kind: 'bank', currency: null }, log).ok,
  rate: (ctx) =>
    runCommand(ctx, 'rate.write', { date: '2026-11-05', currency: 'GBP', rate: '1.72' }, log).ok,
  setting: (ctx) => runCommand(ctx, 'home.choose', { currency: 'EUR' }, log).ok,
  import: (ctx, cardId) => applyAndFlush(ctx, anImport({ accountId: cardId })),
  bankFormat: (ctx, cardId) => applyAndFlush(ctx, aBankFormat(cardId)),
  balanceCheck: (ctx, cardId) => applyAndFlush(ctx, aBalanceCheck(cardId)),
}

describe("a command's reads", () => {
  test.each(CASES)('%s answers the same after a new %s', (command, kind) => {
    const { ctx, card, announced } = setup()
    const sample = SAMPLES[command]
    const before = runCommand(ctx, command, sample, log)
    expect(before.ok).toBe(true)

    expect(CHANGE[kind](ctx, card.id)).toBe(true)
    expect(announced.flat().map((changed) => changed.type)).toEqual([kind])

    expect(runCommand(ctx, command, sample, log)).toEqual(before)
  })

  test('a spend from the card moves spend.assumedFrom from the wallet to the card', () => {
    const { ctx, wallet, card } = setup()
    expect(runCommand(ctx, 'spend.assumedFrom', {}, log)).toEqual({
      ok: true,
      value: { id: wallet.id },
    })
    expect(runCommand(ctx, 'spend.write', fromCard(card.id), log).ok).toBe(true)
    expect(runCommand(ctx, 'spend.assumedFrom', {}, log)).toEqual({
      ok: true,
      value: { id: card.id },
    })
  })

  test('every command whose reads leaves a kind out has a sample', () => {
    const missing = COMMANDS.filter((c) => leftOut(c).length > 0 && !Object.hasOwn(SAMPLES, c))
    expect(missing).toEqual([])
  })

  test('every command with a sample leaves a kind out, so no sample outlives its need', () => {
    const needless = COMMANDS.filter((c) => Object.hasOwn(SAMPLES, c) && leftOut(c).length === 0)
    expect(needless).toEqual([])
  })
})

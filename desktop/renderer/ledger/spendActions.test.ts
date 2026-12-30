import { describe, expect, onTestFinished, test } from 'vitest'
import { copy } from '../../copy'
import type { Bridge, CommandName, ListedTransaction, WireFailure } from '../../shared/commands'
import { day, todayIn } from '../format'
import { type Ask, onToast } from '../parts/toast'
import { aJoinedTransfer, unjoined } from './joined.fixtures'
import { spendActions } from './spendActions'

const spend: ListedTransaction = {
  id: 'a',
  date: '2026-10-29',
  description: 'Coffee',
  shape: 'spend',
  amounts: [{ amount: '4.50', currency: 'CAD' }],
  simple: { amount: '4.50', currency: 'CAD' },
  from: 'cash',
  to: 'food',
  fromPath: 'assets:cash',
  toPath: 'expenses:food',
  legs: [],
  origin: { source: 'manual', at: 0, here: true, file: null, line: null },
}
const YEN_SPEND: ListedTransaction = {
  ...spend,
  amounts: [{ amount: '1500.00', currency: 'JPY' }],
  simple: { amount: '1500.00', currency: 'JPY' },
  description: 'Ramen',
}
const movedToVisa: ListedTransaction = {
  ...unjoined(aJoinedTransfer()),
  to: 'visa',
  toPath: 'liabilities:visa',
  legs: [
    { amount: '-500.00', currency: 'CAD', path: 'assets:wise:cad' },
    { amount: '500.00', currency: 'CAD', path: 'liabilities:visa' },
  ],
}
const VISA = '00000000-0000-4000-8000-000000000002'
const toOf = (typed: string) => ({ category: typed })
const backWordsNow = () =>
  copy.spends.joined.back('bank:chequing', '500.00 CAD', day('2026-07-06', todayIn()))

/** Hears each toast until the test finishes. */
function heard() {
  const words: (string | Ask)[] = []
  onTestFinished(
    onToast((shown) => {
      words.push(shown)
    }),
  )
  return words
}

type Answer = ((input: unknown, count: number) => unknown) | Record<string, unknown> | null

/** A bridge that answers each command as told, `null` saved by default, and keeps what it sent. */
function fakeBridge(answers: Partial<Record<CommandName, Answer>> = {}) {
  const sent: [CommandName, unknown][] = []
  const counts = new Map<CommandName, number>()
  const bridge = {
    async invoke(name: CommandName, input: unknown) {
      sent.push([name, input])
      const count = (counts.get(name) ?? 0) + 1
      counts.set(name, count)
      const given = answers[name]
      return (
        (typeof given === 'function' ? given(input, count) : given) ?? { ok: true, value: null }
      )
    },
  } as Pick<Bridge, 'invoke'>
  return { actions: spendActions(bridge), bridge, sent }
}

const refusal = (failure: Omit<WireFailure, 'ok'>) => ({ ok: false, ...failure })

const CHEQUING = '00000000-0000-4000-8000-0000000000a1'
const C1 = '00000000-0000-4000-8000-0000000000c1'
const SAID = {
  accountId: CHEQUING,
  amount: '500.00',
  currency: 'CAD',
  rows: [{ id: C1, date: '2026-10-19', description: 'WISE PAYMENTS', inside: null }],
}
const QUESTION = { ok: false, error: 'SAME_MONEY_UNANSWERED', detail: SAID } as const
const CHANGE = {
  id: 'a',
  amount: '500.00',
  description: 'To L. Example chequing',
  to: { account: CHEQUING },
}

describe('remove', () => {
  test('saved: it sends the spend by its id', async () => {
    const { actions, sent } = fakeBridge({
      'transaction.get': { ok: true, value: [spend] },
    })
    expect(await actions.remove('a')).toEqual({ ok: true })
    expect(sent).toEqual([
      ['transaction.get', { ids: ['a'] }],
      ['spend.remove', { id: 'a' }],
    ])
  })

  test('refused: the words for why', async () => {
    const { actions } = fakeBridge({
      'transaction.get': { ok: true, value: [] },
      'spend.remove': refusal({ error: 'TRANSACTION_NOT_FOUND', detail: { id: 'a' } }),
    })
    expect(await actions.remove('a')).toEqual({
      ok: false,
      words: copy.errors.codes.TRANSACTION_NOT_FOUND,
    })
  })

  test('saved: a joined transfer says what removing it took off both accounts', async () => {
    const { actions, sent } = fakeBridge({
      'transaction.get': { ok: true, value: [aJoinedTransfer()] },
    })
    const words = heard()
    expect(await actions.remove('w')).toEqual({ ok: true })
    expect(sent).toEqual([
      ['transaction.get', { ids: ['w'] }],
      ['spend.remove', { id: 'w' }],
    ])
    expect(words).toEqual([
      'Removed 500.00 CAD from both wise:cad and bank:chequing. Undo puts it back.',
    ])
  })

  test('saved: a plain spend hears nothing', async () => {
    const { actions, sent } = fakeBridge({
      'transaction.get': { ok: true, value: [spend] },
    })
    const words = heard()
    expect(await actions.remove('a')).toEqual({ ok: true })
    expect(sent).toEqual([
      ['transaction.get', { ids: ['a'] }],
      ['spend.remove', { id: 'a' }],
    ])
    expect(words).toEqual([])
  })

  test('refused: a joined transfer hears nothing', async () => {
    const { actions } = fakeBridge({
      'transaction.get': { ok: true, value: [aJoinedTransfer()] },
      'spend.remove': refusal({ error: 'TRANSACTION_NOT_FOUND', detail: { id: 'w' } }),
    })
    const words = heard()
    expect(await actions.remove('w')).toEqual({
      ok: false,
      words: copy.errors.codes.TRANSACTION_NOT_FOUND,
    })
    expect(words).toEqual([])
  })

  test('saved: removing a row main has already moved reads main and hears nothing', async () => {
    const { actions, sent } = fakeBridge({
      'transaction.get': { ok: true, value: [movedToVisa] },
    })
    const words = heard()
    expect(await actions.remove('w')).toEqual({ ok: true })
    expect(sent).toEqual([
      ['transaction.get', { ids: ['w'] }],
      ['spend.remove', { id: 'w' }],
    ])
    expect(words).toEqual([])
  })

  test('saved: a removal the read does not find still removes and hears nothing', async () => {
    const { actions, sent } = fakeBridge({
      'transaction.get': { ok: true, value: [] },
    })
    const words = heard()
    expect(await actions.remove('w')).toEqual({ ok: true })
    expect(sent).toEqual([
      ['transaction.get', { ids: ['w'] }],
      ['spend.remove', { id: 'w' }],
    ])
    expect(words).toEqual([])
  })
})

describe('refile', () => {
  test('saved: only its To changes, the rest goes as it was', async () => {
    const { actions, sent } = fakeBridge()
    expect(await actions.refile(spend, 'transit', toOf)).toEqual({ ok: true })
    expect(sent).toEqual([
      [
        'spend.edit',
        { id: 'a', amount: '4.50', description: 'Coffee', to: { category: 'transit' } },
      ],
    ])
  })

  test('the To it has already: nothing to send', async () => {
    const { actions, sent } = fakeBridge()
    expect(await actions.refile(spend, ' food ', toOf)).toEqual({ ok: true })
    expect(sent).toEqual([])
  })

  test('a spend in yen keeps its currency, and sends its amount without the code', async () => {
    const { actions, sent } = fakeBridge()
    await actions.refile(YEN_SPEND, 'drinks', toOf)
    expect(sent).toEqual([
      ['spend.edit', { id: 'a', amount: '1500', description: 'Ramen', to: { category: 'drinks' } }],
    ])
  })

  test('a spend of more than one amount: nothing to send', async () => {
    const { actions, sent } = fakeBridge()
    expect(await actions.refile({ ...spend, simple: null }, 'transit', toOf)).toEqual({ ok: true })
    expect(sent).toEqual([])
  })

  test('refused: a bad path is said as a category', async () => {
    const { actions } = fakeBridge({
      'spend.edit': refusal({ error: 'PATH_INVALID', detail: { path: 'expenses:a::b' } }),
    })
    expect(await actions.refile(spend, 'a::b', toOf)).toEqual({
      ok: false,
      words: copy.spends.write.badCategory,
    })
  })

  test('saved: moving a joined transfer to visa sends the change and says the row came back', async () => {
    const w = aJoinedTransfer()
    const { actions, sent } = fakeBridge({
      'spend.edit': { ok: true, value: { id: w.id } },
      'transaction.get': { ok: true, value: [movedToVisa] },
    })
    const words = heard()
    expect(await actions.refile(w, 'visa', toOf)).toEqual({ ok: true })
    expect(sent).toEqual([
      [
        'spend.edit',
        {
          id: w.id,
          amount: '500.00',
          description: w.description,
          to: { category: 'visa' },
        },
      ],
      ['transaction.get', { ids: [w.id] }],
    ])
    expect(words).toEqual([backWordsNow()])
  })
})

describe('edit', () => {
  const change = { id: 'a', amount: '5', description: 'Coffee' }

  test('saved: it sends the change as given', async () => {
    const { actions, sent } = fakeBridge()
    expect(await actions.edit(change, spend)).toEqual({ ok: true })
    expect(sent).toEqual([['spend.edit', change]])
  })

  test("refused: a day it can't read says how to type one", async () => {
    const { actions } = fakeBridge({
      'spend.edit': refusal({ error: 'DATE_INVALID', detail: { date: 'soon' } }),
    })
    expect(await actions.edit({ ...change, date: 'soon' }, spend)).toEqual({
      ok: false,
      words: copy.spends.dateUnread,
    })
  })

  test('saved: moving a joined transfer reads it again and says the row came back', async () => {
    const w = aJoinedTransfer()
    const move = {
      id: w.id,
      amount: '500.00',
      description: w.description,
      to: { account: VISA },
    }
    const { actions, sent } = fakeBridge({
      'spend.edit': { ok: true, value: { id: w.id } },
      'transaction.get': { ok: true, value: [movedToVisa] },
    })
    const words = heard()
    expect(await actions.edit(move, w)).toEqual({ ok: true })
    expect(sent).toEqual([
      ['spend.edit', move],
      ['transaction.get', { ids: [w.id] }],
    ])
    expect(words).toEqual([backWordsNow()])
  })

  test('saved: an edit that keeps the join hears nothing', async () => {
    const w = aJoinedTransfer()
    const change = { id: w.id, amount: '500.00', description: 'Rent move' }
    const { actions, sent } = fakeBridge({
      'spend.edit': { ok: true, value: { id: w.id } },
      'transaction.get': { ok: true, value: [{ ...w, description: 'Rent move' }] },
    })
    const words = heard()
    expect(await actions.edit(change, w)).toEqual({ ok: true })
    expect(sent).toEqual([
      ['spend.edit', change],
      ['transaction.get', { ids: [w.id] }],
    ])
    expect(words).toEqual([])
  })

  test('saved: a row with no joined sends only the edit and hears nothing', async () => {
    const { actions, sent } = fakeBridge()
    const words = heard()
    expect(await actions.edit(change, spend)).toEqual({ ok: true })
    expect(sent).toEqual([['spend.edit', change]])
    expect(words).toEqual([])
  })

  test("refused: a joined transfer's new amount says why and reads nothing", async () => {
    const w = aJoinedTransfer()
    const change = { id: w.id, amount: '600.00', description: w.description }
    const { actions, sent } = fakeBridge({
      'spend.edit': refusal({ error: 'TRANSFER_JOINED', detail: { id: w.id } }),
    })
    const words = heard()
    expect(await actions.edit(change, w)).toEqual({
      ok: false,
      words: "Both banks' files have this transfer, so its amount stays as they wrote it.",
    })
    expect(sent).toEqual([['spend.edit', change]])
    expect(words).toEqual([])
  })
})

describe('write', () => {
  const values = { amount: '4.50', description: 'Coffee', from: null, to: { category: 'food' } }

  test('saved: the new spend, by its id', async () => {
    const { actions, sent } = fakeBridge({ 'spend.write': { ok: true, value: { id: 'b' } } })
    expect(await actions.write(values)).toEqual({ ok: true, id: 'b' })
    expect(sent).toEqual([['spend.write', values]])
  })

  test('refused: the part to underline, and its two words', async () => {
    const { actions } = fakeBridge({
      'spend.write': refusal({ error: 'AMOUNT_INVALID', detail: { amount: 'x' } }),
    })
    expect(await actions.write({ ...values, amount: 'x' })).toEqual({
      ok: false,
      part: 'amount',
      words: copy.spends.composer.refused.amount,
    })
  })

  test('refused for an account To named: To is the part', async () => {
    const to = { account: '00000000-0000-4000-8000-000000000001' }
    const { actions } = fakeBridge({
      'spend.write': refusal({ error: 'ACCOUNT_DELETED', detail: { accountId: to.account } }),
    })
    expect(await actions.write({ ...values, to })).toMatchObject({ ok: false, part: 'to' })
  })

  test('a code after the amount is sent as its currency', async () => {
    const { actions, sent } = fakeBridge({ 'spend.write': { ok: true, value: { id: 'b' } } })
    await actions.write({ ...values, amount: '1500 jpy' })
    expect(sent).toEqual([['spend.write', { ...values, amount: '1500', currency: 'JPY' }]])
  })

  test('refused for a code that is no currency: the amount is the part', async () => {
    const { actions } = fakeBridge({
      'spend.write': refusal({ error: 'UNSUPPORTED_CURRENCY', detail: { currency: 'YEN' } }),
    })
    expect(await actions.write({ ...values, amount: '1500 yen' })).toEqual({
      ok: false,
      part: 'amount',
      words: copy.spends.composer.refused.currency,
    })
  })

  test('refused for a currency the account is locked out of: From is the part', async () => {
    const { actions } = fakeBridge({
      'spend.write': refusal({
        error: 'ACCOUNT_CURRENCY_LOCKED',
        detail: { accountId: 'x', currency: 'JPY', locked: 'CAD' },
      }),
    })
    expect(await actions.write({ ...values, amount: '1500 jpy' })).toEqual({
      ok: false,
      part: 'from',
      words: copy.spends.composer.refused.locked,
    })
  })
})

describe('asking before a join', () => {
  const asked = { ok: true, value: { id: 'a' } }

  test('a yes sends the same change again with the row picked', async () => {
    const { bridge, sent } = fakeBridge({
      'spend.edit': (_input: unknown, count: number) => (count === 1 ? QUESTION : asked),
    })
    const asks: unknown[] = []
    const ask = async (detail: unknown) => {
      asks.push(detail)
      return C1
    }
    const doing = spendActions(bridge, ask)
    expect(await doing.edit(CHANGE, spend)).toEqual({ ok: true })
    expect(asks).toEqual([SAID])
    expect(sent).toEqual([
      ['spend.edit', CHANGE],
      ['spend.edit', { ...CHANGE, join: C1 }],
    ])
  })

  test('a no sends the change again with join null', async () => {
    const { bridge, sent } = fakeBridge({
      'spend.edit': (_input: unknown, count: number) => (count === 1 ? QUESTION : asked),
    })
    const doing = spendActions(bridge, async () => null)
    expect(await doing.edit(CHANGE, spend)).toEqual({ ok: true })
    expect(sent).toEqual([
      ['spend.edit', CHANGE],
      ['spend.edit', { ...CHANGE, join: null }],
    ])
  })

  test('Escape sends nothing more and says nothing', async () => {
    const { bridge, sent } = fakeBridge({ 'spend.edit': QUESTION })
    const doing = spendActions(bridge, async () => undefined)
    expect(await doing.edit(CHANGE, spend)).toEqual({ ok: false, words: null })
    expect(sent).toEqual([['spend.edit', CHANGE]])
  })

  test('refile reaches the question and sends the same two changes', async () => {
    const { bridge, sent } = fakeBridge({
      'spend.edit': (_input: unknown, count: number) =>
        count === 1 ? QUESTION : { ok: true, value: { id: 'a' } },
    })
    const doing = spendActions(bridge, async () => C1)
    const toAccount = (typed: string) => ({ category: typed })
    expect(await doing.refile(spend, 'bank:chequing', toAccount)).toEqual({ ok: true })
    const first = {
      id: 'a',
      amount: '4.50',
      description: 'Coffee',
      to: { category: 'bank:chequing' },
    }
    expect(sent).toEqual([
      ['spend.edit', first],
      ['spend.edit', { ...first, join: C1 }],
    ])
  })
})

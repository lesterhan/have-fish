import { describe, expect, test, vi } from 'vitest'
import { copy } from '../../../copy'
import type { Bridge, CommandName } from '../../../shared/commands'
import { type Ask, onToast } from '../../parts/toast'
import { homeOffered, offerHome } from './homeOffer'

/** A bridge that answers every command with `answer`, and keeps what it sent. */
function aBridge(answer: unknown = { ok: true, value: { currency: 'CAD' } }) {
  const sent: [CommandName, unknown][] = []
  const bridge = {
    async invoke(name: CommandName, input: unknown) {
      sent.push([name, input])
      return answer
    },
  } as Pick<Bridge, 'invoke'>
  return { bridge, sent }
}

/** The one ask offerHome shows, heard through onToast. */
function askHeard(
  bridge: Pick<Bridge, 'invoke'>,
  home: () => string | null,
  onrefused: (words: string) => void,
): Ask {
  const heard: (string | Ask)[] = []
  const stop = onToast((shown) => heard.push(shown))
  offerHome(bridge, 'CAD', home, onrefused)
  stop()
  const ask = heard[0]
  if (ask === undefined || typeof ask === 'string') throw new Error('no ask was heard')
  return ask
}

describe('homeOffered', () => {
  test('offers CAD when no home is set and no account holds a currency', () => {
    expect(homeOffered('CAD', [], null)).toBe('CAD')
  })

  test('offers nothing when a home is already set', () => {
    expect(homeOffered('CAD', [], 'EUR')).toBeNull()
  })

  test('offers nothing when the added account holds any currency', () => {
    expect(homeOffered(null, [], null)).toBeNull()
  })

  test('offers CAD when the only account it had holds any currency', () => {
    expect(homeOffered('CAD', [{ currency: null }], null)).toBe('CAD')
  })

  test.each([
    { had: [{ currency: 'CAD' }, { currency: null }] },
    { had: [{ currency: null }, { currency: 'CAD' }] },
  ])('offers nothing when an account it already had holds a currency', ({ had }) => {
    expect(homeOffered('EUR', had, null)).toBeNull()
  })
})

describe('offerHome', () => {
  test('asks with the words Yes and Not now for CAD', () => {
    const ask = askHeard(aBridge().bridge, () => null, vi.fn())

    expect(ask.words).toBe('Make CAD your home currency?')
    expect(ask.yes).toBe('Yes')
    expect(ask.no).toBe('Not now')
  })

  test('chooses CAD through home.choose when Yes is pressed', async () => {
    const { bridge, sent } = aBridge()
    const ask = askHeard(bridge, () => null, vi.fn())

    ask.onyes()

    await expect.poll(() => sent).toEqual([['home.choose', { currency: 'CAD' }]])
  })

  test('sends nothing when a home was chosen since the offer', () => {
    const { bridge, sent } = aBridge()
    const ask = askHeard(bridge, () => 'EUR', vi.fn())

    ask.onyes()

    expect(sent).toEqual([])
  })

  test('hands a refusal to onrefused with its words', async () => {
    const refused = vi.fn()
    const { bridge } = aBridge({
      ok: false,
      error: 'UNSUPPORTED_CURRENCY',
      detail: { currency: 'CAD' },
    })
    const ask = askHeard(bridge, () => null, refused)

    ask.onyes()

    await expect.poll(() => refused.mock.calls).toEqual([[copy.errors.codes.UNSUPPORTED_CURRENCY]])
  })
})

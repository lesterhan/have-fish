import { describe, expect, test, vi } from 'vitest'
import { copy } from '../../copy'
import { actionFor } from '../../shared/actions'
import { onToast } from '../parts/toast'
import {
  gAnywhere,
  listsSpends,
  PLACES,
  type Place,
  placeHandlers,
  SHOW,
  showHandlers,
  shownBy,
} from './places'

describe('shownBy', () => {
  test('a step that moved spends shows the first in the ledger', () => {
    expect(shownBy({ spends: ['a', 'b'], accounts: [] }, 'accounts', false)).toEqual({
      place: 'ledger',
      id: 'a',
    })
  })

  test('in Reports, a spend shows where it is', () => {
    expect(shownBy({ spends: ['a'], accounts: [] }, 'reports', false)).toEqual({
      place: 'reports',
      id: 'a',
    })
  })

  test('in Import while sorting, a spend shows where it is', () => {
    expect(shownBy({ spends: ['a'], accounts: [] }, 'import', true)).toEqual({
      place: 'import',
      id: 'a',
    })
  })

  test('in Import with no import open, a spend shows in the Ledger', () => {
    expect(shownBy({ spends: ['a'], accounts: [] }, 'import', false)).toEqual({
      place: 'ledger',
      id: 'a',
    })
  })

  test('one that moved an account shows it in Accounts, from anywhere', () => {
    expect(shownBy({ spends: [], accounts: ['c'] }, 'reports', false)).toEqual({
      place: 'accounts',
      id: 'c',
    })
  })

  test('nothing moved, nothing to show', () => {
    expect(shownBy({ spends: [], accounts: [] }, 'ledger', false)).toBeNull()
  })
})

describe('SHOW', () => {
  test('every place has an action, in the View menu, in the sidebar’s order', () => {
    expect(PLACES.map((p) => actionFor(SHOW[p]).accelerator)).toEqual([
      'CmdOrCtrl+1',
      'CmdOrCtrl+2',
      'CmdOrCtrl+3',
      'CmdOrCtrl+I',
      'CmdOrCtrl+,',
    ])
  })
})

describe('listsSpends', () => {
  test('lists spends in the Ledger, Reports and Import', () => {
    expect(PLACES.filter(listsSpends)).toEqual(['ledger', 'reports', 'import'])
  })
})

describe('showHandlers', () => {
  test('each place’s action goes to that place, one handler per place', () => {
    const went: Place[] = []
    const handlers = showHandlers((p) => went.push(p))
    handlers.showAccounts()
    handlers.showReports()
    handlers.showImport()
    handlers.showSettings()
    handlers.showLedger()
    expect(went).toEqual(['accounts', 'reports', 'import', 'settings', 'ledger'])
    expect(Object.keys(handlers)).toEqual([
      'showLedger',
      'showAccounts',
      'showReports',
      'showImport',
      'showSettings',
    ])
  })
})

describe('placeHandlers', () => {
  const spending = () => ({
    focus: vi.fn(),
    show: vi.fn(),
    refused: vi.fn(),
    remove: vi.fn(),
    refile: vi.fn(),
    postings: vi.fn(),
    fixGuesses: vi.fn(),
    flipAmounts: vi.fn(),
    checkBalance: vi.fn(),
  })
  /** Each place App can ask, every method a spy, Fix guessed rates included on all three. */
  const listing = () => ({ ledger: spending(), reports: spending(), import: spending() })
  const listActions = ['remove', 'postings', 'refile'] as const
  /** Every action placeHandlers carries out for a place's list, Fix guessed rates last. */
  const handled = [...listActions, 'fixGuesses'] as const
  const listPlaces = ['ledger', 'reports', 'import'] as const
  /** placeHandlers with a go spy that resolves, for the calls the go has no part in. */
  const handlersAt = (here: () => Place, v: Parameters<typeof placeHandlers>[1]) =>
    placeHandlers(
      here,
      v,
      vi.fn(async () => {}),
    )

  test('Fix guessed rates in Reports asks Reports for its selected row’s', () => {
    const v = listing()
    const heard = vi.fn()
    const stop = onToast(heard)
    handlersAt(() => 'reports', v).fixGuesses()
    stop()
    expect(v.reports.fixGuesses).toHaveBeenCalledOnce()
    expect(heard).not.toHaveBeenCalled()
  })

  test('Show amounts as paid or in my home currency in Reports asks Reports for its list', () => {
    const v = listing()
    handlersAt(() => 'reports', v).flipAmounts()
    expect(v.reports.flipAmounts).toHaveBeenCalledOnce()
  })

  test('Show amounts as paid or in my home currency in the Ledger does nothing', () => {
    const v = listing()
    handlersAt(() => 'ledger', v).flipAmounts()
    for (const view of [v.ledger, v.reports]) expect(view.flipAmounts).not.toHaveBeenCalled()
  })

  test.each(['ledger', 'accounts', 'import', 'settings'] as const)(
    'Fix guessed rates in %s says there is nothing to fix, and asks no place',
    (place) => {
      const v = listing()
      const heard = vi.fn()
      const stop = onToast(heard)
      handlersAt(() => place, v).fixGuesses()
      stop()
      expect(heard).toHaveBeenCalledOnce()
      expect(heard).toHaveBeenCalledWith(copy.app.toast.nothingToFix)
      for (const view of [v.ledger, v.reports, v.import]) {
        expect(view.fixGuesses).not.toHaveBeenCalled()
      }
    },
  )

  test.each(listActions.flatMap((action) => listPlaces.map((place) => [action, place] as const)))(
    '%s in %s reaches that place’s view and no other’s',
    (action, place) => {
      const v = listing()
      handlersAt(() => place, v)[action]()
      expect(v[place][action]).toHaveBeenCalledOnce()
      for (const other of listPlaces) {
        if (other !== place) expect(v[other][action]).not.toHaveBeenCalled()
      }
    },
  )

  test.each(['accounts', 'settings'] as const)(
    'Remove, Show postings and Refile in %s do nothing',
    (place) => {
      const v = listing()
      const handlers = handlersAt(() => place, v)
      for (const action of listActions) handlers[action]()
      for (const view of [v.ledger, v.reports, v.import]) {
        for (const action of listActions) expect(view[action]).not.toHaveBeenCalled()
      }
    },
  )

  test.each(handled)('the place is read when %s runs, not when the handlers are made', (action) => {
    let place: Place = 'accounts'
    const v = listing()
    const handlers = handlersAt(() => place, v)

    place = 'reports'
    handlers[action]()

    expect(v.reports[action]).toHaveBeenCalledOnce()
    expect(v.ledger[action]).not.toHaveBeenCalled()
  })

  test('Check a balance goes to the Ledger first, then opens its form', async () => {
    const v = listing()
    const order: string[] = []
    const go = vi.fn(async (place: Place) => {
      order.push(`go:${place}`)
    })
    v.ledger.checkBalance.mockImplementation(() => {
      order.push('checkBalance')
    })

    await placeHandlers(() => 'reports', v, go).checkBalance()

    expect(go).toHaveBeenCalledWith('ledger')
    expect(go).toHaveBeenCalledOnce()
    expect(v.ledger.checkBalance).toHaveBeenCalledOnce()
    expect(v.reports.checkBalance).not.toHaveBeenCalled()
    expect(order).toEqual(['go:ledger', 'checkBalance'])
  })

  test('Change a balance check opens the selected row’s check in the Ledger', () => {
    const v = listing()
    const go = vi.fn(async () => {})
    placeHandlers(() => 'ledger', v, go).changeCheck()
    expect(v.ledger.checkBalance).toHaveBeenCalledOnce()
    expect(v.ledger.checkBalance).toHaveBeenCalledWith('selected')
    expect(go).not.toHaveBeenCalled()
  })

  test('Change a balance check elsewhere does nothing', () => {
    const v = listing()
    const go = vi.fn(async () => {})
    placeHandlers(() => 'reports', v, go).changeCheck()
    expect(v.ledger.checkBalance).not.toHaveBeenCalled()
    expect(v.reports.checkBalance).not.toHaveBeenCalled()
    expect(go).not.toHaveBeenCalled()
  })

  test.each(handled)(
    'views filled in after the handlers are made are the ones %s reaches',
    (action) => {
      const views = {} as Parameters<typeof placeHandlers>[1]
      const handlers = handlersAt(() => 'reports', views)

      Object.assign(views, listing())
      handlers[action]()

      expect(views.reports[action]).toHaveBeenCalledOnce()
    },
  )
})

describe('gAnywhere', () => {
  /** A key pressed on `on`: a field, or nothing that types. */
  const press = (
    key: string,
    {
      on,
      defaultPrevented = false,
      ctrlKey = false,
    }: { on?: string; defaultPrevented?: boolean; ctrlKey?: boolean } = {},
  ) => ({
    key,
    ctrlKey,
    metaKey: false,
    altKey: false,
    defaultPrevented,
    // Only `closest` is read: a field answers for itself, the page around it finds none.
    target: {
      closest: (selector: string) => (on !== undefined && selector.includes(on) ? {} : null),
    } as unknown as EventTarget,
  })

  test('a plain G where no list took it and the cursor does not type fixes guessed rates', () => {
    const fix = vi.fn()
    gAnywhere(fix)(press('g'))
    expect(fix).toHaveBeenCalledOnce()
  })

  test('a G an open list already took is left to it', () => {
    const fix = vi.fn()
    gAnywhere(fix)(press('g', { defaultPrevented: true }))
    expect(fix).not.toHaveBeenCalled()
  })

  test.each(['input', 'textarea', 'select'])(
    'a G where the cursor is in a %s is a letter, not Fix guessed rates',
    (on) => {
      const fix = vi.fn()
      gAnywhere(fix)(press('g', { on }))
      expect(fix).not.toHaveBeenCalled()
    },
  )

  test('another key, or G with a modifier held, does not fix guessed rates', () => {
    const fix = vi.fn()
    gAnywhere(fix)(press('r'))
    gAnywhere(fix)(press('g', { ctrlKey: true }))
    expect(fix).not.toHaveBeenCalled()
  })
})

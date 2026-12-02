import { describe, expect, test, vi } from 'vitest'
import { actionFor } from '../../shared/actions'
import {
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
    expect(shownBy({ spends: ['a', 'b'], accounts: [] }, 'accounts')).toEqual({
      place: 'ledger',
      id: 'a',
    })
  })

  test('in Reports, a spend shows where it is', () => {
    expect(shownBy({ spends: ['a'], accounts: [] }, 'reports')).toEqual({
      place: 'reports',
      id: 'a',
    })
  })

  test('one that moved an account shows it in Accounts, from anywhere', () => {
    expect(shownBy({ spends: [], accounts: ['c'] }, 'reports')).toEqual({
      place: 'accounts',
      id: 'c',
    })
  })

  test('nothing moved, nothing to show', () => {
    expect(shownBy({ spends: [], accounts: [] }, 'ledger')).toBeNull()
  })
})

describe('SHOW', () => {
  test('every place has an action, in the View menu, in the sidebar’s order', () => {
    expect(PLACES.map((p) => actionFor(SHOW[p]).accelerator)).toEqual([
      'CmdOrCtrl+1',
      'CmdOrCtrl+2',
      'CmdOrCtrl+3',
      'CmdOrCtrl+,',
    ])
  })
})

describe('listsSpends', () => {
  test('spends are listed in the Ledger and Reports, not in Accounts', () => {
    expect(PLACES.filter(listsSpends)).toEqual(['ledger', 'reports'])
  })
})

describe('showHandlers', () => {
  test('each place’s action goes to that place, one handler per place', () => {
    const went: Place[] = []
    const handlers = showHandlers((p) => went.push(p))
    handlers.showAccounts()
    handlers.showReports()
    handlers.showSettings()
    handlers.showLedger()
    expect(went).toEqual(['accounts', 'reports', 'settings', 'ledger'])
    expect(Object.keys(handlers)).toEqual([
      'showLedger',
      'showAccounts',
      'showReports',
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
  })
  /** Each place App can ask, every method a spy, Fix guessed rates included on both. */
  const listing = () => ({ ledger: spending(), reports: spending() })
  const listActions = ['remove', 'postings', 'refile'] as const
  /** Every action placeHandlers carries out for a place's list, Fix guessed rates last. */
  const handled = [...listActions, 'fixGuesses'] as const
  const listPlaces = ['ledger', 'reports'] as const

  test('Fix guessed rates in Reports asks Reports for its selected row’s', () => {
    const v = listing()
    placeHandlers(() => 'reports', v).fixGuesses()
    expect(v.reports.fixGuesses).toHaveBeenCalledOnce()
  })

  test('Show amounts as paid or in my home currency in Reports asks Reports for its list', () => {
    const v = listing()
    placeHandlers(() => 'reports', v).flipAmounts()
    expect(v.reports.flipAmounts).toHaveBeenCalledOnce()
  })

  test('Show amounts as paid or in my home currency in the Ledger does nothing', () => {
    const v = listing()
    placeHandlers(() => 'ledger', v).flipAmounts()
    for (const view of [v.ledger, v.reports]) expect(view.flipAmounts).not.toHaveBeenCalled()
  })

  test.each(['ledger', 'accounts', 'settings'] as const)(
    'Fix guessed rates in %s does nothing',
    (place) => {
      const v = listing()
      placeHandlers(() => place, v).fixGuesses()
      expect(v.reports.fixGuesses).not.toHaveBeenCalled()
    },
  )

  test.each(listActions.flatMap((action) => listPlaces.map((place) => [action, place] as const)))(
    '%s in %s reaches that place and not the other',
    (action, place) => {
      const v = listing()
      placeHandlers(() => place, v)[action]()
      const other = place === 'ledger' ? 'reports' : 'ledger'
      expect(v[place][action]).toHaveBeenCalledOnce()
      expect(v[other][action]).not.toHaveBeenCalled()
    },
  )

  test.each(['accounts', 'settings'] as const)(
    'Remove, Show postings and Refile in %s do nothing',
    (place) => {
      const v = listing()
      const handlers = placeHandlers(() => place, v)
      for (const action of listActions) handlers[action]()
      for (const view of [v.ledger, v.reports]) {
        for (const action of listActions) expect(view[action]).not.toHaveBeenCalled()
      }
    },
  )

  test.each(handled)('the place is read when %s runs, not when the handlers are made', (action) => {
    let place: Place = 'accounts'
    const v = listing()
    const handlers = placeHandlers(() => place, v)

    place = 'reports'
    handlers[action]()

    expect(v.reports[action]).toHaveBeenCalledOnce()
    expect(v.ledger[action]).not.toHaveBeenCalled()
  })

  test.each(handled)(
    'views filled in after the handlers are made are the ones %s reaches',
    (action) => {
      const views = {} as Parameters<typeof placeHandlers>[1]
      const handlers = placeHandlers(() => 'reports', views)

      Object.assign(views, listing())
      handlers[action]()

      expect(views.reports[action]).toHaveBeenCalledOnce()
    },
  )
})

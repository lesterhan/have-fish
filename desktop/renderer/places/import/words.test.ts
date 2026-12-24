import type { CsvTable } from '@have-fish/core/csv'
import { describe, expect, test } from 'vitest'
import { copy } from '../../../copy'
import { type Draft, openFile } from './importing'
import { DRAFT } from './importing.fixtures'
import { previewOf } from './preview'
import { chooseWord, pickStatus, sortStatus, wordsOf } from './words'

const tableOf = (words: string[], column: string): CsvTable => ({
  header: [column],
  rows: words.map((word, i) => ({ line: i + 2, cells: [word] })),
})

const TYPE = { ...DRAFT, direction: 'Type' }

describe('wordsOf', () => {
  test('lists each word once as first written in order met, blanks skipped', () => {
    expect(wordsOf(tableOf(['OUT', 'IN', 'out', '', 'IN'], 'Type'), 'Type')).toEqual(['OUT', 'IN'])
  })

  test('offers at most the first twelve different words', () => {
    const words = Array.from({ length: 15 }, (_, i) => `W${i + 1}`)
    expect(wordsOf(tableOf(words, 'Type'), 'Type')).toEqual(words.slice(0, 12))
  })

  test('takes a limit for the words it offers', () => {
    const words = Array.from({ length: 15 }, (_, i) => `W${i + 1}`)
    expect(wordsOf(tableOf(words, 'Type'), 'Type', 13)).toEqual(words.slice(0, 13))
  })
})

describe('pickStatus and sortStatus', () => {
  test('sets status with each word as first written, at null', () => {
    expect(pickStatus(DRAFT, tableOf(['DONE', 'HELD', 'done', ''], 'Status'), 'Status')).toEqual({
      ...DRAFT,
      status: 'Status',
      sorts: [
        { word: 'DONE', went: null },
        { word: 'HELD', went: null },
      ],
    })
  })

  test('sorts exactly twelve status words, the last that fits', () => {
    const words = Array.from({ length: 12 }, (_, i) => `W${i + 1}`)
    expect(pickStatus(DRAFT, tableOf(words, 'Status'), 'Status')).toEqual({
      ...DRAFT,
      status: 'Status',
      sorts: words.map((word) => ({ word, went: null })),
    })
  })

  test('sets status with no sorts key when the column holds more than twelve words', () => {
    const words = Array.from({ length: 13 }, (_, i) => `W${i + 1}`)
    const picked = pickStatus(DRAFT, tableOf(words, 'Status'), 'Status')
    expect(picked).toEqual({ ...DRAFT, status: 'Status' })
    expect(picked).not.toHaveProperty('sorts')
  })

  test('starts the new column’s words at null when status moves', () => {
    const moved = pickStatus(
      { ...DRAFT, status: 'Status', sorts: [{ word: 'DONE', went: true }] },
      tableOf(['A', 'B'], 'Note'),
      'Note',
    )
    expect(moved).toEqual({
      ...DRAFT,
      status: 'Note',
      sorts: [
        { word: 'A', went: null },
        { word: 'B', went: null },
      ],
    })
  })

  test('leaves no old sorts when status moves to a column of too many words', () => {
    const words = Array.from({ length: 13 }, (_, i) => `N${i + 1}`)
    const moved = pickStatus(
      { ...DRAFT, status: 'Status', sorts: [{ word: 'DONE', went: true }] },
      tableOf(words, 'Note'),
      'Note',
    )
    expect(moved).toEqual({ ...DRAFT, status: 'Note' })
    expect(moved).not.toHaveProperty('sorts')
  })

  test('sorts one word and leaves the rest as they were', () => {
    const draft: Draft = {
      ...DRAFT,
      status: 'Status',
      sorts: [
        { word: 'DONE', went: null },
        { word: 'HELD', went: null },
      ],
    }
    expect(sortStatus(draft, 'HELD', false)).toEqual({
      ...draft,
      sorts: [
        { word: 'DONE', went: null },
        { word: 'HELD', went: false },
      ],
    })
  })
})

describe('chooseWord', () => {
  test('sets the out word and a null in word for a one-word column', () => {
    expect(chooseWord({ direction: 'Type' }, 'out', 'OUT', ['OUT'])).toEqual({
      direction: 'Type',
      outWord: 'OUT',
      inWord: null,
    })
  })

  test('leaves the out word unset when the only word is picked for money in', () => {
    const next = chooseWord({ direction: 'Type' }, 'in', 'OUT', ['OUT'])
    expect(next).toEqual({ direction: 'Type', inWord: 'OUT' })
    expect(next).not.toHaveProperty('outWord')
  })

  test('makes the other word money in when there are two', () => {
    expect(chooseWord({ direction: 'Type' }, 'out', 'OUT', ['OUT', 'IN'])).toEqual({
      direction: 'Type',
      outWord: 'OUT',
      inWord: 'IN',
    })
  })

  test('makes the other word money out when money in is picked first', () => {
    expect(chooseWord({ direction: 'Type' }, 'in', 'OUT', ['OUT', 'IN'])).toEqual({
      direction: 'Type',
      outWord: 'IN',
      inWord: 'OUT',
    })
  })

  test('leaves the other side unset when there are more than two words', () => {
    const next = chooseWord({ direction: 'Type' }, 'out', 'OUT', ['OUT', 'IN', 'NEUTRAL'])
    expect(next).toEqual({ direction: 'Type', outWord: 'OUT' })
    expect(next).not.toHaveProperty('inWord')
  })

  test('clears the other side when it held the word picked here', () => {
    const next = chooseWord({ direction: 'Type', outWord: 'OUT', inWord: 'IN' }, 'in', 'OUT', [
      'OUT',
      'IN',
      'NEUTRAL',
    ])
    expect(next).toEqual({ direction: 'Type', inWord: 'OUT' })
    expect(next).not.toHaveProperty('outWord')
  })

  test('keeps Keep None when a direction word is picked', () => {
    expect(
      chooseWord({ ...DRAFT, direction: 'Type', keepNone: true }, 'out', 'OUT', ['OUT', 'IN']),
    ).toEqual({
      ...DRAFT,
      direction: 'Type',
      keepNone: true,
      outWord: 'OUT',
      inWord: 'IN',
    })
  })

  test('sets the move word beside the out and in words', () => {
    expect(
      chooseWord({ ...TYPE, outWord: 'OUT', inWord: 'IN' }, 'move', 'NEUTRAL', [
        'OUT',
        'IN',
        'NEUTRAL',
      ]),
    ).toEqual({ ...TYPE, outWord: 'OUT', inWord: 'IN', moveWord: 'NEUTRAL' })
  })

  test('takes the in word for the move word when there are two', () => {
    expect(
      chooseWord({ ...TYPE, outWord: 'OUT', inWord: 'NEUTRAL' }, 'move', 'neutral', [
        'OUT',
        'NEUTRAL',
      ]),
    ).toEqual({ ...TYPE, outWord: 'OUT', inWord: null, moveWord: 'neutral' })
  })

  test('clears the in word when the move word takes it with more words', () => {
    expect(
      chooseWord({ ...TYPE, outWord: 'OUT', inWord: 'IN' }, 'move', 'IN', ['OUT', 'IN', 'NEUTRAL']),
    ).toEqual({ ...TYPE, outWord: 'OUT', moveWord: 'IN' })
  })

  test('leaves the in word null when the other word is the move word', () => {
    expect(chooseWord({ ...TYPE, moveWord: 'NEUTRAL' }, 'out', 'OUT', ['OUT', 'NEUTRAL'])).toEqual({
      ...TYPE,
      moveWord: 'NEUTRAL',
      outWord: 'OUT',
      inWord: null,
    })
  })

  test('takes the move word when the in word takes the same word', () => {
    expect(
      chooseWord({ ...TYPE, outWord: 'OUT', moveWord: 'NEUTRAL' }, 'in', 'NEUTRAL', [
        'OUT',
        'IN',
        'NEUTRAL',
      ]),
    ).toEqual({ ...TYPE, outWord: 'OUT', inWord: 'NEUTRAL' })
  })

  test('clears the move word when the move word is None', () => {
    expect(
      chooseWord({ ...TYPE, outWord: 'OUT', inWord: 'IN', moveWord: 'NEUTRAL' }, 'move', '', [
        'OUT',
        'IN',
        'NEUTRAL',
      ]),
    ).toEqual({ ...TYPE, outWord: 'OUT', inWord: 'IN' })
  })

  test('drops from noMoney a word given a meaning, and a cleared move asks again', () => {
    const swap =
      'Date,Amount,Description,Type\n2026-07-14,12.50,Coffee,OUT\n2026-07-15,40.00,Gift,IN\n2026-07-16,5.00,Swap,NEUTRAL'
    const answered = { ...TYPE, outWord: 'OUT', inWord: 'IN', noMoney: ['NEUTRAL'] }
    const withMove = chooseWord(answered, 'move', 'NEUTRAL', ['OUT', 'IN', 'NEUTRAL'])
    expect(withMove.noMoney ?? []).not.toContain('NEUTRAL')
    const cleared = chooseWord(withMove, 'move', '', ['OUT', 'IN', 'NEUTRAL'])
    const opened = openFile('typed.csv', new TextEncoder().encode(swap))
    const preview = previewOf(opened, cleared, false, 'CZK')
    expect(preview?.waits).toEqual([
      {
        words: copy.imports.waits.word('NEUTRAL', 1, 0),
        answer: {
          label: copy.imports.waits.noMoney('NEUTRAL', 1),
          given: { kind: 'noMoney', word: 'NEUTRAL' },
        },
        group: 'direction',
      },
    ])
  })

  test('drops from noMoney the word the other side fills in', () => {
    const next = chooseWord({ ...DRAFT, direction: 'Type', noMoney: ['NEUTRAL'] }, 'out', 'OUT', [
      'OUT',
      'NEUTRAL',
    ])
    expect(next.inWord).toBe('NEUTRAL')
    expect(next.noMoney ?? []).not.toContain('NEUTRAL')
  })
})

import { describe, expect, test } from 'vitest'
import { copy } from '.'

describe('the updates’ words', () => {
  test('words for the version offered and the download', () => {
    expect(copy.updates.offer('2.0.1')).toBe('have-fish 2.0.1 is out.')
    expect(copy.updates.downloading('2.0.1')).toBe('have-fish: downloading 2.0.1…')
    expect(copy.updates.ready('2.0.1')).toBe('have-fish 2.0.1 is ready.')
  })
})

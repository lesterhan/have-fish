// A press that swaps the screen holds its point until the pointer moves farther or a key is pressed.

import { expect, test } from 'vitest'
import { repeats } from './repeat'

test('repeats only within the slop on both axes', () => {
  expect(repeats({ x: 10, y: 10 }, { x: 14, y: 6 })).toBe(true)
  expect(repeats({ x: 10, y: 10 }, { x: 15, y: 10 })).toBe(false)
  expect(repeats({ x: 10, y: 10 }, { x: 10, y: 15 })).toBe(false)
  expect(repeats(null, { x: 10, y: 10 })).toBe(false)
})

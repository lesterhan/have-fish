import { expect, test } from 'vitest'
import { copy } from '.'

test('the backed-up toast names the whole path', () => {
  expect(copy.settings.backedUp('/media/usb/have-fish-2026-12-21.sqlite')).toBe(
    'Backed up to /media/usb/have-fish-2026-12-21.sqlite',
  )
})

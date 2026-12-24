// The ten-year tests run after the rest, one at a time, so a busy runner doesn't slow them all
// at once (see #<PR>).
import { defaultExclude, defineConfig } from 'vitest/config'

const TIMED = '**/*.ten-years.test.ts'

export default defineConfig({
  test: {
    projects: [
      { test: { name: 'quick', exclude: [...defaultExclude, TIMED] } },
      {
        test: {
          name: 'timed',
          include: [TIMED],
          fileParallelism: false,
          sequence: { groupOrder: 1 },
        },
      },
    ],
  },
})

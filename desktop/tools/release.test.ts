// The release's rules that live in config: who publishes, with what token, and as which latest.

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, test } from 'vitest'

const REPO = join(import.meta.dirname, '..', '..')

const workflow = (name: string) => readFileSync(join(REPO, '.github', 'workflows', name), 'utf8')

describe('the release', () => {
  test('the local edition only runs by hand', () => {
    const local = workflow('release-desktop.yml')

    expect(local).not.toMatch(/^ {2}push:/m)
    expect(local).not.toContain('contents: write')
  })

  test('an APK release never takes the latest', () => {
    expect(workflow('build-android.yml')).toContain('make_latest: false')
  })

  test('only the job that runs no build tool can write', () => {
    const [packageJob = '', publishJob = ''] = workflow('release-app.yml').split('\n  publish:')

    expect(packageJob).not.toContain('contents: write')
    expect(packageJob).toContain('persist-credentials: false')
    expect(publishJob).toContain('contents: write')
    expect(publishJob).not.toMatch(/\bbun\b/)
  })

  test('packaging never publishes on its own', () => {
    const { scripts } = JSON.parse(readFileSync(join(REPO, 'desktop', 'package.json'), 'utf8'))

    expect(scripts.package).toContain('--publish never')
  })
})

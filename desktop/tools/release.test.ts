// The release's rules that live in config: who publishes, on which tag, with what token, as
// which latest, the fixtures each release keeps, and that CI runs these tests when a release
// workflow changes.

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, test } from 'vitest'
import { scripts } from '../package.json'

const REPO = join(import.meta.dirname, '..', '..')

const workflow = (name: string) => readFileSync(join(REPO, '.github', 'workflows', name), 'utf8')

/** A file as its trimmed lines, so a rule commented out no longer matches its line. */
const linesOf = (text: string) => text.split('\n').map((line) => line.trim())

/** release-app.yml's two jobs, split where the publish job starts. */
const appJobs = () => {
  const [packageJob = '', publishJob = ''] = workflow('release-app.yml').split('\n  publish:')
  return { packageJob, publishJob }
}

describe('the release', () => {
  test('the local edition only runs by hand', () => {
    const local = workflow('release-desktop.yml')
    const triggers = local.split('\non:\n')[1]?.split('\n\n')[0]

    expect(triggers).toBe('  workflow_dispatch:')
    expect(local).not.toContain('contents: write')
  })

  test('an APK release never takes the latest', () => {
    expect(linesOf(workflow('build-android.yml'))).toContain('make_latest: false')
  })

  test('only the job that runs no build tool can write', () => {
    const { packageJob, publishJob } = appJobs()

    expect(packageJob).not.toContain('contents: write')
    expect(linesOf(packageJob)).toContain('persist-credentials: false')
    expect(linesOf(publishJob)).toContain('contents: write')
    expect(publishJob).not.toMatch(/\bbun\b/)
    expect(publishJob).not.toContain('actions/checkout')
  })

  test('packaging never publishes on its own', () => {
    expect(scripts.package).toContain('--publish never')
  })

  test('the tag must be the app version before anything is built', () => {
    const { packageJob, publishJob } = appJobs()
    const lines = linesOf(packageJob)
    const setUp = lines.indexOf('- uses: oven-sh/setup-bun@v2')
    const beforeSetUp = lines.slice(0, setUp)

    expect(setUp).toBeGreaterThan(-1)
    expect(beforeSetUp).toContain('version=$(jq -r .version package.json)')
    expect(beforeSetUp).toContain(`if [ "\${GITHUB_REF_NAME#v}" != "$version" ]; then`)
    expect(beforeSetUp).toContain('exit 1')
    expect(linesOf(publishJob)).toContain('needs: package')
  })

  test('the package job finds the release fixtures before anything is built', () => {
    const { packageJob } = appJobs()
    const lines = linesOf(packageJob)
    const tagExit = lines.indexOf('exit 1')
    const setUp = lines.indexOf('- uses: oven-sh/setup-bun@v2')
    const step = lines.indexOf('- name: Check the release fixtures are kept')
    const forLine = lines.indexOf(
      'for kept in ledger.sqlite envelopes.json statement.csv statement.json; do',
    )
    const ifLine = lines.indexOf(`if [ ! -s "releases/\${GITHUB_REF_NAME#v}/$kept" ]; then`)
    const fixturesExit = lines.indexOf('exit 1', step)

    expect(tagExit).toBeGreaterThan(-1)
    expect(setUp).toBeGreaterThan(tagExit)
    for (const at of [step, forLine, ifLine, fixturesExit]) {
      expect(at).toBeGreaterThan(tagExit)
      expect(at).toBeLessThan(setUp)
    }
  })

  test('the fixtures script runs the seed tool', () => {
    expect(scripts['release:fixtures']).toBe('bun tools/seed/run.ts fixtures')
  })

  test('a change to a release workflow runs these tests', () => {
    expect(linesOf(workflow('ci.yml'))).toContain(
      `touches '^\\.github/workflows/(release-(app|desktop)|build-android)\\.yml$' && desktop=true`,
    )
  })

  test("the package job cuts the tag's changelog section and the release publishes it", () => {
    const { packageJob, publishJob } = appJobs()
    const lines = linesOf(packageJob)
    const packaged = lines.indexOf('- name: Package')
    const notes = lines.indexOf(
      `run: bun tools/changelog.ts "\${GITHUB_REF_NAME#v}" dist/release-notes.md`,
    )

    expect(packaged).toBeGreaterThan(-1)
    expect(notes).toBeGreaterThan(packaged)
    expect(lines).toContain('desktop/dist/release-notes.md')
    expect(linesOf(publishJob)).toContain('body_path: dist/release-notes.md')
    expect(linesOf(publishJob)).not.toContain('generate_release_notes: true')
  })
})

// The changelog's shape, the cut of one version's section, the command that writes it and CI.

import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, test } from 'vitest'
import { sectionOf, shapeProblems } from './changelog'

const REPO = join(import.meta.dirname, '..', '..')
const DESKTOP = join(import.meta.dirname, '..')

const workflow = (name: string) => readFileSync(join(REPO, '.github', 'workflows', name), 'utf8')

/** A file as its trimmed lines, so a rule commented out no longer matches its line. */
const linesOf = (text: string) => text.split('\n').map((line) => line.trim())

const SECTIONS = [
  '# Changelog',
  '',
  '## [Unreleased]',
  '',
  '### Added',
  '- unreleased thing',
  '',
  '## [2.0.0] - 2027-01-01',
  '',
  '### Added',
  '- two point oh',
  '',
  '## [1.9.0] - 2026-12-01',
  '',
  '### Fixed',
  '- one nine',
  '',
].join('\n')

describe('the changelog shape', () => {
  test('the real CHANGELOG.md passes the shape check', () => {
    expect(shapeProblems(readFileSync(join(REPO, 'CHANGELOG.md'), 'utf8'))).toEqual([])
  })

  test('accepts a pre-release version heading', () => {
    const text = SECTIONS.replace('## [2.0.0] - 2027-01-01', '## [2.0.0-rc.1] - 2026-12-30')
    expect(text).toContain('## [2.0.0-rc.1] - 2026-12-30')
    expect(shapeProblems(text)).toEqual([])
  })

  test('refuses a version heading without brackets', () => {
    const text = SECTIONS.replace('## [2.0.0]', '## 2.0.0')
    expect(shapeProblems(text)).not.toEqual([])
  })

  test('refuses a version date that is not four-two-two digits', () => {
    const text = SECTIONS.replace('2027-01-01', '2027-1-1')
    expect(shapeProblems(text)).not.toEqual([])
  })

  test('refuses a change kind outside the six', () => {
    const text = SECTIONS.replace('### Added\n- two point oh', '### New\n- two point oh')
    expect(shapeProblems(text)).not.toEqual([])
  })

  test('refuses a first line other than # Changelog', () => {
    const text = SECTIONS.replace('# Changelog', '# Change log')
    expect(shapeProblems(text)).not.toEqual([])
  })

  test('refuses [Unreleased] after a version heading', () => {
    const text = SECTIONS.replace(
      '## [Unreleased]\n\n### Added\n- unreleased thing\n\n## [2.0.0] - 2027-01-01\n\n### Added\n- two point oh\n',
      '## [2.0.0] - 2027-01-01\n\n### Added\n- two point oh\n\n## [Unreleased]\n\n### Added\n- unreleased thing\n',
    )
    expect(shapeProblems(text)).not.toEqual([])
  })
})

describe('a version section', () => {
  test('2.0.0 is the lines between its heading and 1.9.0', () => {
    const section = sectionOf(SECTIONS, '2.0.0')
    expect(section).toBe('### Added\n- two point oh')
    expect(section).not.toContain('unreleased thing')
    expect(section).not.toContain('one nine')
  })

  test('the last heading runs to the end of the file', () => {
    expect(sectionOf(SECTIONS, '1.9.0')).toBe('### Fixed\n- one nine')
  })

  test('a heading starting with the version is not a section for it', () => {
    const text = SECTIONS.replace('## [2.0.0] - 2027-01-01', '## [2.0.0-rc.1] - 2026-12-30')
    expect(sectionOf(text, '2.0.0')).toBeNull()
  })

  test('a heading with no lines under it has no section', () => {
    const empty = SECTIONS.replace('### Added\n- two point oh\n', '')
    expect(sectionOf(empty, '2.0.0')).toBeNull()
  })
})

describe('the command', () => {
  let dir: string
  let changelog: string
  let out: string

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'have-fish-changelog-'))
    changelog = join(dir, 'CHANGELOG.md')
    out = join(dir, 'notes.md')
    writeFileSync(changelog, SECTIONS)
  })
  afterEach(() => rmSync(dir, { recursive: true, force: true }))

  const run = (version: string) =>
    spawnSync('bun', ['tools/changelog.ts', version, out, changelog], {
      cwd: DESKTOP,
      encoding: 'utf8',
    })

  test('fails on a missing section without writing', () => {
    const failed = run('2.0.1')
    const said = `${failed.stdout}${failed.stderr}`
    expect(failed.status).toBe(1)
    expect(said).toContain('::error::')
    expect(said).toContain('2.0.1')
    expect(said).toContain('CHANGELOG.md')
    expect(existsSync(out)).toBe(false)
  })

  test('writes a found section to the path', () => {
    const ok = run('2.0.0')
    expect(ok.status).toBe(0)
    expect(readFileSync(out, 'utf8')).toBe('### Added\n- two point oh')
  })
})

describe('CI', () => {
  test('a change to CHANGELOG.md runs the desktop suite', () => {
    expect(linesOf(workflow('ci.yml'))).toContain(`touches '^CHANGELOG\\.md$' && desktop=true`)
  })
})

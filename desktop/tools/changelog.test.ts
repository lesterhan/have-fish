// The changelog's shape, the cut of one version's section and the command that writes it.

import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, test } from 'vitest'
import { sectionOf, shapeProblems } from './changelog'

const REPO = join(import.meta.dirname, '..', '..')
const DESKTOP = join(import.meta.dirname, '..')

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
    const text = readFileSync(join(REPO, 'CHANGELOG.md'), 'utf8')
    expect(shapeProblems(text)).toEqual([])
  })

  test('refuses an unbracketed version, a short date and an unknown change kind', () => {
    const valid = [
      '# Changelog',
      '',
      '## [Unreleased]',
      '',
      '### Added',
      '- new',
      '',
      '## [2.0.0] - 2027-01-01',
      '',
      '### Added',
      '- thing',
      '',
    ].join('\n')
    expect(shapeProblems(valid)).toEqual([])
    expect(shapeProblems(valid.replace('## [2.0.0]', '## 2.0.0'))).not.toEqual([])
    expect(shapeProblems(valid.replace('2027-01-01', '2027-1-1'))).not.toEqual([])
    expect(shapeProblems(valid.replace('### Added\n- thing', '### New\n- thing'))).not.toEqual([])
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
    const text = '# Changelog\n\n## [2.0.0-rc.1] - 2026-12-30\n\n### Added\n- rc\n'
    expect(sectionOf(text, '2.0.0')).toBeNull()
  })

  test('a heading with no lines under it has no section', () => {
    const empty = SECTIONS.replace('### Added\n- two point oh\n', '')
    expect(sectionOf(empty, '2.0.0')).toBeNull()
  })
})

describe('the command', () => {
  test('fails on a missing section without writing, and writes a found one', () => {
    const dir = mkdtempSync(join(tmpdir(), 'have-fish-changelog-'))
    const changelog = join(dir, 'CHANGELOG.md')
    const out = join(dir, 'notes.md')
    const run = (version: string) =>
      spawnSync('bun', ['tools/changelog.ts', version, out, changelog], {
        cwd: DESKTOP,
        encoding: 'utf8',
      })
    try {
      writeFileSync(changelog, '# Changelog\n\n## [Unreleased]\n\n### Added\n- new\n')
      const failed = run('2.0.1')
      const said = `${failed.stdout}${failed.stderr}`
      expect(failed.status).toBe(1)
      expect(said).toContain('::error::')
      expect(said).toContain('2.0.1')
      expect(said).toContain('CHANGELOG.md')
      expect(existsSync(out)).toBe(false)

      writeFileSync(
        changelog,
        [
          '# Changelog',
          '',
          '## [Unreleased]',
          '',
          '### Added',
          '- new',
          '',
          '## [2.0.1] - 2027-02-01',
          '',
          '### Fixed',
          '- a bug',
          '',
        ].join('\n'),
      )
      const ok = run('2.0.1')
      expect(ok.status).toBe(0)
      expect(readFileSync(out, 'utf8')).toBe('### Fixed\n- a bug')
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  test('CI runs the desktop suite when only CHANGELOG.md changes', () => {
    const lines = readFileSync(join(REPO, '.github/workflows/ci.yml'), 'utf8')
      .split('\n')
      .map((line) => line.trim())
    expect(lines).toContain(`touches '^CHANGELOG\\.md$' && desktop=true`)
  })
})

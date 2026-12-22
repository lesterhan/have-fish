// Checks CHANGELOG.md's shape and cuts one version's section for the release body.
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const KINDS = ['Added', 'Changed', 'Deprecated', 'Removed', 'Fixed', 'Security']
const VERSION_HEADING =
  /^## \[\d+\.\d+\.\d+(?:-[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?\] - \d{4}-\d{2}-\d{2}$/

/** What in `text` breaks Keep-a-Changelog's shape; empty when it holds. */
export function shapeProblems(text: string): string[] {
  const lines = text.split('\n')
  const problems: string[] = []
  if (lines[0] !== '# Changelog') problems.push('first line must be # Changelog')
  const first = lines.findIndex((line) => line.startsWith('## '))
  if (first === -1 || lines[first] !== '## [Unreleased]') {
    problems.push('first ## heading must be ## [Unreleased]')
  }
  for (const line of lines) {
    if (line.startsWith('## ') && line !== '## [Unreleased]' && !VERSION_HEADING.test(line)) {
      problems.push(`not a version heading: ${line}`)
    }
    if (line.startsWith('### ') && !KINDS.includes(line.slice(4))) {
      problems.push(`not a change kind: ${line}`)
    }
  }
  return problems
}

/** The lines under `version`'s heading, trimmed, or null when it has none. */
export function sectionOf(text: string, version: string): string | null {
  const lines = text.split('\n')
  const start = lines.findIndex((line) => line.startsWith(`## [${version}] - `))
  if (start === -1) return null
  const next = lines.findIndex((line, index) => index > start && line.startsWith('## '))
  const end = next === -1 ? lines.length : next
  const section = lines
    .slice(start + 1, end)
    .join('\n')
    .trim()
  return section === '' ? null : section
}

if (import.meta.main) {
  const [version, out, changelog = join(import.meta.dirname, '..', '..', 'CHANGELOG.md')] =
    process.argv.slice(2)
  if (version === undefined || out === undefined) {
    console.error('usage: bun tools/changelog.ts <version> <out> [changelog]')
    process.exit(1)
  }
  const section = sectionOf(readFileSync(changelog, 'utf8'), version)
  if (section === null) {
    console.error(`::error::No [${version}] section in ${changelog}`)
    process.exit(1)
  }
  writeFileSync(out, section)
}

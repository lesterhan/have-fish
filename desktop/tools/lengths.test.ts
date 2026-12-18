import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, unlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it, test } from 'vitest'
import { filesIn, HELD_LINES, kindOf, linesIn, longIn } from './lengths'

describe('linesIn', () => {
  it('counts each newline, not a split or a non-empty line', () => {
    expect(linesIn('a\n\n\nb')).toBe(3)
  })

  it('is 0 for nothing', () => {
    expect(linesIn('')).toBe(0)
  })
})

describe('kindOf', () => {
  it('calls a .e2e.ts file e2e', () => {
    expect(kindOf('desktop/e2e/rates-fetch.e2e.ts')).toBe('e2e')
  })

  it('calls a .test.ts file a test', () => {
    expect(kindOf('core/src/pool.test.ts')).toBe('test')
  })

  it('calls a .test.ts in the e2e folder a test', () => {
    expect(kindOf('desktop/e2e/cursor.test.ts')).toBe('test')
  })

  it('calls a helper in the e2e folder a source', () => {
    expect(kindOf('desktop/e2e/app.ts')).toBe('source')
  })

  it('calls a component a source', () => {
    expect(kindOf('desktop/sheet/Sheet.svelte')).toBe('source')
  })
})

describe('longIn', () => {
  const one = (found: string[], pattern: RegExp) => {
    expect(found).toHaveLength(1)
    expect(found[0]).toMatch(pattern)
  }

  it('holds a source file to 400 lines, a count at the limit passing', () => {
    one(longIn({ 'a.ts': 400, 'b.ts': 401 }, {}), /b\.ts.*401.*400/)
  })

  it('holds a unit test to 1,000 lines, a count at the limit passing', () => {
    one(longIn({ 'a.test.ts': 1000, 'b.test.ts': 1001 }, {}), /b\.test\.ts.*1001.*1000/)
  })

  it('holds an e2e file to 1,500 lines, a count at the limit passing', () => {
    one(longIn({ 'a.e2e.ts': 1500, 'b.e2e.ts': 1501 }, {}), /b\.e2e\.ts.*1501.*1500/)
  })

  it('passes a held file at the lines it is held at', () => {
    expect(longIn({ 'a.ts': 623 }, { 'a.ts': 623 })).toEqual([])
  })

  it('catches a held file that has grown past its line', () => {
    const found = longIn({ 'a.ts': 624 }, { 'a.ts': 623 })
    one(found, /a\.ts.*624.*623/)
    expect(found[0]).toMatch(/grown/)
  })

  it('catches a held file below its line, so the table comes down', () => {
    const found = longIn({ 'a.ts': 622 }, { 'a.ts': 623 })
    one(found, /a\.ts.*622.*623/)
    expect(found[0]).toMatch(/bring the table down/)
  })

  it('catches a held file back within its limit, so it comes out of the table', () => {
    one(longIn({ 'a.ts': 400 }, { 'a.ts': 623 }), /a\.ts.*take it out of the table/)
  })

  it("holds a held file by its own kind's limit, never the source one", () => {
    one(longIn({ 'a.test.ts': 900 }, { 'a.test.ts': 1200 }), /take it out of the table/)
  })

  it('catches a table holding a file that is not there', () => {
    one(longIn({}, { 'gone.ts': 500 }), /gone\.ts.*no such file/)
  })
})

describe('filesIn', () => {
  let dir: string

  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'lengths-'))
    execFileSync('git', ['init', '-q'], { cwd: dir })
    mkdirSync(join(dir, 'src'))
    mkdirSync(join(dir, 'out'))
    writeFileSync(join(dir, '.gitignore'), 'out/\n')
    writeFileSync(join(dir, 'src/a.ts'), '')
    writeFileSync(join(dir, 'src/b.svelte'), '')
    writeFileSync(join(dir, 'out/c.mjs'), '')
    writeFileSync(join(dir, 'src/d.ts'), '')
    execFileSync('git', ['add', 'src/a.ts', 'src/d.ts'], { cwd: dir })
    unlinkSync(join(dir, 'src/d.ts'))
  })

  afterAll(() => {
    rmSync(dir, { recursive: true, force: true })
  })

  it('never reads a file .gitignore names', () => {
    const found = filesIn(dir, ['src', 'out'])
    expect(found).toContain('src/a.ts')
    expect(found).not.toContain('out/c.mjs')
  })

  it('reads a file not yet added to git', () => {
    expect(filesIn(dir, ['src', 'out'])).toContain('src/b.svelte')
  })

  it('skips a tracked file gone from disk', () => {
    expect(filesIn(dir, ['src', 'out'])).not.toContain('src/d.ts')
  })
})

describe('every file holds to its size', () => {
  const ROOT = join(import.meta.dirname, '../..')
  const files = filesIn(ROOT, ['core/src', 'desktop'])
  const counts = Object.fromEntries(
    files.map((file) => [file, linesIn(readFileSync(join(ROOT, file), 'utf8'))]),
  )

  test('reads every source and test file, and no node_modules', () => {
    expect(files).toEqual(
      expect.arrayContaining([
        'core/src/pool.ts',
        'desktop/main/features/spends/spends.test.ts',
        'desktop/e2e/rates-fetch.e2e.ts',
        'desktop/sheet/Sheet.svelte',
        'desktop/tools/typescript5.mjs',
        'desktop/vite.sheet.config.ts',
      ]),
    )
    expect(files.filter((file) => file.includes('node_modules/'))).toEqual([])
    expect(files.length).toBeGreaterThanOrEqual(400)
  })

  test('no file has grown, and the table flatters none', () => {
    expect(longIn(counts, HELD_LINES)).toEqual([])
  })
})

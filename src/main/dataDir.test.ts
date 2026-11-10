import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { legacyFolders, libraryFolder, resolveDataRoot } from './dataDir'

let base: string

const makeLibrary = (dir: string, marker: string): void => {
  mkdirSync(join(dir, 'papers'), { recursive: true })
  writeFileSync(join(dir, 'library.json'), marker)
  writeFileSync(join(dir, 'papers', 'a.pdf'), 'pdf')
}

beforeEach(() => {
  base = mkdtempSync(join(tmpdir(), 'abstract-datadir-'))
})
afterEach(() => rmSync(base, { recursive: true, force: true }))

describe('resolveDataRoot', () => {
  it('uses the Documents folder for a fresh install', () => {
    const target = libraryFolder(join(base, 'Documents'))
    expect(resolveDataRoot(target, legacyFolders(join(base, 'userData'), join(base, 'appData')))).toBe(target)
  })

  it('finds the existing library after a reinstall', () => {
    const target = libraryFolder(join(base, 'Documents'))
    makeLibrary(target, 'kept')
    // A reinstall starts with an empty support folder.
    expect(resolveDataRoot(target, legacyFolders(join(base, 'userData'), join(base, 'appData')))).toBe(target)
    expect(readFileSync(join(target, 'library.json'), 'utf8')).toBe('kept')
  })

  it('moves a library from the old support folder', () => {
    const target = libraryFolder(join(base, 'Documents'))
    const [old] = legacyFolders(join(base, 'userData'), join(base, 'appData'))
    makeLibrary(old!, 'old')
    expect(resolveDataRoot(target, [old!])).toBe(target)
    expect(readFileSync(join(target, 'library.json'), 'utf8')).toBe('old')
    expect(existsSync(join(target, 'papers', 'a.pdf'))).toBe(true)
    expect(existsSync(old!)).toBe(false)
  })

  it('copies into an existing folder that has no library yet and skips build output', () => {
    const target = libraryFolder(join(base, 'Documents'))
    mkdirSync(target, { recursive: true })
    writeFileSync(join(target, 'notes.txt'), 'mine')
    const old = join(base, 'userData', 'library')
    makeLibrary(old, 'old')
    mkdirSync(join(old, 'builds', 'd1'), { recursive: true })
    writeFileSync(join(old, 'builds', 'd1', 'main.pdf'), 'cache')
    expect(resolveDataRoot(target, [old])).toBe(target)
    expect(readFileSync(join(target, 'library.json'), 'utf8')).toBe('old')
    expect(readFileSync(join(target, 'notes.txt'), 'utf8')).toBe('mine')
    expect(existsSync(join(target, 'builds'))).toBe(false)
    expect(existsSync(old)).toBe(false)
  })
})

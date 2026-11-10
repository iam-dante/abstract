import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { zipSync, strToU8 } from 'fflate'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { Library } from '@shared/schema'
import { BackupError, backupFileName, exportBackup, inspectBackup, MANIFEST, restoreBackup, restoreDroppedBackup } from './backup'

let base: string

const emptyLibrary = (): Library =>
  Library.parse({
    version: 1,
    papers: [],
    highlights: [],
    projects: [],
    tags: [],
    drafts: [],
    settings: { theme: 'light', accent: 'blue', readingFont: 'serif', pageTint: 'white', highlightLabels: { yellow: '', green: '', blue: '', pink: '', purple: '' }, storage: { kind: 'local' } }
  })

/** A library folder with a library.json, a PDF, a draft image, and files a backup must skip. */
const makeLibrary = (root: string, marker: string): void => {
  mkdirSync(join(root, 'papers'), { recursive: true })
  mkdirSync(join(root, 'drafts', 'd1', 'figures'), { recursive: true })
  mkdirSync(join(root, 'builds', 'd1'), { recursive: true })
  const library = { ...emptyLibrary(), settings: { ...emptyLibrary().settings, highlightLabels: { ...emptyLibrary().settings.highlightLabels, yellow: marker } } }
  writeFileSync(join(root, 'library.json'), JSON.stringify(library))
  writeFileSync(join(root, 'papers', 'abc.pdf'), `%PDF ${marker}`)
  writeFileSync(join(root, 'drafts', 'd1', 'figures', 'plot.png'), 'png-bytes')
  writeFileSync(join(root, 'builds', 'd1', 'main.pdf'), 'cache')
  writeFileSync(join(root, 'google-auth.bin'), 'secret')
  writeFileSync(join(root, 'library.json.x1.tmp'), 'half written')
}

const markerOf = (root: string): string => (JSON.parse(readFileSync(join(root, 'library.json'), 'utf8')) as { settings: { highlightLabels: { yellow: string } } }).settings.highlightLabels.yellow

beforeEach(() => {
  base = mkdtempSync(join(tmpdir(), 'abstract-backup-'))
})
afterEach(() => rmSync(base, { recursive: true, force: true }))

describe('backups', () => {
  it('round-trips a library through one zip file', async () => {
    const source = join(base, 'old-laptop', 'Abstract')
    makeLibrary(source, 'from the old laptop')
    const zip = join(base, 'usb', backupFileName(new Date(2026, 10, 10)))
    const result = await exportBackup(source, zip, '0.2.0')
    expect(result.path).toBe(zip)
    expect(zip.endsWith('Abstract backup 2026-11-10.zip')).toBe(true)

    const info = await inspectBackup(zip)
    expect(info.appVersion).toBe('0.2.0')
    expect(info.counts).toEqual({ papers: 0, highlights: 0, drafts: 0, projects: 0 })

    const target = join(base, 'new-laptop', 'Abstract')
    const { previous } = await restoreBackup(zip, target)
    expect(previous).toBeNull()
    expect(markerOf(target)).toBe('from the old laptop')
    expect(readFileSync(join(target, 'papers', 'abc.pdf'), 'utf8')).toBe('%PDF from the old laptop')
    expect(readFileSync(join(target, 'drafts', 'd1', 'figures', 'plot.png'), 'utf8')).toBe('png-bytes')
    // Caches, temp files, the manifest and this machine's encrypted login stay behind.
    expect(existsSync(join(target, 'builds'))).toBe(false)
    expect(existsSync(join(target, 'google-auth.bin'))).toBe(false)
    expect(existsSync(join(target, MANIFEST))).toBe(false)
    expect(readdirSync(target).some((f) => f.endsWith('.tmp'))).toBe(false)
  })

  it('moves the current library aside instead of deleting it', async () => {
    const source = join(base, 'a')
    makeLibrary(source, 'backup')
    const zip = join(base, 'b.zip')
    await exportBackup(source, zip, '0.2.0')

    const current = join(base, 'Abstract')
    makeLibrary(current, 'current')
    const { previous } = await restoreBackup(zip, current)
    expect(markerOf(current)).toBe('backup')
    expect(previous).not.toBeNull()
    expect(markerOf(previous ?? '')).toBe('current')
    // This computer's Google login is kept with the restored library.
    expect(readFileSync(join(current, 'google-auth.bin'), 'utf8')).toBe('secret')
  })

  it('rejects zip files that are not backups and leaves the library alone', async () => {
    const zip = join(base, 'photos.zip')
    writeFileSync(zip, zipSync({ 'cat.jpg': strToU8('meow') }))
    await expect(inspectBackup(zip)).rejects.toBeInstanceOf(BackupError)
    const current = join(base, 'Abstract')
    makeLibrary(current, 'untouched')
    await expect(restoreBackup(zip, current)).rejects.toBeInstanceOf(BackupError)
    expect(markerOf(current)).toBe('untouched')
  })

  it('never writes outside the library folder', async () => {
    const manifest = { format: 'abstract-backup', version: 1, createdAt: 1, appVersion: 'x', counts: { papers: 0, highlights: 0, drafts: 0, projects: 0 }, files: 3 }
    const zip = join(base, 'evil.zip')
    writeFileSync(
      zip,
      zipSync({
        [MANIFEST]: strToU8(JSON.stringify(manifest)),
        'library.json': strToU8(JSON.stringify(emptyLibrary())),
        '../escaped.txt': strToU8('nope'),
        'papers/../../escaped2.txt': strToU8('nope'),
        'random.txt': strToU8('not part of a library')
      })
    )
    const target = join(base, 'lib', 'Abstract')
    await restoreBackup(zip, target)
    expect(existsSync(join(base, 'lib', 'escaped.txt'))).toBe(false)
    expect(existsSync(join(base, 'escaped2.txt'))).toBe(false)
    expect(existsSync(join(target, 'random.txt'))).toBe(false)
    expect(existsSync(join(target, 'library.json'))).toBe(true)
  })

  it('refuses a backup whose library is damaged', async () => {
    const manifest = { format: 'abstract-backup', version: 1, createdAt: 1, appVersion: 'x', counts: { papers: 0, highlights: 0, drafts: 0, projects: 0 }, files: 2 }
    const zip = join(base, 'broken.zip')
    writeFileSync(zip, zipSync({ [MANIFEST]: strToU8(JSON.stringify(manifest)), 'library.json': strToU8('{"papers": 4') }))
    const target = join(base, 'Abstract')
    await expect(restoreBackup(zip, target)).rejects.toBeInstanceOf(BackupError)
    expect(existsSync(target)).toBe(false)
    expect(readdirSync(base).filter((f) => f.includes('restoring'))).toEqual([])
  })

  it('restores a backup dropped into an empty library folder on first start', async () => {
    const source = join(base, 'old')
    makeLibrary(source, 'carried over')
    const root = join(base, 'Documents', 'Abstract')
    mkdirSync(root, { recursive: true })
    await exportBackup(source, join(root, 'Abstract backup 2026-11-10.zip'), '0.2.0')
    writeFileSync(join(root, 'unrelated.zip'), zipSync({ 'a.txt': strToU8('a') }))

    const info = await restoreDroppedBackup(root)
    expect(info?.name).toBe('Abstract backup 2026-11-10.zip')
    expect(markerOf(root)).toBe('carried over')
    // The zip is kept inside the restored folder, and a second start does nothing.
    expect(existsSync(join(root, 'Abstract backup 2026-11-10.zip'))).toBe(true)
    expect(await restoreDroppedBackup(root)).toBeNull()
  })
})

import { createReadStream, createWriteStream, existsSync } from 'node:fs'
import { copyFile, mkdir, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import { once } from 'node:events'
import { basename, dirname, extname, join, posix, sep } from 'node:path'
import { Unzip, UnzipInflate, Zip, ZipDeflate, ZipPassThrough } from 'fflate'
import { nanoid } from 'nanoid'
import { z } from 'zod'
import { Library } from '@shared/schema'
import type { BackupInfo, BackupResult } from '@shared/ipc'

/**
 * A backup is an ordinary .zip file. It holds everything needed to carry a library to another
 * computer: library.json (papers, highlights, notes, projects, drafts, settings), the PDFs in
 * papers/, and each draft's images in drafts/. A small manifest at the top says what is inside.
 *
 * Left out on purpose: builds/ (a compile cache, rebuilt on demand) and the Google login, which
 * is encrypted with this computer's keychain and cannot be read on another machine.
 */
export const MANIFEST = 'abstract-backup.json'
const FORMAT = 'abstract-backup'
const INCLUDED_DIRS = ['papers', 'drafts'] as const
const KEEP_ON_RESTORE = ['google-client.json', 'google-auth.bin'] as const
/** Files that are already compressed gain nothing from deflate. */
const STORED = new Set(['.pdf', '.png', '.jpg', '.jpeg', '.gif', '.webp', '.zip', '.gz'])

const Manifest = z.object({
  format: z.literal(FORMAT),
  version: z.number().int().min(1),
  createdAt: z.number(),
  appVersion: z.string(),
  counts: z.object({ papers: z.number(), highlights: z.number(), drafts: z.number(), projects: z.number() }),
  files: z.number()
})
type Manifest = z.infer<typeof Manifest>

export class BackupError extends Error {}

const hasLibrary = (dir: string): boolean => existsSync(join(dir, 'library.json'))

async function listFiles(root: string, dir: string): Promise<string[]> {
  const out: string[] = []
  const walk = async (rel: string): Promise<void> => {
    const entries = await readdir(join(root, rel), { withFileTypes: true }).catch(() => [])
    for (const entry of entries) {
      if (entry.name.startsWith('.') || entry.name.endsWith('.tmp')) continue
      const child = rel === '' ? entry.name : `${rel}/${entry.name}`
      if (entry.isDirectory()) await walk(child)
      else if (entry.isFile()) out.push(child)
    }
  }
  await walk(dir)
  return out
}

const countsOf = (library: Library): Manifest['counts'] => ({
  papers: library.papers.filter((p) => p.trashedAt === null).length,
  highlights: library.highlights.length,
  drafts: library.drafts.filter((d) => d.trashedAt === null).length,
  projects: library.projects.filter((p) => p.trashedAt === null).length
})

/** A file name like "Abstract backup 2026-11-10.zip". */
export function backupFileName(now = new Date()): string {
  const pad = (n: number): string => String(n).padStart(2, '0')
  return `Abstract backup ${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}.zip`
}

/** Writes the whole library at `root` into one zip file at `target`. */
export async function exportBackup(root: string, target: string, appVersion: string): Promise<BackupResult> {
  if (!hasLibrary(root)) throw new BackupError('There is no library to back up yet.')
  const libraryText = await readFile(join(root, 'library.json'), 'utf8')
  const library = Library.parse(JSON.parse(libraryText))
  const files = (await Promise.all(INCLUDED_DIRS.map((d) => listFiles(root, d)))).flat()
  const manifest: Manifest = { format: FORMAT, version: 1, createdAt: Date.now(), appVersion, counts: countsOf(library), files: files.length + 1 }

  await mkdir(dirname(target), { recursive: true })
  const partial = `${target}.${nanoid(6)}.partial`
  const out = createWriteStream(partial)
  let failure: Error | null = null
  const finished = new Promise<void>((resolve, reject) => {
    out.on('error', reject)
    out.on('finish', resolve)
  })
  const zip = new Zip((error, chunk, final) => {
    if (error !== null) {
      failure = error
      out.destroy(error)
      return
    }
    out.write(chunk)
    if (final) out.end()
  })
  const add = async (name: string, data: Uint8Array): Promise<void> => {
    const entry = STORED.has(extname(name).toLowerCase()) ? new ZipPassThrough(name) : new ZipDeflate(name, { level: 6 })
    zip.add(entry)
    entry.push(data, true)
    if (out.writableNeedDrain) await once(out, 'drain')
  }

  try {
    await add(MANIFEST, new TextEncoder().encode(JSON.stringify(manifest, null, 2)))
    await add('library.json', new TextEncoder().encode(libraryText))
    for (const file of files) await add(file, new Uint8Array(await readFile(join(root, ...file.split('/')))))
    zip.end()
    await finished
    if (failure !== null) throw failure
    await rename(partial, target)
  } catch (error) {
    out.destroy()
    await rm(partial, { force: true })
    throw error
  }
  return { path: target, bytes: (await stat(target)).size, counts: manifest.counts }
}

/** Only these paths may come out of a backup. Anything else is skipped. */
function safeEntryPath(name: string): string | null {
  if (name.endsWith('/')) return null
  if (name.includes('\\') || name.includes('\0')) return null
  const normal = posix.normalize(name)
  if (normal.startsWith('/') || normal.startsWith('..') || normal.split('/').includes('..')) return null
  if (normal === 'library.json' || normal === MANIFEST) return normal
  const top = normal.split('/')[0]
  return INCLUDED_DIRS.some((d) => d === top) && normal.split('/').length > 1 ? normal : null
}

/**
 * Streams every entry of a zip file. `onEntry` returns a sink for the entries it wants, or null to
 * skip one. `afterChunk` runs after each chunk read from disk; it can wait (backpressure) and
 * returns true to stop reading early.
 */
async function readZip(file: string, onEntry: (name: string) => ((chunk: Uint8Array, final: boolean) => void) | null, afterChunk?: () => boolean | Promise<boolean>): Promise<void> {
  const unzip = new Unzip()
  unzip.register(UnzipInflate)
  let entryError: Error | null = null
  unzip.onfile = (entry) => {
    const sink = onEntry(entry.name)
    if (sink === null) return
    entry.ondata = (error, chunk, final) => {
      if (error !== null) entryError = error
      else sink(chunk, final)
    }
    entry.start()
  }
  const input = createReadStream(file, { highWaterMark: 1 << 20 })
  try {
    for await (const chunk of input) {
      unzip.push(new Uint8Array(chunk as Buffer))
      if (entryError !== null) throw entryError
      if ((await afterChunk?.()) === true) return
    }
    unzip.push(new Uint8Array(0), true)
    if (entryError !== null) throw entryError
  } catch (error) {
    if (error instanceof BackupError) throw error
    throw new BackupError(`This file could not be read as an Abstract backup (${(error as Error).message}).`)
  } finally {
    input.destroy()
  }
}

/** Reads the manifest only, so the user can see what a backup holds before restoring it. */
export async function inspectBackup(file: string): Promise<BackupInfo> {
  let text = ''
  let done = false
  await readZip(
    file,
    (name) =>
      name === MANIFEST
        ? (chunk, final) => {
            text += new TextDecoder().decode(chunk, { stream: !final })
            if (final) done = true
          }
        : null,
    () => done
  )
  if (text === '') throw new BackupError('This zip file is not an Abstract backup. It has no abstract-backup.json inside.')
  const parsed = Manifest.safeParse(JSON.parse(text))
  if (!parsed.success) throw new BackupError('This backup was made by a newer or unknown version of Abstract.')
  return { path: file, name: basename(file), bytes: (await stat(file)).size, createdAt: parsed.data.createdAt, appVersion: parsed.data.appVersion, counts: parsed.data.counts }
}

/** "Abstract (before restore 2026-11-10 14.03)" next to the library folder. */
function asideFolder(root: string): string {
  const now = new Date()
  const pad = (n: number): string => String(n).padStart(2, '0')
  const stamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}.${pad(now.getMinutes())}`
  let candidate = `${root} (before restore ${stamp})`
  for (let i = 2; existsSync(candidate); i++) candidate = `${root} (before restore ${stamp}) ${i}`
  return candidate
}

/**
 * Replaces the library at `root` with the one in `file`. The backup is unpacked into a staging
 * folder and checked first. The current library, if any, is moved aside (never deleted), so a
 * mistaken restore can be undone by hand. Returns the folder the old library was moved to.
 */
export async function restoreBackup(file: string, root: string): Promise<{ previous: string | null; counts: Manifest['counts'] }> {
  const info = await inspectBackup(file)
  const staging = `${root}.restoring-${nanoid(6)}`
  await rm(staging, { recursive: true, force: true })
  await mkdir(staging, { recursive: true })
  const writes = new Set<Promise<void>>()
  let failed: Error | null = null
  const flushIfBusy = async (): Promise<boolean> => {
    // Keep at most a few files in flight so a large library does not pile up in memory.
    while (writes.size > 8) await Promise.race(writes)
    if (failed !== null) throw failed
    return false
  }
  try {
    await readZip(
      file,
      (name) => {
        const rel = safeEntryPath(name)
        if (rel === null) return null
        const dest = join(staging, ...rel.split('/'))
        if (!dest.startsWith(staging + sep)) return null
        const chunks: Uint8Array[] = []
        return (chunk, final) => {
          chunks.push(chunk)
          if (!final) return
          const job = mkdir(dirname(dest), { recursive: true })
            .then(() => writeFile(dest, Buffer.concat(chunks)))
            .catch((error: Error) => {
              failed = error
            })
            .finally(() => writes.delete(job))
          writes.add(job)
        }
      },
      flushIfBusy
    )
    await Promise.all(writes)
    if (failed !== null) throw failed
    if (!hasLibrary(staging)) throw new BackupError('The backup has no library.json inside.')
    Library.parse(JSON.parse(await readFile(join(staging, 'library.json'), 'utf8')))
    await rm(join(staging, MANIFEST), { force: true })

    let previous: string | null = null
    if (existsSync(root)) {
      // Keep this computer's Google Drive connection, if there is one.
      for (const keep of KEEP_ON_RESTORE) {
        if (existsSync(join(root, keep))) await copyFile(join(root, keep), join(staging, keep))
      }
      if (hasLibrary(root)) {
        previous = asideFolder(root)
        await rename(root, previous)
      } else {
        await rm(root, { recursive: true, force: true })
      }
    }
    try {
      await rename(staging, root)
    } catch (error) {
      if (previous !== null) await rename(previous, root).catch(() => undefined)
      throw error
    }
    return { previous, counts: info.counts }
  } catch (error) {
    await Promise.allSettled([...writes])
    await rm(staging, { recursive: true, force: true })
    if (error instanceof z.ZodError || error instanceof SyntaxError) throw new BackupError('The library inside this backup is damaged and was not restored.')
    throw error
  }
}

/**
 * On a fresh install the library folder has no library.json. If the user dropped a backup zip
 * into that folder, restore the newest one so the app opens where they left off.
 */
export async function restoreDroppedBackup(root: string): Promise<BackupInfo | null> {
  if (hasLibrary(root)) return null
  const entries = await readdir(root, { withFileTypes: true }).catch(() => [])
  const zips = entries.filter((e) => e.isFile() && e.name.toLowerCase().endsWith('.zip'))
  const candidates: Array<{ info: BackupInfo; mtime: number }> = []
  for (const zipEntry of zips) {
    const path = join(root, zipEntry.name)
    try {
      candidates.push({ info: await inspectBackup(path), mtime: (await stat(path)).mtimeMs })
    } catch {
      // Not a backup. Leave it alone.
    }
  }
  const newest = candidates.sort((a, b) => b.info.createdAt - a.info.createdAt || b.mtime - a.mtime)[0]
  if (newest === undefined) return null
  // Move the zip out of the way first: restore replaces the folder it sits in.
  const parked = join(dirname(root), `${newest.info.name}.${nanoid(6)}.restoring`)
  await rename(newest.info.path, parked)
  try {
    await restoreBackup(parked, root)
  } finally {
    // Put the zip back inside the restored library folder so the user still has it.
    await mkdir(root, { recursive: true })
    await rename(parked, join(root, newest.info.name)).catch(() => undefined)
  }
  return newest.info
}

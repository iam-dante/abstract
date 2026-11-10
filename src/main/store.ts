import { copyFile, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { basename, extname, join } from 'node:path'
import { PDFDocument } from 'pdf-lib'
import { nanoid } from 'nanoid'
import { ImportedPdf, Library } from '@shared/schema'
import { createSeedLibrary, type SeedKind } from './seed'

export type LibraryStore = {
  load: () => Promise<Library>
  save: (raw: unknown) => Promise<void>
  importPdf: (sourcePath: string) => Promise<ImportedPdf>
  readPdf: (pdfFile: string) => Promise<Uint8Array>
  deletePdf: (pdfFile: string) => Promise<void>
  /** Resolves once every queued save has reached the disk. */
  flush: () => Promise<void>
}

export function createLibraryStore(root: string, seed: SeedKind = 'starter'): LibraryStore {
  const libraryPath = join(root, 'library.json')
  const papersDir = join(root, 'papers')
  let writes: Promise<void> = Promise.resolve()

  const writeAtomically = async (library: Library): Promise<void> => {
    await mkdir(root, { recursive: true })
    const tmp = `${libraryPath}.${nanoid(6)}.tmp`
    await writeFile(tmp, JSON.stringify(library, null, 2))
    await rename(tmp, libraryPath)
  }

  const resolvePdf = (pdfFile: string): string => {
    if (basename(pdfFile) !== pdfFile || extname(pdfFile).toLowerCase() !== '.pdf') {
      throw new Error(`refusing to read "${pdfFile}": not a file inside the library`)
    }
    return join(papersDir, pdfFile)
  }

  return {
    async load() {
      let raw: string
      try {
        raw = await readFile(libraryPath, 'utf8')
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
        const seeded = await createSeedLibrary(papersDir, seed)
        await writeAtomically(seeded)
        return seeded
      }
      return Library.parse(JSON.parse(raw))
    },

    save(raw) {
      const library = Library.parse(raw)
      writes = writes.then(() => writeAtomically(library))
      return writes
    },

    async importPdf(sourcePath) {
      await mkdir(papersDir, { recursive: true })
      const bytes = await readFile(sourcePath)
      const doc = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false })
      const fallbackTitle = basename(sourcePath, extname(sourcePath)).replace(/[_-]+/g, ' ')
      const title = doc.getTitle()?.trim() || fallbackTitle
      const authors = (doc.getAuthor() ?? '')
        .split(/[;,]| and /)
        .map((a) => a.trim())
        .filter((a) => a.length > 0)
      const pdfFile = `${nanoid(12)}.pdf`
      await copyFile(sourcePath, join(papersDir, pdfFile))
      return ImportedPdf.parse({
        pdfFile,
        title,
        authors,
        pageCount: doc.getPageCount(),
        year: doc.getCreationDate()?.getFullYear() ?? null
      })
    },

    async readPdf(pdfFile) {
      return new Uint8Array(await readFile(resolvePdf(pdfFile)))
    },

    async deletePdf(pdfFile) {
      await rm(resolvePdf(pdfFile), { force: true })
    },

    flush() {
      return writes.catch(() => undefined)
    }
  }
}

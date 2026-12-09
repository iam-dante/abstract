import { copyFile, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { basename, extname, join } from 'node:path'
import { PDFDocument } from 'pdf-lib'
import { nanoid } from 'nanoid'
import { ImportedPdf, Library } from '@shared/schema'
import { createSeedLibrary, type SeedKind } from './seed'
import { frontMatterFromLines, isPlaceholderAuthor, isPlaceholderTitle, readFirstPageLines } from './frontMatter'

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
      const library = Library.parse(JSON.parse(raw))
      const repaired = await repairImportedTitles(library, papersDir)
      if (repaired !== library) await writeAtomically(repaired)
      return repaired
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
      // A scanned PDF has no text layer, and a broken one may not parse; both still import.
      const printed = await readFirstPageLines(new Uint8Array(bytes)).then(frontMatterFromLines, () => null)
      const metaTitle = doc.getTitle()?.trim() ?? ''
      const title = (isPlaceholderTitle(metaTitle) ? null : metaTitle) || printed?.title || metaTitle || fallbackTitle
      const metaAuthors = (doc.getAuthor() ?? '')
        .split(/[;,]| and /)
        .map((a) => a.trim())
        .filter((a) => a.length > 0 && !isPlaceholderAuthor(a))
      const authors = metaAuthors.length > 0 ? metaAuthors : (printed?.authors ?? [])
      const pdfFile = `${nanoid(12)}.pdf`
      await copyFile(sourcePath, join(papersDir, pdfFile))
      return ImportedPdf.parse({
        pdfFile,
        title,
        authors,
        pageCount: doc.getPageCount(),
        year: doc.getCreationDate()?.getFullYear() ?? null,
        abstract: printed?.abstract ?? ''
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

/**
 * Papers imported before titles were read from the first page kept their file name as the
 * title ("2305.18355v2"). Fills in title, authors and abstract for those, once. The cite key
 * is left alone, since drafts may already cite it. Returns the same object when nothing changed.
 */
export async function repairImportedTitles(library: Library, papersDir: string): Promise<Library> {
  let changed = false
  const papers = await Promise.all(
    library.papers.map(async (paper) => {
      if (paper.pdfFile === null || !isPlaceholderTitle(paper.title) || paper.authors.length > 0) return paper
      const printed = await readFile(join(papersDir, basename(paper.pdfFile)))
        .then((bytes) => readFirstPageLines(new Uint8Array(bytes)))
        .then(frontMatterFromLines, () => null)
      const title = printed?.title
      if (printed == null || title == null) return paper
      changed = true
      return { ...paper, title, authors: printed.authors, abstract: paper.abstract || printed.abstract }
    })
  )
  return changed ? { ...library, papers } : library
}

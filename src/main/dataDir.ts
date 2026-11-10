import { cpSync, existsSync, mkdirSync, renameSync, rmSync } from 'node:fs'
import { dirname, join } from 'node:path'

/**
 * The library lives in a visible folder in the user's Documents, outside the app's own
 * support folder. Uninstalling the app (or an uninstaller that wipes Application Support /
 * %APPDATA%) leaves it alone, so a reinstalled app finds the same library on first start.
 */
export function libraryFolder(documentsDir: string): string {
  return join(documentsDir, 'Abstract')
}

/** Folders that held the library in older versions, newest first. */
export function legacyFolders(userDataDir: string, appDataDir: string): string[] {
  return [join(userDataDir, 'library'), join(appDataDir, 'Pyra', 'library')]
}

const hasLibrary = (dir: string): boolean => existsSync(join(dir, 'library.json'))

/**
 * Returns the folder to use. If the new folder has no library yet but an old location does,
 * the old library is moved there first. The move never loses data: on any failure the
 * old folder stays in place and is used as is.
 */
export function resolveDataRoot(target: string, legacy: string[]): string {
  if (hasLibrary(target)) return target
  const source = legacy.find(hasLibrary)
  if (source === undefined) return target
  try {
    mkdirSync(dirname(target), { recursive: true })
    if (!existsSync(target)) {
      try {
        renameSync(source, target)
        return target
      } catch {
        // Different volume or the rename was refused. Fall back to copying.
      }
    }
    // Compile output in builds/ is a cache and is rebuilt on demand.
    cpSync(source, target, { recursive: true, errorOnExist: false, force: false, filter: (src) => src !== join(source, 'builds') })
    if (!hasLibrary(target)) throw new Error('library.json did not arrive in the new folder')
    rmSync(source, { recursive: true, force: true })
    return target
  } catch (error) {
    console.error(`could not move the library from ${source} to ${target}; using the old folder`, error)
    return source
  }
}

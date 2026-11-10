import { execFile, spawn } from 'node:child_process'
import { access, copyFile, mkdir, readFile, readdir, realpath, rm, writeFile } from 'node:fs/promises'
import { constants } from 'node:fs'
import { homedir } from 'node:os'
import { basename, delimiter, dirname, extname, join, relative, resolve } from 'node:path'
import { promisify } from 'node:util'
import { gunzipSync } from 'node:zlib'
import { parseCompileOutput, type CompileResult, type EngineInfo } from '@shared/compile'
import { parseSynctex, type SyncData } from '@shared/synctex'
import type { Draft, DraftAsset } from '@shared/schema'

const run = promisify(execFile)
const COMPILE_TIMEOUT_MS = 180_000
export const IMAGE_EXTENSIONS = ['png', 'jpg', 'jpeg', 'gif', 'pdf', 'svg', 'eps', 'webp']

const searchDirs = (): string[] => [
  ...(process.env.PATH ?? '').split(delimiter),
  '/opt/homebrew/bin',
  '/usr/local/bin',
  join(homedir(), '.cargo', 'bin'),
  '/Library/TeX/texbin',
  '/usr/bin',
  '/usr/texbin'
].filter((d) => d !== '')

async function findBinary(name: string): Promise<string | null> {
  const exe = process.platform === 'win32' ? `${name}.exe` : name
  for (const dir of searchDirs()) {
    const candidate = join(dir, exe)
    try {
      await access(candidate, constants.X_OK)
      return candidate
    } catch {
      continue
    }
  }
  return null
}

export function safeRelative(root: string, path: string): string {
  const full = resolve(root, path)
  const rel = relative(root, full)
  if (rel === '' || rel.startsWith('..') || resolve(root, rel) !== full) throw new Error(`refusing to touch a path outside the draft: ${path}`)
  return full
}

async function readSynctex(path: string, src: string): Promise<SyncData | null> {
  try {
    const text = gunzipSync(await readFile(path)).toString('utf8')
    // The engine may write the real path of a folder reached through a symlink (/var is /private/var on macOS).
    const roots = [...new Set([resolve(src), await realpath(src).catch(() => resolve(src))])]
    return parseSynctex(text, (raw) => {
      for (const root of roots) {
        const rel = relative(root, resolve(root, raw))
        if (rel !== '' && !rel.startsWith('..')) return rel.split('\\').join('/')
      }
      return null
    })
  } catch {
    return null
  }
}

export function createLatexService(dataRoot: string) {
  let engine: Promise<EngineInfo> | null = null
  const running = new Map<string, Promise<CompileResult>>()
  const pending = new Map<string, { draft: Draft; bib: string; resolve: (r: CompileResult) => void; reject: (error: unknown) => void }>()

  const draftDir = (id: string): string => join(dataRoot, 'drafts', id)
  const buildDir = (id: string): string => join(dataRoot, 'builds', id)

  const detect = (): Promise<EngineInfo> => {
    engine ??= (async (): Promise<EngineInfo> => {
      const tectonic = await findBinary('tectonic')
      if (tectonic !== null) {
        const { stdout } = await run(tectonic, ['--version']).catch(() => ({ stdout: 'tectonic' }))
        return { name: 'tectonic', path: tectonic, version: stdout.trim() }
      }
      const latexmk = await findBinary('latexmk')
      if (latexmk !== null) {
        const { stdout } = await run(latexmk, ['-v']).catch(() => ({ stdout: 'latexmk' }))
        return { name: 'latexmk', path: latexmk, version: stdout.split('\n').find((l) => l.trim() !== '')?.trim() ?? 'latexmk' }
      }
      return null
    })()
    return engine
  }

  const writeAsset = async (draftId: string, folder: string, rawStem: string, ext: string, bytes: Uint8Array): Promise<DraftAsset> => {
    const dir = join(draftDir(draftId), folder)
    await mkdir(dir, { recursive: true })
    const existing = new Set(await readdir(dir).catch(() => [] as string[]))
    const stem = rawStem.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'image'
    let name = `${stem}.${ext}`
    for (let n = 2; existing.has(name); n++) name = `${stem}-${n}.${ext}`
    await writeFile(join(dir, name), bytes)
    return { path: `${folder}/${name}`, size: bytes.byteLength, addedAt: Date.now() }
  }

  const mainFile = (draft: Draft): string => draft.files.find((f) => f.path === 'main.tex')?.path ?? draft.files.find((f) => /\\documentclass/.test(f.content))?.path ?? draft.files[0]?.path ?? 'main.tex'

  const compileNow = async (draft: Draft, bib: string): Promise<CompileResult> => {
    const info = await detect()
    if (info === null) return { kind: 'no-engine' }
    const started = Date.now()
    const src = join(buildDir(draft.id), 'src')
    const out = join(buildDir(draft.id), 'out')
    await rm(src, { recursive: true, force: true })
    await mkdir(src, { recursive: true })
    await mkdir(out, { recursive: true })
    for (const file of draft.files) {
      const dest = safeRelative(src, file.path)
      await mkdir(dirname(dest), { recursive: true })
      await writeFile(dest, file.content)
    }
    if (!draft.files.some((f) => f.path === 'references.bib')) await writeFile(join(src, 'references.bib'), bib)
    for (const asset of draft.assets) {
      const from = safeRelative(draftDir(draft.id), asset.path)
      const to = safeRelative(src, asset.path)
      await mkdir(dirname(to), { recursive: true })
      await copyFile(from, to)
    }

    const main = mainFile(draft)
    const pdfName = `${basename(main, extname(main))}.pdf`
    const stem = basename(main, extname(main))
    await rm(join(out, pdfName), { force: true })
    await rm(join(out, `${stem}.synctex.gz`), { force: true })
    const args =
      info.name === 'tectonic'
        ? ['-X', 'compile', main, '--keep-logs', '--synctex', '--outdir', out]
        : ['-pdf', '-interaction=nonstopmode', '-file-line-error', '-halt-on-error', '-synctex=1', `-outdir=${out}`, main]
    const env = { ...process.env, PATH: [dirname(info.path), '/Library/TeX/texbin', process.env.PATH ?? ''].join(delimiter) }

    const processResult = await new Promise<{ output: string; code: number | null; signal: NodeJS.Signals | null }>((done) => {
      let text = ''
      const child = spawn(info.path, args, { cwd: src, env })
      const timer = setTimeout(() => {
        text += '\nerror: Compiling took longer than 3 minutes and was stopped.'
        child.kill()
      }, COMPILE_TIMEOUT_MS)
      child.stdout.on('data', (d: Buffer) => (text += d.toString()))
      child.stderr.on('data', (d: Buffer) => (text += d.toString()))
      child.on('error', (e) => {
        clearTimeout(timer)
        done({ output: `${text}\nerror: ${e.message}`, code: null, signal: null })
      })
      child.on('close', (code, signal) => {
        clearTimeout(timer)
        done({ output: text, code, signal })
      })
    })

    const log = await readFile(join(out, `${basename(main, extname(main))}.log`), 'utf8').catch(() => '')
    const output = `${processResult.output}\n${log}`.trim()
    const issues = parseCompileOutput(output)
    const durationMs = Date.now() - started
    if (processResult.code !== 0 || issues.some((i) => i.severity === 'error')) {
      if (!issues.some((i) => i.severity === 'error')) issues.unshift({ severity: 'error', file: null, line: null, message: processResult.signal === null ? `LaTeX exited with code ${processResult.code ?? 'unknown'}.` : `LaTeX was stopped (${processResult.signal}).`, hint: 'Open the full log below for details.' })
      return { kind: 'failed', issues, log: output, durationMs, engine: info.name }
    }
    try {
      const pdf = new Uint8Array(await readFile(join(out, pdfName)))
      return { kind: 'ok', pdf, issues, log: output, durationMs, engine: info.name, synctex: await readSynctex(join(out, `${stem}.synctex.gz`), src) }
    } catch {
      if (!issues.some((i) => i.severity === 'error')) issues.unshift({ severity: 'error', file: null, line: null, message: 'No PDF was produced.', hint: 'Open the full log below to see what the engine reported.' })
      return { kind: 'failed', issues, log: output, durationMs, engine: info.name }
    }
  }

  return {
    engine: detect,

    redetect(): Promise<EngineInfo> {
      engine = null
      return detect()
    },

    compile(draft: Draft, bib: string): Promise<CompileResult> {
      const active = running.get(draft.id)
      if (active !== undefined) {
        return new Promise((resolveResult, reject) => {
          pending.get(draft.id)?.resolve({ kind: 'failed', issues: [], log: 'superseded', durationMs: 0, engine: 'tectonic' })
          pending.set(draft.id, { draft, bib, resolve: resolveResult, reject })
        })
      }
      const job = compileNow(draft, bib).finally(() => {
        running.delete(draft.id)
        const next = pending.get(draft.id)
        if (next !== undefined) {
          pending.delete(draft.id)
          void this.compile(next.draft, next.bib).then(next.resolve, next.reject)
        }
      })
      running.set(draft.id, job)
      return job
    },

    async importAssets(draftId: string, paths: string[], folder = 'figures'): Promise<DraftAsset[]> {
      const added: DraftAsset[] = []
      for (const path of paths) {
        const ext = extname(path).slice(1).toLowerCase()
        if (!IMAGE_EXTENSIONS.includes(ext)) continue
        added.push(await writeAsset(draftId, folder, basename(path, extname(path)), ext, await readFile(path)))
      }
      return added
    },

    saveAssetBytes(draftId: string, bytes: Uint8Array, ext: string, stem = 'pasted'): Promise<DraftAsset> {
      const clean = ext.toLowerCase()
      if (!IMAGE_EXTENSIONS.includes(clean)) throw new Error(`.${ext} images are not supported`)
      return writeAsset(draftId, 'figures', stem, clean, bytes)
    },

    /** Removes a draft's images and compile output. Used when a draft is deleted forever. */
    async deleteDraftFiles(draftId: string): Promise<void> {
      if (!/^[\w-]+$/.test(draftId)) throw new Error('bad draft id')
      await rm(draftDir(draftId), { recursive: true, force: true })
      await rm(buildDir(draftId), { recursive: true, force: true })
    },

    async deleteAsset(draftId: string, path: string): Promise<void> {
      await rm(safeRelative(draftDir(draftId), path), { force: true })
    },

    assetFile(draftId: string, path: string): string {
      if (!/^[\w-]+$/.test(draftId)) throw new Error('bad draft id')
      return safeRelative(draftDir(draftId), path)
    },

    async exportAssets(draftId: string, assets: readonly DraftAsset[], target: string): Promise<void> {
      for (const asset of assets) {
        const to = safeRelative(target, asset.path)
        await mkdir(dirname(to), { recursive: true })
        await copyFile(safeRelative(draftDir(draftId), asset.path), to).catch(() => undefined)
      }
    }
  }
}

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { clsx } from 'clsx'
import CodeMirror, { type ReactCodeMirrorRef } from '@uiw/react-codemirror'
import { StreamLanguage } from '@codemirror/language'
import { stex } from '@codemirror/legacy-modes/mode/stex'
import { EditorView } from '@codemirror/view'
import {
  AlertTriangle,
  Bold,
  BookMarked,
  Check,
  ChevronDown,
  ChevronLeft,
  CircleAlert,
  Copy,
  Download,
  FilePlus2,
  FileText,
  FolderClosed,
  Heading,
  ImagePlus,
  Italic,
  Link2,
  List,
  ListOrdered,
  Loader2,
  LocateFixed,
  Minus,
  MoreHorizontal,
  Plus,
  Play,
  Scissors,
  Quote,
  RefreshCw,
  Sigma,
  Superscript,
  Table,
  Trash2
} from 'lucide-react'
import { bibtexFor } from '@shared/bibtex'
import type { CompileIssue, CompileResult, EngineInfo } from '@shared/compile'
import { formatAuthors } from '@shared/library'
import type { Draft, DraftAsset, DraftId, Paper } from '@shared/schema'
import { pageStarts, pdfSpotFor, sourceAt, type PdfSpot, type SyncData } from '@shared/synctex'
import { BIBLIOGRAPHY_SLOT, findDraftFile, renderLatexPreview } from '@/lib/latex'
import { findProblems, latexExtensions, setPageBreaks, type PageBreak } from '@/lib/latexEditor'
import { packageInsertion } from '@/lib/latexPackages'
import { rankPapers } from '@/lib/citeSearch'
import { useResolvedTheme } from '@/lib/theme'
import { useLibrary, useStore } from '@/state/store'
import { EquationBuilder } from '@/components/EquationBuilder'
import { PdfPreview, type PdfPreviewHandle, type PdfZoom } from '@/components/PdfPreview'
import { PagedPreview, usePageLayout, type PagedPreviewHandle } from '@/components/PagedPreview'
import { PanelResizer } from '@/components/PanelResizer'
import { ContextMenu, type MenuAnchor } from '@/components/Menu'
import { TopBar } from '@/components/TopBar'
import { Button, IconButton, Kbd, Modal, Toggle, inputClass } from '@/components/ui'

export function DraftView({ draftId }: { draftId: DraftId }): ReactNode {
  const draft = useLibrary().drafts.find((d) => d.id === draftId)
  if (draft === undefined) return <div className="flex flex-1 items-center justify-center text-fg-muted">This draft no longer exists.</div>
  return <DraftEditor key={draft.id} draft={draft} />
}

type Tab = 'preview' | 'pdf' | 'problems' | 'guide'
type Compile = { running: boolean; result: CompileResult | null; pdf: Uint8Array | null; sync: SyncData | null; resultSource: string | null; pdfSource: string | null }
type FileId = Draft['files'][number]['id']

const IMAGE_FILE = /\.(png|jpe?g|gif|pdf|svg|webp|eps)$/i
const PREF_AUTO = 'abstract.autoCompile'
const PREF_WIDTH = 'abstract.draftPaneWidth'
const ZOOM_STEPS = [0.5, 0.67, 0.75, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2]
const compileSource = (draft: Draft, bib: string): string => JSON.stringify([draft.files.map((f) => [f.path, f.content]), draft.assets.map((a) => [a.path, a.addedAt]), bib])

/** Returns `value`, updated only after it has stopped changing for `ms`. */
function useSettled<T>(value: T, ms: number): T {
  const [settled, setSettled] = useState(value)
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), ms)
    return () => clearTimeout(timer)
  }, [value, ms])
  return settled
}

const escapeHtml = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

function referencesHtml(references: Array<{ key: string; paper: Paper | undefined }>): string {
  if (references.length === 0) return ''
  const items = references
    .map(({ key, paper }, i) => {
      const text = paper === undefined ? `<span class="tex-unknown">Unknown key “${escapeHtml(key)}”</span>` : escapeHtml(`${formatAuthors(paper.authors, 6)}. ${paper.title}. ${paper.venue}${paper.venue !== '' ? ',' : ''} ${paper.year ?? ''}`.replace(/[, ]+$/, '') + '.')
      return `<li><span class="tex-bib-label">[${i + 1}]</span><span>${text}</span></li>`
    })
    .join('')
  return `<section class="tex-references"><h3>References</h3><ol>${items}</ol></section>`
}

const SNIPPETS: Array<{ code: string; meaning: string; insert: string }> = [
  { code: '\\section{Title}', meaning: 'Numbered section', insert: '\\section{Title}\n' },
  { code: '\\textbf{…} / \\emph{…}', meaning: 'Bold / italic (⌘B, ⌘I)', insert: '\\textbf{bold}' },
  { code: '@name + Enter', meaning: 'Cite a paper from your library', insert: '@' },
  { code: '$x^2$', meaning: 'Inline math', insert: '$x^2$' },
  { code: '\\begin{equation}', meaning: 'Numbered equation (⌘E)', insert: '\\begin{equation}\n  x^2\n  \\label{eq:name}\n\\end{equation}\n' },
  { code: '\\label{x} … \\ref{x}', meaning: 'Name something, then refer to it', insert: '\\ref{}' },
  { code: '\\begin{itemize}', meaning: 'Bullet list', insert: '\\begin{itemize}\n  \\item \n\\end{itemize}\n' },
  { code: '\\begin{enumerate}', meaning: 'Numbered list', insert: '\\begin{enumerate}\n  \\item \n\\end{enumerate}\n' },
  { code: '\\footnote{…}', meaning: 'Footnote', insert: '\\footnote{}' },
  { code: '\\href{url}{text}', meaning: 'Link', insert: '\\href{https://}{text}' },
  { code: '% comment', meaning: 'Hidden note (⌘/)', insert: '% ' },
  { code: '\\newpage', meaning: 'Start the next page (or column in a two-column paper)', insert: '\n\\newpage\n' },
  { code: '\\clearpage', meaning: 'Place pending figures and tables, then start a new page', insert: '\n\\clearpage\n' },
  { code: '\\\\', meaning: 'Line break', insert: '\\\\\n' }
]

const figureSnippet = (path: string): string => {
  const name = path.replace(/^.*\//, '').replace(/\.[^.]+$/, '')
  return `\\begin{figure}[ht]\n  \\centering\n  \\includegraphics[width=0.8\\linewidth]{${path}}\n  \\caption{Describe the figure.}\n  \\label{fig:${name}}\n\\end{figure}\n`
}

function DraftEditor({ draft }: { draft: Draft }): ReactNode {
  const library = useLibrary()
  const back = useStore((s) => s.back)
  const updateFile = useStore((s) => s.updateDraftFile)
  const addFile = useStore((s) => s.addDraftFile)
  const renameFile = useStore((s) => s.renameDraftFile)
  const deleteFile = useStore((s) => s.deleteDraftFile)
  const addAssets = useStore((s) => s.addDraftAssets)
  const removeAsset = useStore((s) => s.removeDraftAsset)
  const renameDraft = useStore((s) => s.renameDraft)
  const trashDraft = useStore((s) => s.trashDraft)
  const openDialog = useStore((s) => s.openDialog)
  const notify = useStore((s) => s.notify)
  const theme = useResolvedTheme()
  const editor = useRef<ReactCodeMirrorRef>(null)

  const [fileId, setFileId] = useState<FileId | undefined>(draft.files.find((f) => f.path !== 'main.tex' && f.path.endsWith('.tex'))?.id ?? draft.files[0]?.id)
  const [tab, setTab] = useState<Tab>('preview')
  const [equationOpen, setEquationOpen] = useState(false)
  const [tableOpen, setTableOpen] = useState(false)
  const [newFile, setNewFile] = useState<string | null>(null)
  const [renaming, setRenaming] = useState<FileId | null>(null)
  const [fileMenu, setFileMenu] = useState<{ id: FileId; anchor: MenuAnchor } | null>(null)
  const [exportMenu, setExportMenu] = useState<MenuAnchor | null>(null)
  const [headingMenu, setHeadingMenu] = useState<MenuAnchor | null>(null)
  const [engine, setEngine] = useState<EngineInfo | undefined>(undefined)
  const [compile, setCompile] = useState<Compile>({ running: false, result: null, pdf: null, sync: null, resultSource: null, pdfSource: null })
  const compileRequest = useRef(0)
  const autoCompileTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const [previewZoom, setPreviewZoom] = useState<PdfZoom>('fit')
  const [pdfZoom, setPdfZoom] = useState<PdfZoom>('fit')
  const [viewPage, setViewPage] = useState(1)
  const [pdfPages, setPdfPages] = useState(0)
  const [cursor, setCursor] = useState({ line: 1, col: 1 })
  const [printing, setPrinting] = useState(false)
  const paged = useRef<PagedPreviewHandle>(null)
  const pdfView = useRef<PdfPreviewHandle>(null)
  const [autoCompile, setAutoCompile] = useState(() => localStorage.getItem(PREF_AUTO) !== 'off')
  const [paneWidth, setPaneWidth] = useState(() => Number(localStorage.getItem(PREF_WIDTH) ?? 0) || Math.round(window.innerWidth * 0.36))
  const [dropping, setDropping] = useState(false)
  const pendingJump = useRef<number | null>(null)

  const file = draft.files.find((f) => f.id === fileId) ?? draft.files[0]
  const bib = useMemo(() => bibtexFor(library.papers, draft.files.map((f) => f.content)), [library.papers, draft.files])
  const source = useMemo(() => compileSource(draft, bib), [draft.files, draft.assets, bib])
  const pdfCurrent = compile.pdfSource === source
  const knownKeys = useMemo(() => new Set(library.papers.map((p) => p.citeKey)), [library.papers])
  const assetUrl = useCallback(
    (path: string): string | null => {
      const asset = draft.assets.find((a) => a.path === path || a.path.replace(/\.[^.]+$/, '') === path)
      return asset === undefined ? null : `abstract-asset://${draft.id}/${asset.path.split('/').map(encodeURIComponent).join('/')}?v=${asset.addedAt}`
    },
    [draft.assets, draft.id]
  )
  const citeInfo = useCallback(
    (key: string) => {
      const paper = library.papers.find((p) => p.citeKey === key)
      return paper === undefined ? null : { author: formatAuthors(paper.authors, 2).replace(/, ([^,]+)$/, ' and $1'), year: paper.year === null || paper.year === undefined ? '' : String(paper.year) }
    },
    [library.papers]
  )
  const preview = useMemo(() => renderLatexPreview({ entry: 'main.tex', files: draft.files, knownKeys, assetUrl, sourceMap: true, citeInfo }), [draft.files, knownKeys, assetUrl, citeInfo])
  const labels = useMemo(() => Object.keys(preview.labels), [preview.labels])

  // Pages are laid out a moment after typing stops, so typing stays fast in long papers.
  const settled = useSettled(preview, 150)
  const references = settled.citations.map((key) => ({ key, paper: library.papers.find((p) => p.citeKey === key) }))
  const refsHtml = referencesHtml(references)
  const pagedHtml = settled.html.includes(BIBLIOGRAPHY_SLOT) ? settled.html.replace(BIBLIOGRAPHY_SLOT, refsHtml) : settled.bibliography ? settled.html : settled.html + refsHtml
  const setupKey = JSON.stringify(settled.page)
  const setup = useMemo(() => settled.page, [setupKey])
  const layout = usePageLayout(pagedHtml, setup)
  const markPage = useMemo(() => new Map(layout.marks.map((m) => [m.id, m.page])), [layout.marks])
  const issues = useMemo(() => (compile.resultSource === source && compile.result !== null && compile.result.kind !== 'no-engine' ? compile.result.issues : []), [compile.result, compile.resultSource, source])

  const live = useRef({ labels, assets: draft.assets.map((a) => a.path), issues, path: file?.path ?? '', knownKeys })
  live.current = { labels, assets: draft.assets.map((a) => a.path), issues, path: file?.path ?? '', knownKeys }
  const compileRef = useRef<() => void>(() => undefined)
  const cursorRef = useRef(setCursor)

  const extensions = useMemo(
    () => [
      StreamLanguage.define(stex),
      EditorView.lineWrapping,
      ...latexExtensions({
        papers: library.papers,
        labels: () => live.current.labels,
        assets: () => live.current.assets,
        issues: () => live.current.issues,
        currentPath: () => live.current.path,
        knownKeys: () => live.current.knownKeys,
        onCompile: () => compileRef.current(),
        onEquation: () => setEquationOpen(true)
      }),
      EditorView.updateListener.of((u) => {
        if (!u.selectionSet && !u.docChanged) return
        const head = u.state.selection.main.head
        const line = u.state.doc.lineAt(head)
        cursorRef.current({ line: line.number, col: head - line.from + 1 })
      })
    ],
    [library.papers]
  )

  // Where each page starts, from what you are looking at: the compiled PDF on the PDF tab, otherwise the live preview.
  const usePdfPages = tab === 'pdf' && pdfCurrent && compile.sync !== null
  const pageBreaks = useMemo((): PageBreak[] => {
    const path = file?.path ?? ''
    if (usePdfPages && compile.sync !== null) return pageStarts(compile.sync, path)
    const breaks: PageBreak[] = []
    let page = 0
    for (const m of layout.marks) {
      const mark = settled.marks[m.id]
      if (mark === undefined || mark.file !== path || m.page <= page) continue
      page = m.page
      breaks.push({ line: mark.line, page })
    }
    return breaks
  }, [usePdfPages, compile.sync, layout.marks, settled.marks, file?.path])
  const pageCount = usePdfPages ? (compile.sync?.pages ?? pdfPages) : layout.pages

  const pushBreaks = useCallback((v: EditorView | undefined) => v?.dispatch({ effects: setPageBreaks.of(pageBreaks) }), [pageBreaks])
  useEffect(() => pushBreaks(editor.current?.view), [pushBreaks])

  /** The page that shows a given source line. */
  const pageOfLine = (path: string, line: number): number | null => {
    if (usePdfPages && compile.sync !== null) return pdfSpotFor(compile.sync, { file: path, line })?.page ?? null
    let best: { line: number; id: number } | null = null
    for (const [id, m] of settled.marks.entries()) if (m.file === path && m.line <= line && (best === null || m.line >= best.line) && markPage.has(id)) best = { line: m.line, id }
    return best === null ? null : (markPage.get(best.id) ?? null)
  }
  const cursorPage = file === undefined ? null : pageOfLine(file.path, cursor.line)

  /** Go to PDF location: show the cursor's line in the preview or the PDF. */
  const revealCursor = (): void => {
    if (file === undefined) return
    if (tab === 'pdf' && !pdfCurrent) return notify('The PDF is from an earlier version. Compile to update its page locations.')
    if (tab === 'pdf' && compile.sync !== null) {
      const spot = pdfSpotFor(compile.sync, { file: file.path, line: cursor.line })
      if (spot !== null) pdfView.current?.reveal(spot)
      else notify('This line is not in the compiled PDF yet. Compile to update it.')
      return
    }
    if (tab !== 'preview') setTab('preview')
    let best: { line: number; id: number } | null = null
    for (const [id, m] of settled.marks.entries()) if (m.file === file.path && m.line <= cursor.line && (best === null || m.line >= best.line) && markPage.has(id)) best = { line: m.line, id }
    if (best === null) return notify('This line does not appear in the preview. Is the file included with \\input?')
    const id = best.id
    setTimeout(() => paged.current?.reveal(id), tab === 'preview' ? 0 : 60)
  }

  /** Go to code location: from a spot in the PDF back to the source line. */
  const onPdfInverse = (spot: PdfSpot): void => {
    if (!pdfCurrent) return notify('The PDF is from an earlier version. Compile to update its code locations.')
    if (compile.sync === null) return notify('Compile again to enable jumping from the PDF to the source.')
    const target = sourceAt(compile.sync, spot)
    if (target !== null) jumpTo(target.file, target.line)
  }

  const lintProblems = useMemo(
    () =>
      draft.files
        .filter((f) => f.path.endsWith('.tex'))
        .flatMap((f) =>
          findProblems(f.content, { knownKeys, labels: new Set(labels), assets: draft.assets.map((a) => a.path) }).map((p) => ({
            file: f.path,
            line: f.content.slice(0, p.from).split('\n').length,
            severity: p.severity,
            message: p.message
          }))
        ),
    [draft.files, draft.assets, knownKeys, labels]
  )

  const view = (): EditorView | undefined => editor.current?.view

  const ensureSnippetPackages = (snippet: string): void => {
    const main = draft.files.find((f) => f.path === 'main.tex') ?? draft.files.find((f) => /\\documentclass/.test(f.content))
    if (main === undefined) return
    const v = view()
    const content = main.id === file?.id && v !== undefined ? v.state.doc.toString() : main.content
    const edit = packageInsertion(content, snippet)
    if (edit === null) return
    if (main.id === file?.id && v !== undefined) v.dispatch({ changes: edit })
    else updateFile(draft.id, main.id, content.slice(0, edit.from) + edit.insert + content.slice(edit.from))
  }

  const insert = (text: string, wrap?: [string, string]): void => {
    const v = view()
    if (v === undefined) return
    ensureSnippetPackages(wrap === undefined ? text : `${wrap[0]}${text}${wrap[1]}`)
    const { from, to } = v.state.selection.main
    const selected = v.state.sliceDoc(from, to)
    const content = wrap === undefined ? text : `${wrap[0]}${selected || text}${wrap[1]}`
    const anchor = wrap !== undefined && selected === '' ? from + wrap[0].length : from + content.length
    const head = wrap !== undefined && selected === '' ? anchor + text.length : anchor
    v.dispatch({ changes: { from, to, insert: content }, selection: { anchor, head } })
    v.focus()
  }

  const clampIntoBody = (v: EditorView): void => {
    const doc = v.state.doc.toString()
    const end = doc.search(/\\(?:nocite\{\*\}|bibliographystyle\{|bibliography\{|printbibliography)|\\end\{document\}/)
    const { from } = v.state.selection.main
    if (end !== -1 && from > end) v.dispatch({ selection: { anchor: end } })
  }

  const insertBlock = (text: string): void => {
    const v = view()
    if (v === undefined) return
    clampIntoBody(v)
    const { from } = v.state.selection.main
    const line = v.state.doc.lineAt(from)
    const atLineStart = from === line.from
    insert(`${atLineStart ? '' : '\n'}${text}`)
  }

  const jumpTo = (path: string | null, line: number | null): void => {
    const target = path === null ? file : findDraftFile(draft.files, path)
    if (target === undefined) return
    pendingJump.current = line
    if (target.id !== file?.id) setFileId(target.id)
    else applyJump()
  }

  const applyJump = (): void => {
    const v = view()
    const line = pendingJump.current
    pendingJump.current = null
    if (v === undefined || line === null) return
    const target = v.state.doc.line(Math.min(Math.max(1, line), v.state.doc.lines))
    v.dispatch({ selection: { anchor: target.from, head: target.to }, effects: EditorView.scrollIntoView(target.from, { y: 'center' }) })
    v.focus()
  }

  useEffect(() => {
    if (pendingJump.current !== null) setTimeout(applyJump, 30)
  })

  const runCompile = useCallback(async (explicit = false): Promise<CompileResult | null> => {
    clearTimeout(autoCompileTimer.current)
    const request = ++compileRequest.current
    setCompile((c) => ({ ...c, running: true }))
    const current = useStore.getState().library?.drafts.find((d) => d.id === draft.id) ?? draft
    const bib = bibtexFor(library.papers, current.files.map((f) => f.content))
    const submittedSource = compileSource(current, bib)
    try {
      const result = await window.abstractApp.latexCompile(current, bib)
      if (result.kind === 'failed' && result.log === 'superseded') return null
      if (request !== compileRequest.current) return result
      setCompile((c) => ({ running: false, result, resultSource: submittedSource, pdf: result.kind === 'ok' ? result.pdf : c.pdf, sync: result.kind === 'ok' ? result.synctex : c.sync, pdfSource: result.kind === 'ok' ? submittedSource : c.pdfSource }))
      if (result.kind === 'no-engine') setEngine(null)
      if (result.kind === 'failed' && explicit) setTab('problems')
      if (result.kind === 'ok' && explicit) setTab((t) => (t === 'problems' ? 'pdf' : t))
      return result
    } catch (error) {
      if (request === compileRequest.current) {
        setCompile((c) => ({ ...c, running: false }))
        notify(`Compile failed: ${error instanceof Error ? error.message : String(error)}`)
      }
      return null
    }
  }, [draft, library.papers, notify])

  compileRef.current = () => {
    setTab((t) => (t === 'problems' ? t : 'pdf'))
    void runCompile(true)
  }

  useEffect(() => {
    void window.abstractApp.latexEngine().then(setEngine)
  }, [])

  const runLatestCompile = useRef(runCompile)
  runLatestCompile.current = runCompile
  useEffect(() => {
    if (!autoCompile || engine == null) return
    const timer = setTimeout(() => void runLatestCompile.current(), 2000)
    autoCompileTimer.current = timer
    return () => clearTimeout(timer)
  }, [source, autoCompile, engine])

  const importImages = async (paths?: string[], at?: number): Promise<void> => {
    try {
      const added = await window.abstractApp.draftImportImages(draft.id, paths)
      if (added.length === 0) {
        if (paths !== undefined) notify('Only PNG, JPG, GIF, SVG, WebP, PDF and EPS images can be added.')
        return
      }
      addAssets(draft.id, added)
      insertFigures(added, at)
    } catch (error) {
      notify(`Could not add image: ${error instanceof Error ? error.message : String(error)}`)
    }
  }

  const insertFigures = (assets: DraftAsset[], at?: number): void => {
    const v = view()
    if (v === undefined) return
    if (at !== undefined) v.dispatch({ selection: { anchor: v.state.doc.lineAt(at).to } })
    ensureSnippetPackages('\\includegraphics')
    clampIntoBody(v)
    const text = assets.map((a) => figureSnippet(a.path)).join('\n')
    const { from } = v.state.selection.main
    const line = v.state.doc.lineAt(from)
    const beforeEnd = /\\(?:nocite\{\*\}|bibliographystyle\{|bibliography\{|printbibliography)|\\end\{document\}/.test(line.text)
    const at2 = beforeEnd ? line.from : line.to
    const prefix = beforeEnd || line.text.trim() === '' ? '' : '\n\n'
    const suffix = beforeEnd ? '\n' : ''
    v.dispatch({ changes: { from: at2, insert: `${prefix}${text}${suffix}` }, selection: { anchor: at2 + prefix.length + text.length } })
    v.focus()
    notify(`Added ${assets.length === 1 ? assets[0]?.path ?? 'image' : `${assets.length} images`}`)
  }

  const onDrop = (e: React.DragEvent): void => {
    setDropping(false)
    const files = [...e.dataTransfer.files].filter((f) => IMAGE_FILE.test(f.name))
    if (files.length === 0) return
    e.preventDefault()
    e.stopPropagation()
    const pos = view()?.posAtCoords({ x: e.clientX, y: e.clientY }) ?? undefined
    void importImages(files.map((f) => window.abstractApp.pathForFile(f)), pos)
  }

  const onPaste = (e: React.ClipboardEvent): void => {
    const item = [...e.clipboardData.items].find((i) => i.kind === 'file' && i.type.startsWith('image/'))
    const blob = item?.getAsFile()
    if (blob == null) return
    e.preventDefault()
    const ext = blob.type.split('/')[1]?.replace('jpeg', 'jpg').replace('svg+xml', 'svg') ?? 'png'
    void blob.arrayBuffer().then(async (buf) => {
      try {
        const asset = await window.abstractApp.draftSaveImage(draft.id, new Uint8Array(buf), ext, 'pasted')
        addAssets(draft.id, [asset])
        insertFigures([asset])
      } catch (error) {
        notify(`Could not paste image: ${error instanceof Error ? error.message : String(error)}`)
      }
    })
  }

  const exportProject = async (): Promise<void> => {
    const bib = bibtexFor(library.papers, draft.files.map((f) => f.content))
    try {
      const folder = await window.abstractApp.exportDraft(draft, bib)
      if (folder !== null) notify(`Exported to ${folder}`)
    } catch (error) {
      notify(`Export failed: ${error instanceof Error ? error.message : String(error)}`)
    }
  }

  const exportPdf = async (): Promise<void> => {
    if (engine == null) return exportPreviewPdf()
    const result = await runCompile()
    if (result === null) return
    if (result.kind === 'ok') {
      try {
        const saved = await window.abstractApp.savePdf(result.pdf, `${draft.title.replace(/[^\w\- ]+/g, '').trim() || 'draft'}.pdf`)
        if (saved !== null) notify(`Saved ${saved}`)
      } catch (error) {
        notify(`Could not save PDF: ${error instanceof Error ? error.message : String(error)}`)
      }
    } else if (result.kind === 'failed') {
      setTab('problems')
      notify('Fix the problems first, or use “PDF from live preview”.')
    } else {
      setEngine(null)
      await exportPreviewPdf()
    }
  }

  const exportPreviewPdf = async (): Promise<void> => {
    const name = `${draft.title.replace(/[^\w\- ]+/g, '').trim() || 'draft'} (preview).pdf`
    // Render every page into the print root, wait for images and fonts, then print.
    setPrinting(true)
    try {
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
      await document.fonts.ready
      const images = [...document.querySelectorAll<HTMLImageElement>('#print-root img')].filter((img) => !img.complete)
      await Promise.all(
        images.map(
          (img) =>
            new Promise((done) => {
              img.addEventListener('load', done, { once: true })
              img.addEventListener('error', done, { once: true })
            })
        )
      )
      const saved = await window.abstractApp.printPreview(name)
      if (saved !== null) notify(`Saved ${saved}`)
    } finally {
      setPrinting(false)
    }
  }

  const zoomControls = (zoom: PdfZoom, setZoom: (z: PdfZoom) => void, fitScale: number): ReactNode => {
    const current = zoom === 'fit' ? fitScale : zoom
    const step = (dir: 1 | -1): void => {
      const next = dir === 1 ? ZOOM_STEPS.find((z) => z > current + 0.01) : [...ZOOM_STEPS].reverse().find((z) => z < current - 0.01)
      if (next !== undefined) setZoom(next)
    }
    return (
      <div className="flex items-center gap-0.5">
        <IconButton label="Zoom out" onClick={() => step(-1)}>
          <Minus size={13} />
        </IconButton>
        <button type="button" onClick={() => setZoom(zoom === 'fit' ? 1 : 'fit')} title={zoom === 'fit' ? 'Actual size' : 'Fit to width'} className="h-6 min-w-[46px] rounded px-1 text-center text-[11.5px] text-fg-muted tabular-nums hover:bg-hover">
          {zoom === 'fit' ? 'Fit' : `${Math.round(current * 100)}%`}
        </button>
        <IconButton label="Zoom in" onClick={() => step(1)}>
          <Plus size={13} />
        </IconButton>
      </div>
    )
  }

  const pageIndicator = (count: number, onGo: (page: number) => void): ReactNode => <PageNavigation page={viewPage} count={count} onGo={onGo} />

  const previewFit = Math.max(0.3, (paneWidth - 52) / setup.width)
  const previewScale = previewZoom === 'fit' ? previewFit : previewZoom

  const folders = [...new Set(draft.files.map((f) => f.path.split('/').slice(0, -1).join('/')).filter((d) => d !== ''))]
  const errorCount = issues.filter((i) => i.severity === 'error').length + lintProblems.filter((p) => p.severity === 'error').length
  const problemCount = issues.length + lintProblems.length
  const printRoot = document.getElementById('print-root')

  const fileRow = (f: Draft['files'][number], name: string, indent: boolean): ReactNode =>
    renaming === f.id ? (
      <input
        key={f.id}
        autoFocus
        defaultValue={f.path}
        aria-label="File name"
        onFocus={(e) => e.currentTarget.setSelectionRange(f.path.lastIndexOf('/') + 1, f.path.lastIndexOf('.') > 0 ? f.path.lastIndexOf('.') : f.path.length)}
        onBlur={(e) => commitRename(f.id, e.currentTarget.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') commitRename(f.id, e.currentTarget.value)
          if (e.key === 'Escape') setRenaming(null)
        }}
        className="my-0.5 h-7 w-full rounded-md border border-accent bg-surface px-2 font-mono text-[12px] outline-none"
      />
    ) : (
      <div
        key={f.id}
        className="group relative"
        onContextMenu={(e) => {
          e.preventDefault()
          setFileMenu({ id: f.id, anchor: { x: e.clientX, y: e.clientY } })
        }}
      >
        <button
          type="button"
          onClick={() => setFileId(f.id)}
          className={clsx('flex h-7 w-full items-center gap-2 rounded-md px-2 pr-7 text-left text-[12.5px]', indent && 'pl-6', f.id === file?.id ? 'bg-hover font-medium text-fg' : 'text-fg-muted hover:bg-hover/70')}
        >
          {name.endsWith('.bib') ? <BookMarked size={13} /> : <FileText size={13} />}
          <span className="min-w-0 flex-1 truncate">{name}</span>
          {issues.some((i) => i.severity === 'error' && (i.file === f.path || `${i.file}.tex` === f.path)) && <CircleAlert size={12} className="text-red-500" aria-label="Has errors" />}
        </button>
        <button
          type="button"
          aria-label={`Options for ${f.path}`}
          onClick={(e) => {
            const box = e.currentTarget.getBoundingClientRect()
            setFileMenu({ id: f.id, anchor: { x: box.left, y: box.bottom + 4 } })
          }}
          className="absolute top-1/2 right-1 flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded text-fg-muted opacity-0 group-hover:opacity-100 hover:bg-hover focus-visible:opacity-100"
        >
          <MoreHorizontal size={12} />
        </button>
      </div>
    )

  function commitRename(id: FileId, value: string): void {
    setRenaming(null)
    const path = value.trim().replace(/^\/+/, '')
    const current = draft.files.find((f) => f.id === id)
    if (current === undefined || path === current.path) return
    if (!/\.(tex|bib)$/.test(path) || path.includes('..') || draft.files.some((f) => f.path === path)) {
      notify('Use a new name ending in .tex or .bib')
      return
    }
    renameFile(draft.id, id, path)
  }

  return (
    <div className="flex h-full min-w-0 flex-1">
      <aside className="flex w-[228px] shrink-0 flex-col border-r border-line bg-sidebar/60">
        <TopBar className="gap-1 px-2">
          <IconButton label="Back" className="no-drag" onClick={back}>
            <ChevronLeft size={16} />
          </IconButton>
          <div className="no-drag min-w-0 flex-1">
            <input
              aria-label="Draft title"
              defaultValue={draft.title}
              onBlur={(e) => e.currentTarget.value.trim() !== '' && e.currentTarget.value !== draft.title && renameDraft(draft.id, e.currentTarget.value.trim())}
              onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
              className="w-full truncate rounded bg-transparent px-1 text-[13px] font-semibold outline-none hover:bg-hover/60 focus:bg-hover/60"
            />
            <div className="px-1 text-[11px] text-fg-subtle">{preview.words.toLocaleString()} words · LaTeX</div>
          </div>
          <IconButton
            label="Move draft to trash"
            className="no-drag"
            onClick={() => {
              trashDraft(draft.id)
              notify(`Moved “${draft.title}” to trash`)
            }}
          >
            <Trash2 size={14} />
          </IconButton>
        </TopBar>
        <div className="scroll-thin flex-1 overflow-y-auto px-2 pb-3">
          <SideLabel
            action={
              <button type="button" aria-label="New file" title="New file" onClick={() => setNewFile('sections/new.tex')} className="rounded p-0.5 hover:bg-hover">
                <FilePlus2 size={12} />
              </button>
            }
          >
            Files
          </SideLabel>
          {draft.files.filter((f) => !f.path.includes('/')).map((f) => fileRow(f, f.path, false))}
          {folders.map((folder) => (
            <div key={folder}>
              <div className="flex h-7 items-center gap-2 px-2 text-[12.5px] text-fg-muted">
                <FolderClosed size={13} /> {folder}
              </div>
              {draft.files.filter((f) => f.path.startsWith(`${folder}/`)).map((f) => fileRow(f, f.path.slice(folder.length + 1), true))}
            </div>
          ))}
          {newFile !== null && (
            <input
              autoFocus
              aria-label="New file name"
              value={newFile}
              onFocus={(e) => e.currentTarget.setSelectionRange(newFile.lastIndexOf('/') + 1, newFile.lastIndexOf('.'))}
              onChange={(e) => setNewFile(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') setNewFile(null)
                if (e.key === 'Enter') {
                  const path = newFile.trim().replace(/^\/+/, '')
                  if (/\.(tex|bib)$/.test(path) && !draft.files.some((f) => f.path === path) && !path.includes('..')) {
                    const id = addFile(draft.id, path, path.endsWith('.tex') ? `\\section{${path.replace(/^.*\//, '').replace(/\.tex$/, '').replace(/[-_]/g, ' ')}}\n` : '')
                    setFileId(id)
                    notify(`Created ${path}. Add \\input{${path.replace(/\.tex$/, '')}} to main.tex to include it.`)
                  } else notify('Use a new path ending in .tex or .bib')
                  setNewFile(null)
                }
              }}
              onBlur={() => setNewFile(null)}
              className="mt-1 h-7 w-full rounded-md border border-accent bg-surface px-2 font-mono text-[12px] outline-none"
            />
          )}

          <SideLabel
            action={
              <button type="button" aria-label="Add images" title="Add images" onClick={() => void importImages()} className="rounded p-0.5 hover:bg-hover">
                <ImagePlus size={12} />
              </button>
            }
          >
            Images
          </SideLabel>
          {draft.assets.length === 0 ? (
            <button type="button" onClick={() => void importImages()} className="w-full rounded-md border border-dashed border-line px-2 py-3 text-center text-[11px] text-fg-subtle hover:border-accent hover:text-fg-muted">
              Add images, or drag them onto the editor
            </button>
          ) : (
            <div className="grid grid-cols-2 gap-1.5" data-testid="draft-images">
              {draft.assets.map((asset) => (
                <div key={asset.path} className="group relative overflow-hidden rounded-md border border-line bg-surface">
                  {/\.(pdf|eps)$/i.test(asset.path) ? (
                    <div className="flex h-14 items-center justify-center text-[10px] text-fg-subtle">PDF figure</div>
                  ) : (
                    <img src={assetUrl(asset.path) ?? ''} alt={asset.path} className="h-14 w-full object-cover" draggable={false} />
                  )}
                  <div className="truncate px-1 py-0.5 text-[10px] text-fg-muted" title={asset.path}>
                    {asset.path.replace(/^figures\//, '')}
                  </div>
                  <div className="absolute inset-x-0 top-0 flex justify-end gap-0.5 p-0.5 opacity-0 group-hover:opacity-100">
                    <button type="button" aria-label={`Insert ${asset.path}`} title="Insert figure" onClick={() => insertFigures([asset])} className="rounded bg-surface/90 p-0.5 shadow-sm hover:text-accent">
                      <FilePlus2 size={12} />
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete ${asset.path}`}
                      title="Delete image"
                      onClick={() => openDialog({ kind: 'confirm', title: `Delete ${asset.path}?`, body: 'The image file is removed from this draft. Figures that use it will show as missing.', confirmLabel: 'Delete', onConfirm: () => removeAsset(draft.id, asset.path) })}
                      className="rounded bg-surface/90 p-0.5 shadow-sm hover:text-red-600"
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          <SideLabel>Outline</SideLabel>
          {preview.outline.length === 0 && <p className="px-2 text-[12px] text-fg-subtle">Add {'\\section{…}'} headings to see an outline.</p>}
          {preview.outline.map((o) => (
            <button
              key={o.anchor}
              type="button"
              onClick={() => {
                for (const f of draft.files) {
                  const index = f.content.split('\n').findIndex((line) => new RegExp(`\\\\${o.level}\\*?(\\[[^\\]]*\\])?\\{`).test(line) && line.includes(o.title.slice(0, 20)))
                  if (index !== -1) return jumpTo(f.path, index + 1)
                }
              }}
              className="flex h-6 w-full items-center gap-1.5 truncate rounded px-2 text-left text-[12px] text-fg-muted hover:bg-hover"
              style={{ paddingLeft: o.level === 'chapter' ? 8 : o.level === 'section' ? 12 : o.level === 'subsection' ? 22 : 32 }}
            >
              {o.number !== '' && <span className="text-fg-subtle tabular-nums">{o.number}</span>}
              <span className="truncate">{o.title}</span>
            </button>
          ))}
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar className="justify-between gap-2 px-2">
          <div className="no-drag flex min-w-0 items-center gap-0.5 overflow-hidden">
            <ToolButton
              icon={<Heading size={14} />}
              label="Heading"
              chevron
              onClick={(e) => {
                const box = e.currentTarget.getBoundingClientRect()
                setHeadingMenu({ x: box.left, y: box.bottom + 4 })
              }}
            />
            <IconButton label="Bold (⌘B)" onClick={() => insert('bold text', ['\\textbf{', '}'])}>
              <Bold size={14} />
            </IconButton>
            <IconButton label="Italic (⌘I)" onClick={() => insert('italic text', ['\\emph{', '}'])}>
              <Italic size={14} />
            </IconButton>
            <IconButton label="Bullet list" onClick={() => insertBlock('\\begin{itemize}\n  \\item First point\n  \\item Second point\n\\end{itemize}\n')}>
              <List size={14} />
            </IconButton>
            <IconButton label="Numbered list" onClick={() => insertBlock('\\begin{enumerate}\n  \\item First step\n  \\item Second step\n\\end{enumerate}\n')}>
              <ListOrdered size={14} />
            </IconButton>
            <IconButton label="Link" onClick={() => insert('link text', ['\\href{https://}{', '}'])}>
              <Link2 size={14} />
            </IconButton>
            <IconButton label="Footnote" onClick={() => insert('Footnote text.', ['\\footnote{', '}'])}>
              <Superscript size={14} />
            </IconButton>
            <span className="mx-1 h-4 w-px shrink-0 bg-line" />
            <ToolButton icon={<ImagePlus size={14} />} label="Image" onClick={() => void importImages()} />
            <ToolButton icon={<Table size={14} />} label="Table" onClick={() => setTableOpen(true)} />
            <ToolButton icon={<Sigma size={14} />} label="Equation" onClick={() => setEquationOpen(true)} />
            <IconButton label="Insert page break" onClick={() => insertBlock('\\newpage\n')}>
              <Scissors size={14} />
            </IconButton>
            <ToolButton
              icon={<Quote size={14} />}
              label="Cite"
              onClick={() => {
                insert('@')
                setTimeout(() => {
                  const v = view()
                  if (v !== undefined) void import('@codemirror/autocomplete').then((m) => m.startCompletion(v))
                }, 0)
              }}
            />
          </div>
          <div className="no-drag flex shrink-0 items-center gap-1.5">
            <div className="flex items-center rounded-md shadow-sm">
              <Button size="sm" variant="primary" className="rounded-r-none" onClick={() => compileRef.current()} disabled={compile.running} data-testid="compile-button">
                {compile.running ? <Loader2 size={13} className="animate-spin" /> : <Play size={12} fill="currentColor" />}
                {compile.running ? 'Compiling…' : 'Compile'}
              </Button>
              <Button
                size="sm"
                variant="primary"
                aria-label="Compile and export options"
                className="rounded-l-none border-l border-white/25 px-1.5"
                onClick={(e) => {
                  const box = e.currentTarget.getBoundingClientRect()
                  setExportMenu({ x: box.right - 220, y: box.bottom + 4 })
                }}
              >
                <Download size={13} />
                <ChevronDown size={12} />
              </Button>
            </div>
          </div>
        </TopBar>

        <div className="flex min-h-0 flex-1">
          <div className="flex min-w-0 flex-1 flex-col">
          <div
            className={clsx('relative min-h-0 min-w-0 flex-1', dropping && 'ring-2 ring-accent ring-inset')}
            data-testid="latex-editor"
            onDragOver={(e) => {
              if ([...e.dataTransfer.items].some((i) => i.kind === 'file')) {
                e.preventDefault()
                setDropping(true)
              }
            }}
            onDragLeave={() => setDropping(false)}
            onDrop={onDrop}
            onPaste={onPaste}
          >
            {file !== undefined && (
              <CodeMirror
                key={file.id}
                ref={editor}
                value={file.content}
                height="100%"
                theme={theme}
                extensions={extensions}
                onChange={(value) => updateFile(draft.id, file.id, value)}
                onCreateEditor={(v) => {
                  pushBreaks(v)
                  const line = v.state.doc.lineAt(v.state.selection.main.head)
                  setCursor({ line: line.number, col: v.state.selection.main.head - line.from + 1 })
                  setTimeout(applyJump, 0)
                }}
                basicSetup={{ foldGutter: true, highlightActiveLineGutter: true, autocompletion: false, closeBrackets: true, bracketMatching: true, searchKeymap: true }}
                className="h-full"
              />
            )}
            {dropping && <div className="pointer-events-none absolute inset-x-6 bottom-6 rounded-lg bg-accent px-3 py-2 text-center text-[12px] font-medium text-white shadow-lg">Drop to add the image as a figure</div>}
          </div>
          <div className="flex h-6 shrink-0 items-center gap-3 border-t border-line px-3 text-[11px] text-fg-subtle tabular-nums" data-testid="editor-status">
            <span>
              Line {cursor.line}, column {cursor.col}
            </span>
            {cursorPage !== null && (
              <span data-testid="cursor-page">
                Page {cursorPage} of {pageCount}
              </span>
            )}
            <span className="flex-1" />
            <span>{usePdfPages ? 'Page breaks from the compiled PDF' : 'Estimated page breaks · live preview'}</span>
          </div>
          </div>

          <PanelResizer
            label="Resize preview"
            width={paneWidth}
            min={320}
            max={() => window.innerWidth - 232 - 228 - 380}
            defaultWidth={Math.round(window.innerWidth * 0.36)}
            onResize={setPaneWidth}
            onCommit={(w) => localStorage.setItem(PREF_WIDTH, String(w))}
          />

          <div className="flex min-w-0 shrink-0 flex-col" style={{ width: paneWidth }}>
            <div className="flex h-9 shrink-0 items-center gap-0.5 border-b border-line px-2" role="tablist">
              <PaneTab active={tab === 'preview'} onClick={() => setTab('preview')}>
                Live preview
              </PaneTab>
              <PaneTab active={tab === 'pdf'} onClick={() => setTab('pdf')}>
                PDF
                {compile.running && <Loader2 size={11} className="animate-spin" />}
                {!compile.running && compile.result?.kind === 'ok' && <Check size={11} className="text-green-600" />}
              </PaneTab>
              <PaneTab active={tab === 'problems'} onClick={() => setTab('problems')}>
                Problems
                {problemCount > 0 && <span className={clsx('rounded-full px-1.5 text-[10px] font-semibold', errorCount > 0 ? 'bg-red-500/15 text-red-600' : 'bg-amber-500/15 text-amber-700')}>{problemCount}</span>}
              </PaneTab>
              <PaneTab active={tab === 'guide'} onClick={() => setTab('guide')}>
                Guide
              </PaneTab>
            </div>
            <div className="min-h-0 flex-1">
              {tab === 'preview' && (
                <div className="flex h-full flex-col">
                  <div className="flex h-9 shrink-0 items-center gap-2 border-b border-line px-3">
                    {pageIndicator(layout.pages, (n) => paged.current?.scrollToPage(n))}
                    <span className="truncate text-[11px] text-fg-subtle" title="The live preview follows your page size, font size and margins. Compile for the exact PDF.">
                      Estimated · {setup.paper} · {Math.round((setup.fontSize * 72.27) / 96)}pt{setup.columns === 2 ? ' · two columns' : ''}
                    </span>
                    <span className="flex-1" />
                    <IconButton label="Show cursor position in preview" onClick={revealCursor}>
                      <LocateFixed size={13} />
                    </IconButton>
                    {zoomControls(previewZoom, setPreviewZoom, previewFit)}
                  </div>
                  <div className="min-h-0 flex-1" data-testid="latex-preview">
                    <PagedPreview
                      ref={paged}
                      html={pagedHtml}
                      setup={setup}
                      layout={layout}
                      zoom={previewScale}
                      onPageChange={setViewPage}
                      onDoubleClickMark={(id) => {
                        const mark = settled.marks[id]
                        if (mark !== undefined) jumpTo(mark.file, mark.line)
                      }}
                    />
                  </div>
                </div>
              )}
              {tab === 'pdf' && (
                <PdfTab
                  engine={engine}
                  compile={compile}
                  source={source}
                  onCompile={() => compileRef.current()}
                  onRecheck={() => void window.abstractApp.latexEngine(true).then(setEngine)}
                  onPreviewPdf={() => void exportPreviewPdf()}
                  onShowProblems={() => setTab('problems')}
                  pdfRef={pdfView}
                  zoom={pdfZoom}
                  toolbar={
                    compile.pdf !== null && (
                      <>
                        {pageIndicator(pdfPages, (n) => pdfView.current?.scrollToPage(n))}
                        <IconButton label="Show cursor position in PDF" onClick={revealCursor}>
                          <LocateFixed size={13} />
                        </IconButton>
                        {zoomControls(pdfZoom, setPdfZoom, Math.max(0.3, (paneWidth - 52) / 816))}
                      </>
                    )
                  }
                  onPages={setPdfPages}
                  onPageChange={setViewPage}
                  onInverse={onPdfInverse}
                />
              )}
              {tab === 'problems' && <ProblemsTab compileIssues={issues} lintProblems={lintProblems} compiled={compile.resultSource === source && compile.result?.kind === 'ok'} onJump={jumpTo} log={compile.result !== null && compile.result.kind !== 'no-engine' ? compile.result.log : ''} />}
              {tab === 'guide' && <GuideTab onInsert={(text) => (text === '@' ? insert('@') : insertBlock(text))} onCite={(key) => insert(`\\cite{${key}}`)} />}
            </div>
          </div>
        </div>
      </div>

      {equationOpen && (
        <EquationBuilder
          onClose={() => setEquationOpen(false)}
          onInsert={(latex) => {
            setEquationOpen(false)
            setTimeout(() => (latex.startsWith('$') ? insert(latex) : insertBlock(latex)), 0)
          }}
        />
      )}
      {tableOpen && (
        <TableBuilder
          onClose={() => setTableOpen(false)}
          onInsert={(latex) => {
            setTableOpen(false)
            setTimeout(() => insertBlock(latex), 0)
          }}
        />
      )}
      {headingMenu !== null && (
        <ContextMenu
          anchor={headingMenu}
          onClose={() => setHeadingMenu(null)}
          items={[
            { kind: 'item', label: 'Section', onSelect: () => insertBlock('\\section{Section title}\n') },
            { kind: 'item', label: 'Subsection', onSelect: () => insertBlock('\\subsection{Subsection title}\n') },
            { kind: 'item', label: 'Subsubsection', onSelect: () => insertBlock('\\subsubsection{Title}\n') },
            { kind: 'item', label: 'Paragraph heading', onSelect: () => insert('Heading', ['\\paragraph{', '}']) },
            { kind: 'separator' },
            { kind: 'item', label: 'Abstract', onSelect: () => insertBlock('\\begin{abstract}\nSummarise the work in one paragraph.\n\\end{abstract}\n') },
            { kind: 'item', label: 'Quote', onSelect: () => insertBlock('\\begin{quote}\nQuoted text.\n\\end{quote}\n') }
          ]}
        />
      )}
      {fileMenu !== null && (
        <ContextMenu
          anchor={fileMenu.anchor}
          onClose={() => setFileMenu(null)}
          items={[
            { kind: 'item', label: 'Rename', onSelect: () => setRenaming(fileMenu.id) },
            {
              kind: 'item',
              label: 'Copy \\input line',
              icon: <Copy size={13} />,
              onSelect: () => {
                const f = draft.files.find((x) => x.id === fileMenu.id)
                if (f !== undefined) void navigator.clipboard.writeText(`\\input{${f.path.replace(/\.tex$/, '')}}`).then(() => notify('Copied'))
              }
            },
            { kind: 'separator' },
            {
              kind: 'item',
              label: 'Delete file',
              icon: <Trash2 size={13} />,
              danger: true,
              onSelect: () => {
                const f = draft.files.find((x) => x.id === fileMenu.id)
                if (f === undefined) return
                if (draft.files.length === 1) return notify('A draft needs at least one file.')
                openDialog({
                  kind: 'confirm',
                  title: `Delete ${f.path}?`,
                  body: 'Its text is removed from this draft. Any \\input that points to it will show as missing.',
                  confirmLabel: 'Delete',
                  onConfirm: () => {
                    deleteFile(draft.id, f.id)
                    if (f.id === file?.id) setFileId(draft.files.find((x) => x.id !== f.id)?.id)
                  }
                })
              }
            }
          ]}
        />
      )}
      {exportMenu !== null && (
        <ContextMenu
          anchor={exportMenu}
          onClose={() => setExportMenu(null)}
          items={[
            {
              kind: 'item',
              label: 'Compile automatically',
              icon: autoCompile ? <Check size={13} /> : <span className="inline-block w-[13px]" />,
              onSelect: () => {
                setAutoCompile(!autoCompile)
                localStorage.setItem(PREF_AUTO, autoCompile ? 'off' : 'on')
              }
            },
            { kind: 'separator' },
            { kind: 'item', label: engine == null ? 'PDF (needs a LaTeX engine)' : 'PDF…', icon: <Download size={13} />, onSelect: () => void exportPdf() },
            { kind: 'item', label: 'PDF from live preview…', icon: <FileText size={13} />, onSelect: () => void exportPreviewPdf() },
            { kind: 'item', label: 'LaTeX project folder…', icon: <FolderClosed size={13} />, onSelect: () => void exportProject() }
          ]}
        />
      )}
      {printRoot !== null && printing && createPortal(<PagedPreview html={pagedHtml} setup={setup} layout={layout} zoom={1} print />, printRoot)}
    </div>
  )
}

function SideLabel({ children, action }: { children: ReactNode; action?: ReactNode }): ReactNode {
  return (
    <div className="mt-3 mb-1 flex h-6 items-center justify-between px-2 text-[11px] font-medium text-fg-subtle">
      {children}
      {action}
    </div>
  )
}

function PageNavigation({ page, count, onGo }: { page: number; count: number; onGo: (page: number) => void }): ReactNode {
  const [value, setValue] = useState(String(page))
  const [editing, setEditing] = useState(false)
  useEffect(() => {
    if (!editing) setValue(String(Math.max(1, Math.min(page, count))))
  }, [page, count, editing])
  return (
    <label className="flex items-center gap-1 text-[11.5px] text-fg-muted tabular-nums" title="Go to page">
      <input
        aria-label="Current page"
        inputMode="numeric"
        value={value}
        onFocus={() => setEditing(true)}
        onChange={(e) => setValue(e.currentTarget.value)}
        onBlur={() => setEditing(false)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') e.currentTarget.blur()
          if (e.key !== 'Enter') return
          const n = Number(value)
          if (Number.isInteger(n) && n >= 1 && n <= count) onGo(n)
          e.currentTarget.blur()
        }}
        className="h-6 w-8 rounded border border-line bg-surface text-center outline-none focus:border-accent"
      />
      <span data-testid="page-count">/ {count}</span>
    </label>
  )
}

function ToolButton({ icon, label, onClick, chevron = false }: { icon: ReactNode; label: string; onClick: (e: React.MouseEvent<HTMLButtonElement>) => void; chevron?: boolean }): ReactNode {
  return (
    <button type="button" onClick={onClick} className="flex h-7 shrink-0 items-center gap-1.5 rounded-md px-2 text-[12px] text-fg-muted hover:bg-hover hover:text-fg">
      {icon}
      {label}
      {chevron && <ChevronDown size={11} />}
    </button>
  )
}

function PaneTab({ active, onClick, children }: { active: boolean; onClick: () => void; children: ReactNode }): ReactNode {
  return (
    <button type="button" role="tab" aria-selected={active} onClick={onClick} className={clsx('flex h-7 items-center gap-1.5 rounded-lg px-2.5 text-[12px] transition-[background-color,color,box-shadow]', active ? 'bg-surface font-medium text-fg shadow-xs' : 'text-fg-muted hover:bg-hover hover:text-fg')}>
      {children}
    </button>
  )
}

function PdfTab({
  engine,
  compile,
  source,
  onCompile,
  onRecheck,
  onPreviewPdf,
  onShowProblems,
  pdfRef,
  zoom,
  toolbar,
  onPages,
  onPageChange,
  onInverse
}: {
  engine: EngineInfo | undefined
  compile: Compile
  source: string
  onCompile: () => void
  onRecheck: () => void
  onPreviewPdf: () => void
  onShowProblems: () => void
  pdfRef: React.Ref<PdfPreviewHandle>
  zoom: PdfZoom
  toolbar: ReactNode
  onPages: (n: number) => void
  onPageChange: (page: number) => void
  onInverse: (spot: PdfSpot) => void
}): ReactNode {
  const notify = useStore((s) => s.notify)
  if (engine === null) {
    return (
      <div className="scroll-thin h-full overflow-y-auto p-6">
        <div className="mx-auto max-w-[420px] rounded-xl border border-line bg-surface p-5">
          <h3 className="text-[14px] font-semibold">Install a LaTeX engine for the exact PDF</h3>
          <p className="mt-1.5 text-[12.5px] text-fg-muted">
            Abstract compiles with Tectonic, a small engine that downloads only the packages your paper uses. Install it once, then click Check again.
          </p>
          <div className="mt-3 flex items-center gap-2 rounded-lg bg-app p-2 font-mono text-[12px]">
            <code className="flex-1">brew install tectonic</code>
            <IconButton label="Copy command" onClick={() => void navigator.clipboard.writeText('brew install tectonic').then(() => notify('Copied'))}>
              <Copy size={13} />
            </IconButton>
          </div>
          <p className="mt-2 text-[11.5px] text-fg-subtle">
            On Windows or Linux, see tectonic-typesetting.github.io. A full TeX Live or MacTeX install with latexmk also works.
          </p>
          <div className="mt-4 flex gap-2">
            <Button size="sm" variant="primary" onClick={onRecheck}>
              <RefreshCw size={12} /> Check again
            </Button>
            <Button size="sm" onClick={onPreviewPdf}>
              Save PDF from live preview
            </Button>
          </div>
        </div>
      </div>
    )
  }
  const result = compile.resultSource === source ? compile.result : null
  const current = compile.pdfSource === source
  const errors = result !== null && result.kind !== 'no-engine' ? result.issues.filter((i) => i.severity === 'error') : []
  return (
    <div className="flex h-full flex-col">
      <div className="flex h-9 shrink-0 items-center gap-2 border-b border-line px-3 text-[11.5px] text-fg-muted">
        {compile.running ? (
          <span className="flex items-center gap-1.5">
            <Loader2 size={12} className="animate-spin" /> Compiling…
          </span>
        ) : result?.kind === 'ok' && current ? (
          <span className="flex items-center gap-1.5 text-green-700 dark:text-green-500">
            <Check size={12} /> Compiled in {(result.durationMs / 1000).toFixed(1)}s
          </span>
        ) : result?.kind === 'failed' ? (
          <button type="button" onClick={onShowProblems} className="flex items-center gap-1.5 text-red-600">
            <AlertTriangle size={12} /> {errors.length > 0 ? `${errors.length} error${errors.length === 1 ? '' : 's'}` : 'Failed'}
          </button>
        ) : compile.pdf !== null ? (
          <span className="text-amber-700 dark:text-amber-500">Changes not compiled</span>
        ) : (
          <span>{engine === undefined ? 'Looking for a LaTeX engine…' : `Ready · ${engine.name}`}</span>
        )}
        <span className="flex-1" />
        {toolbar}
        {compile.pdf === null && (
          <Button size="sm" onClick={onCompile} disabled={compile.running || engine === undefined}>
            <Play size={11} fill="currentColor" /> Compile <Kbd>⌘S</Kbd>
          </Button>
        )}
      </div>
      <div className="relative min-h-0 flex-1">
        {compile.pdf !== null ? (
          <>
            <PdfPreview ref={pdfRef} bytes={compile.pdf} zoom={zoom} onPages={onPages} onPageChange={onPageChange} onInverse={onInverse} />
            {result?.kind === 'failed' && <div className="absolute inset-x-3 top-3 rounded-lg bg-red-600/95 px-3 py-2 text-[12px] text-white shadow-lg">Showing the last PDF that compiled. Fix the problems to update it.</div>}
            {result?.kind !== 'failed' && !current && <div role="status" className="absolute inset-x-3 top-3 rounded-lg border border-line bg-surface/95 px-3 py-2 text-[12px] text-fg-muted shadow-lg">Showing the previous PDF. {compile.running ? 'Compiling your changes…' : 'Compile to update pages and code locations.'}</div>}
          </>
        ) : (
          <div className="flex h-full items-center justify-center p-6 text-center text-[12.5px] text-fg-subtle">
            {compile.running ? 'Building your PDF. The first compile downloads packages and can take a minute.' : 'Press Compile to build the PDF.'}
          </div>
        )}
      </div>
    </div>
  )
}

type LintRow = { file: string; line: number; severity: 'error' | 'warning'; message: string }

function ProblemsTab({ compileIssues, lintProblems, compiled, onJump, log }: { compileIssues: CompileIssue[]; lintProblems: LintRow[]; compiled: boolean; onJump: (file: string | null, line: number | null) => void; log: string }): ReactNode {
  const [showLog, setShowLog] = useState(false)
  const rows = [
    ...compileIssues.map((i) => ({ ...i, source: 'Compiler' })),
    ...lintProblems.map((p) => ({ severity: p.severity, file: p.file, line: p.line, message: p.message, hint: null, source: 'Editor' }))
  ].sort((a, b) => (a.severity === b.severity ? 0 : a.severity === 'error' ? -1 : 1))
  return (
    <div className="scroll-thin h-full overflow-y-auto p-3" data-testid="problems">
      {rows.length === 0 ? (
        <div className="flex flex-col items-center gap-2 p-8 text-center text-[12.5px] text-fg-subtle">
          <Check size={20} className="text-green-600" />
          {compiled ? 'No problems. Your document compiles cleanly.' : 'No problems found while you type. Compile to check the full document.'}
        </div>
      ) : (
        <ul className="space-y-1.5">
          {rows.map((row, i) => (
            <li key={i}>
              <button type="button" onClick={() => onJump(row.file, row.line)} className="flex w-full gap-2.5 rounded-lg border border-line bg-surface p-2.5 text-left hover:border-accent">
                {row.severity === 'error' ? <CircleAlert size={14} className="mt-0.5 shrink-0 text-red-500" /> : <AlertTriangle size={14} className="mt-0.5 shrink-0 text-amber-500" />}
                <span className="min-w-0">
                  <span className="block text-[12.5px] font-medium">{row.message}</span>
                  {row.hint !== null && <span className="mt-0.5 block text-[12px] text-fg-muted">{row.hint}</span>}
                  <span className="mt-1 block font-mono text-[10.5px] text-fg-subtle">
                    {row.source} · {row.file ?? 'document'}
                    {row.line !== null ? `:${row.line}` : ''}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {log !== '' && (
        <div className="mt-3">
          <button type="button" onClick={() => setShowLog((s) => !s)} className="text-[11.5px] text-fg-muted hover:text-fg">
            {showLog ? 'Hide' : 'Show'} full compiler log
          </button>
          {showLog && <pre className="mt-2 max-h-80 overflow-auto rounded-lg bg-app p-3 font-mono text-[11px] whitespace-pre-wrap text-fg-muted">{log}</pre>}
        </div>
      )}
    </div>
  )
}

function GuideTab({ onInsert, onCite }: { onInsert: (text: string) => void; onCite: (key: string) => void }): ReactNode {
  const library = useLibrary()
  const [query, setQuery] = useState('')
  const papers = rankPapers(library.papers, query).slice(0, 12)
  return (
    <div className="scroll-thin h-full overflow-y-auto p-4">
      <div className="rounded-xl bg-accent-soft/60 p-3.5 text-[12.5px]">
        <div className="font-semibold">New to LaTeX?</div>
        <ul className="mt-1.5 list-disc space-y-1 pl-4 text-fg-muted">
          <li>Write normally. A blank line starts a new paragraph.</li>
          <li>Commands start with a backslash. Type \ to see suggestions.</li>
          <li>Use the toolbar for headings, lists, images, tables and equations.</li>
          <li>Type @ and an author to cite a paper from your library.</li>
          <li>The live preview is instant. Compile (⌘S) for the exact PDF.</li>
        </ul>
      </div>

      <h3 className="mt-5 text-[13px] font-semibold">Cite from library</h3>
      <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search by author, title or year…" className={clsx(inputClass, 'mt-2 h-8 text-[12px]')} />
      <div className="mt-2 space-y-1">
        {papers.map((p) => (
          <button key={p.id} type="button" onClick={() => onCite(p.citeKey)} className="flex w-full items-center gap-2 rounded-md border border-line px-2.5 py-1.5 text-left hover:border-accent">
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[12px] font-medium">{p.title}</span>
              <span className="block truncate text-[11px] text-fg-subtle">
                {formatAuthors(p.authors, 2)} {p.year ?? ''}
              </span>
            </span>
            <code className="shrink-0 rounded bg-muted px-1 font-mono text-[10.5px] text-fg-muted">{p.citeKey}</code>
          </button>
        ))}
      </div>

      <h3 className="mt-5 text-[13px] font-semibold">Cheat sheet</h3>
      <p className="mt-0.5 text-[11.5px] text-fg-subtle">Click a row to insert it.</p>
      <div className="mt-2 divide-y divide-line rounded-lg border border-line">
        {SNIPPETS.map((s) => (
          <button key={s.code} type="button" onClick={() => onInsert(s.insert)} className="flex w-full items-center justify-between gap-3 px-3 py-1.5 text-left text-[12px] hover:bg-hover/60">
            <code className="font-mono text-[11.5px] text-accent">{s.code}</code>
            <span className="text-right text-fg-muted">{s.meaning}</span>
          </button>
        ))}
      </div>
    </div>
  )
}

function TableBuilder({ onInsert, onClose }: { onInsert: (latex: string) => void; onClose: () => void }): ReactNode {
  const [rows, setRows] = useState(3)
  const [cols, setCols] = useState(3)
  const [header, setHeader] = useState(true)
  const [caption, setCaption] = useState('')
  const [hover, setHover] = useState<[number, number] | null>(null)

  const build = (): string => {
    const head = Array.from({ length: cols }, (_, c) => `Header ${c + 1}`).join(' & ')
    const body = Array.from({ length: header ? rows - 1 : rows }, (_, r) => `    ${Array.from({ length: cols }, (_, c) => `Cell ${r + 1}.${c + 1}`).join(' & ')} \\\\`).join('\n')
    const name = (caption.trim() || 'table').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 24) || 'table'
    return `\\begin{table}[ht]\n  \\centering\n  \\caption{${caption.trim() || 'Describe the table.'}}\n  \\label{tab:${name}}\n  \\begin{tabular}{${'l'.repeat(1)}${'c'.repeat(cols - 1)}}\n    \\toprule\n${header ? `    ${head} \\\\\n    \\midrule\n` : ''}${body}\n    \\bottomrule\n  \\end{tabular}\n\\end{table}\n`
  }

  const shownRows = hover?.[0] ?? rows
  const shownCols = hover?.[1] ?? cols
  return (
    <Modal onClose={onClose} width={400} labelledBy="table-title">
      <div className="px-5 pt-4 pb-2">
        <h2 id="table-title" className="flex items-center gap-2 text-[14px] font-semibold">
          <Table size={15} className="text-accent" /> Insert table
        </h2>
        <p className="mt-0.5 text-[12px] text-fg-muted">Pick the size. You can edit the cells in the editor afterwards.</p>
      </div>
      <div className="px-5">
        <div className="inline-grid gap-1 rounded-lg border border-line p-2" style={{ gridTemplateColumns: 'repeat(8, 20px)' }} onMouseLeave={() => setHover(null)}>
          {Array.from({ length: 8 * 8 }, (_, i) => {
            const r = Math.floor(i / 8) + 1
            const c = (i % 8) + 1
            const on = r <= shownRows && c <= shownCols
            return (
              <button
                key={i}
                type="button"
                aria-label={`${r} by ${c}`}
                onMouseEnter={() => setHover([r, c])}
                onClick={() => {
                  setRows(r)
                  setCols(c)
                }}
                className={clsx('h-5 w-5 rounded-[3px] border', on ? 'border-accent bg-accent-soft' : 'border-line bg-surface')}
              />
            )
          })}
        </div>
        <div className="mt-2 text-[12px] text-fg-muted">
          {shownRows} rows × {shownCols} columns
        </div>
        <label className="mt-3 flex items-center gap-2 text-[12.5px]">
          <Toggle checked={header} onChange={setHeader} label="Header row" /> First row is a header
        </label>
        <input value={caption} onChange={(e) => setCaption(e.target.value)} placeholder="Caption (optional)" className={clsx(inputClass, 'mt-3')} aria-label="Caption" />
      </div>
      <div className="mt-4 flex justify-end gap-2 border-t border-line px-5 py-3">
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="primary" onClick={() => onInsert(build())} data-testid="table-insert">
          Insert table
        </Button>
      </div>
    </Modal>
  )
}

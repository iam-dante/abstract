import katex from 'katex'

export type DraftSource = { path: string; content: string }

export type OutlineEntry = { level: 'chapter' | 'section' | 'subsection' | 'subsubsection'; title: string; number: string; anchor: string }

/** Where a piece of the preview came from. Ids appear in the HTML as `<span class="src-mark" data-src="id">`. */
export type SourceMark = { file: string; line: number }

export type Preview = {
  html: string
  citations: string[]
  missing: string[]
  labels: Record<string, string>
  outline: OutlineEntry[]
  missingImages: string[]
  words: number
  marks: SourceMark[]
  page: PageSetup
  /** True when the document says where the bibliography goes. The HTML then holds BIBLIOGRAPHY_SLOT there. */
  bibliography: boolean
}

export type CiteInfo = { author: string; year: string }

type Options = {
  entry: string
  files: readonly DraftSource[]
  knownKeys: ReadonlySet<string>
  assetUrl?: (path: string) => string | null
  /** Add source marks so the preview can map back to file and line. */
  sourceMap?: boolean
  /** Author and year for \citet, \citeauthor and \citeyear. */
  citeInfo?: (key: string) => CiteInfo | null
}

export const BIBLIOGRAPHY_SLOT = '<!--abstract-bibliography-->'

const MARK = /\u0002(\d+)\u0002/g
const unmark = (s: string): string => s.replace(MARK, '')

/**
 * Page geometry in CSS pixels, read from \documentclass and the geometry package
 * the way LaTeX computes it, so the preview breaks pages close to the real PDF.
 */
export type PageSetup = {
  paper: string
  width: number
  height: number
  top: number
  left: number
  textWidth: number
  textHeight: number
  footskip: number
  columns: 1 | 2
  columnSep: number
  fontSize: number
}

const PX_PER_PT = 96 / 72.27
const PAPERS: Record<string, [number, number]> = {
  letterpaper: [614.295, 794.97],
  a4paper: [597.508, 845.047],
  a5paper: [421.792, 597.508],
  b5paper: [501.875, 711.317],
  legalpaper: [614.295, 1011.78],
  executivepaper: [523.987, 759.968]
}
const UNIT_PT: Record<string, number> = { pt: 1, bp: 72.27 / 72, in: 72.27, cm: 28.4528, mm: 2.84528, pc: 12, dd: 1.07, cc: 12.84, sp: 1 / 65536 }

function lengthPt(raw: string | undefined, fontPt: number): number | null {
  const m = /^\s*(-?[\d.]+)\s*(pt|bp|in|cm|mm|pc|dd|cc|sp|em|ex)\s*$/.exec(raw ?? '')
  if (m === null) return null
  const unit = m[2] ?? 'pt'
  const factor = unit === 'em' ? fontPt : unit === 'ex' ? fontPt * 0.43 : (UNIT_PT[unit] ?? 1)
  return Number(m[1]) * factor
}

function keyValues(text: string): Map<string, string> {
  const map = new Map<string, string>()
  for (const part of splitTopLevel(text, /^,/)) {
    const [key, ...rest] = part.split('=')
    if (key === undefined || key.trim() === '') continue
    map.set(key.trim(), rest.join('=').trim().replace(/^\{|\}$/g, ''))
  }
  return map
}

export function pageSetup(preamble: string): PageSetup {
  const cls = /\\documentclass\s*(?:\[([^\]]*)\])?\s*\{([^}]*)\}/.exec(preamble)
  const options = (cls?.[1] ?? '').split(',').map((o) => o.trim())
  const className = (cls?.[2] ?? 'article').trim()
  const ieee = className === 'IEEEtran'
  const acm = className === 'acmart'
  let fontPt = Number(/^(\d+)pt$/.exec(options.find((o) => /^\d+pt$/.test(o)) ?? '')?.[1] ?? (ieee ? 10 : acm ? 9 : 10))
  if (![8, 9, 10, 11, 12].includes(fontPt)) fontPt = 10
  let paper = options.find((o) => o in PAPERS) ?? (ieee || acm ? 'letterpaper' : 'letterpaper')
  let twocolumn = options.includes('twocolumn') || (ieee && !options.includes('onecolumn')) || (acm && !/manuscript|acmsmall|acmlarge|acmtog/.test(options.join(',')) && /sigconf/.test(options.join(',')))
  let landscape = options.includes('landscape')

  const geometry: Map<string, string> = new Map()
  let hasGeometry = false
  for (const m of preamble.matchAll(/\\usepackage\s*(?:\[([^\]]*)\])?\s*\{([^}]*)\}/g)) {
    const pkgs = (m[2] ?? '').split(',').map((x) => x.trim())
    if (pkgs.includes('geometry')) {
      hasGeometry = true
      for (const [k, v] of keyValues(m[1] ?? '')) geometry.set(k, v)
    }
    if (pkgs.includes('fullpage')) {
      hasGeometry = true
      geometry.set('margin', geometry.get('margin') ?? '1in')
    }
  }
  for (const m of preamble.matchAll(/\\geometry\s*\{([^}]*)\}/g)) {
    hasGeometry = true
    for (const [k, v] of keyValues(m[1] ?? '')) geometry.set(k, v)
  }
  const paperKey = [...geometry.keys()].find((k) => k in PAPERS) ?? (geometry.has('paper') ? `${geometry.get('paper')}` : undefined)
  if (paperKey !== undefined && paperKey in PAPERS) paper = paperKey
  if (geometry.has('landscape')) landscape = true
  if (geometry.has('twocolumn')) twocolumn = true

  let [paperW, paperH] = PAPERS[paper] ?? [614.295, 794.97]
  if (landscape) [paperW, paperH] = [paperH, paperW]
  const baseline = { 8: 9.5, 9: 11, 10: 12, 11: 13.6, 12: 14.5 }[fontPt] ?? 12
  const columnSep = ieee ? 14.45 : acm ? 24 : 10
  const footskip = 30

  // LaTeX's own defaults (size10.clo, size11.clo, size12.clo).
  const maxWidth = { 8: 320, 9: 330, 10: 345, 11: 360, 12: 390 }[fontPt] ?? 345
  let textWidth = twocolumn ? Math.min(paperW - 144.54, 2 * maxWidth) : Math.min(paperW - 144.54, maxWidth)
  let textHeight = Math.floor((paperH - 252.945) / baseline) * baseline + fontPt
  let left = (paperW - textWidth) / 2
  let top = (paperH - textHeight - 12 - 25 - footskip) / 2 + 12 + 25

  if (ieee) {
    textWidth = paperW - 2 * 0.625 * 72.27
    left = 0.625 * 72.27
    top = 0.75 * 72.27
    textHeight = paperH - top - 1 * 72.27
  }

  if (hasGeometry) {
    const get = (...keys: string[]): number | null => {
      for (const k of keys) {
        const v = lengthPt(geometry.get(k), fontPt)
        if (v !== null) return v
      }
      return null
    }
    const scale = Number(geometry.get('scale') ?? '') || 0.7
    const margin = get('margin')
    const l = get('left', 'lmargin', 'inner', 'hmargin') ?? margin
    const r = get('right', 'rmargin', 'outer', 'hmargin') ?? margin
    const t = get('top', 'tmargin', 'vmargin') ?? margin
    const b = get('bottom', 'bmargin', 'vmargin') ?? margin
    const tw = get('textwidth', 'width')
    const th = get('textheight', 'height')
    const total = geometry.get('total')
    if (tw !== null) textWidth = tw
    else if (l !== null || r !== null) textWidth = paperW - (l ?? r ?? 0) - (r ?? l ?? 0)
    else textWidth = paperW * scale
    if (th !== null) textHeight = th
    else if (t !== null || b !== null) textHeight = paperH - (t ?? b ?? 0) - (b ?? t ?? 0)
    else textHeight = paperH * scale
    if (total !== undefined) {
      const [w, h] = total.replace(/[{}]/g, '').split(',').map((v) => lengthPt(v, fontPt))
      if (w != null) textWidth = w
      if (h != null) textHeight = h
    }
    left = l ?? (r !== null ? paperW - textWidth - r : (paperW - textWidth) / 2)
    top = t ?? (b !== null ? paperH - textHeight - b : (paperH - textHeight) / 2)
  }

  const px = (pt: number): number => Math.round(pt * PX_PER_PT * 100) / 100
  return {
    paper: landscape ? `${paper.replace(/paper$/, '')} landscape` : paper.replace(/paper$/, ''),
    width: px(paperW),
    height: px(paperH),
    top: px(top),
    left: px(left),
    textWidth: px(textWidth),
    textHeight: px(textHeight),
    footskip: px(footskip),
    columns: twocolumn ? 2 : 1,
    columnSep: px(columnSep),
    fontSize: px(fontPt)
  }
}

/** Environments whose inside must stay untouched: math, verbatim and tables. Floats get one mark on their \begin line. */
const NO_MARK_ENVS = /^(equation|align|alignat|gather|multline|flalign|eqnarray|displaymath|math|split|verbatim|lstlisting|minted|comment|tabular|tabularx|tabular\*|array|figure|table|thebibliography|tikzpicture)\*?$/

/**
 * Puts a mark at the start of every source line that begins at the top level of the text,
 * outside braces, math and verbatim. Marks survive rendering as empty spans.
 */
export function markLines(content: string, file: string, marks: SourceMark[]): string {
  const lines = content.split('\n')
  let depth = 0
  let inline = false
  let display = false
  const envs: string[] = []
  return lines
    .map((text, index) => {
      const safe = depth === 0 && !inline && !display && !envs.some((e) => NO_MARK_ENVS.test(e)) && text.trim() !== ''
      for (let i = 0; i < text.length; i++) {
        const ch = text[i]
        if (ch === '\\') {
          const rest = text.slice(i)
          const env = /^\\(begin|end)\s*\{([^}]*)\}/.exec(rest)
          if (env !== null) {
            const name = env[2] ?? ''
            if (env[1] === 'begin') envs.push(name)
            else {
              const at = envs.lastIndexOf(name)
              if (at !== -1) envs.length = at
            }
            i += env[0].length - 1
            continue
          }
          const next = text[i + 1]
          if (next === '[') display = true
          else if (next === ']') display = false
          else if (next === '(') inline = true
          else if (next === ')') inline = false
          i++
          continue
        }
        if (ch === '$') {
          if (text[i + 1] === '$') {
            display = !display
            i++
          } else inline = !inline
          continue
        }
        if (envs.some((e) => /^(verbatim|lstlisting|minted|comment)\*?$/.test(e))) continue
        if (ch === '{') depth++
        else if (ch === '}') depth = Math.max(0, depth - 1)
      }
      // A paragraph break ends inline math in TeX, so a stray $ cannot swallow the rest of the file.
      if (text.trim() === '') inline = false
      if (!safe) return text
      const id = marks.push({ file, line: index + 1 }) - 1
      return `\u0002${id}\u0002${text}`
    })
    .join('\n')
}

const escapeHtml = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

export const stripComments = (src: string): string => src.replace(/(^|[^\\])%.*$/gm, '$1')

export const findDraftFile = <T extends DraftSource>(files: readonly T[], raw: string): T | undefined => {
  const name = raw.trim().replace(/^\.\//, '')
  return files.find((f) => f.path === name || f.path === `${name}.tex`)
}

function resolveInputs(source: string, files: readonly DraftSource[], depth = 0): string {
  if (depth > 8) return source
  return source.replace(/\\(input|include)\s*\{([^}]+)\}/g, (_m, command: string, raw: string) => {
    const file = findDraftFile(files, raw)
    if (file === undefined) return `\\abstractmissing{${raw.trim()}}`
    const body = resolveInputs(file.content, files, depth + 1)
    // \include always starts and ends on a new page.
    return command === 'include' ? `\n\\clearpage\n${body}\n\\clearpage\n` : body
  })
}

function renderMath(tex: string, displayMode: boolean): string {
  return katex.renderToString(unmark(tex), { displayMode, throwOnError: false, strict: 'ignore', trust: false })
}

export function readGroup(src: string, start: number, open = '{', close = '}'): { body: string; end: number } | null {
  let i = start
  while (i < src.length && /\s/.test(src[i] ?? '') && src[i] !== '\n') i++
  if (src[i] !== open) return null
  let depth = 0
  for (let j = i; j < src.length; j++) {
    const ch = src[j]
    if (ch === '\\') {
      j++
      continue
    }
    if (ch === open) depth++
    else if (ch === close) {
      depth--
      if (depth === 0) return { body: src.slice(i + 1, j), end: j + 1 }
    }
  }
  return null
}

export function replaceCommand(src: string, name: string, args: number, fn: (args: string[], optional: string | null) => string, optional = true): string {
  const pattern = new RegExp(`\\\\${name.replace(/\*/g, '\\*')}(?![a-zA-Z@])`, 'g')
  let out = ''
  let last = 0
  let match: RegExpExecArray | null
  while ((match = pattern.exec(src)) !== null) {
    let pos = match.index + match[0].length
    let opt: string | null = null
    if (optional) {
      const o = readGroup(src, pos, '[', ']')
      if (o !== null) {
        opt = o.body
        pos = o.end
      }
    }
    const values: string[] = []
    for (let n = 0; n < args; n++) {
      const g = readGroup(src, pos)
      if (g === null) break
      values.push(g.body)
      pos = g.end
    }
    if (values.length < args) continue
    out += src.slice(last, match.index) + fn(values, opt)
    last = pos
    pattern.lastIndex = pos
  }
  return out + src.slice(last)
}

const LENGTH_PX: Record<string, number> = { cm: 37.8, mm: 3.78, in: 96, pt: 1.333, em: 16, ex: 8 }

function imageStyle(options: string | null): string {
  if (options === null) return 'max-width:100%'
  const width = /width\s*=\s*([\d.]*)\s*\\(?:linewidth|textwidth|columnwidth)/.exec(options)
  if (width !== null) return `width:${Math.min(100, Number(width[1] === '' ? 1 : width[1]) * 100)}%`
  const abs = /width\s*=\s*([\d.]+)\s*(cm|mm|in|pt|em|ex)/.exec(options)
  if (abs !== null) return `width:${Math.round(Number(abs[1]) * (LENGTH_PX[abs[2] ?? 'pt'] ?? 1))}px;max-width:100%`
  const scale = /scale\s*=\s*([\d.]+)/.exec(options)
  if (scale !== null) return `width:${Math.min(100, Number(scale[1]) * 100)}%`
  return 'max-width:100%'
}

function splitTopLevel(src: string, separator: RegExp): string[] {
  const parts: string[] = []
  let depth = 0
  let current = ''
  for (let i = 0; i < src.length; i++) {
    const ch = src[i] ?? ''
    if (ch === '\\' && i + 1 < src.length) {
      const rest = src.slice(i)
      const sep = separator.exec(rest)
      if (depth === 0 && sep !== null && sep.index === 0) {
        parts.push(current)
        current = ''
        i += sep[0].length - 1
        continue
      }
      current += ch + (src[i + 1] ?? '')
      i++
      continue
    }
    if (ch === '{') depth++
    if (ch === '}') depth--
    if (depth === 0) {
      const sep = separator.exec(src.slice(i))
      if (sep !== null && sep.index === 0 && !sep[0].startsWith('\\')) {
        parts.push(current)
        current = ''
        i += sep[0].length - 1
        continue
      }
    }
    current += ch
  }
  parts.push(current)
  return parts
}

const RULES = /^\s*\\(hline|toprule|midrule|bottomrule|cline\{[^}]*\}|cmidrule(?:\([^)]*\))?\{[^}]*\})\s*/

export function renderTabular(spec: string, rawBody: string, inline: (s: string) => string): string {
  const body = unmark(rawBody)
  const aligns = [...spec.replace(/\{[^}]*\}/g, '').replace(/[|@!<>*\s]/g, '')].map((c) => (c === 'c' ? 'center' : c === 'r' ? 'right' : 'left'))
  const rows = splitTopLevel(body, /^\\\\(\[[^\]]*\])?/)
  const html: string[] = []
  let ruleAbove = false
  for (const raw of rows) {
    let row = raw
    let rule: RegExpExecArray | null
    while ((rule = RULES.exec(row)) !== null) {
      ruleAbove = true
      row = row.slice(rule[0].length)
    }
    if (row.trim() === '') continue
    const cells = splitTopLevel(row, /^&/)
    let col = 0
    const tds = cells.map((cell) => {
      let span = 1
      let align = aligns[col] ?? 'left'
      let content = cell.trim()
      const multi = /^\\multicolumn\{(\d+)\}\{([^}]*)\}\{([\s\S]*)\}$/.exec(content)
      if (multi !== null) {
        span = Number(multi[1])
        align = /c/.test(multi[2] ?? '') ? 'center' : /r/.test(multi[2] ?? '') ? 'right' : 'left'
        content = multi[3] ?? ''
      }
      col += span
      return `<td${span > 1 ? ` colspan="${span}"` : ''} style="text-align:${align}">${inline(content)}</td>`
    })
    html.push(`<tr${ruleAbove ? ' class="tex-rule"' : ''}>${tds.join('')}</tr>`)
    ruleAbove = false
  }
  const closing = RULES.test(rows.at(-1) ?? '') ? ' tex-table-closed' : ''
  return `<table class="tex-table${closing}"><tbody>${html.join('')}</tbody></table>`
}

const LIST_ENVS = 'itemize|enumerate|description'
const THEOREMS: Record<string, string> = { theorem: 'Theorem', lemma: 'Lemma', proposition: 'Proposition', corollary: 'Corollary', definition: 'Definition', example: 'Example', remark: 'Remark' }

type Pass = { labels: Record<string, string> }

export function extractHeadings(src: string, into: Array<{ level: string; star: string; title: string }>): string {
  const pattern = /\\(chapter|section|subsection|subsubsection|paragraph|appendix)(\*?)(?![a-zA-Z])/g
  let out = ''
  let last = 0
  let match: RegExpExecArray | null
  while ((match = pattern.exec(src)) !== null) {
    if (match[1] === 'appendix') {
      into.push({ level: 'appendix', star: '', title: '' })
      out += `${src.slice(last, match.index)}\u0001${into.length - 1}\u0001`
      last = pattern.lastIndex
      continue
    }
    let pos = match.index + match[0].length
    const short = readGroup(src, pos, '[', ']')
    if (short !== null) pos = short.end
    const title = readGroup(src, pos)
    if (title === null) continue
    into.push({ level: match[1] ?? 'section', star: match[2] ?? '', title: title.body })
    out += `${src.slice(last, match.index)}\u0001${into.length - 1}\u0001`
    last = title.end
    pattern.lastIndex = title.end
  }
  return out + src.slice(last)
}

function renderPass({ entry, files: rawFiles, knownKeys, assetUrl, sourceMap = false, citeInfo }: Options, pass: Pass): Preview {
  const marks: SourceMark[] = []
  const files = rawFiles.map((f) => {
    const clean = stripComments(f.content)
    return { path: f.path, content: sourceMap && f.path.endsWith('.tex') ? markLines(clean, f.path, marks) : clean }
  })
  const root = files.find((f) => f.path === entry) ?? files.find((f) => /\\documentclass/.test(f.content)) ?? files[0]
  const empty: Preview = { html: '', citations: [], missing: [], labels: {}, outline: [], missingImages: [], words: 0, marks, page: pageSetup(''), bibliography: false }
  if (root === undefined) return empty

  let source = resolveInputs(root.content, files)
  const preamble = unmark(source.split('\\begin{document}')[0] ?? '')
  const bodyMatch = /\\begin\{document\}([\s\S]*?)(\\end\{document\}|$)/.exec(source)
  if (bodyMatch?.[1] !== undefined) source = bodyMatch[1].replace(/(?:\u0002\d+\u0002\s*)+$/, '')
  else if (/\\documentclass/.test(source)) source = ''

  const words = unmark(source)
    .replace(/\\[a-zA-Z]+\*?(\[[^\]]*\])?/g, ' ')
    .replace(/\$[^$]*\$/g, ' x ')
    .replace(/[{}]/g, ' ')
    .split(/\s+/)
    .filter((w) => /[\p{L}\p{N}]/u.test(w)).length

  const citations: string[] = []
  const missing = new Set<string>()
  const missingImages = new Set<string>()
  const labels: Record<string, string> = {}
  const outline: OutlineEntry[] = []
  const footnotes: string[] = []
  const counters = { chapter: 0, section: 0, subsection: 0, subsubsection: 0, equation: 0, figure: 0, table: 0, theorem: 0 }
  let appendix = false
  // \label names the most recent numbered thing, as \refstepcounter does in LaTeX.
  let currentRef = ''
  let bibliography = false
  const bibOrder: string[] = []
  const blocks: string[] = []
  const stash = (html: string): string => {
    blocks.push(html)
    return `\u0000${blocks.length - 1}\u0000`
  }
  const stashBlock = (html: string): string => `\n\n${stash(html)}\n\n`
  const hasChapters = /\\chapter\b/.test(source)
  const chapterNumber = (): string => (appendix && hasChapters ? String.fromCharCode(64 + counters.chapter) : String(counters.chapter))
  const within = (n: number): string => (hasChapters && counters.chapter > 0 ? `${chapterNumber()}.${n}` : String(n))
  const takeLabel = (body: string, number: string): string => {
    currentRef = number
    const m = /\\label\s*\{([^}]*)\}/.exec(body)
    if (m?.[1] !== undefined) labels[m[1].trim()] = number
    return body.replace(/\\label\s*\{[^}]*\}/g, '')
  }

  source = source.replace(/\\begin\{(verbatim|lstlisting|minted)\}(?:\[[^\]]*\])?(?:\{[^}]*\})?([\s\S]*?)\\end\{\1\}/g, (_m, _env: string, body: string) => stashBlock(`<pre class="tex-verbatim">${escapeHtml(unmark(body).replace(/^\n/, ''))}</pre>`))
  source = source.replace(/\\verb([^a-zA-Z\s])([\s\S]*?)\1/g, (_m, _d: string, body: string) => stash(`<code>${escapeHtml(body)}</code>`))

  source = source.replace(/\\begin\{thebibliography\}\s*(?:\{[^}]*\})?([\s\S]*?)\\end\{thebibliography\}/g, (_m, body: string) => {
    bibliography = true
    const items = unmark(body).split(/\\bibitem\b/).slice(1)
    const rows = items.map((item) => {
      const opt = readGroup(item, 0, '[', ']')
      const key = readGroup(item, opt?.end ?? 0)
      if (key !== null) bibOrder.push(key.body.trim())
      return { label: opt?.body ?? null, text: key === null ? item : item.slice(key.end) }
    })
    return stashBlock(`\u0007BIBITEMS${JSON.stringify(rows).replace(/\u0000/g, '')}\u0007`)
  })

  const headings: Array<{ level: string; star: string; title: string }> = []
  source = extractHeadings(source, headings)
  const mathEnv = /\\begin\{(equation|align|gather|multline|eqnarray|displaymath)(\*?)\}([\s\S]*?)\\end\{\1\2\}/
  const headingMarker = /\u0001(\d+)\u0001()/
  const structural = new RegExp(`${mathEnv.source}|${headingMarker.source}|\\\\begin\\{(figure|table)(\\*?)\\}(?:\\[[^\\]]*\\])?([\\s\\S]*?)\\\\end\\{\\6\\7\\}|\\\\begin\\{(${Object.keys(THEOREMS).join('|')}|proof)\\}(?:\\[([^\\]]*)\\])?([\\s\\S]*?)\\\\end\\{\\9\\}|\\\\label\\s*\\{([^}]*)\\}`, 'g')

  source = source.replace(structural, (whole, env?: string, envStar?: string, body?: string, level?: string, headStar?: string, ...rest: unknown[]) => {
    const [floatEnv, , floatBody, thmEnv, thmName, thmBody, label] = rest as [string | undefined, string | undefined, string | undefined, string | undefined, string | undefined, string | undefined, string | undefined]
    if (env !== undefined) return equation(env, envStar ?? '', body ?? '')
    if (level !== undefined) {
      const h = headings[Number(level)]
      return h === undefined ? '' : heading(h.level, h.star, h.title)
    }
    void headStar
    if (floatEnv !== undefined) return float(floatEnv, floatBody ?? '')
    if (thmEnv !== undefined) return theorem(thmEnv, thmName ?? null, thmBody ?? '')
    if (label !== undefined) {
      labels[label.trim()] = currentRef
      return ''
    }
    return whole
  })

  function equation(env: string, star: string, rawBody: string): string {
    const body = unmark(rawBody)
    if (env === 'align' || env === 'gather' || env === 'eqnarray') {
      // Every row gets its own number unless it says \nonumber, as in amsmath.
      const rows = splitTopLevel(body, /^\\\\(\[[^\]]*\])?/).filter((row, i, all) => i < all.length - 1 || row.trim() !== '')
      const tagged = rows.map((raw) => {
        let row = env === 'eqnarray' ? raw.replace(/&([^&]*)&/, '&$1') : raw
        const custom = /\\tag\*?\s*\{([^}]*)\}/.exec(row)
        if (custom !== null) {
          row = takeLabel(row.replace(custom[0], ''), custom[1] ?? '')
          return `${row} \\tag{${custom[1] ?? ''}}`
        }
        if (star !== '' || /\\(nonumber|notag)\b/.test(row)) return row.replace(/\\label\s*\{[^}]*\}/g, '').replace(/\\nonumber|\\notag/g, '')
        counters.equation++
        const number = within(counters.equation)
        return `${takeLabel(row, number)} \\tag{${number}}`
      })
      const name = env === 'gather' ? 'gather*' : 'align*'
      return stashBlock(`<div class="tex-eq tex-eq-rows">${renderMath(`\\begin{${name}}${tagged.join(' \\\\ ')}\\end{${name}}`, true)}</div>`)
    }
    let number = ''
    const custom = /\\tag\*?\s*\{([^}]*)\}/.exec(body)
    if (custom !== null) number = custom[1] ?? ''
    else if (star === '' && env !== 'displaymath') {
      counters.equation++
      number = within(counters.equation)
    }
    const tex = takeLabel(custom === null ? body : body.replace(custom[0], ''), number).replace(/\\nonumber|\\notag/g, '').trim()
    const wrapped = env === 'equation' || env === 'displaymath' ? tex : env === 'gather' ? `\\begin{gathered}${tex}\\end{gathered}` : `\\begin{aligned}${tex}\\end{aligned}`
    return stashBlock(`<div class="tex-eq">${renderMath(wrapped, true)}${number === '' ? '' : `<span class="tex-eqno">(${number})</span>`}</div>`)
  }

  function float(env: string, body: string): string {
    const isTable = env === 'table'
    counters[isTable ? 'table' : 'figure']++
    const number = within(counters[isTable ? 'table' : 'figure'])
    let content = takeLabel(body, number)
    let caption = ''
    content = replaceCommand(content, 'caption', 1, ([text]) => {
      caption = text ?? ''
      return ''
    })
    content = content.replace(/\\centering|\\small|\\footnotesize|\\scriptsize|\\large|\\[hv]space\*?\{[^}]*\}/g, '')
    const inner = renderFloatContent(content)
    const label = `<figcaption><span class="tex-caption-label">${isTable ? 'Table' : 'Figure'} ${number}:</span> ${inline(caption)}</figcaption>`
    return stashBlock(`<figure class="tex-float tex-${isTable ? 'table-float' : 'figure'}">${isTable ? label + inner : inner + label}</figure>`)
  }

  function renderFloatContent(content: string): string {
    let html = content
    html = replaceCommand(html, 'includegraphics', 1, ([path], opt) => image(path ?? '', opt))
    html = html.replace(/\\begin\{tabular\*?\}(?:\{[^}]*\})?\{([^}]*(?:\{[^}]*\}[^}]*)*)\}([\s\S]*?)\\end\{tabular\*?\}/g, (_m, spec: string, body: string) => stash(renderTabular(spec, body, inline)))
    html = html.replace(/\\begin\{(center|minipage)\}(?:\[[^\]]*\])?(?:\{[^}]*\})?|\\end\{(center|minipage)\}/g, '')
    return `<div class="tex-float-body">${inline(html.trim())}</div>`
  }

  function image(rawPath: string, options: string | null): string {
    const path = rawPath.trim()
    const url = assetUrl?.(path) ?? null
    if (url === null) {
      missingImages.add(path)
      return stash(`<div class="tex-missing-image">Missing image: <code>${escapeHtml(path)}</code></div>`)
    }
    if (/\.(pdf|eps)$/i.test(url)) return stash(`<div class="tex-missing-image">PDF figure <code>${escapeHtml(path)}</code> appears in the compiled PDF</div>`)
    return stash(`<img class="tex-img" src="${escapeHtml(url)}" alt="${escapeHtml(path)}" style="${imageStyle(options)}" />`)
  }

  function theorem(env: string, name: string | null, body: string): string {
    if (env === 'proof') return stashBlock(`<div class="tex-proof"><em>Proof.</em> ${inline(body.trim())} <span class="tex-qed">∎</span></div>`)
    counters.theorem++
    const number = within(counters.theorem)
    const rest = takeLabel(body, number)
    return stashBlock(`<div class="tex-theorem"><strong>${THEOREMS[env] ?? env} ${number}</strong>${name !== null ? ` (${inline(name)})` : ''}. <em>${inline(rest.trim())}</em></div>`)
  }

  function heading(level: string, star: string, rawText: string): string {
    if (level === 'paragraph') return `\\textbf{${rawText}} `
    if (level === 'appendix') {
      appendix = true
      if (hasChapters) counters.chapter = 0
      else counters.section = 0
      return ''
    }
    const sectionNumber = (): string => (appendix && !hasChapters ? String.fromCharCode(64 + counters.section) : String(counters.section))
    const prefix = hasChapters ? `${chapterNumber()}.` : ''
    let number = ''
    if (star === '') {
      if (level === 'chapter') {
        counters.chapter++
        counters.section = 0
        counters.equation = 0
        counters.figure = 0
        counters.table = 0
        number = chapterNumber()
      } else if (level === 'section') {
        counters.section++
        counters.subsection = 0
        number = hasChapters ? `${chapterNumber()}.${counters.section}` : sectionNumber()
      } else if (level === 'subsection') {
        counters.subsection++
        counters.subsubsection = 0
        number = `${prefix}${sectionNumber()}.${counters.subsection}`
      } else if (level === 'subsubsection') {
        counters.subsubsection++
        number = `${prefix}${sectionNumber()}.${counters.subsection}.${counters.subsubsection}`
      }
    }
    const text = takeLabel(rawText, number)
    const anchor = `sec-${outline.length + 1}`
    outline.push({ level: level === 'chapter' ? 'chapter' : level === 'section' ? 'section' : level === 'subsection' ? 'subsection' : 'subsubsection', title: text.replace(/\$[^$]*\$/g, (m) => m).replace(/\\[a-zA-Z]+\{([^}]*)\}/g, '$1'), number, anchor })
    const tag = level === 'chapter' ? 'h2' : level === 'section' ? 'h3' : level === 'subsection' ? 'h4' : 'h5'
    const eyebrow = level === 'chapter' ? `<div class="tex-eyebrow">${appendix ? 'Appendix' : 'Chapter'} ${number}</div>` : ''
    return stashBlock(`${eyebrow}<${tag} id="${anchor}" data-heading="${escapeHtml(text.trim())}">${number !== '' && level !== 'chapter' ? `${number}&ensp;` : ''}${inline(text)}</${tag}>`)
  }

  source = source.replace(/\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\]/g, (_m, a: string | undefined, b: string | undefined) => stashBlock(`<div class="tex-eq">${renderMath((a ?? b ?? '').trim(), true)}</div>`))
  source = source.replace(/(?<!\\)\$([^$]+?)(?<!\\)\$|\\\(([\s\S]+?)\\\)/g, (_m, a: string | undefined, b: string | undefined) => stash(renderMath(a ?? b ?? '', false)))

  const listPattern = new RegExp(`\\\\begin\\{(${LIST_ENVS})\\}(?:\\[[^\\]]*\\])?((?:(?!\\\\begin\\{(?:${LIST_ENVS})\\})[\\s\\S])*?)\\\\end\\{\\1\\}`)
  for (let guard = 0; guard < 50 && listPattern.test(source); guard++) {
    source = source.replace(listPattern, (_m, env: string, body: string) => {
      const items = body.split(/\\item\b/).slice(1)
      if (env === 'description') {
        return stash(`<dl>${items.map((item) => {
          const g = readGroup(item, 0, '[', ']')
          return `<dt>${inline(g?.body ?? '')}</dt><dd>${inline((g === null ? item : item.slice(g.end)).trim())}</dd>`
        }).join('')}</dl>`)
      }
      const tag = env === 'itemize' ? 'ul' : 'ol'
      return stash(`<${tag}>${items.map((item) => `<li>${inline(item.trim())}</li>`).join('')}</${tag}>`)
    })
  }

  source = source.replace(/\\begin\{abstract\}([\s\S]*?)\\end\{abstract\}/g, (_m, body: string) => stashBlock(`<section class="tex-abstract"><h6>Abstract</h6>${paragraphs(body)}</section>`))
  source = source.replace(/\\begin\{(quote|quotation)\}([\s\S]*?)\\end\{\1\}/g, (_m, _e: string, body: string) => stashBlock(`<blockquote>${paragraphs(body)}</blockquote>`))
  source = source.replace(/\\begin\{(center|flushleft|flushright)\}([\s\S]*?)\\end\{\1\}/g, (_m, env: string, body: string) => stashBlock(`<div style="text-align:${env === 'center' ? 'center' : env === 'flushright' ? 'right' : 'left'}">${paragraphs(body)}</div>`))
  source = source.replace(/\\begin\{tabular\*?\}(?:\{[^}]*\})?\{([^}]*(?:\{[^}]*\}[^}]*)*)\}([\s\S]*?)\\end\{tabular\*?\}/g, (_m, spec: string, body: string) => stashBlock(renderTabular(spec, body, inline)))
  source = replaceCommand(source, 'includegraphics', 1, ([path], opt) => image(path ?? '', opt))

  const title = (() => {
    let t: string | null = null
    replaceCommand(preamble, 'title', 1, ([v]) => ((t = v ?? null), ''))
    return t as string | null
  })()
  const author = (() => {
    let a: string | null = null
    replaceCommand(preamble, 'author', 1, ([v]) => ((a = v ?? null), ''))
    return a as string | null
  })()
  const date = (() => {
    let d: string | null = null
    replaceCommand(preamble, 'date', 1, ([v]) => ((d = v ?? null), ''))
    return d as string | null
  })()
  source = source.replace(/\\maketitle/g, () =>
    stashBlock(
      `<header class="tex-title"><h1>${inline(title ?? 'Untitled')}</h1>${author === null ? '' : `<p>${inline(author.replace(/\\and/g, ' · '))}</p>`}${date !== null && date.trim() === '' ? '' : `<p class="tex-date">${inline(date ?? '\\today')}</p>`}</header>`
    )
  )
  source = source.replace(/\\tableofcontents/g, () => stashBlock('\u0004TOC\u0004'))
  source = source.replace(/\\(newpage|clearpage|cleardoublepage|pagebreak)\b(\[[^\]]*\])?/g, () => stashBlock('<hr class="tex-pagebreak" />'))
  source = source.replace(/\\(?:bibliography\s*\{[^}]*\}|printbibliography\b(\[[^\]]*\])?)/g, () => {
    if (bibliography) return ''
    bibliography = true
    return stashBlock(BIBLIOGRAPHY_SLOT)
  })
  source = source.replace(/\\(?:bibliographystyle|bibliography|usepackage|documentclass|addbibresource|setlength|setcounter|graphicspath|pagestyle|thispagestyle|geometry|hypersetup|newcommand|renewcommand|DeclareMathOperator)\*?(\[[^\]]*\])?\{[^}]*\}(\{[^}]*\})?(\{[^}]*\})?/g, '')

  const paragraphsHtml = paragraphs(source)
  let html = paragraphsHtml
  for (let p = 0; p < 4 && html.includes('\u0000'); p++) html = html.replace(/\u0000(\d+)\u0000/g, (_m, i: string) => blocks[Number(i)] ?? '')
  html = html.replace('\u0004TOC\u0004', `<nav class="tex-toc"><h3>Contents</h3>${outline
    .map((o) => `<a href="#${o.anchor}" class="tex-toc-${o.level}">${o.number === '' ? '' : `<span>${o.number}</span>`}${escapeHtml(o.title)}</a>`)
    .join('')}</nav>`)
  html = html.replace(/\u0007BIBITEMS([\s\S]*?)\u0007/g, (_m, json: string) => {
    const rows = JSON.parse(json) as Array<{ label: string | null; text: string }>
    return `<section class="tex-bib"><h3>References</h3><ol>${rows.map((r, i) => `<li><span class="tex-bib-label">[${r.label === null ? i + 1 : inline(r.label)}]</span><span>${inline(r.text.trim())}</span></li>`).join('')}</ol></section>`
  })
  if (footnotes.length > 0) html += `<ol class="tex-footnotes">${footnotes.map((f) => `<li>${f}</li>`).join('')}</ol>`
  html = html.replace(MARK, (_m, id: string) => `<span class="src-mark" data-src="${id}"></span>`)

  return { html, citations, missing: [...missing], labels, outline, missingImages: [...missingImages], words, marks, page: pageSetup(preamble), bibliography }

  function paragraphs(text: string): string {
    const out: string[] = []
    let pending = ''
    for (const raw of text.split(/\n\s*\n/)) {
      const p = raw.trim()
      if (p === '') continue
      const lead = /^(?:\u0002\d+\u0002\s*)*/.exec(p)?.[0] ?? ''
      const rest = p.slice(lead.length).trim()
      if (rest === '') {
        pending += lead.replace(/\s+/g, '')
        continue
      }
      const block = /^\u0000(\d+)\u0000$/.exec(rest)
      const markers = pending + lead.replace(/\s+/g, '')
      pending = ''
      if (block !== null) {
        // Put the marks inside the block so they share its position on the page.
        const index = Number(block[1])
        // A page break has no inside; its line belongs to whatever follows it.
        if (markers !== '' && !(blocks[index] ?? '').startsWith('<hr')) blocks[index] = (blocks[index] ?? '').replace(/^(\s*<(?!\/)[^>]*>)?/, (open) => `${open}${markers}`)
        out.push(rest)
      } else out.push(`<p>${inline(markers + rest)}</p>`)
    }
    if (pending !== '') out.push(pending)
    return out.join('\n')
  }

  function citeNumber(key: string): number {
    if (bibOrder.length > 0 && bibOrder.includes(key)) {
      if (!citations.includes(key)) citations.push(key)
      return bibOrder.indexOf(key) + 1
    }
    if (!knownKeys.has(key)) missing.add(key)
    if (!citations.includes(key)) citations.push(key)
    return citations.indexOf(key) + 1
  }

  /** \cite, natbib (\citep, \citet, \citeauthor, \citeyear) and biblatex (\autocite, \parencite, \textcite) with up to two notes. */
  function renderCites(text: string): string {
    const pattern = /\\(cite|citep|citet|citealp|citealt|citeauthor|citeyear|citeyearpar|autocite|parencite|textcite|footcite|nocite)(\*?)(?![a-zA-Z@])/g
    let out = ''
    let last = 0
    let match: RegExpExecArray | null
    while ((match = pattern.exec(text)) !== null) {
      let pos = match.index + match[0].length
      const notes: string[] = []
      for (let n = 0; n < 2; n++) {
        const o = readGroup(text, pos, '[', ']')
        if (o === null) break
        notes.push(o.body)
        pos = o.end
      }
      const group = readGroup(text, pos)
      if (group === null) continue
      const command = match[1] ?? 'cite'
      const keys = unmark(group.body).split(',').map((k) => k.trim()).filter((k) => k !== '' && k !== '*')
      out += text.slice(last, match.index)
      last = group.end
      pattern.lastIndex = group.end
      if (command === 'nocite') {
        if (!group.body.includes('*')) keys.forEach(citeNumber)
        continue
      }
      const numbers = keys.map(citeNumber)
      const info = keys.map((k) => citeInfo?.(k) ?? null)
      const after = notes.length === 0 ? '' : (notes.length === 1 ? notes[0] : notes[1]) ?? ''
      const before = notes.length === 2 ? (notes[0] ?? '') : ''
      const author = (i: number): string => escapeHtml(info[i]?.author ?? keys[i] ?? '')
      const year = (i: number): string => escapeHtml(info[i]?.year ?? '')
      const bracket = (inner: string): string => `[${before.trim() === '' ? '' : `${inline(before)} `}${inner}${after.trim() === '' ? '' : `, ${inline(after)}`}]`
      let html: string
      if (command === 'citeauthor') html = keys.map((_k, i) => author(i)).join(', ')
      else if (command === 'citeyear' || command === 'citeyearpar') html = command === 'citeyearpar' ? `(${keys.map((_k, i) => year(i)).join(', ')})` : keys.map((_k, i) => year(i)).join(', ')
      else if (command === 'citet' || command === 'textcite') html = keys.map((_k, i) => `${author(i)} [${numbers[i]}]`).join(', ')
      else if (command === 'citealp' || command === 'citealt') html = numbers.join(', ')
      else html = bracket(numbers.join(', '))
      out += stash(`<span class="tex-cite" title="${escapeHtml(keys.join(', '))}">${html}</span>`)
    }
    return out + text.slice(last)
  }

  function inline(text: string): string {
    let s = text
    s = s.replace(/\\abstractmissing\{([^}]*)\}/g, (_m, name: string) => stash(`<span class="tex-warning">Missing file: ${escapeHtml(name)}</span>`))
    s = s.replace(/(?<!\\)\$([^$]+?)(?<!\\)\$/g, (_m, tex: string) => stash(renderMath(tex, false)))
    s = s.replace(/\\thanks\s*\{(?:[^{}]|\{[^{}]*\})*\}/g, '')
    s = renderCites(s)
    s = replaceCommand(s, '(?:eqref)', 1, ([key]) => stash(`<a class="tex-ref">(${escapeHtml(pass.labels[(key ?? '').trim()] ?? '??')})</a>`), false)
    s = replaceCommand(s, '(?:ref|autoref|cref|Cref|pageref|nameref)', 1, ([key]) => stash(`<a class="tex-ref">${escapeHtml(pass.labels[(key ?? '').trim()] ?? '??')}</a>`), false)
    s = s.replace(/\\label\{[^}]*\}/g, '')
    s = replaceCommand(s, 'footnote', 1, ([note]) => {
      footnotes.push(inline(note ?? ''))
      return stash(`<sup class="tex-fn">${footnotes.length}</sup>`)
    })
    s = replaceCommand(s, 'href', 2, ([url, label]) => stash(`<a href="${escapeHtml(url ?? '')}" target="_blank" rel="noreferrer">${inline(label ?? '')}</a>`), false)
    s = replaceCommand(s, 'url', 1, ([url]) => stash(`<a href="${escapeHtml(url ?? '')}" target="_blank" rel="noreferrer"><code>${escapeHtml(url ?? '')}</code></a>`), false)
    const wrap = (name: string, open: string, close: string): void => {
      s = replaceCommand(s, name, 1, ([v]) => `${stash(open)}${v ?? ''}${stash(close)}`, false)
    }
    wrap('textbf', '<strong>', '</strong>')
    wrap('(?:emph|textit|textsl)', '<em>', '</em>')
    wrap('texttt', '<code>', '</code>')
    wrap('underline', '<u>', '</u>')
    wrap('textsc', '<span style="font-variant:small-caps">', '</span>')
    wrap('(?:textrm|textsf|textnormal|mbox|text)', '<span>', '</span>')
    s = replaceCommand(s, 'textcolor', 2, ([color, v]) => `${stash(`<span style="color:${escapeHtml(color ?? 'inherit')}">`)}${v ?? ''}${stash('</span>')}`, false)
    s = s.replace(/\\(?:LaTeXe)\b/g, () => stash('L<sup>A</sup>T<sub>E</sub>X 2ε'))
    s = s.replace(/\\LaTeX\b(\{\})?/g, () => stash('<span class="tex-logo">L<sup>a</sup>T<sub>e</sub>X</span>'))
    s = s.replace(/\\TeX\b(\{\})?/g, () => stash('<span class="tex-logo">T<sub>e</sub>X</span>'))
    s = s.replace(/\\today\b/g, new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }))
    s = s.replace(/\\(?:noindent|centering|raggedright|raggedleft|hfill|vfill|small|footnotesize|large|Large|normalsize|bigskip|medskip|smallskip|par|indent|clearpage|protect)\b/g, '')
    s = s.replace(/\\[hv]space\*?\{[^}]*\}/g, ' ')
    s = s.replace(/\\(?:newline|\\)(?:\[[^\]]*\])?/g, () => stash('<br/>'))
    s = s.replace(/\\([%&#_${}])/g, (_m, c: string) => stash(escapeHtml(c)))
    s = s.replace(/\\[a-zA-Z@]+\*?(\[[^\]]*\])?/g, '')
    s = s.replace(/[{}]/g, '')
    return s
      .split(/(\u0000\d+\u0000)/)
      .map((part) =>
        /^\u0000\d+\u0000$/.test(part)
          ? part
          : escapeHtml(part)
              .replace(/``/g, '“')
              .replace(/''/g, '”')
              .replace(/`/g, '‘')
              .replace(/---/g, '—')
              .replace(/--/g, '–')
              .replace(/~/g, ' ')
      )
      .join('')
  }
}

export function renderLatexPreview(options: Options): Preview {
  const first = renderPass(options, { labels: {} })
  return renderPass(options, { labels: first.labels })
}

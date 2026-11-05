import katex from 'katex'

export type DraftSource = { path: string; content: string }

export type OutlineEntry = { level: 'chapter' | 'section' | 'subsection' | 'subsubsection'; title: string; number: string; anchor: string }

export type Preview = {
  html: string
  citations: string[]
  missing: string[]
  labels: Record<string, string>
  outline: OutlineEntry[]
  missingImages: string[]
  words: number
}

type Options = {
  entry: string
  files: readonly DraftSource[]
  knownKeys: ReadonlySet<string>
  assetUrl?: (path: string) => string | null
}

const escapeHtml = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

export const stripComments = (src: string): string => src.replace(/(^|[^\\])%.*$/gm, '$1')

function resolveInputs(source: string, files: readonly DraftSource[], depth = 0): string {
  if (depth > 8) return source
  return source.replace(/\\(?:input|include)\{([^}]+)\}/g, (_m, raw: string) => {
    const name = raw.trim()
    const file = files.find((f) => f.path === name || f.path === `${name}.tex`)
    return file === undefined ? `\\pyramissing{${name}}` : resolveInputs(stripComments(file.content), files, depth + 1)
  })
}

function renderMath(tex: string, displayMode: boolean): string {
  return katex.renderToString(tex, { displayMode, throwOnError: false, strict: 'ignore', trust: false })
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

export function renderTabular(spec: string, body: string, inline: (s: string) => string): string {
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
  const pattern = /\\(chapter|section|subsection|subsubsection|paragraph)(\*?)(?![a-zA-Z])/g
  let out = ''
  let last = 0
  let match: RegExpExecArray | null
  while ((match = pattern.exec(src)) !== null) {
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

function renderPass({ entry, files, knownKeys, assetUrl }: Options, pass: Pass): Preview {
  const root = files.find((f) => f.path === entry) ?? files.find((f) => /\\documentclass/.test(f.content)) ?? files[0]
  const empty: Preview = { html: '', citations: [], missing: [], labels: {}, outline: [], missingImages: [], words: 0 }
  if (root === undefined) return empty

  let source = resolveInputs(stripComments(root.content), files)
  const preamble = source.split('\\begin{document}')[0] ?? ''
  const bodyMatch = /\\begin\{document\}([\s\S]*?)(\\end\{document\}|$)/.exec(source)
  if (bodyMatch?.[1] !== undefined) source = bodyMatch[1]
  else if (/\\documentclass/.test(source)) source = ''

  const words = source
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
  const blocks: string[] = []
  const stash = (html: string): string => {
    blocks.push(html)
    return `\u0000${blocks.length - 1}\u0000`
  }
  const stashBlock = (html: string): string => `\n\n${stash(html)}\n\n`
  const hasChapters = /\\chapter\b/.test(source)
  const within = (n: number): string => (hasChapters && counters.chapter > 0 ? `${counters.chapter}.${n}` : String(n))
  const takeLabel = (body: string, number: string): string => {
    const m = /\\label\{([^}]*)\}/.exec(body)
    if (m?.[1] !== undefined) labels[m[1]] = number
    return body.replace(/\\label\{[^}]*\}/g, '')
  }

  source = source.replace(/\\begin\{(verbatim|lstlisting|minted)\}(?:\[[^\]]*\])?(?:\{[^}]*\})?([\s\S]*?)\\end\{\1\}/g, (_m, _env: string, body: string) => stashBlock(`<pre class="tex-verbatim">${escapeHtml(body.replace(/^\n/, ''))}</pre>`))
  source = source.replace(/\\verb([^a-zA-Z\s])([\s\S]*?)\1/g, (_m, _d: string, body: string) => stash(`<code>${escapeHtml(body)}</code>`))

  const headings: Array<{ level: string; star: string; title: string }> = []
  source = extractHeadings(source, headings)
  const mathEnv = /\\begin\{(equation|align|gather|multline|eqnarray|displaymath)(\*?)\}([\s\S]*?)\\end\{\1\2\}/
  const headingMarker = /\u0001(\d+)\u0001()/
  const structural = new RegExp(`${mathEnv.source}|${headingMarker.source}|\\\\begin\\{(figure|table)(\\*?)\\}(?:\\[[^\\]]*\\])?([\\s\\S]*?)\\\\end\\{\\6\\7\\}|\\\\begin\\{(${Object.keys(THEOREMS).join('|')}|proof)\\}(?:\\[([^\\]]*)\\])?([\\s\\S]*?)\\\\end\\{\\9\\}`, 'g')

  source = source.replace(structural, (whole, env?: string, envStar?: string, body?: string, level?: string, headStar?: string, ...rest: unknown[]) => {
    const [floatEnv, , floatBody, thmEnv, thmName, thmBody] = rest as [string | undefined, string | undefined, string | undefined, string | undefined, string | undefined, string | undefined]
    if (env !== undefined) return equation(env, envStar ?? '', body ?? '')
    if (level !== undefined) {
      const h = headings[Number(level)]
      return h === undefined ? '' : heading(h.level, h.star, h.title)
    }
    void headStar
    if (floatEnv !== undefined) return float(floatEnv, floatBody ?? '')
    if (thmEnv !== undefined) return theorem(thmEnv, thmName ?? null, thmBody ?? '')
    return whole
  })

  function equation(env: string, star: string, body: string): string {
    let number = ''
    if (star === '' && env !== 'displaymath') {
      counters.equation++
      number = within(counters.equation)
    }
    const tex = takeLabel(body, number).replace(/\\nonumber|\\notag/g, '').trim()
    const wrapped = env === 'equation' || env === 'displaymath' ? tex : env === 'gather' ? `\\begin{gathered}${tex}\\end{gathered}` : `\\begin{aligned}${tex.replace(/&=/g, '&=')}\\end{aligned}`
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
    let number = ''
    if (star === '') {
      if (level === 'chapter') {
        counters.chapter++
        counters.section = 0
        counters.equation = 0
        counters.figure = 0
        counters.table = 0
        number = String(counters.chapter)
      } else if (level === 'section') {
        counters.section++
        counters.subsection = 0
        number = hasChapters ? `${counters.chapter}.${counters.section}` : String(counters.section)
      } else if (level === 'subsection') {
        counters.subsection++
        counters.subsubsection = 0
        number = `${hasChapters ? `${counters.chapter}.` : ''}${counters.section}.${counters.subsection}`
      } else if (level === 'subsubsection') {
        counters.subsubsection++
        number = `${hasChapters ? `${counters.chapter}.` : ''}${counters.section}.${counters.subsection}.${counters.subsubsection}`
      }
    }
    const text = takeLabel(rawText, number)
    const anchor = `sec-${outline.length + 1}`
    outline.push({ level: level === 'chapter' ? 'chapter' : level === 'section' ? 'section' : level === 'subsection' ? 'subsection' : 'subsubsection', title: text.replace(/\$[^$]*\$/g, (m) => m).replace(/\\[a-zA-Z]+\{([^}]*)\}/g, '$1'), number, anchor })
    const tag = level === 'chapter' ? 'h2' : level === 'section' ? 'h3' : level === 'subsection' ? 'h4' : 'h5'
    const eyebrow = level === 'chapter' ? `<div class="tex-eyebrow">Chapter ${number}</div>` : ''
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
      `<header class="tex-title"><h1>${inline(title ?? 'Untitled')}</h1>${author === null ? '' : `<p>${inline(author.replace(/\\and/g, ' · '))}</p>`}${date === null || date.trim() === '' ? '' : `<p class="tex-date">${inline(date)}</p>`}</header>`
    )
  )
  source = source.replace(/\\tableofcontents/g, () => stashBlock('\u0004TOC\u0004'))
  source = source.replace(/\\(newpage|clearpage|pagebreak)\b/g, () => stashBlock('<hr class="tex-pagebreak" />'))
  source = source.replace(/\\(?:bibliographystyle|bibliography|usepackage|documentclass|addbibresource|setlength|setcounter|graphicspath|pagestyle|thispagestyle|geometry|hypersetup|newcommand|renewcommand|DeclareMathOperator)\*?(\[[^\]]*\])?\{[^}]*\}(\{[^}]*\})?(\{[^}]*\})?/g, '')

  const paragraphsHtml = paragraphs(source)
  let html = paragraphsHtml
  for (let p = 0; p < 4 && html.includes('\u0000'); p++) html = html.replace(/\u0000(\d+)\u0000/g, (_m, i: string) => blocks[Number(i)] ?? '')
  html = html.replace('\u0004TOC\u0004', `<nav class="tex-toc"><h3>Contents</h3>${outline
    .map((o) => `<a href="#${o.anchor}" class="tex-toc-${o.level}">${o.number === '' ? '' : `<span>${o.number}</span>`}${escapeHtml(o.title)}</a>`)
    .join('')}</nav>`)
  if (footnotes.length > 0) html += `<ol class="tex-footnotes">${footnotes.map((f) => `<li>${f}</li>`).join('')}</ol>`

  return { html, citations, missing: [...missing], labels, outline, missingImages: [...missingImages], words }

  function paragraphs(text: string): string {
    return text
      .split(/\n\s*\n/)
      .map((p) => p.trim())
      .filter((p) => p !== '')
      .map((p) => (/^\u0000\d+\u0000$/.test(p) ? p : `<p>${inline(p)}</p>`))
      .join('\n')
  }

  function inline(text: string): string {
    let s = text
    s = s.replace(/\\pyramissing\{([^}]*)\}/g, (_m, name: string) => stash(`<span class="tex-warning">Missing file: ${escapeHtml(name)}</span>`))
    s = s.replace(/(?<!\\)\$([^$]+?)(?<!\\)\$/g, (_m, tex: string) => stash(renderMath(tex, false)))
    s = replaceCommand(s, 'cite(?:p|t|alp|author|year)?\\*?', 1, ([keys]) => {
      const refs = (keys ?? '').split(',').map((k) => k.trim()).filter((k) => k !== '')
      const numbers = refs.map((key) => {
        if (!knownKeys.has(key)) missing.add(key)
        if (!citations.includes(key)) citations.push(key)
        return citations.indexOf(key) + 1
      })
      return stash(`<span class="tex-cite" title="${escapeHtml(refs.join(', '))}">[${numbers.join(', ')}]</span>`)
    })
    s = replaceCommand(s, '(?:eqref)', 1, ([key]) => stash(`<a class="tex-ref" href="#">(${escapeHtml(pass.labels[key ?? ''] ?? '??')})</a>`), false)
    s = replaceCommand(s, '(?:ref|autoref|cref|Cref|pageref)', 1, ([key]) => stash(`<a class="tex-ref">${escapeHtml(pass.labels[key ?? ''] ?? '??')}</a>`), false)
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

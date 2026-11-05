import katex from 'katex'

export type DraftSource = { path: string; content: string }

export type Preview = {
  html: string
  citations: string[]
  missing: string[]
}

type Options = {
  entry: string
  files: readonly DraftSource[]
  knownKeys: ReadonlySet<string>
}

const escapeHtml = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

const stripComments = (src: string): string => src.replace(/(^|[^\\])%.*$/gm, '$1')

function resolveInputs(source: string, files: readonly DraftSource[], depth = 0): string {
  if (depth > 8) return source
  return source.replace(/\\(?:input|include)\{([^}]+)\}/g, (_m, raw: string) => {
    const name = raw.trim()
    const file = files.find((f) => f.path === name || f.path === `${name}.tex`)
    return file === undefined ? `\\textbf{[missing file: ${name}]}` : resolveInputs(stripComments(file.content), files, depth + 1)
  })
}

function renderMath(tex: string, displayMode: boolean): string {
  return katex.renderToString(tex, { displayMode, throwOnError: false, strict: 'ignore', trust: false })
}

function arg(command: string, source: string): string | null {
  const match = new RegExp(`\\\\${command}\\{([^}]*)\\}`).exec(source)
  return match?.[1]?.trim() ?? null
}

export function renderLatexPreview({ entry, files, knownKeys }: Options): Preview {
  const root = files.find((f) => f.path === entry) ?? files[0]
  if (root === undefined) return { html: '', citations: [], missing: [] }

  let source = resolveInputs(stripComments(root.content), files)
  const preamble = source.split('\\begin{document}')[0] ?? ''
  const bodyMatch = /\\begin\{document\}([\s\S]*?)(\\end\{document\}|$)/.exec(source)
  if (bodyMatch?.[1] !== undefined) source = bodyMatch[1]

  const citations: string[] = []
  const missing = new Set<string>()
  const counters = { chapter: 0, section: 0, subsection: 0, equation: 0 }
  const labels = new Map<string, string>()
  const blocks: string[] = []
  const stash = (html: string): string => {
    blocks.push(html)
    return `\u0000${blocks.length - 1}\u0000`
  }
  const stashBlock = (html: string): string => `\n\n${stash(html)}\n\n`

  const structure = /\\begin\{(equation|align|gather)(\*?)\}([\s\S]*?)\\end\{\1\2\}|\\(chapter|section|subsection|subsubsection)(\*?)\{([^}]*)\}/g
  source = source.replace(structure, (_m, env: string | undefined, envStar: string | undefined, body: string | undefined, level: string | undefined, headStar: string | undefined, text: string | undefined) =>
    env !== undefined ? equation(env, envStar ?? '', body ?? '') : heading(level ?? 'section', headStar ?? '', text ?? '')
  )

  function equation(env: string, star: string, body: string): string {
    const labelMatch = /\\label\{([^}]*)\}/.exec(body)
    const tex = body.replace(/\\label\{[^}]*\}/g, '').trim()
    const wrapped = env === 'equation' ? tex : `\\begin{aligned}${tex}\\end{aligned}`
    let number = ''
    if (star === '') {
      counters.equation++
      number = counters.chapter > 0 ? `${counters.chapter}.${counters.equation}` : String(counters.equation)
      if (labelMatch?.[1] !== undefined) labels.set(labelMatch[1], number)
    }
    return stashBlock(`<div class="tex-eq">${renderMath(wrapped, true)}${number === '' ? '' : `<span class="tex-eqno">(${number})</span>`}</div>`)
  }

  function heading(level: string, star: string, rawText: string): string {
    const text = rawText.replace(/\$([^$]+)\$/g, (_m, tex: string) => stash(renderMath(tex, false)))
    let number = ''
    if (star === '') {
      if (level === 'chapter') {
        counters.chapter++
        counters.section = 0
        counters.equation = 0
        number = String(counters.chapter)
      } else if (level === 'section') {
        counters.section++
        counters.subsection = 0
        number = counters.chapter > 0 ? `${counters.chapter}.${counters.section}` : String(counters.section)
      } else if (level === 'subsection') {
        counters.subsection++
        number = `${counters.chapter > 0 ? `${counters.chapter}.` : ''}${counters.section}.${counters.subsection}`
      }
    }
    const tag = level === 'chapter' ? 'h2' : level === 'section' ? 'h3' : 'h4'
    const eyebrow = level === 'chapter' ? `<div class="tex-eyebrow">Chapter ${number}</div>` : ''
    return stashBlock(`${eyebrow}<${tag}>${number !== '' && level !== 'chapter' ? `${number}&ensp;` : ''}${inline(text)}</${tag}>`)
  }
  source = source.replace(/\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\]/g, (_m, a: string | undefined, b: string | undefined) =>
    stashBlock(`<div class="tex-eq">${renderMath((a ?? b ?? '').trim(), true)}</div>`)
  )
  source = source.replace(/\$([^$\n]+?)\$|\\\(([\s\S]+?)\\\)/g, (_m, a: string | undefined, b: string | undefined) => stash(renderMath(a ?? b ?? '', false)))

  source = source.replace(/\\cite[pt]?\*?(?:\[[^\]]*\])?\{([^}]*)\}/g, (_m, keys: string) => {
    const refs = keys.split(',').map((k) => k.trim()).filter((k) => k !== '')
    const numbers = refs.map((key) => {
      if (!knownKeys.has(key)) missing.add(key)
      if (!citations.includes(key)) citations.push(key)
      return citations.indexOf(key) + 1
    })
    return stash(`<span class="tex-cite" title="${escapeHtml(refs.join(', '))}">[${numbers.join(', ')}]</span>`)
  })

  source = source.replace(/\\begin\{(itemize|enumerate)\}([\s\S]*?)\\end\{\1\}/g, (_m, env: string, body: string) => {
    const tag = env === 'itemize' ? 'ul' : 'ol'
    const items = body.split(/\\item\b/).slice(1).map((item) => `<li>${inline(item.trim())}</li>`)
    return stashBlock(`<${tag}>${items.join('')}</${tag}>`)
  })

  const title = arg('title', preamble)
  const author = arg('author', preamble)
  source = source.replace(/\\maketitle/g, () =>
    stashBlock(`<header class="tex-title"><h1>${escapeHtml(title ?? 'Untitled')}</h1>${author === null ? '' : `<p>${escapeHtml(author)}</p>`}</header>`)
  )

  source = source.replace(/\\(?:bibliographystyle|bibliography|label|usepackage|documentclass)(\[[^\]]*\])?\{[^}]*\}/g, '')
  source = source.replace(/\\ref\{([^}]*)\}/g, (_m, key: string) => labels.get(key) ?? '??')

  const paragraphs = source
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter((p) => p !== '')
    .map((p) => (/^\u0000\d+\u0000$/.test(p) ? p : `<p>${inline(p)}</p>`))

  let html = paragraphs.join('\n')
  for (let pass = 0; pass < 3 && html.includes('\u0000'); pass++) {
    html = html.replace(/\u0000(\d+)\u0000/g, (_m, i: string) => blocks[Number(i)] ?? '')
  }
  return { html, citations, missing: [...missing] }

  function inline(text: string): string {
    const parts = text.split(/(\u0000\d+\u0000)/)
    return parts
      .map((part) => {
        if (/^\u0000\d+\u0000$/.test(part)) return part
        return escapeHtml(part)
          .replace(/\\textbf\{([^}]*)\}/g, '<strong>$1</strong>')
          .replace(/\\(?:emph|textit)\{([^}]*)\}/g, '<em>$1</em>')
          .replace(/\\texttt\{([^}]*)\}/g, '<code>$1</code>')
          .replace(/``/g, '“')
          .replace(/''/g, '”')
          .replace(/---/g, '—')
          .replace(/--/g, '–')
          .replace(/~/g, ' ')
          .replace(/\\\\/g, '<br/>')
          .replace(/\\([%&#_$])/g, '$1')
      })
      .join('')
  }
}

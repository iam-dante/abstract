const REQUIRED: Array<{ commands: RegExp; name: string }> = [
  { commands: /\\(?:toprule|midrule|bottomrule|cmidrule)\b/, name: 'booktabs' },
  { commands: /\\(?:href|url)\b/, name: 'hyperref' },
  { commands: /\\includegraphics\b/, name: 'graphicx' },
  { commands: /\\(?:dfrac|tfrac|text|operatorname)\b|\\begin\{(?:align|gather|multline|split|cases|[pbBvV]?matrix)\*?\}/, name: 'amsmath' },
  { commands: /\\(?:mathbb|mathfrak|lesssim|gtrsim|varnothing)\b/, name: 'amssymb' }
]

export function packageInsertion(source: string, snippet: string): { from: number; insert: string } | null {
  const clean = source.replace(/(\\*)%[^\r\n]*/g, (text, slashes: string) => slashes.length % 2 === 0 ? slashes + ' '.repeat(text.length - slashes.length) : text)
  const from = clean.search(/\\begin\s*\{document\}/)
  if (from === -1) return null
  const loaded = new Set<string>()
  for (const match of clean.slice(0, from).matchAll(/\\(?:usepackage|RequirePackage)\s*(?:\[[^\]]*\])?\s*\{([^}]*)\}/g)) {
    for (const name of (match[1] ?? '').split(',')) loaded.add(name.trim())
  }
  const missing = REQUIRED.filter((p) => p.commands.test(snippet) && !loaded.has(p.name)).map((p) => p.name)
  if (missing.length === 0) return null
  return { from, insert: `${from > 0 && source[from - 1] !== '\n' ? '\n' : ''}\\usepackage{${missing.join(', ')}}\n` }
}

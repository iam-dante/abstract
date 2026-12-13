/**
 * Finds the ideas that run through a library: phrases that turn up in more than one paper or
 * piece of writing. Highlights, notes and drafts the user wrote count for more than the paper's
 * own text. Tags are always ideas. Everything here is pure and runs on this computer.
 */

export type SourceKind = 'paper' | 'draft'

export type TextPlace =
  | { kind: 'title' }
  | { kind: 'abstract' }
  | { kind: 'pages' }
  | { kind: 'highlight'; highlightId: string }
  | { kind: 'comment'; highlightId: string }
  | { kind: 'note' }
  | { kind: 'draft'; fileId: string }

export interface SourceText {
  text: string
  place: TextPlace
}

export interface Source {
  id: string
  kind: SourceKind
  title: string
  texts: SourceText[]
  /** Names of tags on this source. Each tag is an idea, whether or not its name is in the text. */
  tags?: string[]
}

export interface Snippet {
  before: string
  match: string
  after: string
}

export interface Mention {
  place: TextPlace
  snippet: Snippet
}

export interface IdeaSource {
  sourceId: string
  /** How often the idea is in this source. */
  count: number
  /** How many of those are in the user's own highlights, comments and notes. */
  own: number
  /** Up to four mentions, the user's own words first. */
  mentions: Mention[]
  tagged: boolean
}

export interface Idea {
  key: string
  label: string
  /** True for tags, which the user named. */
  named: boolean
  score: number
  sources: IdeaSource[]
}

export interface IdeaLink {
  a: string
  b: string
  /** Sources both ideas appear in. */
  shared: string[]
  strength: number
}

export interface IdeaMap {
  ideas: Idea[]
  links: IdeaLink[]
}

const STOP = new Set(
  `a about above across after again against all almost along also although always am among an and another any anyone anything are around as at be because been before being below between both but by can cannot could did do does doing done down during each either else enough etc even ever every for from further had has have having he her here hers herself him himself his how however i if in into is it its itself just less like made make makes making many may me might more most much must my myself near need needs neither no nor not now of off often on once one only onto or other others otherwise our ours ourselves out over own per perhaps rather same she should since so some such than that the their theirs them themselves then there therefore these they this those though through thus to too toward towards under until up upon us very via was we well were what whatever when where whereas whether which while who whom whose why will with within without would yet you your yours yourself
  able according actually existing demo sample excerpt original grow grows growing increase increases decrease decreases allow allows already among apply applied approaches assume based become becomes best better beyond called can't certain clearly compared consider considered contains corresponding demonstrate demonstrates determine determines determined describe described despite directly does doesn't due easily e.g eg either especially et al et_al etc example examples fig figure figures find finds first following follows four further furthermore given gives good great hence highly however i.e ie important improve improved improves include includes including increase indeed instead introduce introduced key largely last later least let lets likely main mainly mostly namely new next non note novel number numbers observe observed obtain obtained particular particularly possible present presented previous previously prior propose proposed proposes provide provided provides recent recently related relatively remain require required requires respectively result results second section see seen several show showed shown shows significant significantly similar similarly simple simply since specific specifically still strong strongly study studies suggest suggests table tables take takes third three together toward two typically use used useful uses using usually various well whereas widely work works yield yields`
    .split(/\s+/)
)

/** Words that are fine inside an idea but are not an idea on their own. */
const GENERIC = new Set(
  `large larger high higher low lower small smaller record records model models attack attacks target sample samples score scores query queries output outputs input inputs content sequence sequences dataset datasets data system systems network networks feature features parameter parameters baseline baselines metric metrics accuracy knowledge distribution member members signal signals token tokens image images text texts user users setup design framework technique techniques strategy strategies algorithm algorithms function functions loss training test testing learning result outcome outcomes property properties scenario scenarios access setting settings application applications domain domains source sources example instance instances size quality challenge challenges risk risks method approach paper problem setting case way task time value values information performance experiment experiments analysis evaluation evaluate set sets type types form part order level levels range area areas aspect aspects effect effects factor factors process step steps term terms point points line lines side kind amount degree fact use version versions issue issues idea ideas question questions answer goal goals focus overview summary conclusion conclusions introduction abstract background contribution contributions limitation limitations discussion appendix acknowledgement acknowledgements reference references author authors page pages chapter draft text word words paragraph paragraphs sentence sentences`
    .split(/\s+/)
)

/** Text that comes with a PDF but says nothing about its ideas. */
const NOISE = new Set(
  `university department institute school college laboratory lab inc ltd corp email e-mail correspondence arxiv preprint conference proceedings workshop journal published publication copyright licence license rights reserved permission acm ieee ccs concepts keywords http https www com org edu github code available equal contribution submitted accepted review anonymous january february march april may june july august september october november december`
    .split(/\s+/)
)

interface Token {
  /** Normalised form used for matching. */
  key: string
  surface: string
  start: number
  end: number
  /** Ends a phrase: punctuation or a stop word follows. */
  stop: boolean
}

/** Removes LaTeX markup from a draft, keeping the words of the document body. */
export function latexProse(source: string): string {
  const body = /\\begin\{document\}([\s\S]*?)(\\end\{document\}|$)/.exec(source)?.[1] ?? source
  return body
    .replace(/(^|[^\\])%.*$/gm, '$1')
    .replace(/\\(?:cite[a-z]*|ref|eqref|label|includegraphics|usepackage|documentclass|bibliography|bibliographystyle|input|include|url|href|begin|end)\*?(\[[^\]]*\])*\{[^}]*\}/g, ' ')
    .replace(/\$[^$]*\$/g, ' ')
    .replace(/\\[a-zA-Z@]+\*?/g, ' ')
    .replace(/[{}[\]~\\]/g, ' ')
}

/** Joins words a PDF split over two lines and flattens line breaks. */
function flatten(text: string): string {
  return text
    .replace(/(\p{L})-\s*\n\s*(\p{L})/gu, '$1$2')
    .replace(/\S+@\S+|https?:\/\/\S+|www\.\S+/g, ' ')
    .replace(/\s+/g, ' ')
}

function singular(word: string): string {
  if (word.length <= 3) return word
  if (word.endsWith('ies') && word.length > 4) return `${word.slice(0, -3)}y`
  if (word.endsWith('sses')) return word.slice(0, -2)
  if (word.endsWith('s') && !/(ss|us|is|ys)$/.test(word)) return word.slice(0, -1)
  return word
}

/** Folds "tuned" and "tuning" into one form so they count as the same idea. */
function stem(word: string): string {
  const w = singular(word)
  if (w.length > 5 && w.endsWith('ing')) return w.slice(0, -3)
  if (w.length > 4 && w.endsWith('ed') && !w.endsWith('eed')) return w.slice(0, -2)
  return w
}

const NOT_ACRONYMS = new Set(['OK', 'ID', 'IDs', 'US', 'UK', 'EU', 'PhD', 'TODO', 'FAQ', 'PDF', 'PDFs', 'URL', 'URLs', 'ACM', 'IEEE', 'USA', 'CA', 'NY'])

function isAcronym(surface: string): boolean {
  if (NOT_ACRONYMS.has(surface)) return false
  return /^[A-Z][A-Za-z0-9%+-]{1,9}$/.test(surface) && (surface.match(/[A-Z]/g)?.length ?? 0) >= 2
}

function tokenize(text: string): Token[] {
  const tokens: Token[] = []
  const pattern = /[\p{L}\d][\p{L}\d%+'’-]*|[.,;:!?()[\]"“”{}|/=<>]/gu
  for (const match of text.matchAll(pattern)) {
    const raw = match[0]
    if (!/[\p{L}\d]/u.test(raw[0] ?? '')) {
      const last = tokens.at(-1)
      if (last !== undefined) last.stop = true
      continue
    }
    const surface = raw.replace(/['’-]+$/, '').replace(/['’]s$/, '')
    const lower = surface.toLowerCase()
    const start = match.index
    const end = start + surface.length
    const plain = lower.replace(/-/g, ' ')
    const isStop = STOP.has(lower) || /^\d[\d.%]*$/.test(lower) || lower.length < 2 || NOISE.has(lower)
    if (isStop) {
      const last = tokens.at(-1)
      if (last !== undefined) last.stop = true
      continue
    }
    const key = isAcronym(surface) ? singular(lower) : plain.split(' ').map(stem).join(' ')
    tokens.push({ key, surface, start, end, stop: false })
  }
  return tokens
}

interface Gram {
  key: string
  surface: string
  /** An acronym in it was replaced by the phrase it stands for. */
  aliased: boolean
  start: number
  end: number
  size: number
}

/** Runs of one to three words with no stop word or punctuation between them. */
function grams(text: string, alias?: Map<string, string>): Gram[] {
  const tokens = tokenize(text)
  const out: Gram[] = []
  for (let i = 0; i < tokens.length; i++) {
    for (let n = 1; n <= 3 && i + n <= tokens.length; n++) {
      const run = tokens.slice(i, i + n)
      if (run.slice(0, -1).some((t) => t.stop)) break
      const first = run[0]
      const last = run.at(-1)
      if (first === undefined || last === undefined) break
      const words = run.map((t) => alias?.get(t.key) ?? t.key)
      if (words.every((w) => GENERIC.has(w))) continue
      if (n === 1 && !isAcronym(first.surface) && !first.surface.includes('-') && (first.key.length < 5 || GENERIC.has(first.key) || /(ed|ing|ly)$/i.test(first.surface))) continue
      out.push({ key: words.join(' '), surface: run.map((t) => t.surface).join(' '), aliased: run.some((t) => alias?.has(t.key) === true), start: first.start, end: last.end, size: n })
    }
  }
  return out
}

/**
 * Acronyms a text defines, like "Membership Inference Attack (MIA)": maps the acronym's key to the
 * phrase's key, so both spellings count as one idea.
 */
export function acronyms(texts: string[]): Map<string, { key: string; short: string }> {
  const found = new Map<string, { key: string; short: string }>()
  const pattern = /((?:[\p{L}][\p{L}-]*\s+){0,5}[\p{L}][\p{L}-]*)\s*\(\s*([A-Z][A-Za-z]*[A-Z])s?\s*\)/gu
  for (const text of texts) {
    for (const m of text.matchAll(pattern)) {
      const short = m[2] ?? ''
      const letters = short.replace(/[^A-Z]/g, '').toLowerCase()
      const words = (m[1] ?? '').split(/\s+/)
      const picked: string[] = []
      let initials = ''
      for (let i = words.length - 1; i >= 0 && initials.length < letters.length; i--) {
        const word = words[i] ?? ''
        picked.unshift(word)
        initials = word.split('-').map((part) => part[0]?.toLowerCase() ?? '').join('') + initials
      }
      if (initials !== letters) continue
      const phrase = picked.join(' ')
      const gram = grams(phrase).find((g) => g.start === 0 && g.end === phrase.length)
      if (gram === undefined || gram.size < 2) continue
      const acronymKey = singular(short.toLowerCase())
      if (!found.has(acronymKey)) found.set(acronymKey, { key: gram.key, short })
    }
  }
  return found
}

const PLACE_RANK: Record<TextPlace['kind'], number> = { highlight: 0, comment: 1, note: 2, draft: 3, abstract: 4, title: 5, pages: 6 }
const OWN_WORDS = new Set<TextPlace['kind']>(['highlight', 'comment', 'note', 'draft'])

function snippetAt(text: string, start: number, end: number, room = 110): Snippet {
  let from = start
  while (from > 0 && start - from < room && !/[.!?]\s$/.test(text.slice(from - 2, from))) from--
  let to = end
  while (to < text.length && to - end < room && !/[.!?]/.test(text[to - 1] ?? '')) to++
  const cutStart = from > 0 && !/[.!?]\s$/.test(text.slice(from - 2, from))
  const cutEnd = to < text.length && !/[.!?]/.test(text[to - 1] ?? '')
  const tidy = (s: string): string => s.replace(/\s+/g, ' ')
  // On a first page, start after the author block.
  const abstractAt = text.slice(from, start).search(/\bAbstract\b[\s.:—-]*(?=\S)/)
  if (abstractAt >= 0) {
    const label = /\bAbstract\b[\s.:—-]*/.exec(text.slice(from + abstractAt))?.[0] ?? ''
    return {
      before: tidy(text.slice(from + abstractAt + label.length, start)).trimStart(),
      match: tidy(text.slice(start, end)),
      after: tidy(text.slice(end, to)).trimEnd() + (to < text.length && !/[.!?]/.test(text[to - 1] ?? '') ? '…' : '')
    }
  }
  return {
    before: (cutStart ? '…' : '') + tidy(text.slice(from, start)).trimStart(),
    match: tidy(text.slice(start, end)),
    after: tidy(text.slice(end, to)).trimEnd() + (cutEnd ? '…' : '')
  }
}

interface Tally {
  count: number
  own: number
  surfaces: Map<string, number>
  size: number
  bySource: Map<string, number>
}

/**
 * Builds the idea map. `limit` caps how many found ideas are kept (tags always stay).
 */
export function findIdeas(sources: Source[], limit = Math.max(10, Math.min(30, Math.round(8 + sources.length * 1.2)))): IdeaMap {
  const prepared = sources.map((s) => ({ ...s, texts: s.texts.map((t) => ({ ...t, text: flatten(t.text) })) }))
  const defined = acronyms(prepared.flatMap((s) => s.texts.map((t) => t.text)))
  const alias = new Map([...defined].map(([k, v]) => [k, v.key]))
  const shortFor = new Map([...defined.values()].map((v) => [v.key, v.short]))
  const tallies = new Map<string, Tally>()
  for (const source of prepared) {
    for (const t of source.texts) {
      const own = OWN_WORDS.has(t.place.kind)
      for (const g of grams(t.text, alias)) {
        let tally = tallies.get(g.key)
        if (tally === undefined) {
          tally = { count: 0, own: 0, surfaces: new Map(), size: g.size, bySource: new Map() }
          tallies.set(g.key, tally)
        }
        tally.count++
        if (own) tally.own++
        if (!g.aliased) tally.surfaces.set(g.surface, (tally.surfaces.get(g.surface) ?? 0) + 1)
        tally.bySource.set(source.id, (tally.bySource.get(source.id) ?? 0) + 1)
      }
    }
  }

  const total = Math.max(1, prepared.length)
  const scored = [...tallies.entries()]
    .filter(([, t]) => t.bySource.size >= 2)
    .map(([key, t]) => {
      const df = t.bySource.size
      const plainWord = t.size === 1 && ![...t.surfaces.keys()].some((x) => isAcronym(x) || x.includes('-'))
      if (plainWord && t.own < 2) return null
      const sizeFactor = t.size === 1 ? (plainWord ? 0.3 : 0.6) : t.size === 2 ? 1.25 : 1.15
      const everywhere = df / total > 0.7 && total > 4 ? 0.55 : 1
      const score = df * (1 + Math.log1p(t.count)) * sizeFactor * (1 + 0.6 * Math.log1p(t.own)) * everywhere
      return { key, tally: t, score }
    })
    .filter((s): s is NonNullable<typeof s> => s !== null)
    .sort((a, b) => b.score - a.score)

  // Prefer the longer phrase when it covers most of where the shorter one appears, and drop a
  // longer phrase that only adds a word to an idea already kept.
  const byKey = new Map(scored.map((s) => [s.key, s]))
  const contains = (long: string, short: string): boolean => long !== short && ` ${long} `.includes(` ${short} `)
  const replaced = new Set<string>()
  for (const s of scored) {
    for (const other of scored) {
      if (contains(other.key, s.key) && other.tally.bySource.size >= 0.75 * s.tally.bySource.size && other.tally.count >= 0.5 * s.tally.count) {
        replaced.add(s.key)
        break
      }
    }
  }
  const kept: typeof scored = []
  for (const s of scored) {
    if (kept.length >= limit) break
    if (replaced.has(s.key)) continue
    // A single word inside a phrase already kept adds nothing; nor does a phrase that only
    // extends one already kept.
    const words = s.key.split(' ').length
    if (kept.some((k) => contains(k.key, s.key))) continue
    if (words > 1 && kept.some((k) => k.key.includes(' ') && contains(s.key, k.key))) continue
    const core = s.key.split(' ').filter((w) => !GENERIC.has(w)).join(' ')
    if (core !== s.key && kept.some((k) => k.key === core)) continue
    if (s.tally.surfaces.size === 0) continue
    if (words === 1 && kept.filter((k) => !k.key.includes(' ')).length >= Math.ceil(limit / 4)) continue
    // Two phrases that overlap by all but one word and sit in the same papers are one idea.
    if (kept.some((k) => overlaps(k.key, s.key) && sameSources(k.tally.bySource, s.tally.bySource))) continue
    kept.push(s)
  }
  void byKey

  const chosen = new Map<string, { label: string; named: boolean; score: number }>()
  for (const k of kept) {
    const short = shortFor.get(k.key)
    const label = labelFor(k.tally.surfaces)
    chosen.set(k.key, { label: short !== undefined && !label.includes(short) ? `${label} (${short})` : label, named: false, score: k.score })
  }

  // Tags are ideas the user named. Match them in the text as well.
  const tagged = new Map<string, Set<string>>()
  for (const source of prepared) {
    for (const name of source.tags ?? []) {
      const key = grams(name).filter((g) => g.end - g.start === name.trim().length).at(0)?.key ?? name.trim().toLowerCase()
      if (key === '') continue
      const set = tagged.get(key) ?? new Set<string>()
      set.add(source.id)
      tagged.set(key, set)
      const prior = chosen.get(key)
      chosen.set(key, { label: name.trim(), named: true, score: Math.max(prior?.score ?? 0, 1e6) })
    }
  }

  // Second pass: where each chosen idea appears, with a sentence around it.
  const found = new Map<string, Map<string, IdeaSource>>()
  for (const source of prepared) {
    for (const t of source.texts) {
      for (const g of grams(t.text, alias)) {
        if (!chosen.has(g.key)) continue
        const perSource = found.get(g.key) ?? new Map<string, IdeaSource>()
        found.set(g.key, perSource)
        const entry = perSource.get(source.id) ?? { sourceId: source.id, count: 0, own: 0, mentions: [], tagged: false }
        perSource.set(source.id, entry)
        entry.count++
        if (t.place.kind === 'highlight' || t.place.kind === 'comment' || t.place.kind === 'note') entry.own++
        entry.mentions.push({ place: t.place, snippet: snippetAt(t.text, g.start, g.end) })
      }
    }
  }
  for (const [key, ids] of tagged) {
    const perSource = found.get(key) ?? new Map<string, IdeaSource>()
    found.set(key, perSource)
    for (const id of ids) {
      const entry = perSource.get(id) ?? { sourceId: id, count: 0, own: 0, mentions: [], tagged: false }
      entry.tagged = true
      perSource.set(id, entry)
    }
  }

  const titles = new Map(prepared.map((s) => [s.id, s.title]))
  const ideas: Idea[] = [...chosen.entries()]
    .map(([key, c]) => ({
      key,
      label: c.label,
      named: c.named,
      score: c.score,
      sources: [...(found.get(key)?.values() ?? [])]
        .map((s) => ({ ...s, mentions: pickMentions(s.mentions, titles.get(s.sourceId) ?? '') }))
        .sort((a, b) => Number(b.tagged) - Number(a.tagged) || b.count - a.count)
    }))
    .filter((idea) => idea.sources.length > 0)
    .sort((a, b) => b.sources.length - a.sources.length || b.score - a.score)

  return { ideas, links: linkIdeas(ideas, prepared.length) }
}

function overlaps(a: string, b: string): boolean {
  const x = a.split(' ')
  const y = b.split(' ')
  if (x.length < 2 || y.length < 2) return false
  return x.slice(1).join(' ') === y.slice(0, -1).join(' ') || y.slice(1).join(' ') === x.slice(0, -1).join(' ')
}

function sameSources(a: Map<string, number>, b: Map<string, number>): boolean {
  if (a.size !== b.size) return false
  for (const id of a.keys()) if (!b.has(id)) return false
  return true
}

function labelFor(surfaces: Map<string, number>): string {
  const best = [...surfaces.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0] ?? ''
  if (best === best.toUpperCase() && best.length > 10) return capitalize(best.toLowerCase())
  return capitalize(best)
}

function capitalize(s: string): string {
  return s.length === 0 ? s : s[0]!.toUpperCase() + s.slice(1)
}

const squash = (s: string): string => s.toLowerCase().replace(/[^\p{L}\d]+/gu, '')

/**
 * The mentions worth showing: the user's own words first, at most one from the paper's first
 * pages, and none that only repeat the title.
 */
function pickMentions(mentions: Mention[], title: string): Mention[] {
  const seen = new Set<string>()
  const head = squash(title).slice(0, 40)
  let pages = 0
  return [...mentions]
    .sort((a, b) => PLACE_RANK[a.place.kind] - PLACE_RANK[b.place.kind])
    .filter((m) => {
      const text = squash(`${m.snippet.before}${m.snippet.match}${m.snippet.after}`)
      if (seen.has(text)) return false
      seen.add(text)
      if (m.place.kind === 'pages') {
        if (head.length > 12 && text.includes(head)) return false
        if (pages++ > 0) return false
      }
      return true
    })
    .slice(0, 4)
}

/**
 * Ideas are linked when they share sources more often than chance would give. Strength is the
 * cosine of their source sets, scaled down for pairs that are both simply everywhere. Every idea
 * keeps at least its strongest link, so none floats alone.
 */
export function linkIdeas(ideas: Idea[], total: number, perIdea = 4, minimum = 0.18): IdeaLink[] {
  const sets = ideas.map((i) => new Set(i.sources.map((s) => s.sourceId)))
  const candidates: IdeaLink[] = []
  for (let i = 0; i < ideas.length; i++) {
    for (let j = i + 1; j < ideas.length; j++) {
      const shared = [...sets[i]!].filter((id) => sets[j]!.has(id))
      if (shared.length === 0) continue
      const cosine = shared.length / Math.sqrt(sets[i]!.size * sets[j]!.size)
      const lift = (shared.length * Math.max(total, 1)) / (sets[i]!.size * sets[j]!.size)
      const strength = cosine * Math.max(0, Math.min(1, 1 - 1 / lift + 0.15))
      candidates.push({ a: ideas[i]!.key, b: ideas[j]!.key, shared, strength })
    }
  }
  candidates.sort((a, b) => b.strength - a.strength || b.shared.length - a.shared.length)
  const degree = new Map<string, number>()
  const kept = candidates.filter((l) => {
    const da = degree.get(l.a) ?? 0
    const db = degree.get(l.b) ?? 0
    const lonely = da === 0 || db === 0
    if (!lonely && (l.strength < minimum || (da >= perIdea && db >= perIdea))) return false
    if (lonely && l.strength <= 0) return false
    degree.set(l.a, da + 1)
    degree.set(l.b, db + 1)
    return true
  })
  return kept
}

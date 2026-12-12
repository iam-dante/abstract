/**
 * Finds where a cited paper lives on the web, so "Open paper" on a reference card can go straight to it.
 * In order: a DOI, arXiv id or web address written in the reference itself; then a title search on
 * Semantic Scholar, the arXiv API, OpenAlex and Crossref, accepting a hit only when its title matches; and last,
 * a Google Scholar search for the title, which always opens something useful.
 */

export type FoundPaper = { url: string; via: 'reference' | 'semanticscholar' | 'arxiv' | 'openalex' | 'crossref' | 'search' }

type Fetch = (url: string, init?: { headers?: Record<string, string>; signal?: AbortSignal }) => Promise<{ ok: boolean; json: () => Promise<unknown>; text: () => Promise<string> }>

const HEADERS = { 'User-Agent': 'abstract-desktop (reference lookup)' }

/** A link written in the reference: DOI first, then arXiv, then any web address. Joins addresses broken across lines. */
export function linkInReference(text: string): string | null {
  const doi = text.match(/\b(10\.\d{4,9}\/[^\s"<>,;]+[^\s"<>,;.)\]])/)
  if (doi?.[1] !== undefined) return `https://doi.org/${doi[1]}`
  const arxiv = text.match(/arXiv[:\s]*(?:abs\/)?(\d{4}\.\d{4,5})(?:v\d+)?/i) ?? text.match(/arxiv\.org\/(?:abs|pdf)\/(\d{4}\.\d{4,5})/i)
  if (arxiv?.[1] !== undefined) return `https://arxiv.org/abs/${arxiv[1]}`
  // PDF text often splits an address at a line end: "https://www.wired.com/ story/battle-over-books3/".
  const joined = text.replace(/(https?:\/\/\S*[/\-_.=?&])\s+(?=[a-z0-9])/gi, '$1').replace(/\bhttp\s+s:\/\//gi, 'https://')
  const url = joined.match(/https?:\/\/[^\s"<>]+/)?.[0]?.replace(/[.,;)\]]+$/, '')
  return url !== undefined && url.length > 12 ? url.replace(/^http:\/\//, 'https://') : null
}

const words = (s: string): string[] => s.toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}\s]+/gu, ' ').split(/\s+/).filter((w) => w.length > 1)

/** How alike two titles are, 0 to 1: shared words over the longer title's words. */
export function titleMatch(a: string, b: string): number {
  const wa = words(a)
  const wb = new Set(words(b))
  if (wa.length === 0 || wb.size === 0) return 0
  const shared = wa.filter((w) => wb.has(w)).length
  return shared / Math.max(wa.length, wb.size)
}

const GOOD_MATCH = 0.8

async function withTimeout<T>(fetcher: Fetch, url: string, read: (r: Awaited<ReturnType<Fetch>>) => Promise<T>, retryBusy = false): Promise<T | null> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 6000)
  try {
    const response = await fetcher(url, { headers: HEADERS, signal: controller.signal })
    // Semantic Scholar turns away bursts of anonymous requests; one short wait usually gets through.
    if (!response.ok && retryBusy && (response as { status?: number }).status === 429) {
      await new Promise((resolve) => setTimeout(resolve, 1100))
      return withTimeout(fetcher, url, read)
    }
    return response.ok ? await read(response) : null
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}

async function semanticScholar(fetcher: Fetch, title: string): Promise<string | null> {
  type Hit = { title?: string; url?: string; externalIds?: { ArXiv?: string; DOI?: string } }
  const data = await withTimeout(fetcher, `https://api.semanticscholar.org/graph/v1/paper/search/match?fields=title,url,externalIds&query=${encodeURIComponent(title)}`, (r) => r.json() as Promise<{ data?: Hit[] }>, true)
  const hit = data?.data?.[0]
  if (hit?.title === undefined || titleMatch(title, hit.title) < GOOD_MATCH) return null
  if (hit.externalIds?.ArXiv !== undefined) return `https://arxiv.org/abs/${hit.externalIds.ArXiv}`
  if (hit.externalIds?.DOI !== undefined) return `https://doi.org/${hit.externalIds.DOI}`
  return hit.url ?? null
}

const STOP = new Set(['a', 'an', 'the', 'of', 'for', 'in', 'on', 'to', 'and', 'or', 'with', 'by', 'from', 'at', 'as', 'is', 'are', 'via', 'using', 'its', 'into'])

async function arxiv(fetcher: Fetch, title: string): Promise<string | null> {
  // arXiv's search ignores common words, so requiring them finds nothing.
  const query = words(title).filter((w) => !STOP.has(w)).slice(0, 12).join(' AND ti:')
  const xml = await withTimeout(fetcher, `https://export.arxiv.org/api/query?max_results=3&search_query=ti:${encodeURIComponent(query)}`, (r) => r.text())
  if (xml === null) return null
  for (const entry of xml.split('<entry>').slice(1)) {
    const found = entry.match(/<title>([\s\S]*?)<\/title>/)?.[1]?.replace(/\s+/g, ' ').trim()
    const id = entry.match(/<id>https?:\/\/arxiv\.org\/abs\/([^<]+?)(?:v\d+)?<\/id>/)?.[1]
    if (found !== undefined && id !== undefined && titleMatch(title, found) >= GOOD_MATCH) return `https://arxiv.org/abs/${id}`
  }
  return null
}

async function crossref(fetcher: Fetch, title: string): Promise<string | null> {
  type Item = { DOI?: string; title?: string[] }
  const data = await withTimeout(fetcher, `https://api.crossref.org/works?rows=3&select=DOI,title&query.bibliographic=${encodeURIComponent(title)}`, (r) => r.json() as Promise<{ message?: { items?: Item[] } }>)
  const item = data?.message?.items?.find((i) => i.title?.[0] !== undefined && titleMatch(title, i.title[0]) >= GOOD_MATCH)
  return item?.DOI !== undefined ? `https://doi.org/${item.DOI}` : null
}

async function openAlex(fetcher: Fetch, title: string): Promise<string | null> {
  type Work = { display_name?: string; doi?: string | null; primary_location?: { landing_page_url?: string | null } | null; best_oa_location?: { landing_page_url?: string | null } | null }
  const data = await withTimeout(fetcher, `https://api.openalex.org/works?per-page=3&select=display_name,doi,primary_location,best_oa_location&search=${encodeURIComponent(title)}`, (r) => r.json() as Promise<{ results?: Work[] }>)
  const work = data?.results?.find((w) => w.display_name !== undefined && titleMatch(title, w.display_name) >= GOOD_MATCH)
  if (work === undefined) return null
  // A free full text first, then the DOI, then wherever the paper is published.
  return work.best_oa_location?.landing_page_url ?? work.doi ?? work.primary_location?.landing_page_url ?? null
}

export function scholarSearch(query: string): string {
  return `https://scholar.google.com/scholar?q=${encodeURIComponent(query)}`
}

/** Where to send the reader for this reference. Never fails: the last resort is a search page. */
export async function findPaper(reference: { text: string; title: string | null }, fetcher: Fetch = fetch as unknown as Fetch): Promise<FoundPaper> {
  const written = linkInReference(reference.text)
  if (written !== null) return { url: written, via: 'reference' }
  const title = reference.title?.trim() ?? ''
  if (title.length >= 12) {
    const s2 = await semanticScholar(fetcher, title)
    if (s2 !== null) return { url: s2, via: 'semanticscholar' }
    const ax = await arxiv(fetcher, title)
    if (ax !== null) return { url: ax, via: 'arxiv' }
    const oa = await openAlex(fetcher, title)
    if (oa !== null && oa.startsWith('https://')) return { url: oa, via: 'openalex' }
    const cr = await crossref(fetcher, title)
    if (cr !== null) return { url: cr, via: 'crossref' }
  }
  return { url: scholarSearch(title.length >= 12 ? `"${title}"` : reference.text.slice(0, 250)), via: 'search' }
}

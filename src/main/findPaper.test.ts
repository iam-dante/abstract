import { describe, expect, it } from 'vitest'
import { findPaper, linkInReference, titleMatch } from './findPaper'

type Reply = { ok: boolean; json: () => Promise<unknown>; text: () => Promise<string> }
const reply = (body: unknown): Reply => ({ ok: true, json: async () => body, text: async () => (typeof body === 'string' ? body : JSON.stringify(body)) })

describe('linkInReference', () => {
  it('prefers a DOI, then an arXiv id, then a web address', () => {
    expect(linkInReference('CoRR, abs/2310.16787, 2023. doi: 10.48550/ARXIV.2310.16787. URL https://doi.org/x')).toBe('https://doi.org/10.48550/ARXIV.2310.16787')
    expect(linkInReference('Llama 2. arXiv preprint arXiv:2307.09288v2, 2023.')).toBe('https://arxiv.org/abs/2307.09288')
    expect(linkInReference('Kate Knibbs. The battle over books3. https://www.wired.com/ story/battle-over-books3/, 2023.')).toBe('https://www.wired.com/story/battle-over-books3/')
    expect(linkInReference('A. Author. A paper with no link. In NeurIPS, 2020.')).toBeNull()
  })
})

describe('titleMatch', () => {
  it('scores the same title high and a different one low', () => {
    expect(titleMatch('Membership inference attacks against machine learning models', 'Membership Inference Attacks Against Machine Learning Models')).toBe(1)
    expect(titleMatch('Privacy in pharmacogenetics: An end-to-end case study', 'Warfarin: The End or the End of One Size Fits All Therapy?')).toBeLessThan(0.5)
  })
})

describe('findPaper', () => {
  it('opens arXiv for a Semantic Scholar match with an arXiv id', async () => {
    const fetcher = async (url: string): Promise<Reply> => {
      if (url.includes('semanticscholar')) return reply({ data: [{ title: 'Membership Inference Attacks Against Machine Learning Models', externalIds: { ArXiv: '1610.05820', DOI: '10.1109/SP.2017.41' } }] })
      throw new Error('unexpected ' + url)
    }
    expect(await findPaper({ text: 'R. Shokri et al.', title: 'Membership inference attacks against machine learning models' }, fetcher)).toEqual({ url: 'https://arxiv.org/abs/1610.05820', via: 'semanticscholar' })
  })

  it('rejects a hit with the wrong title and falls back to a search', async () => {
    const fetcher = async (url: string): Promise<Reply> => {
      if (url.includes('semanticscholar')) return reply({ data: [{ title: 'Something else entirely about warfarin' }] })
      if (url.includes('arxiv')) return reply('<feed></feed>')
      if (url.includes('openalex')) return reply({ results: [{ display_name: 'Warfarin: The End or the End of One Size Fits All Therapy?' }] })
      return reply({ message: { items: [{ DOI: '10.3390/jpm8030022', title: ['Warfarin: The End or the End of One Size Fits All Therapy?'] }] } })
    }
    const found = await findPaper({ text: 'M. Fredrikson et al.', title: 'Privacy in pharmacogenetics: An end-to-end case study' }, fetcher)
    expect(found.via).toBe('search')
    expect(found.url).toContain('scholar.google.com')
  })

  it('uses OpenAlex, preferring the free full text, when the first two find nothing', async () => {
    const fetcher = async (url: string): Promise<Reply> => {
      if (url.includes('semanticscholar')) return { ok: false, json: async () => ({}), text: async () => '' }
      if (url.includes('arxiv')) return reply('<feed></feed>')
      if (url.includes('openalex')) return reply({ results: [{ display_name: 'Privacy in Pharmacogenetics: An End-to-End Case Study of Personalized Warfarin Dosing.', doi: null, primary_location: { landing_page_url: 'https://pubmed.ncbi.nlm.nih.gov/27077138' }, best_oa_location: { landing_page_url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC4827719/' } }] })
      throw new Error('unexpected ' + url)
    }
    expect(await findPaper({ text: 'M. Fredrikson et al.', title: 'Privacy in pharmacogenetics: An end-to-end case study of personalized Warfarin dosing' }, fetcher)).toEqual({ url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC4827719/', via: 'openalex' })
  })

  it('still answers when every service is down', async () => {
    const fetcher = async (): Promise<Reply> => {
      throw new Error('offline')
    }
    expect((await findPaper({ text: 'x', title: 'Attention is all you need for everything' }, fetcher)).via).toBe('search')
  })
})

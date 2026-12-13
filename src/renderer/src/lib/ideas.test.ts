import { describe, expect, it } from 'vitest'
import { acronyms, findIdeas, latexProse, linkIdeas, type Source } from './ideas'

const paper = (id: string, ...texts: string[]): Source => ({ id, kind: 'paper', title: id, texts: texts.map((text, i) => ({ text, place: i === 0 ? { kind: 'abstract' } : { kind: 'highlight', highlightId: `${id}-${i}` } })) })

describe('findIdeas', () => {
  it('keeps phrases that cross papers and skips ones in a single paper', () => {
    const map = findIdeas([
      paper('a', 'We study shadow models for privacy auditing.', 'Shadow models mimic the target.'),
      paper('b', 'Training shadow models is expensive.', 'A lonely phrase about gradient surgery.'),
      paper('c', 'Nothing shared here except gradient noise.')
    ])
    const labels = map.ideas.map((i) => i.label)
    expect(labels).toContain('Shadow models')
    expect(labels).not.toContain('Gradient surgery')
    const shadow = map.ideas.find((i) => i.label === 'Shadow models')!
    expect(shadow.sources.map((s) => s.sourceId).sort()).toEqual(['a', 'b'])
    // The user's own highlight comes before the abstract.
    expect(shadow.sources.find((s) => s.sourceId === 'a')!.mentions[0]!.place.kind).toBe('highlight')
  })

  it('counts an acronym as the phrase it stands for', () => {
    const map = findIdeas([
      paper('a', 'A Membership Inference Attack (MIA) asks whether a record was trained on.'),
      paper('b', 'Our MIA beats prior work.'),
      paper('c', 'Every MIA needs a threshold.')
    ])
    const mia = map.ideas.find((i) => i.key === 'membership inference attack')
    expect(mia?.label).toBe('Membership Inference Attack (MIA)')
    expect(mia?.sources).toHaveLength(3)
    expect(map.ideas.some((i) => i.key === 'mia')).toBe(false)
  })

  it('folds word forms and drops generic single words', () => {
    const map = findIdeas([paper('a', 'The model was fine-tuned on the data.'), paper('b', 'Fine-tuning the model changes the data.')])
    expect(map.ideas.map((i) => i.label)).toEqual(['Fine-tuned'])
  })

  it('makes every tag an idea, even in one paper', () => {
    const map = findIdeas([{ ...paper('a', 'Speech synthesis systems.'), tags: ['Voice Attack'] }, paper('b', 'Unrelated.')])
    const tag = map.ideas.find((i) => i.label === 'Voice Attack')
    expect(tag?.named).toBe(true)
    expect(tag?.sources[0]?.tagged).toBe(true)
  })

  it('gives each mention the sentence around it', () => {
    const map = findIdeas([paper('a', 'First sentence. Then the threat model appears here. Last one.'), paper('b', 'Our threat model is strict.')])
    const s = map.ideas[0]!.sources.find((x) => x.sourceId === 'a')!.mentions[0]!.snippet
    expect(s).toEqual({ before: 'Then the ', match: 'threat model', after: ' appears here.' })
  })
})

describe('helpers', () => {
  it('reads the words of a LaTeX draft', () => {
    const prose = latexProse('\\documentclass{article}\n\\begin{document}\n% a comment\n\\section{Threat model} We follow \\cite{shokri2017} and use $x^2$.\n\\end{document}')
    expect(prose).not.toContain('comment')
    expect(prose).not.toContain('shokri')
    expect(prose.replace(/\s+/g, ' ').trim()).toBe('Threat model We follow and use .')
  })

  it('finds acronym definitions', () => {
    expect(acronyms(['speech from Text to Speech Systems (TTSS) and a Large Language Model (LLM).']).get('llm')).toEqual({ key: 'large language model', short: 'LLM' })
  })

  it('links ideas that share sources, strongest first', () => {
    const idea = (key: string, ids: string[]) => ({ key, label: key, named: false, score: 1, sources: ids.map((sourceId) => ({ sourceId, count: 1, own: 0, mentions: [], tagged: false })) })
    const links = linkIdeas([idea('x', ['1', '2']), idea('y', ['1', '2']), idea('z', ['3']), idea('w', ['1', '2', '3', '4'])], 4)
    // x and y always meet; w is everywhere, so meeting it says little.
    expect(links[0]).toMatchObject({ a: 'x', b: 'y', shared: ['1', '2'] })
    expect(links[0]!.strength).toBeCloseTo(0.65)
    expect(links.find((l) => l.a === 'z' || l.b === 'z')?.b).toBe('w')
    expect(links.every((l) => l.a !== 'x' || l.b !== 'w' || l.strength < links[0]!.strength)).toBe(true)
  })
})

describe('project meetings', () => {
  it('pairs projects by the ideas found in both', async () => {
    const { projectMeetings } = await import('./ideaGraph')
    const idea = (key: string) => ({ key, label: key, named: false, score: 1, sources: [] })
    const shares = new Map([
      ['audio', [{ projectId: 'p1', count: 2 }, { projectId: 'p2', count: 1 }]],
      ['tts', [{ projectId: 'p1', count: 1 }, { projectId: 'p2', count: 3 }, { projectId: '', count: 1 }]],
      ['solo', [{ projectId: 'p3', count: 4 }]]
    ])
    expect(projectMeetings([idea('audio'), idea('tts'), idea('solo')], shares)).toEqual([{ a: 'p1', b: 'p2', ideas: ['audio', 'tts'] }])
  })
})

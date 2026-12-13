import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import {
  newDraftFileId,
  newDraftId,
  newHighlightId,
  newPaperId,
  newProjectId,
  newTagId
} from '@shared/library'
import type { Draft, Highlight, HighlightColor, Library, Paper, Project, Tag } from '@shared/schema'
import { renderSamplePdf, type SamplePaper } from './samplePdf'
import { ATTENTION_ARXIV_URL, downloadPdf, findPassages } from './realPaper'

const ATTENTION: SamplePaper = {
  title: 'Attention Is All You Need',
  authors: ['Ashish Vaswani', 'Noam Shazeer', 'Niki Parmar', 'Jakob Uszkoreit', 'Llion Jones', 'Aidan N. Gomez', 'Lukasz Kaiser', 'Illia Polosukhin'],
  venue: 'NeurIPS 2017 - sample excerpt written for the Abstract demo',
  abstract:
    'This is a short demo document that paraphrases the core ideas of the Transformer so that Abstract has something to open on first launch. It is not the original paper. Import the real PDF from arXiv to read the authoritative text. The Transformer replaces recurrence with attention, which lets every position in a sequence look at every other position in a single step.',
  sections: [
    {
      heading: '3.2 Attention',
      paragraphs: [
        'An attention function takes a query and a set of key and value pairs and returns a weighted sum of the values. The weight on each value comes from a compatibility score between the query and that value\'s key. Every input to this function is a vector.',
        'Intuitively, the query asks a question, each key advertises what its position can answer, and the value is the content that gets passed along when the match is good.'
      ]
    },
    {
      heading: '3.2.1 Scaled Dot-Product Attention',
      paragraphs: [
        'The variant used here computes the dot product of the query with every key, divides each score by the square root of the key dimension, and applies a softmax to turn the scores into weights. In matrix form this is softmax(QK^T / sqrt(d_k)) V.',
        'Additive attention and dot-product attention are the two most common choices. They have similar theoretical complexity, but dot-product attention is much faster and more memory-efficient in practice because it maps onto highly optimised matrix multiplication.',
        'For large key dimensions the raw dot products grow large, which pushes the softmax into regions where its gradient is tiny. Scaling by one over the square root of d_k counteracts this effect and keeps training stable.'
      ]
    },
    {
      heading: '3.2.2 Multi-Head Attention',
      paragraphs: [
        'Instead of a single attention function over full-width vectors, the model projects queries, keys and values several times with different learned projections and runs attention on each projection in parallel. The outputs are concatenated and projected once more.',
        'Multiple heads let the model attend to information from different representation subspaces at different positions. With a single head, averaging tends to blur these distinct signals together.'
      ]
    },
    {
      heading: '4 Why Self-Attention',
      paragraphs: [
        'Three properties motivate self-attention: the total computation per layer, how much of that computation can run in parallel, and the path length between long-range dependencies in the network.',
        'A self-attention layer connects all positions with a constant number of sequential operations, whereas a recurrent layer needs a number of operations that grows with sequence length. The price is quadratic cost in sequence length, which later work on sparse and linear attention tries to reduce.',
        'As a side benefit, attention weights can be inspected. Individual heads often appear to learn distinct tasks, and many show behaviour related to the syntactic and semantic structure of sentences.'
      ]
    }
  ]
}

const LONGFORMER: SamplePaper = {
  title: 'Longformer: The Long-Document Transformer',
  authors: ['Iz Beltagy', 'Matthew E. Peters', 'Arman Cohan'],
  venue: 'arXiv 2020 - sample excerpt written for the Abstract demo',
  abstract:
    'This demo document paraphrases the main idea of Longformer for the Abstract sample library. It is not the original paper. Standard self-attention scales quadratically with sequence length, which makes long documents expensive. Longformer combines a local sliding-window attention with a small amount of task-motivated global attention so that cost grows linearly.',
  sections: [
    {
      heading: '3 Longformer',
      paragraphs: [
        'The attention pattern is sparse. Each token attends to a fixed-size window of neighbours on both sides. Stacking layers grows the receptive field, much like stacked convolutions do in vision models.',
        'A dilated sliding window leaves gaps between attended positions, which enlarges the receptive field further without extra cost. Different heads can use different dilation settings.',
        'Some tokens need to see the whole sequence, for example the classification token or the question tokens in question answering. These tokens receive global attention: they attend to every position, and every position attends to them.'
      ]
    },
    {
      heading: '4 Implementation',
      paragraphs: [
        'A naive implementation of banded attention with standard matrix operations wastes memory on the zero entries. A custom kernel computes only the non-zero diagonals, which keeps memory linear in sequence length.',
        'The model is initialised from a pretrained short-context checkpoint by copying its position embeddings several times, which lets pretraining continue on long documents with modest compute.'
      ]
    }
  ]
}

type SeedPaper = Omit<Paper, 'id' | 'projectIds' | 'tagIds' | 'citeKey' | 'notes' | 'abstract' | 'starred' | 'addedAt' | 'lastOpenedAt' | 'pdfFile' | 'pageCount' | 'trashedAt'> & {
  key: string
  projects: string[]
  tags: string[]
  sample?: SamplePaper
}

const PAPERS: SeedPaper[] = [
  { key: 'vaswani2017attention', title: ATTENTION.title, authors: ATTENTION.authors, venue: 'NeurIPS 2017', year: 2017, status: 'reading', progress: 0.62, projects: ['sparse'], tags: ['transformers', 'cite'], sample: ATTENTION },
  { key: 'beltagy2020longformer', title: LONGFORMER.title, authors: LONGFORMER.authors, venue: 'arXiv 2020', year: 2020, status: 'finished', progress: 1, projects: ['sparse'], tags: ['transformers'], sample: LONGFORMER },
  { key: 'zaheer2020big', title: 'Big Bird: Transformers for Longer Sequences', authors: ['Manzil Zaheer', 'Guru Guruganesh', 'Avinava Dubey'], venue: 'NeurIPS 2020', year: 2020, status: 'reading', progress: 0.4, projects: ['sparse'], tags: ['transformers'] },
  { key: 'dao2022flashattention', title: 'FlashAttention: Fast and Memory-Efficient Exact Attention with IO-Awareness', authors: ['Tri Dao', 'Daniel Y. Fu', 'Stefano Ermon', 'Atri Rudra', 'Christopher Re'], venue: 'NeurIPS 2022', year: 2022, status: 'finished', progress: 1, projects: ['sparse'], tags: ['methods', 'cite'] },
  { key: 'kitaev2020reformer', title: 'Reformer: The Efficient Transformer', authors: ['Nikita Kitaev', 'Lukasz Kaiser', 'Anselm Levskaya'], venue: 'ICLR 2020', year: 2020, status: 'unread', progress: 0, projects: ['sparse'], tags: ['methods'] },
  { key: 'child2019generating', title: 'Generating Long Sequences with Sparse Transformers', authors: ['Rewon Child', 'Scott Gray', 'Alec Radford', 'Ilya Sutskever'], venue: 'arXiv 2019', year: 2019, status: 'unread', progress: 0, projects: ['sparse'], tags: ['transformers'] },
  { key: 'gu2023mamba', title: 'Mamba: Linear-Time Sequence Modeling with Selective State Spaces', authors: ['Albert Gu', 'Tri Dao'], venue: 'arXiv 2023', year: 2023, status: 'unread', progress: 0, projects: ['sparse'], tags: ['methods'] },
  { key: 'ouyang2022training', title: 'Training language models to follow instructions with human feedback', authors: ['Long Ouyang', 'Jeff Wu', 'Xu Jiang'], venue: 'NeurIPS 2022', year: 2022, status: 'reading', progress: 0.3, projects: ['rlhf'], tags: ['cite'] },
  { key: 'ho2020denoising', title: 'Denoising Diffusion Probabilistic Models', authors: ['Jonathan Ho', 'Ajay Jain', 'Pieter Abbeel'], venue: 'NeurIPS 2020', year: 2020, status: 'finished', progress: 1, projects: ['diffusion'], tags: ['methods'] },
  { key: 'elhage2021mathematical', title: 'A Mathematical Framework for Transformer Circuits', authors: ['Nelson Elhage', 'Neel Nanda', 'Catherine Olsson'], venue: 'Transformer Circuits Thread 2021', year: 2021, status: 'unread', progress: 0, projects: ['interp'], tags: ['transformers'] }
]

const PROJECTS: Array<{ key: string } & Omit<Project, 'id' | 'icon' | 'cover' | 'trashedAt'> & Partial<Pick<Project, 'icon' | 'cover'>>> = [
  { key: 'sparse', name: 'Sparse Attention Thesis', description: 'Efficient attention mechanisms for long-document understanding — literature for chapters 2 & 3.', color: 'blue', icon: 'book', cover: { id: 'el-greco-assumption', y: 42 } },
  { key: 'rlhf', name: 'RLHF Reading Group', description: 'Weekly reading group on preference learning and alignment.', color: 'orange' },
  { key: 'diffusion', name: 'Diffusion Models', description: 'Score-based and denoising generative models.', color: 'purple' },
  { key: 'interp', name: 'Mechanistic Interp', description: 'Circuits, features and superposition.', color: 'green' },
  { key: 'vision', name: 'Bio-inspired Vision', description: 'Retina-inspired encoders and event cameras.', color: 'pink' },
  { key: 'cs229', name: 'Course — CS 229', description: 'Readings for the machine learning course.', color: 'orange' }
]

const TAGS: Array<{ key: string } & Omit<Tag, 'id'>> = [
  { key: 'transformers', name: 'Transformers', color: 'blue' },
  { key: 'cite', name: 'To cite', color: 'red' },
  { key: 'methods', name: 'Methods', color: 'green' }
]

/**
 * Highlights on "Attention Is All You Need". `quote` is the exact passage in the real arXiv
 * paper. `sampleBox` is the matching paragraph in the offline paraphrase, used when the real
 * paper could not be downloaded.
 */
export const ATTENTION_PASSAGES: Array<{ key: string; quote: string; sampleBox?: string; color: HighlightColor; comment: string; link?: string; starter?: boolean }> = [
  {
    key: 'claim',
    quote: 'We propose a new simple network architecture, the Transformer, based solely on attention mechanisms, dispensing with recurrence and convolutions entirely.',
    color: 'purple',
    comment: 'The whole paper in one sentence. Cite this when the Transformer first appears in Chapter 2.',
    starter: true
  },
  {
    key: 'definition',
    quote: 'An attention function can be described as mapping a query and a set of key-value pairs to an output, where the query, keys, values, and output are all vectors.',
    sampleBox: '0.0',
    color: 'yellow',
    comment: 'Cleanest framing I have found: attention is a soft dictionary lookup. Use this definition in the Chapter 2 intro.',
    starter: true
  },
  {
    key: 'speed',
    quote: 'dot-product attention is much faster and more space-efficient in practice, since it can be implemented using highly optimized matrix multiplication code.',
    sampleBox: '1.1',
    color: 'green',
    comment: 'The speed argument is what FlashAttention later takes to its extreme.',
    link: 'dao2022flashattention'
  },
  {
    key: 'scaling',
    quote: 'the dot products grow large in magnitude, pushing the softmax function into regions where it has extremely small gradients',
    sampleBox: '1.2',
    color: 'blue',
    comment: 'Scaling by 1/√dk keeps the softmax out of its saturated region.',
    link: 'beltagy2020longformer'
  },
  {
    key: 'heads',
    quote: 'Multi-head attention allows the model to jointly attend to information from different representation subspaces at different positions.',
    sampleBox: '2.1',
    color: 'blue',
    comment: ''
  },
  {
    key: 'paths',
    quote: 'a self-attention layer connects all positions with a constant number of sequentially executed operations, whereas a recurrent layer requires O(n) sequential operations.',
    sampleBox: '3.1',
    color: 'pink',
    comment: 'Constant path length, but every layer pays a quadratic cost in sequence length. That trade-off is the motivating problem for the whole thesis.'
  }
]

type SeededPdf = { bytes: Uint8Array; pageCount: number; real: boolean; boxes: Map<string, { page: number; rects: Highlight['rects']; text: string }> }

/**
 * The Attention paper for the sample library: the real PDF from arXiv when it can be downloaded,
 * otherwise the offline paraphrase. Set ABSTRACT_SEED_PDF=sample to always use the paraphrase
 * (the end-to-end tests do this so they run offline and see the same text every time).
 */
async function attentionPdf(): Promise<SeededPdf> {
  if (process.env.ABSTRACT_SEED_PDF !== 'sample') {
    const bytes = await downloadPdf(ATTENTION_ARXIV_URL)
    if (bytes !== null) {
      try {
        const { pageCount, found } = await findPassages(bytes, ATTENTION_PASSAGES.map((p) => p.quote))
        const boxes = new Map<string, { page: number; rects: Highlight['rects']; text: string }>()
        found.forEach((hit, i) => {
          const passage = ATTENTION_PASSAGES[i]
          if (hit !== null && passage !== undefined) boxes.set(passage.key, hit)
        })
        return { bytes, pageCount, real: true, boxes }
      } catch (error) {
        console.error('could not read the downloaded paper; using the offline sample', error)
      }
    }
  }
  const rendered = await renderSamplePdf(ATTENTION)
  const boxes = new Map<string, { page: number; rects: Highlight['rects']; text: string }>()
  for (const passage of ATTENTION_PASSAGES) {
    const box = rendered.boxes.find((b) => b.key === passage.sampleBox)
    if (box !== undefined) boxes.set(passage.key, box)
  }
  return { bytes: rendered.bytes, pageCount: rendered.pageCount, real: false, boxes }
}

const ATTENTION_SUMMARY =
  'Introduces the Transformer, a sequence model built only from attention. It drops recurrence and convolution, trains much faster, and set new state-of-the-art results on English-German and English-French translation.'

const DRAFT_MAIN = String.raw`\documentclass[11pt]{report}
\usepackage{amsmath, amssymb}
\title{Efficient Attention for Long Documents}
\author{Your Name}

\begin{document}
\maketitle

\input{sections/introduction}
\input{sections/background}

\bibliographystyle{plain}
\bibliography{references}
\end{document}
`

const DRAFT_INTRO = String.raw`\chapter{Introduction}
Long documents are where language models still struggle. This chapter motivates
why efficient attention matters and previews the contributions of the thesis.
`

const DRAFT_BACKGROUND = String.raw`\chapter{Background}
Transformer models scale poorly to long documents because self-attention costs
grow quadratically with sequence length \cite{vaswani2017attention}.

\section{Scaled dot-product attention}
Given queries $Q$, keys $K$ and values $V$, attention is computed as
\begin{equation}
  \mathrm{Attention}(Q, K, V) = \mathrm{softmax}\left(\frac{QK^\top}{\sqrt{d_k}}\right) V
\end{equation}
where $d_k$ is the key dimension. Scaling by $\sqrt{d_k}$ keeps the softmax out of
its saturated region.

\section{Sparse attention patterns}
Longformer \cite{beltagy2020longformer} replaces full attention with a sliding window
of size $w$, so the cost becomes $\mathcal{O}(n \cdot w)$. FlashAttention
\cite{dao2022flashattention} instead keeps attention exact and reduces memory traffic.
`

export type SeedKind = 'demo' | 'starter'

const SETTINGS: Library['settings'] = {
  theme: 'light',
  accent: 'blue',
  readingFont: 'serif',
  pageTint: 'white',
  paperTheme: 'light',
  readerPanelWidth: 440,
  onboarded: false,
  highlightLabels: { yellow: 'Key claim', green: 'Evidence', blue: 'Method', pink: 'Question', purple: 'To cite' },
  ai: { provider: 'anthropic', models: {}, baseUrls: {}, context: 'standard' },
  storage: { kind: 'local' }
}

const STARTER_DRAFT = String.raw`\documentclass[11pt]{article}
\usepackage{amsmath, amssymb}
\title{My first draft}
\author{Your Name}

\begin{document}
\maketitle

\section{Introduction}
This is an example draft. Type here and the live preview on the right updates as you go.

To cite a paper from your library, type @ followed by part of an author or title,
for example @vaswani, then press Enter. It becomes a citation like this one
\cite{vaswani2017attention}.

\section{An equation}
\begin{equation}
  \mathrm{Attention}(Q, K, V) = \mathrm{softmax}\left(\frac{QK^\top}{\sqrt{d_k}}\right) V
\end{equation}

\bibliographystyle{plain}
\bibliography{references}
\end{document}
`

/**
 * The library a new user starts with: one example project holding one sample paper,
 * two highlights and one short draft, so every part of the app has something to show.
 */
async function createStarterLibrary(papersDir: string): Promise<Library> {
  await mkdir(papersDir, { recursive: true })
  const now = Date.now()
  const projectId = newProjectId()
  const paperId = newPaperId()
  const source = await attentionPdf()
  const pdfFile = 'vaswani2017attention.pdf'
  await writeFile(join(papersDir, pdfFile), source.bytes)

  const highlights: Highlight[] = []
  for (const [index, passage] of ATTENTION_PASSAGES.filter((p) => p.starter === true).entries()) {
    const box = source.boxes.get(passage.key)
    if (box === undefined) continue
    const comment = index === 0 ? 'Example highlight. Click any highlight to add a comment like this one.' : ''
    highlights.push({ id: newHighlightId(), paperId, page: box.page, rects: box.rects, text: box.text, color: passage.color, comment, links: [], createdAt: now - index * 1000 })
  }

  return {
    version: 1,
    comparisons: [],
    projects: [
      { id: projectId, name: 'Example project', description: 'A sample to show how Abstract works. Move it to the trash when you are ready.', color: 'gray', icon: 'book', cover: null, trashedAt: null }
    ],
    tags: [],
    papers: [
      {
        id: paperId,
        title: ATTENTION.title,
        authors: ATTENTION.authors,
        venue: source.real ? 'NeurIPS 2017' : 'Sample excerpt',
        year: 2017,
        citeKey: 'vaswani2017attention',
        abstract: source.real ? ATTENTION_SUMMARY : ATTENTION.abstract,
        projectIds: [projectId],
        tagIds: [],
        status: 'unread',
        progress: 0,
        starred: false,
        pdfFile,
        pageCount: source.pageCount,
        notes: '## Notes\nThese are reading notes for this paper. Use headings and lists to organise them.\n\n- Each paper has its own notes.\n- Notes save automatically.',
        addedAt: now,
        lastOpenedAt: null,
        trashedAt: null
      }
    ],
    highlights,
    drafts: [
      {
        id: newDraftId(),
        title: 'Example draft',
        template: 'blank',
        projectId,
        files: [{ id: newDraftFileId(), path: 'main.tex', content: STARTER_DRAFT }],
        assets: [],
        updatedAt: now,
        trashedAt: null
      }
    ],
    settings: SETTINGS
  }
}

export async function createSeedLibrary(papersDir: string, kind: SeedKind = 'starter'): Promise<Library> {
  if (kind === 'starter') return createStarterLibrary(papersDir)

  await mkdir(papersDir, { recursive: true })
  const now = Date.now()
  const projectIds = new Map(PROJECTS.map((p) => [p.key, newProjectId()]))
  const tagIds = new Map(TAGS.map((t) => [t.key, newTagId()]))
  const paperIds = new Map(PAPERS.map((p) => [p.key, newPaperId()]))
  const lookup = <V>(map: Map<string, V>, key: string): V => {
    const value = map.get(key)
    if (value === undefined) throw new Error(`seed reference "${key}" is undefined`)
    return value
  }

  const highlights: Highlight[] = []
  const papers: Paper[] = []
  for (const [index, seed] of PAPERS.entries()) {
    const id = lookup(paperIds, seed.key)
    let pdfFile: string | null = null
    let pageCount = 0
    let abstract = ''
    if (seed.key === 'vaswani2017attention') {
      const source = await attentionPdf()
      pdfFile = `${seed.key}.pdf`
      pageCount = source.pageCount
      abstract = source.real ? ATTENTION_SUMMARY : ATTENTION.abstract
      await writeFile(join(papersDir, pdfFile), source.bytes)
      for (const [order, passage] of ATTENTION_PASSAGES.entries()) {
        const box = source.boxes.get(passage.key)
        if (box === undefined) continue
        highlights.push({
          id: newHighlightId(),
          paperId: id,
          page: box.page,
          rects: box.rects,
          text: box.text,
          color: passage.color,
          comment: passage.comment,
          links: passage.link === undefined ? [] : [lookup(paperIds, passage.link)],
          createdAt: now - order * 1000
        })
      }
    } else if (seed.sample !== undefined) {
      const rendered = await renderSamplePdf(seed.sample)
      pdfFile = `${seed.key}.pdf`
      pageCount = rendered.pageCount
      abstract = seed.sample.abstract
      await writeFile(join(papersDir, pdfFile), rendered.bytes)
    }
    papers.push({
      id,
      title: seed.title,
      authors: seed.authors,
      venue: seed.venue,
      year: seed.year,
      citeKey: seed.key,
      abstract,
      projectIds: seed.projects.map((k) => lookup(projectIds, k)),
      tagIds: seed.tags.map((k) => lookup(tagIds, k)),
      status: seed.status,
      progress: seed.progress,
      starred: index < 2,
      pdfFile,
      pageCount,
      notes: index === 0 ? '## Core mechanism\nAttention is a differentiable dictionary lookup. Compare against the sliding-window view in Longformer.\n\n## Open questions\n- Does the scaling argument still hold for very long contexts?' : '',
      addedAt: now - index * 86_400_000,
      lastOpenedAt: seed.progress > 0 ? now - index * 3_600_000 : null,
      trashedAt: null
    })
  }

  const draft: Draft = {
    id: newDraftId(),
    title: 'Thesis — Chapter 2',
    template: 'thesis',
    projectId: lookup(projectIds, 'sparse'),
    files: [
      { id: newDraftFileId(), path: 'main.tex', content: DRAFT_MAIN },
      { id: newDraftFileId(), path: 'sections/introduction.tex', content: DRAFT_INTRO },
      { id: newDraftFileId(), path: 'sections/background.tex', content: DRAFT_BACKGROUND }
    ],
    assets: [],
    updatedAt: now,
    trashedAt: null
  }

  return {
    version: 1,
    projects: PROJECTS.map(({ key, icon, cover, ...rest }) => ({ ...rest, icon: icon ?? 'folder', cover: cover ?? null, trashedAt: null, id: lookup(projectIds, key) })),
    tags: TAGS.map(({ key, ...rest }) => ({ ...rest, id: lookup(tagIds, key) })),
    papers,
    highlights,
    drafts: [draft],
    comparisons: [],
    settings: { ...SETTINGS, onboarded: true }
  }
}

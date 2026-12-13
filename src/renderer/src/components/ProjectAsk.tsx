import { useMemo, type ReactNode } from 'react'
import { clsx } from 'clsx'
import { Files } from 'lucide-react'
import type { Paper, Project } from '@shared/schema'
import { buildProjectContext } from '@/lib/projectChat'
import { useProjectTexts } from '@/lib/paperText'
import { useLibrary, useStore } from '@/state/store'
import { ChatThread } from './ChatPanel'

const SUGGESTIONS = ['Summarize each paper in one line', 'Where do these papers agree and disagree?', 'Compare their methods', 'Which paper should I read first, and why?', 'What gaps do they leave open?']

/** The project page's Ask AI tab: one conversation across every paper in the project. */
export function ProjectAsk({ project, papers }: { project: Project; papers: readonly Paper[] }): ReactNode {
  const ai = useLibrary().settings.ai
  const openPaper = useStore((s) => s.openPaper)
  const { texts, done, total } = useProjectTexts(papers)
  const reading = done < total
  const items = useMemo(() => papers.map((paper) => ({ paper, text: texts.get(paper.id) ?? null })), [papers, texts])
  // What a question with no particular words would see: enough to describe coverage in the header.
  const overview = useMemo(() => (reading || papers.length === 0 ? null : buildProjectContext(project, items, '', ai.context)), [reading, papers.length, project, items, ai.context])

  let label: string
  let warn = false
  let title = 'The papers’ text is sent with every question.'
  if (papers.length === 0) {
    label = 'No papers yet'
    warn = true
  } else if (reading) label = `Reading papers ${done + 1} of ${total}…`
  else if (overview === null) label = ''
  else {
    const missing = papers.length - overview.withText
    label = `${papers.length} ${papers.length === 1 ? 'paper' : 'papers'} · ${overview.whole ? 'everything' : 'best-matching pages'}${missing > 0 ? ` · ${missing} without text` : ''}`
    warn = missing > 0
    if (!overview.whole) title = 'The project is larger than the context size in Settings → AI assistant, so each question gets every abstract plus the pages that best match it.'
    if (missing > 0) title += ' Papers without a PDF or text layer are sent as details only.'
  }

  return (
    <div className="flex h-[min(760px,calc(100vh-120px))] min-h-[460px] flex-col overflow-hidden rounded-2xl bg-surface shadow-xs">
      <ChatThread
        threadKey={`project:${project.id}`}
        contextFor={
          reading || papers.length === 0
            ? null
            : (question) => {
                const context = buildProjectContext(project, items, question, ai.context)
                return { system: context.system, sources: context.sources }
              }
        }
        status={
          <span title={title} className={clsx('flex min-w-0 items-center gap-1.5 text-[11.5px]', warn ? 'text-amber-700 dark:text-amber-400' : 'text-fg-subtle')} data-testid="chat-context">
            <Files size={12} className={clsx('shrink-0', reading && 'animate-pulse')} />
            <span className="truncate">{label}</span>
          </span>
        }
        empty={{
          title: 'Ask across this project',
          description: 'The assistant reads every paper here with your question. Answers name the paper and page they come from.',
          suggestions: SUGGESTIONS
        }}
        inputLabel="Ask about this project"
        placeholder="Ask across these papers…"
        thinking="Reading the papers…"
        onCite={() => undefined}
        onSource={(source, page) => openPaper(source.paperId, null, page ?? undefined)}
      />
    </div>
  )
}

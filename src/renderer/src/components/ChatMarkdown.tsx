import { isValidElement, useMemo, useRef, useState, type ComponentProps, type ReactNode } from 'react'
import Markdown, { type Components } from 'react-markdown'
import remarkGfm from 'remark-gfm'
import remarkMath from 'remark-math'
import rehypeKatex from 'rehype-katex'
import { Check, Copy } from 'lucide-react'
import { prepareAnswer } from '@/lib/paperChat'
import type { Source } from '@/lib/projectChat'

const remarkPlugins = [remarkGfm, [remarkMath, { singleDollarTextMath: true }]] as NonNullable<ComponentProps<typeof Markdown>['remarkPlugins']>
// KaTeX escapes what it reads and, with trust off, emits only its own markup.
const rehypePlugins = [[rehypeKatex, { throwOnError: false, strict: 'ignore', trust: false }]] as NonNullable<ComponentProps<typeof Markdown>['rehypePlugins']>

function CopyButton({ text, label }: { text: () => string; label: string }): ReactNode {
  const [done, setDone] = useState(false)
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={() => {
        void navigator.clipboard.writeText(text())
        setDone(true)
        setTimeout(() => setDone(false), 1200)
      }}
      className="flex h-6 items-center gap-1 rounded-md px-1.5 text-[11px] text-fg-subtle transition-colors hover:bg-hover hover:text-fg"
    >
      {done ? <Check size={11} /> : <Copy size={11} />}
      {done ? 'Copied' : 'Copy'}
    </button>
  )
}

function textOf(node: ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(textOf).join('')
  if (isValidElement<{ children?: ReactNode }>(node)) return textOf(node.props.children)
  return ''
}

function CodeBlock({ children }: { children?: ReactNode }): ReactNode {
  const code = isValidElement<{ className?: string; children?: ReactNode }>(children) ? children : null
  const language = /language-([\w+#-]+)/.exec(code?.props.className ?? '')?.[1] ?? ''
  const source = textOf(code?.props.children ?? children).replace(/\n$/, '')
  return (
    <div className="chat-code overflow-hidden rounded-lg bg-muted shadow-[inset_0_0_0_1px_var(--ring)]">
      <div className="flex h-7 items-center justify-between border-b border-line pr-1 pl-3">
        <span className="font-mono text-[10.5px] text-fg-subtle">{language || 'code'}</span>
        <CopyButton label="Copy code" text={() => source} />
      </div>
      <pre className="scroll-thin overflow-x-auto px-3 py-2.5 font-mono text-[11.5px] leading-[1.6]">
        <code>{source}</code>
      </pre>
    </div>
  )
}

function Table({ children }: { children?: ReactNode }): ReactNode {
  const ref = useRef<HTMLTableElement>(null)
  // Tab-separated, so it pastes straight into a spreadsheet as cells.
  // Math cells copy as their TeX, not as the rendered glyphs plus KaTeX's hidden MathML copy.
  const cellText = (cell: HTMLTableCellElement): string => {
    const copy = cell.cloneNode(true) as HTMLElement
    copy.querySelectorAll('.katex').forEach((k) => k.replaceWith(`$${k.querySelector('annotation')?.textContent ?? ''}$`))
    return (copy.textContent ?? '').replace(/\s+/g, ' ').trim()
  }
  const asTsv = (): string => [...(ref.current?.rows ?? [])].map((row) => [...row.cells].map(cellText).join('\t')).join('\n')
  return (
    <div className="chat-table group/table relative">
      <div className="scroll-thin overflow-x-auto rounded-lg shadow-[inset_0_0_0_1px_var(--ring)]">
        <table ref={ref}>{children}</table>
      </div>
      <div className="absolute -top-3 right-1.5 rounded-md bg-surface opacity-0 shadow-sm transition-opacity group-hover/table:opacity-100 focus-within:opacity-100">
        <CopyButton label="Copy table" text={asTsv} />
      </div>
    </div>
  )
}

/** A model's answer as Markdown: GitHub tables, LaTeX math, code with a copy button, and page citations as chips. */
export function ChatMarkdown({
  text,
  onCite,
  streaming = false,
  sources,
  onSource
}: {
  text: string
  onCite: (page: number) => void
  streaming?: boolean
  /** For an answer about several papers: what each [S2] citation points to. */
  sources?: readonly Source[]
  onSource?: (source: Source, page: number | null) => void
}): ReactNode {
  const source = useMemo(() => prepareAnswer(text, streaming), [text, streaming])
  const components = useMemo<Components>(
    () => ({
      a: ({ href, children }) => {
        const cited = /^#src-(\d+)(?:-(\d+))?$/.exec(href ?? '')
        if (cited !== null) {
          const source = sources?.find((s) => s.n === Number(cited[1]))
          const page = cited[2] === undefined ? null : Number(cited[2])
          if (source === undefined) return <span>{children}</span>
          return (
            <a
              href={href}
              role="button"
              onClick={(e) => {
                e.preventDefault()
                onSource?.(source, page)
              }}
              title={page === null ? source.title : `${source.title}, page ${page}`}
              className="page-cite"
              data-testid="source-cite"
            >
              {source.label}
              {page !== null && <span className="opacity-70"> · p.{'\u2009'}{String(children).split('p.\u2009')[1] ?? page}</span>}
            </a>
          )
        }
        const page = /^#page-(\d+)$/.exec(href ?? '')?.[1]
        // A link rather than a button: a button is an atomic box, so punctuation after it could wrap onto its own line.
        if (page !== undefined)
          return (
            <a
              href={href}
              role="button"
              onClick={(e) => {
                e.preventDefault()
                onCite(Number(page))
              }}
              title={`Go to page ${page}`}
              className="page-cite"
              data-testid="page-cite"
            >
              {children}
            </a>
          )
        return (
          <a href={href} target="_blank" rel="noreferrer" className="text-accent underline decoration-accent/30 underline-offset-2 hover:decoration-accent">
            {children}
          </a>
        )
      },
      pre: ({ children }) => <CodeBlock>{children}</CodeBlock>,
      table: ({ children }) => <Table>{children}</Table>,
      // Remote images are blocked by the app's security policy; show what they were meant to be.
      img: ({ alt }) => (alt !== undefined && alt !== '' ? <span className="text-fg-muted italic">[{alt}]</span> : null)
    }),
    [onCite, sources, onSource]
  )
  return (
    <div className="chat-answer">
      <Markdown remarkPlugins={remarkPlugins} rehypePlugins={rehypePlugins} components={components}>
        {source}
      </Markdown>
    </div>
  )
}

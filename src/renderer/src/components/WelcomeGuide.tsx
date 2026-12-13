import { useEffect, useState, type ReactNode } from 'react'
import { clsx } from 'clsx'
import { BookOpen, FilePlus2, FolderOpen, HardDrive, Highlighter, Library, PenLine } from 'lucide-react'
import { useStore } from '@/state/store'
import { Button, Kbd, Modal } from './ui'

/** The Abstract mark: a sheet of paper with a folded corner and one line of text. */
export function PaperMark({ size = 28 }: { size?: number }): ReactNode {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinejoin="round" strokeLinecap="round" aria-hidden="true">
      <path d="M6 3h8l4 4v14H6z" />
      <path d="M14 3v4h4" />
      <path d="M9 8.5h3" />
    </svg>
  )
}

type Step = { icon: ReactNode; title: string; body: string; points: ReactNode[] }

const STEPS: Step[] = [
  {
    icon: <PaperMark />,
    title: 'Welcome to Abstract',
    body: 'Abstract is a place to read research papers, keep your highlights and notes, and write drafts that cite them. This short guide shows where everything is.',
    points: [
      <>Everything is saved on this Mac as you work. There is no account and no save button.</>,
      <>You can open this guide again from <b>Guide</b> at the bottom of the sidebar.</>
    ]
  },
  {
    icon: <Library size={22} />,
    title: 'Your library',
    body: 'The sidebar on the left is how you get around.',
    points: [
      <><b>Inbox</b> holds papers that are not in a project yet. <b>Recently read</b> and <b>Starred</b> help you find papers again.</>,
      <><b>Projects</b> are folders for papers. Click <b>+</b> next to Projects to make one. Right-click a project to rename it or move it to the trash.</>,
      <>We added one <b>Example project</b> so you can see how things look. Move it to the trash when you are done with it.</>
    ]
  },
  {
    icon: <FilePlus2 size={22} />,
    title: 'Add papers',
    body: 'Bring in the PDFs you want to read.',
    points: [
      <>Click <b>Add papers</b>, press <Kbd>⌘O</Kbd>, or drop PDF files onto the window.</>,
      <>Abstract copies each file into its library, so you can move or delete the original.</>,
      <>Drag a paper card onto a project in the sidebar to file it there.</>
    ]
  },
  {
    icon: <Highlighter size={22} />,
    title: 'Read and highlight',
    body: 'Open a paper to read it. Try it on the sample paper in the Example project.',
    points: [
      <>Select text to show the toolbar. Pick a color, or press <Kbd>1</Kbd> to <Kbd>5</Kbd>.</>,
      <>Click a highlight to add a comment, or choose <b>Link to paper</b> to connect it to another paper.</>,
      <>The panel on the right has your notes for that paper. Press <Kbd>⌘\</Kbd> to hide or show it.</>
    ]
  },
  {
    icon: <BookOpen size={22} />,
    title: 'Find things again',
    body: 'Your highlights and links are collected for you.',
    points: [
      <><b>All highlights</b> lists every highlight from every paper.</>,
      <><b>Knowledge graph</b> shows the ideas that run through your papers and writing.</>,
      <>Press <Kbd>⌘K</Kbd> to search papers, highlights and drafts.</>
    ]
  },
  {
    icon: <PenLine size={22} />,
    title: 'Write',
    body: 'Drafts are LaTeX documents with a live preview beside them.',
    points: [
      <>Open <b>Drafts</b> in the sidebar to start one. Pick <b>Getting started</b> if LaTeX is new to you.</>,
      <>Type <b>@</b> and part of an author or title, then press Enter, to cite a paper from your library.</>,
      <>The <b>PDF</b> tab needs a TeX engine. Install it once with <code className="rounded bg-hover px-1 text-[12px]">brew install tectonic</code>.</>
    ]
  }
]

export function WelcomeGuide(): ReactNode {
  const close = useStore((s) => s.closeDialog)
  const updateSettings = useStore((s) => s.updateSettings)
  const onboarded = useStore((s) => s.library?.settings.onboarded ?? true)
  const [index, setIndex] = useState(0)
  const [dataDir, setDataDir] = useState<string | null>(null)
  useEffect(() => {
    void window.abstractApp.dataDir().then(setDataDir)
  }, [])

  const total = STEPS.length + 1
  const last = index === total - 1
  const finish = (): void => {
    if (!onboarded) updateSettings({ onboarded: true })
    close()
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'ArrowRight') setIndex((i) => Math.min(i + 1, total - 1))
      else if (e.key === 'ArrowLeft') setIndex((i) => Math.max(i - 1, 0))
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [total])

  const step = STEPS[index]
  return (
    <Modal onClose={finish} width={540} labelledBy="guide-title">
      <div className="px-8 pt-8 pb-6">
        <div key={index} className="pop-in flex h-11 w-11 items-center justify-center rounded-xl bg-accent-soft text-accent shadow-[inset_0_0_0_1px_var(--ring)]">
          {step === undefined ? <HardDrive size={22} /> : step.icon}
        </div>
        <h2 id="guide-title" className="mt-5 text-[20px] leading-tight font-semibold tracking-[-0.015em]">
          {step === undefined ? 'Where your work is saved' : step.title}
        </h2>
        {step !== undefined ? (
          <>
            <p className="mt-2 text-[13.5px] leading-relaxed text-fg-muted">{step.body}</p>
            <ul className="mt-5 space-y-3">
              {step.points.map((point, i) => (
                <li key={i} className="flex gap-3 text-[13px] leading-relaxed">
                  <span className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-fg-subtle" />
                  <span>{point}</span>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <>
            <p className="mt-2 text-[13.5px] leading-relaxed text-fg-muted">
              Abstract keeps your library in one folder on this computer. Your PDFs, highlights, notes and drafts are saved there automatically, a moment after each change.
            </p>
            <div className="mt-5 rounded-xl bg-muted p-3.5 shadow-[inset_0_0_0_1px_var(--ring)]">
              <div className="text-[11px] font-medium text-fg-subtle">Library folder</div>
              <div className="mt-1 font-mono text-[12px] break-all">{dataDir ?? '…'}</div>
              <Button size="sm" className="mt-3" onClick={() => void window.abstractApp.revealDataDir()}>
                <FolderOpen size={13} /> {window.abstractApp.platform === 'darwin' ? 'Show in Finder' : 'Open folder'}
              </Button>
            </div>
            <ul className="mt-4 space-y-2 text-[13px] leading-relaxed">
              <li><b>library.json</b> holds your projects, highlights, notes, drafts and settings.</li>
              <li><b>papers/</b> holds a copy of every PDF you add.</li>
              <li>To move to another computer, open <b>Settings → Storage &amp; backup</b> and save a backup zip. Put it in this folder on the new computer and Abstract restores it on first start.</li>
            </ul>
          </>
        )}
      </div>
      <div className="flex items-center justify-between border-t border-line px-8 py-4">
        <div className="flex gap-1.5" aria-label={`Step ${index + 1} of ${total}`}>
          {Array.from({ length: total }, (_, i) => (
            <button
              key={i}
              type="button"
              aria-label={`Go to step ${i + 1}`}
              onClick={() => setIndex(i)}
              className={clsx('h-1.5 rounded-full transition-all duration-300 ease-[var(--ease-snappy)]', i === index ? 'w-5 bg-fg' : 'w-1.5 bg-[color-mix(in_srgb,var(--fg)_15%,transparent)] hover:bg-fg-subtle')}
            />
          ))}
        </div>
        <div className="flex gap-2">
          {index === 0 ? (
            <Button variant="ghost" onClick={finish}>
              Skip
            </Button>
          ) : (
            <Button onClick={() => setIndex(index - 1)}>Back</Button>
          )}
          <Button variant="primary" onClick={last ? finish : () => setIndex(index + 1)}>
            {last ? 'Start using Abstract' : 'Next'}
          </Button>
        </div>
      </div>
    </Modal>
  )
}

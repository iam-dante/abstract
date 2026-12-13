import { create } from 'zustand'
import { nanoid } from 'nanoid'
import { baseUrlFor, modelFor } from '@shared/ai'
import type { Paper, PaperId, ProjectId } from '@shared/schema'
import { extractionRequest, isRateLimit, parseExtraction } from '@/lib/compare'
import { TOO_LARGE_HINT, isTooLarge } from './chat'
import { readPaperText } from '@/lib/paperText'
import { useStore } from './store'

/** A paper waiting, being read, or failed. Finished rows leave the job: their answers are in the library. */
export type RowState = { status: 'queued' | 'running' | 'waiting' | 'error'; columns: string[]; error?: string }

type Job = { rows: Partial<Record<PaperId, RowState>>; total: number; finished: number }

type CompareState = {
  /** Filling in progress, per project. Kept while the app is open, so leaving the page does not stop it. */
  jobs: Partial<Record<ProjectId, Job>>
  /** Fills the given columns for each paper, two papers at a time. */
  fill: (projectId: ProjectId, work: Array<{ paper: Paper; columns: string[] }>) => void
  stop: (projectId: ProjectId) => void
  dismiss: (projectId: ProjectId, paperId: PaperId) => void
}

/** How many papers are read at once. Each request carries a whole paper, so this stays low for rate limits. */
const AT_ONCE = 2
const RATE_LIMIT_WAITS = [8_000, 20_000, 45_000]

const errorText = (e: unknown): string => (e instanceof Error ? e.message : String(e)).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')
const sleep = (ms: number, signal: { stopped: boolean }): Promise<void> =>
  new Promise((resolve) => {
    const started = Date.now()
    const tick = (): void => (signal.stopped || Date.now() - started >= ms ? resolve() : void setTimeout(tick, 250))
    tick()
  })

export const useCompare = create<CompareState>((set, get) => {
  const queues = new Map<ProjectId, Array<{ paper: Paper; columns: string[] }>>()
  const running = new Map<ProjectId, Set<string>>()
  const stopped = new Map<ProjectId, { stopped: boolean }>()

  const setRow = (projectId: ProjectId, paperId: PaperId, row: RowState | null, finished = false): void =>
    set((s) => {
      const job = s.jobs[projectId]
      if (job === undefined) return s
      const rows = { ...job.rows }
      if (row === null) delete rows[paperId]
      else rows[paperId] = row
      return { jobs: { ...s.jobs, [projectId]: { ...job, rows, finished: job.finished + (finished ? 1 : 0) } } }
    })

  const fillRow = async (projectId: ProjectId, paper: Paper, columnIds: string[], signal: { stopped: boolean }): Promise<void> => {
    const library = useStore.getState().library
    if (library === null) return
    const ai = library.settings.ai
    const model = modelFor(ai)
    const table = library.comparisons.find((c) => c.projectId === projectId)
    const columns = (table?.columns ?? []).filter((c) => columnIds.includes(c.id))
    if (columns.length === 0) return setRow(projectId, paper.id, null, true)
    if (model === '') return setRow(projectId, paper.id, { status: 'error', columns: columnIds, error: 'Choose a model in Settings → AI assistant.' })

    setRow(projectId, paper.id, { status: 'running', columns: columnIds })
    const text = paper.pdfFile === null ? null : await readPaperText(paper.pdfFile).catch(() => null)
    const { system, question } = extractionRequest(paper, text, columns, ai.context)
    for (let attempt = 0; ; attempt++) {
      if (signal.stopped) return setRow(projectId, paper.id, null)
      const id = nanoid(12)
      running.get(projectId)?.add(id)
      try {
        const result = await window.abstractApp.aiChat({ id, provider: ai.provider, model, baseUrl: baseUrlFor(ai), system, messages: [{ role: 'user', content: question }] })
        if (result.stopped || signal.stopped) return setRow(projectId, paper.id, null)
        const cells = parseExtraction(result.text, columns, text?.pages.length ?? paper.pageCount, model, Date.now())
        useStore.getState().updateComparison(projectId, (t) => {
          // Keep what the user wrote by hand, and skip columns deleted while this row was being read.
          const row = { ...(t.cells[paper.id] ?? {}) }
          for (const [columnId, cell] of Object.entries(cells)) if (row[columnId]?.edited !== true && t.columns.some((c) => c.id === columnId)) row[columnId] = cell
          return { ...t, cells: { ...t.cells, [paper.id]: row } }
        })
        return setRow(projectId, paper.id, null, true)
      } catch (e) {
        const message = errorText(e)
        const wait = RATE_LIMIT_WAITS[attempt]
        if (isRateLimit(message) && wait !== undefined) {
          setRow(projectId, paper.id, { status: 'waiting', columns: columnIds })
          await sleep(wait, signal)
          continue
        }
        const error = isTooLarge(message) ? `${message} ${TOO_LARGE_HINT}` : message
        return setRow(projectId, paper.id, { status: 'error', columns: columnIds, error }, false)
      } finally {
        running.get(projectId)?.delete(id)
      }
    }
  }

  const pump = (projectId: ProjectId): void => {
    const queue = queues.get(projectId) ?? []
    const signal = stopped.get(projectId) ?? { stopped: false }
    const active = Object.values(get().jobs[projectId]?.rows ?? {}).filter((r) => r?.status === 'running' || r?.status === 'waiting').length
    for (let slot = active; slot < AT_ONCE && queue.length > 0; slot++) {
      const next = queue.shift()
      if (next === undefined) break
      void fillRow(projectId, next.paper, next.columns, signal).finally(() => pump(projectId))
    }
  }

  return {
    jobs: {},
    fill(projectId, work) {
      if (work.length === 0) return
      const existing = get().jobs[projectId]
      // A new run after a finished or stopped one starts its count again.
      const fresh = existing === undefined || Object.values(existing.rows).every((r) => r?.status === 'error')
      if (fresh) stopped.set(projectId, { stopped: false })
      if (!running.has(projectId)) running.set(projectId, new Set())
      const queue = queues.get(projectId) ?? []
      // Failed rows not being retried keep their message.
      const rows: Partial<Record<PaperId, RowState>> = { ...(existing?.rows ?? {}) }
      for (const item of work) {
        if (rows[item.paper.id]?.status === 'running' || rows[item.paper.id]?.status === 'waiting') continue
        const queued = queue.find((q) => q.paper.id === item.paper.id)
        if (queued !== undefined) queued.columns = [...new Set([...queued.columns, ...item.columns])]
        else queue.push({ ...item })
        rows[item.paper.id] = { status: 'queued', columns: item.columns }
      }
      queues.set(projectId, queue)
      set((s) => ({ jobs: { ...s.jobs, [projectId]: { rows, total: (fresh ? 0 : (existing?.total ?? 0)) + work.length, finished: fresh ? 0 : (existing?.finished ?? 0) } } }))
      pump(projectId)
    },
    stop(projectId) {
      const signal = stopped.get(projectId)
      if (signal !== undefined) signal.stopped = true
      queues.set(projectId, [])
      for (const id of running.get(projectId) ?? []) void window.abstractApp.aiCancel(id)
      set((s) => {
        const job = s.jobs[projectId]
        if (job === undefined) return s
        const rows = Object.fromEntries(Object.entries(job.rows).filter(([, r]) => r?.status === 'error'))
        return { jobs: { ...s.jobs, [projectId]: { ...job, rows } } }
      })
    },
    dismiss(projectId, paperId) {
      setRow(projectId, paperId, null)
    }
  }
})

/** True while a project still has papers waiting or being read. */
export function isFilling(job: Job | undefined): boolean {
  return Object.values(job?.rows ?? {}).some((r) => r !== undefined && r.status !== 'error')
}


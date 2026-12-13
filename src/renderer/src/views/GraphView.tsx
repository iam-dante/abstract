import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react'
import { ArrowRight, Maximize2, Minus, Network, Plus } from 'lucide-react'
import { clsx } from 'clsx'
import type { Library, ProjectId } from '@shared/schema'
import { SWATCH_HEX } from '@/lib/colors'
import { buildIdeaGraph, UNFILED, type IdeaGraph } from '@/lib/ideaGraph'
import { ProjectGlyph } from '@/lib/projectIcons'
import { fanAround, seedPosition, Simulation, type FanPlace, type SimLink, type SimNode } from '@/lib/forceLayout'
import { loadPdf } from '@/lib/pdf'
import { TopBar } from '@/components/TopBar'
import { IdeaPanel, type Selection } from '@/components/IdeaPanel'
import { useLibrary, useStore } from '@/state/store'

export const GROUP_COLORS = ['blue', 'purple', 'teal', 'orange', 'pink', 'green', 'red'] as const
export const groupColor = (group: number | undefined): string => SWATCH_HEX[GROUP_COLORS[(group ?? 0) % GROUP_COLORS.length]!]

const ideaNode = (key: string): string => `i:${key}`
const sourceNode = (id: string): string => `s:${id}`

const pageCache = new Map<string, Promise<string>>()
/** First-page text already read, so reopening the graph needs no wait. */
const pageText = new Map<string, string>()

/** The text of a PDF's first two pages, read once per session. */
function firstPages(pdfFile: string): Promise<string> {
  let pending = pageCache.get(pdfFile)
  if (pending === undefined) {
    pending = (async () => {
      const doc = await loadPdf(pdfFile)
      let text = ''
      for (let n = 1; n <= Math.min(2, doc.numPages); n++) {
        const content = await (await doc.getPage(n)).getTextContent()
        for (const item of content.items) if ('str' in item) text += item.str + (item.hasEOL ? '\n' : ' ')
      }
      return text.slice(0, 12000)
    })()
      .catch(() => '')
      .then((text) => {
        pageText.set(pdfFile, text)
        return text
      })
    pageCache.set(pdfFile, pending)
  }
  return pending
}

function usePageTexts(library: Library): { pages: Map<string, string>; reading: number } {
  const files = useMemo(() => library.papers.filter((p) => p.trashedAt === null && p.pdfFile !== null && p.abstract.trim() === '').map((p) => p.pdfFile!), [library.papers])
  const [pages, setPages] = useState(() => new Map(pageText))
  const [reading, setReading] = useState(() => files.filter((f) => !pageText.has(f)).length)
  useEffect(() => {
    let live = true
    const queue = files.filter((f) => !pages.has(f))
    setReading(queue.length)
    if (queue.length === 0) return
    const found = new Map(pages)
    void (async () => {
      // Three at a time keeps the window responsive.
      for (let i = 0; i < queue.length; i += 3) {
        const batch = queue.slice(i, i + 3)
        const texts = await Promise.all(batch.map(firstPages))
        batch.forEach((f, n) => found.set(f, texts[n] ?? ''))
        if (!live) return
        setReading(Math.max(0, queue.length - i - 3))
      }
      if (live) setPages(found)
    })()
    return () => {
      live = false
    }
  }, [files])
  return { pages, reading }
}

/** Below this zoom, labels shrink with the graph instead of keeping their size on screen. */
const LABEL_FLOOR = 0.72

const EMPTY: IdeaGraph = { ideas: [], links: [], project: null, sources: [], sourceLinks: [], groups: new Map(), ideaByKey: new Map(), projectsOf: new Map(), shares: new Map(), meetings: [] }

const prefersReducedMotion = (): boolean => window.matchMedia('(prefers-reduced-motion: reduce)').matches

interface Camera {
  x: number
  y: number
  k: number
}

function ideaRadius(count: number): number {
  return 7 + Math.sqrt(count) * 3.6
}

/** Builds the simulation, keeping places from the last one so a rebuild doesn't jump. */
function makeSimulation(graph: IdeaGraph, withSources: boolean, previous: Map<string, { x: number; y: number }>): Simulation {
  const nodes: SimNode[] = []
  const add = (id: string, r: number, charge: number): void => {
    const p = previous.get(id) ?? seedPosition(id, nodes.length)
    nodes.push({ id, x: p.x, y: p.y, vx: 0, vy: 0, r, fx: null, fy: null, charge })
  }
  for (const idea of graph.ideas) add(ideaNode(idea.key), ideaRadius(idea.sources.length), 60 + idea.sources.length * 6)
  const links: SimLink[] = graph.links.map((l) => ({ source: ideaNode(l.a), target: ideaNode(l.b), length: 170 - l.strength * 70, strength: 0.4 + l.strength * 0.6 }))
  if (withSources) {
    const used = new Set(graph.ideas.flatMap((i) => i.sources.map((s) => s.sourceId)))
    for (const s of graph.sources) if (used.has(s.id) || graph.sourceLinks.some((l) => l.a === s.id || l.b === s.id)) add(sourceNode(s.id), s.kind === 'draft' ? 6 : 5, 22)
    for (const idea of graph.ideas) for (const s of idea.sources) links.push({ source: ideaNode(idea.key), target: sourceNode(s.sourceId), length: 120, strength: 0.5 + Math.min(0.5, s.count * 0.05) })
    for (const l of graph.sourceLinks) links.push({ source: sourceNode(l.a), target: sourceNode(l.b), length: 80, strength: 0.2 })
  }
  return new Simulation(nodes, links)
}

export function GraphView({ projectId, idea: openIdea }: { projectId: ProjectId | null; idea: string | null }): ReactNode {
  const library = useLibrary()
  const navigate = useStore((s) => s.navigate)
  const { pages, reading } = usePageTexts(library)
  // Wait for the first pages, so ideas don't reshuffle under a selection.
  const ready = reading === 0
  const project = projectId === null ? undefined : library.projects.find((p) => p.id === projectId && p.trashedAt === null)
  const scope = project === undefined ? null : project.id
  const graph = useMemo(() => (ready ? buildIdeaGraph(library, pages, scope) : EMPTY), [ready, library, pages, scope])
  const projects = useMemo(() => library.projects.filter((p) => p.trashedAt === null), [library.projects])
  const projectColor = useMemo(() => new Map<string, string>([[UNFILED, SWATCH_HEX.gray], ...projects.map((p) => [p.id as string, SWATCH_HEX[p.color]] as const)]), [projects])
  const [withSources, setWithSources] = useState(false)
  const showSourcesRef = useRef(withSources)
  showSourcesRef.current = withSources
  const [selection, setSelection] = useState<Selection>(null)
  const [trail, setTrail] = useState<string[]>([])
  const [hover, setHover] = useState<string | null>(null)
  /** Ideas and sources to light up from the panel, for example two ideas' shared papers. */
  const [bridge, setBridge] = useState<{ ideas: string[]; sources: string[] } | null>(null)
  const [, setFrame] = useState(0)

  const places = useRef(new Map<string, { x: number; y: number }>())
  const sim = useMemo(() => makeSimulation(graph, true, places.current), [graph])

  const box = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ w: 800, h: 600 })
  const sizeRef = useRef(size)
  sizeRef.current = size
  const [camera, setCamera] = useState<Camera>({ x: 0, y: 0, k: 1 })
  const cameraRef = useRef(camera)
  cameraRef.current = camera
  const touched = useRef(false)
  const tween = useRef<number | null>(null)

  useEffect(() => {
    const el = box.current
    if (el === null) return
    const observer = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }))
    observer.observe(el)
    setSize({ w: el.clientWidth, h: el.clientHeight })
    return () => observer.disconnect()
  }, [])

  const moveCamera = useCallback((to: Camera) => {
    if (tween.current !== null) cancelAnimationFrame(tween.current)
    if (prefersReducedMotion()) {
      setCamera(to)
      return
    }
    const from = cameraRef.current
    const start = performance.now()
    const step = (now: number): void => {
      const t = Math.min(1, (now - start) / 520)
      const e = 1 - Math.pow(1 - t, 4)
      setCamera({ x: from.x + (to.x - from.x) * e, y: from.y + (to.y - from.y) * e, k: from.k + (to.k - from.k) * e })
      tween.current = t < 1 ? requestAnimationFrame(step) : null
    }
    tween.current = requestAnimationFrame(step)
  }, [])

  /** The camera that frames these points, without moving there. */
  const frame = useCallback((points: Array<{ x: number; y: number; r: number }>, maxZoom: number, pad: number): Camera => {
    const minX = Math.min(...points.map((n) => n.x - n.r)) - pad
    const maxX = Math.max(...points.map((n) => n.x + n.r)) + pad
    const minY = Math.min(...points.map((n) => n.y - n.r)) - pad
    const maxY = Math.max(...points.map((n) => n.y + n.r)) + pad
    const { w, h } = sizeRef.current
    const k = Math.max(0.3, Math.min(maxZoom, w / (maxX - minX), h / (maxY - minY)))
    return { x: -((minX + maxX) / 2) * k, y: -((minY + maxY) / 2) * k, k }
  }, [])

  const fit = useCallback(
    (ids: string[] | null, maxZoom = 1.35, extra: Array<{ x: number; y: number; r: number }> = [], pad = 70) => {
      // "Everything" means everything on screen: papers only count when they are shown.
      const visible = (n: SimNode): boolean => showSourcesRef.current || n.id.startsWith('i:')
      const nodes = [...(ids === null ? sim.nodes.filter(visible) : sim.nodes.filter((n) => ids.includes(n.id))), ...extra]
      if (nodes.length === 0) return
      moveCamera(frame(nodes, maxZoom, pad))
    },
    [sim, moveCamera, frame]
  )

  // Settle most of the layout before the first paint, then let the rest move on screen.
  useEffect(() => {
    const reduce = prefersReducedMotion()
    sim.run(reduce ? 600 : places.current.size > 0 ? 40 : 140)
    if (!touched.current) fit(null, 1.5)
    setFrame((f) => f + 1)
    if (reduce) return
    let raf = 0
    const loop = (): void => {
      if (!sim.settled) {
        sim.tick()
        if (sim.settled && !touched.current) fit(null, 1.5)
        for (const n of sim.nodes) places.current.set(n.id, { x: n.x, y: n.y })
        setFrame((f) => f + 1)
      }
      raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [sim])
  useEffect(() => {
    for (const n of sim.nodes) places.current.set(n.id, { x: n.x, y: n.y })
  })
  // Until the user moves the view or picks something, keep everything in view as the window changes.
  useEffect(() => {
    if (!touched.current) fit(null, 1.5)
  }, [size, fit])

  // What is lit: the selected idea or source and its neighbours, or the hovered one's.
  const focusId = selection === null ? null : selection.kind === 'idea' ? ideaNode(selection.key) : sourceNode(selection.id)
  const neighbourhood = useCallback(
    (id: string): Set<string> => {
      const lit = new Set([id])
      if (id.startsWith('i:')) {
        const key = id.slice(2)
        for (const s of graph.ideaByKey.get(key)?.sources ?? []) lit.add(sourceNode(s.sourceId))
        for (const l of graph.links) {
          if (l.a === key) lit.add(ideaNode(l.b))
          if (l.b === key) lit.add(ideaNode(l.a))
        }
      } else {
        const sid = id.slice(2)
        for (const i of graph.ideas) if (i.sources.some((s) => s.sourceId === sid)) lit.add(ideaNode(i.key))
        for (const l of graph.sourceLinks) {
          if (l.a === sid) lit.add(sourceNode(l.b))
          if (l.b === sid) lit.add(sourceNode(l.a))
        }
      }
      return lit
    },
    [graph]
  )
  const lit = useMemo(() => {
    const base = focusId ?? hover
    if (base === null) return null
    const set = neighbourhood(base)
    if (focusId !== null && hover !== null && hover !== focusId) for (const id of neighbourhood(hover)) if (set.has(id)) set.add(id)
    return set
  }, [focusId, hover, neighbourhood])
  const bridged = useMemo(() => (bridge === null ? null : new Set([...bridge.ideas.map(ideaNode), ...bridge.sources.map(sourceNode), ...(focusId === null ? [] : [focusId])])), [bridge, focusId])

  // A selected idea's papers fan out on both sides of it, easing in from where they were.
  const [fan, setFan] = useState<{ centre: string; places: Map<string, FanPlace>; t: number } | null>(null)
  const fanTween = useRef<number | null>(null)
  const select = useCallback(
    (next: Selection, opts: { hop?: boolean } = {}) => {
      setSelection(next)
      setBridge(null)
      if (fanTween.current !== null) cancelAnimationFrame(fanTween.current)
      if (next === null) {
        setTrail([])
        setFan(null)
        fit(null, 1.5)
        return
      }
      touched.current = true
      if (next.kind === 'idea') setTrail((t) => (opts.hop === true ? [...t.filter((k) => k !== next.key), next.key] : [next.key]))
      const id = next.kind === 'idea' ? ideaNode(next.key) : sourceNode(next.id)
      const centre = sim.node(id)
      const idea = next.kind === 'idea' ? graph.ideaByKey.get(next.key) : undefined
      if (idea === undefined || centre === undefined) {
        setFan(null)
        fit([...neighbourhood(id)], 1.5)
        return
      }
      // Offsets from the idea, so the fan follows it if it moves.
      const places = fanAround({ x: 0, y: 0 }, idea.sources.map((s) => sourceNode(s.sourceId)))
      // Paper titles keep their size on screen, so how wide they are in the graph depends on the
      // zoom the camera lands on. Two passes settle it.
      const points = (k: number): Array<{ x: number; y: number; r: number }> => {
        const label = 245 / Math.max(LABEL_FLOOR, k) + 12
        return [{ x: centre.x, y: centre.y, r: centre.r }, ...[...places.values()].map((p) => ({ x: centre.x + p.x + (p.side === 'right' ? label : -label), y: centre.y + p.y, r: 8 }))]
      }
      moveCamera(frame(points(frame(points(1), 1.5, 30).k), 1.5, 30))
      if (prefersReducedMotion()) {
        setFan({ centre: id, places, t: 1 })
        return
      }
      const start = performance.now()
      const step = (now: number): void => {
        const t = Math.min(1, (now - start) / 560)
        setFan({ centre: id, places, t: 1 - Math.pow(1 - t, 3) })
        fanTween.current = t < 1 ? requestAnimationFrame(step) : null
      }
      fanTween.current = requestAnimationFrame(step)
    },
    [fit, frame, moveCamera, neighbourhood, sim, graph]
  )
  const at = (n: SimNode): { x: number; y: number } => {
    const f = fan?.places.get(n.id)
    const c = fan === null ? undefined : sim.node(fan.centre)
    if (f === undefined || fan === null || c === undefined) return n
    return { x: n.x + (c.x + f.x - n.x) * fan.t, y: n.y + (c.y + f.y - n.y) * fan.t }
  }

  // Switching project starts fresh; ideas both graphs share keep their places, so the move is smooth.
  const shownScope = useRef(scope)
  useEffect(() => {
    if (shownScope.current === scope) return
    shownScope.current = scope
    touched.current = false
    setSelection(null)
    setTrail([])
    setFan(null)
    setBridge(null)
    setHover(null)
  }, [scope])
  // Opening with an idea named in the route selects it once the graph is ready.
  const opened = useRef<string | null>(null)
  useEffect(() => {
    if (openIdea === null || !graph.ideaByKey.has(openIdea)) return
    const id = `${scope ?? ''}:${openIdea}`
    if (opened.current === id) return
    opened.current = id
    select({ kind: 'idea', key: openIdea })
  }, [graph, openIdea, scope, select])

  // A rebuilt graph may no longer have the selected idea.
  useEffect(() => {
    if (selection?.kind === 'idea' && !graph.ideaByKey.has(selection.key)) select(null)
    if (selection?.kind === 'source' && !graph.sources.some((x) => x.id === selection.id)) select(null)
  }, [graph, selection, select])

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape' && selection !== null) select(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [selection, select])

  // Dragging nodes and panning the canvas.
  const drag = useRef<{ kind: 'pan' | 'node'; id?: string; x: number; y: number; moved: boolean; cam: Camera } | null>(null)
  const toWorld = (clientX: number, clientY: number): { x: number; y: number } => {
    const rect = box.current!.getBoundingClientRect()
    const c = cameraRef.current
    return { x: (clientX - rect.left - size.w / 2 - c.x) / c.k, y: (clientY - rect.top - size.h / 2 - c.y) / c.k }
  }
  const onPointerDown = (e: ReactPointerEvent, nodeId?: string): void => {
    if (e.button !== 0) return
    e.stopPropagation()
    ;(e.currentTarget as Element).setPointerCapture?.(e.pointerId)
    drag.current = { kind: nodeId === undefined ? 'pan' : 'node', id: nodeId, x: e.clientX, y: e.clientY, moved: false, cam: cameraRef.current }
  }
  const onPointerMove = (e: ReactPointerEvent): void => {
    const d = drag.current
    if (d === null) return
    if (!d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 4) return
    d.moved = true
    touched.current = true
    if (d.kind === 'pan') {
      if (tween.current !== null) cancelAnimationFrame(tween.current)
      setCamera({ ...d.cam, x: d.cam.x + e.clientX - d.x, y: d.cam.y + e.clientY - d.y })
    } else if (d.id !== undefined) {
      const n = sim.node(d.id)
      if (n === undefined) return
      const p = toWorld(e.clientX, e.clientY)
      n.fx = p.x
      n.fy = p.y
      sim.reheat(0.25)
      // With reduced motion there is no animation loop, so move the layout here.
      if (prefersReducedMotion()) sim.run(6)
      setFrame((f) => f + 1)
    }
  }
  const onPointerUp = (): void => {
    const d = drag.current
    drag.current = null
    if (d === null) return
    if (d.kind === 'node' && d.id !== undefined) {
      const n = sim.node(d.id)
      if (n !== undefined) {
        n.fx = null
        n.fy = null
      }
      if (!d.moved) {
        if (d.id.startsWith('i:')) select({ kind: 'idea', key: d.id.slice(2) })
        else select({ kind: 'source', id: d.id.slice(2) })
      }
    } else if (d.kind === 'pan' && !d.moved && selection !== null) select(null)
  }
  const onWheel = (e: React.WheelEvent): void => {
    touched.current = true
    if (tween.current !== null) cancelAnimationFrame(tween.current)
    const rect = box.current!.getBoundingClientRect()
    const c = cameraRef.current
    if (!e.ctrlKey && !e.metaKey) {
      // Scrolling pans; pinching (which arrives with Ctrl) or Cmd-scroll zooms.
      setCamera({ ...c, x: c.x - e.deltaX, y: c.y - e.deltaY })
      return
    }
    const k = Math.max(0.25, Math.min(3, c.k * Math.exp(-e.deltaY * (e.ctrlKey ? 0.012 : 0.004))))
    const mx = e.clientX - rect.left - size.w / 2
    const my = e.clientY - rect.top - size.h / 2
    setCamera({ k, x: mx - ((mx - c.x) / c.k) * k, y: my - ((my - c.y) / c.k) * k })
  }
  const zoomBy = (factor: number): void => {
    const c = cameraRef.current
    const k = Math.max(0.25, Math.min(3, c.k * factor))
    moveCamera({ k, x: (c.x / c.k) * k, y: (c.y / c.k) * k })
  }

  const paperCount = graph.sources.filter((s) => s.kind === 'paper').length
  const paperTotal = library.papers.filter((p) => p.trashedAt === null).length
  const draftCount = graph.sources.filter((s) => s.kind === 'draft').length
  const sourceById = useMemo(() => new Map(graph.sources.map((s) => [s.id, s])), [graph.sources])
  const selectedIdea = selection?.kind === 'idea' ? graph.ideaByKey.get(selection.key) : undefined
  // Across the whole library an idea takes the colour of the project it is most in; inside one
  // project, the colour of the group of ideas it travels with.
  const accentFor = (key: string): string => (scope === null ? (projectColor.get(graph.shares.get(key)?.[0]?.projectId ?? UNFILED) ?? SWATCH_HEX.gray) : groupColor(graph.groups.get(key)))
  const focusColor = selectedIdea !== undefined ? accentFor(selectedIdea.key) : 'var(--accent)'
  const showLabel = (key: string, count: number): boolean => camera.k > 0.95 || count >= 3 || lit?.has(ideaNode(key)) === true

  const state = (id: string): 'lit' | 'dim' | 'rest' => (bridged !== null ? (bridged.has(id) ? 'lit' : 'dim') : lit === null ? 'rest' : lit.has(id) ? 'lit' : 'dim')

  const legendProjects = useMemo(() => {
    const present = new Set([...graph.shares.values()].flatMap((list) => list.map((x) => x.projectId)))
    const named = projects.filter((p) => present.has(p.id)).map((p) => ({ id: p.id as string, name: p.name, color: SWATCH_HEX[p.color] }))
    return [...named.slice(0, 4), ...(present.has(UNFILED) ? [{ id: UNFILED, name: 'No project', color: SWATCH_HEX.gray }] : [])]
  }, [graph, projects])

  // A small card over the idea under the pointer.
  const hoverIdea = hover !== null && hover.startsWith('i:') && drag.current === null && hover !== focusId ? graph.ideaByKey.get(hover.slice(2)) : undefined
  const hoverNode = hoverIdea === undefined ? undefined : sim.node(ideaNode(hoverIdea.key))
  const hoverCard =
    hoverIdea === undefined || hoverNode === undefined ? null : (
      <div
        className="graph-card pointer-events-none absolute z-10 w-max max-w-[260px] rounded-lg px-3 py-2 shadow-md frosted"
        style={{ left: size.w / 2 + camera.x + hoverNode.x * camera.k, top: size.h / 2 + camera.y + (hoverNode.y - hoverNode.r) * camera.k - 10, transform: 'translate(-50%, -100%)' }}
        role="tooltip"
      >
        <p className="text-[13px] leading-snug font-semibold">{hoverIdea.label}</p>
        <p className="mt-0.5 text-[11.5px] text-fg-muted">
          {(() => {
            const p = hoverIdea.sources.filter((x) => sourceById.get(x.sourceId)?.kind === 'paper').length
            const d = hoverIdea.sources.length - p
            const own = hoverIdea.sources.reduce((n, x) => n + x.own, 0)
            return [`${p} ${p === 1 ? 'paper' : 'papers'}`, d > 0 ? `${d} ${d === 1 ? 'draft' : 'drafts'}` : '', own > 0 ? `${own} in your notes` : ''].filter(Boolean).join(' · ')
          })()}
        </p>
        {scope === null && (graph.shares.get(hoverIdea.key) ?? []).length > 0 && (
          <div className="mt-1.5 flex flex-wrap gap-x-2.5 gap-y-0.5">
            {(graph.shares.get(hoverIdea.key) ?? []).slice(0, 4).map((share) => (
              <span key={share.projectId} className="flex items-center gap-1 text-[11px] text-fg-muted">
                <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: projectColor.get(share.projectId) }} />
                {share.projectId === UNFILED ? 'No project' : (projects.find((p) => p.id === share.projectId)?.name ?? '')} {share.count}
              </span>
            ))}
          </div>
        )}
      </div>
    )

  return (
    <div className="flex h-full min-w-0 flex-1 flex-col">
      <TopBar className="gap-3 px-5">
        <h1 className="flex items-center gap-1.5 text-[14px] font-semibold tracking-[-0.01em]">
          Knowledge graph
          {project !== undefined && (
            <>
              <span className="font-normal text-fg-subtle">/</span>
              <ProjectGlyph icon={project.icon} color={project.color} size={15} />
              <span>{project.name}</span>
            </>
          )}
        </h1>
        <span className="text-[12.5px] text-fg-subtle">
          {graph.ideas.length} ideas across {paperCount} {paperCount === 1 ? 'paper' : 'papers'}
          {draftCount > 0 ? ` and ${draftCount} ${draftCount === 1 ? 'draft' : 'drafts'}` : ''}
        </span>
        {reading > 0 && (
          <span className="graph-reading flex items-center gap-1.5 text-[12px] text-fg-subtle">
            <span className="graph-reading-dot" /> Reading your papers…
          </span>
        )}
        <div className="no-drag ml-auto flex rounded-md bg-muted p-0.5 text-[12px]" role="group" aria-label="What the graph shows">
          {[
            { on: false, label: 'Ideas' },
            { on: true, label: 'Ideas and papers' }
          ].map((o) => (
            <button key={o.label} type="button" aria-pressed={withSources === o.on} onClick={() => setWithSources(o.on)} className={clsx('rounded-[4px] px-2.5 py-1 transition-colors', withSources === o.on ? 'bg-surface text-fg shadow-xs' : 'text-fg-muted hover:text-fg')}>
              {o.label}
            </button>
          ))}
        </div>
      </TopBar>
      <nav className="graph-tabs flex h-11 shrink-0 items-center gap-1 overflow-x-auto border-b border-line px-4" role="tablist" aria-label="Which graph">
        <GraphTab active={scope === null} onClick={() => navigate({ kind: 'graph', projectId: null })} icon={<Network size={14} />} label="All projects" count={paperTotal} color="var(--accent)" />
        <span className="mx-1 h-4 w-px shrink-0 bg-line" aria-hidden />
        {projects.map((p) => (
          <GraphTab
            key={p.id}
            active={scope === p.id}
            onClick={() => navigate({ kind: 'graph', projectId: p.id })}
            icon={<ProjectGlyph icon={p.icon} color={p.color} size={15} />}
            label={p.name}
            count={library.papers.filter((x) => x.trashedAt === null && x.projectIds.includes(p.id)).length}
            color={SWATCH_HEX[p.color]}
          />
        ))}
      </nav>
      <div className="flex min-h-0 flex-1">
        <div
          ref={box}
          className="graph-canvas relative min-w-0 flex-1 touch-none select-none overflow-hidden"
          onPointerDown={(e) => onPointerDown(e)}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          onWheel={onWheel}
          data-testid="graph-canvas"
        >
          {!ready ? (
            <div className="absolute inset-0 flex items-center justify-center text-[13px] text-fg-subtle">Reading your papers…</div>
          ) : graph.ideas.length === 0 || (project !== undefined && graph.sources.length < 2) ? (
            <div className="absolute inset-0 flex items-center justify-center p-10">
              <div className="graph-empty max-w-sm text-center" onPointerDown={(e) => e.stopPropagation()}>
                <svg width="120" height="64" viewBox="0 0 120 64" className="mx-auto mb-4" aria-hidden>
                  <path d="M24 40 Q60 6 96 34" fill="none" stroke="var(--fg)" strokeOpacity="0.18" strokeDasharray="3 5" />
                  <circle cx="24" cy="40" r="10" fill="color-mix(in srgb, var(--accent) 14%, var(--app))" stroke="var(--accent)" strokeWidth="1.5" />
                  <circle cx="96" cy="34" r="7" fill="var(--app)" stroke="var(--fg)" strokeOpacity="0.3" strokeWidth="1.5" strokeDasharray="2.5 2.5" />
                  <circle cx="60" cy="54" r="4" fill="var(--app)" stroke="var(--fg)" strokeOpacity="0.25" strokeWidth="1.3" />
                </svg>
                {project !== undefined && graph.sources.length < 2 ? (
                  <>
                    <p className="text-[15px] font-medium">{project.name} needs one more source</p>
                    <p className="mt-2 text-[13px] leading-relaxed text-fg-muted">
                      It has {graph.sources.length === 0 ? 'no papers or drafts' : graph.sources[0]!.kind === 'draft' ? 'one draft' : 'one paper'} so far. Ideas show up when a phrase turns up in two or more papers or drafts of the project.
                    </p>
                  </>
                ) : (
                  <>
                    <p className="text-[15px] font-medium">No shared ideas yet</p>
                    <p className="mt-2 text-[13px] leading-relaxed text-fg-muted">Ideas appear when the same phrase turns up in two or more papers or drafts. Highlight passages and take notes, and they will start to connect here.</p>
                  </>
                )}
                {project !== undefined && (
                  <div className="mt-4 flex justify-center gap-2">
                    <button type="button" onClick={() => navigate({ kind: 'graph', projectId: null })} className="rounded-md bg-fg px-3 py-1.5 text-[12.5px] font-medium text-app hover:opacity-90">
                      See all projects
                    </button>
                    <button type="button" onClick={() => navigate({ kind: 'library', scope: { kind: 'project', projectId: project.id } })} className="rounded-md px-3 py-1.5 text-[12.5px] text-fg-muted hairline hover:bg-hover hover:text-fg">
                      Open {project.name}
                    </button>
                  </div>
                )}
              </div>
            </div>
          ) : (
            <svg width={size.w} height={size.h} className="block" role="img" aria-label="Ideas and the papers and drafts they appear in">
              <defs>
                <filter id="idea-glow" x="-100%" y="-100%" width="300%" height="300%">
                  <feGaussianBlur stdDeviation="6" />
                </filter>
              </defs>
              <g transform={`translate(${size.w / 2 + camera.x},${size.h / 2 + camera.y}) scale(${camera.k})`} style={{ ['--lk' as string]: String(1 / Math.max(LABEL_FLOOR, camera.k)) }}>
                {/* Idea to source. */}
                {graph.ideas.flatMap((idea) =>
                    idea.sources.map((s) => {
                      const a = sim.node(ideaNode(idea.key))
                      const b = sim.node(sourceNode(s.sourceId))
                      if (a === undefined || b === undefined) return null
                      const pb = at(b)
                      const on = (state(a.id) === 'lit' && state(b.id) === 'lit' && (focusId === null || focusId === a.id || focusId === b.id || hover === a.id || hover === b.id || bridged !== null)) || false
                      if (!on && !withSources) return null
                      return <line key={`${idea.key}>${s.sourceId}`} x1={a.x} y1={a.y} x2={pb.x} y2={pb.y} className={clsx('graph-edge', on && 'is-on')} stroke={on ? accentFor(idea.key) : 'var(--fg)'} strokeOpacity={on ? 0.5 : lit === null && bridged === null ? 0.08 : 0.03} strokeWidth={on ? 1.2 : 0.8} />
                    })
                  )}
                {/* User-made links between sources. */}
                {withSources &&
                  graph.sourceLinks.map((l) => {
                    const a = sim.node(sourceNode(l.a))
                    const b = sim.node(sourceNode(l.b))
                    if (a === undefined || b === undefined) return null
                    const on = lit !== null && lit.has(a.id) && lit.has(b.id)
                    if (!withSources && !on) return null
                    const pa = at(a)
                    const pb = at(b)
                    return <line key={`${l.a}-${l.b}`} x1={pa.x} y1={pa.y} x2={pb.x} y2={pb.y} stroke="var(--fg)" strokeOpacity={on ? 0.45 : lit === null ? 0.22 : 0.05} strokeDasharray="3 4" strokeWidth={1} />
                  })}
                {/* Idea to idea. */}
                {graph.links.map((l) => {
                  const a = sim.node(ideaNode(l.a))
                  const b = sim.node(ideaNode(l.b))
                  if (a === undefined || b === undefined) return null
                  const mx = (a.x + b.x) / 2
                  const my = (a.y + b.y) / 2
                  const bend = 0.12
                  const cx = mx - (b.y - a.y) * bend
                  const cy = my + (b.x - a.x) * bend
                  const touches = focusId === null ? (hover === a.id || hover === b.id) : focusId === a.id || focusId === b.id
                  const on = (lit !== null && touches) || (bridged !== null && bridged.has(a.id) && bridged.has(b.id))
                  const color = accentFor(selectedIdea !== undefined && focusId === b.id ? l.b : l.a)
                  return (
                    <path
                      key={`${l.a}~${l.b}`}
                      d={`M${a.x},${a.y} Q${cx},${cy} ${b.x},${b.y}`}
                      fill="none"
                      className={clsx('graph-edge', on && 'is-on graph-flow')}
                      stroke={on ? color : accentFor(l.a)}
                      strokeOpacity={on ? 0.85 : lit === null && bridged === null ? 0.1 + l.strength * 0.28 : 0.04}
                      strokeWidth={on ? 1.4 + l.strength * 2 : 0.8 + l.strength * 1.8}
                    />
                  )
                })}
                {/* Sources. */}
                {graph.sources.map((s) => {
                    const n = sim.node(sourceNode(s.id))
                    if (n === undefined) return null
                    const st = state(n.id)
                    if (!withSources && st !== 'lit') return null
                    if (!withSources && lit === null && bridged === null) return null
                    const selected = focusId === n.id
                    const showName = selected || hover === n.id || (st === 'lit' && (lit !== null || bridged !== null))
                    const fill = st === 'lit' && focusId !== null ? focusColor : 'var(--surface)'
                    const p = at(n)
                    const fanned = fan?.places.get(n.id)
                    return (
                      <g
                        key={s.id}
                        className="graph-node cursor-pointer"
                        style={{ opacity: st === 'dim' ? 0.18 : 1 }}
                        transform={`translate(${p.x},${p.y})`}
                        onPointerDown={(e) => onPointerDown(e, n.id)}
                        onPointerEnter={() => setHover(n.id)}
                        onPointerLeave={() => setHover((h) => (h === n.id ? null : h))}
                        data-source={s.title}
                      >
                        <circle r={14} fill="transparent" />
                        <g className="graph-pop">
                        {s.kind === 'draft' ? (
                          <rect x={-n.r} y={-n.r} width={n.r * 2} height={n.r * 2} rx={1.5} transform="rotate(45)" fill={fill} stroke="var(--fg)" strokeOpacity={0.55} strokeWidth={1.3} />
                        ) : (
                          <circle r={n.r} fill={fill} stroke="var(--fg)" strokeOpacity={0.5} strokeWidth={1.3} />
                        )}
                        </g>
                        {showName &&
                          (fanned !== undefined ? (
                            <text x={fanned.side === 'right' ? n.r + 8 : -n.r - 8} y={4} textAnchor={fanned.side === 'right' ? 'start' : 'end'} className="graph-label graph-label-source" style={{ opacity: fan?.t ?? 1 }}>
                              {s.title.length > 38 ? `${s.title.slice(0, 36)}…` : s.title}
                            </text>
                          ) : (
                            <text y={n.r + 13} textAnchor="middle" className="graph-label graph-label-source">
                              {s.title.length > 42 ? `${s.title.slice(0, 40)}…` : s.title}
                            </text>
                          ))}
                      </g>
                    )
                  })}
                {/* Ideas. */}
                {graph.ideas.map((idea) => {
                  const n = sim.node(ideaNode(idea.key))
                  if (n === undefined) return null
                  const color = accentFor(idea.key)
                  const st = state(n.id)
                  const selected = focusId === n.id
                  const splits = scope === null ? ringSplits(graph.shares.get(idea.key) ?? [], n.r, projectColor) : []
                  return (
                    <g
                      key={idea.key}
                      className="graph-node graph-idea cursor-pointer outline-none"
                      style={{ opacity: st === 'dim' ? 0.16 : 1 }}
                      transform={`translate(${n.x},${n.y})`}
                      onPointerDown={(e) => onPointerDown(e, n.id)}
                      onPointerEnter={() => setHover(n.id)}
                      onPointerLeave={() => setHover((h) => (h === n.id ? null : h))}
                      tabIndex={0}
                      role="button"
                      aria-label={`${idea.label}, in ${idea.sources.length} sources`}
                      aria-pressed={selected}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault()
                          select({ kind: 'idea', key: idea.key })
                        }
                      }}
                      data-idea={idea.label}
                    >
                      <g className="graph-pop">
                      {selected && <circle r={n.r + 10} fill={color} opacity={0.35} filter="url(#idea-glow)" className="graph-halo" />}
                      <circle r={n.r + 4} fill="none" stroke={color} strokeOpacity={selected ? 0.6 : st === 'lit' && lit !== null ? 0.35 : 0} strokeWidth={1} className="graph-ring" />
                      <circle className="graph-dot" r={n.r} fill={selected ? color : `color-mix(in srgb, ${color} 16%, var(--app))`} stroke={color} strokeWidth={selected || splits.length > 1 ? 0 : 1.6} />
                      {!selected && splits.map((seg) => <circle key={seg.projectId} r={n.r} fill="none" stroke={seg.color} strokeWidth={2.4} strokeDasharray={`${seg.length} ${seg.gap}`} strokeDashoffset={seg.offset} transform="rotate(-90)" />)}
                      {idea.named && <circle r={2.2} fill={selected ? 'var(--app)' : color} />}
                      </g>
                      {showLabel(idea.key, idea.sources.length) && (
                        <text y={n.r + 15} textAnchor="middle" className={clsx('graph-label', selected && 'is-selected')}>
                          {idea.label}
                        </text>
                      )}
                    </g>
                  )
                })}
              </g>
            </svg>
          )}
          {hoverCard}
          <div className="pointer-events-none absolute bottom-4 left-4 flex max-w-[calc(100%-150px)] flex-wrap items-center gap-x-4 gap-y-1 rounded-md px-2.5 py-1.5 text-[11.5px] text-fg-subtle frosted hairline">
            <span className="flex items-center gap-1.5">
              <svg width="12" height="12" aria-hidden><circle cx="6" cy="6" r="5" fill="color-mix(in srgb, var(--accent) 16%, var(--app))" stroke="var(--accent)" strokeWidth="1.4" /></svg>Idea
            </span>
            <>
                <span className="flex items-center gap-1.5">
                  <svg width="10" height="10" aria-hidden><circle cx="5" cy="5" r="3.8" fill="var(--surface)" stroke="var(--fg)" strokeOpacity="0.5" strokeWidth="1.2" /></svg>Paper
                </span>
                <span className="flex items-center gap-1.5">
                  <svg width="10" height="10" aria-hidden><rect x="2" y="2" width="6" height="6" transform="rotate(45 5 5)" fill="var(--surface)" stroke="var(--fg)" strokeOpacity="0.55" strokeWidth="1.2" /></svg>Your writing
                </span>
            </>
            {scope === null && legendProjects.length > 0 && (
              <span className="flex items-center gap-2 border-l border-line pl-3">
                Ring: projects
                {legendProjects.map((p) => (
                  <span key={p.id} className="flex items-center gap-1">
                    <span className="h-2 w-2 rounded-full" style={{ backgroundColor: p.color }} />
                    {p.name}
                  </span>
                ))}
              </span>
            )}
          </div>
          <div className="no-drag absolute right-4 bottom-4 flex items-center rounded-md frosted hairline" onPointerDown={(e) => e.stopPropagation()}>
            <button type="button" aria-label="Zoom out" className="flex h-8 w-8 items-center justify-center text-fg-muted hover:text-fg" onClick={() => zoomBy(1 / 1.3)}>
              <Minus size={14} />
            </button>
            <button type="button" aria-label="Fit everything" className="flex h-8 w-8 items-center justify-center text-fg-muted hover:text-fg" onClick={() => fit(null, 1.5)}>
              <Maximize2 size={13} />
            </button>
            <button type="button" aria-label="Zoom in" className="flex h-8 w-8 items-center justify-center text-fg-muted hover:text-fg" onClick={() => zoomBy(1.3)}>
              <Plus size={14} />
            </button>
          </div>
        </div>
        <IdeaPanel
          graph={graph}
          library={library}
          selection={selection}
          trail={trail}
          sourceById={sourceById}
          colorFor={accentFor}
          onSelect={(next, hop) => select(next, { hop })}
          onBridge={setBridge}
          projects={projects}
          projectColor={projectColor}
          onOpenProject={(id, ideaKey) => navigate({ kind: 'graph', projectId: id as ProjectId, idea: ideaKey })}
          onHoverSource={(id) => setHover(id === null ? null : sourceNode(id))}
        />
      </div>
    </div>
  )
}

function GraphTab({ active, onClick, icon, label, count, color }: { active: boolean; onClick: () => void; icon: ReactNode; label: string; count: number; color: string }): ReactNode {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      onClick={onClick}
      className={clsx('graph-tab relative flex h-8 shrink-0 items-center gap-2 rounded-md px-2.5 text-[13px] transition-colors', active ? 'bg-surface font-medium text-fg shadow-xs' : 'text-fg-muted hover:bg-hover hover:text-fg')}
      style={{ ['--tab' as string]: color }}
    >
      {icon}
      <span className="max-w-[160px] truncate">{label}</span>
      <span className="text-[11px] tabular-nums text-fg-subtle">{count}</span>
    </button>
  )
}

/** Splits an idea's outline into arcs, one per project, in proportion to where it appears. */
function ringSplits(shares: Array<{ projectId: string; count: number }>, r: number, colors: Map<string, string>): Array<{ projectId: string; color: string; length: number; gap: number; offset: number }> {
  if (shares.length < 2) return []
  const total = shares.reduce((n, s) => n + s.count, 0)
  const circumference = 2 * Math.PI * r
  const space = 2
  let at = 0
  return shares.map((s) => {
    const length = Math.max(1, (s.count / total) * circumference - space)
    const seg = { projectId: s.projectId, color: colors.get(s.projectId) ?? SWATCH_HEX.gray, length, gap: circumference - length, offset: -at }
    at += length + space
    return seg
  })
}

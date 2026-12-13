/**
 * A small force layout: nodes push each other apart, links pull their ends together, and a weak
 * pull keeps everything near the middle. Enough for the hundred or so nodes of an idea graph.
 */

export interface SimNode {
  id: string
  x: number
  y: number
  vx: number
  vy: number
  r: number
  /** Held in place, for example while dragged. */
  fx: number | null
  fy: number | null
  /** How hard it pushes others away. */
  charge: number
}

export interface SimLink {
  source: string
  target: string
  length: number
  strength: number
}

/** A stable starting place from the id, so the same library opens in the same shape. */
export function seedPosition(id: string, index: number): { x: number; y: number } {
  let h = 2166136261
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619)
  const angle = ((h >>> 0) % 3600) / 3600 * Math.PI * 2
  const radius = 40 + 22 * Math.sqrt(index + 1)
  return { x: Math.cos(angle) * radius, y: Math.sin(angle) * radius }
}

export class Simulation {
  nodes: SimNode[]
  links: Array<SimLink & { s: SimNode; t: SimNode; bias: number }>
  alpha = 1
  private readonly byId: Map<string, SimNode>

  constructor(nodes: SimNode[], links: SimLink[]) {
    this.nodes = nodes
    this.byId = new Map(nodes.map((n) => [n.id, n]))
    // A node with many links gets a gentler pull from each, so hubs don't swallow the graph.
    const degree = new Map<string, number>()
    for (const l of links) {
      degree.set(l.source, (degree.get(l.source) ?? 0) + 1)
      degree.set(l.target, (degree.get(l.target) ?? 0) + 1)
    }
    this.links = links.flatMap((l) => {
      const s = this.byId.get(l.source)
      const t = this.byId.get(l.target)
      const bias = 1 / Math.min(degree.get(l.source) ?? 1, degree.get(l.target) ?? 1)
      return s !== undefined && t !== undefined ? [{ ...l, s, t, bias }] : []
    })
  }

  node(id: string): SimNode | undefined {
    return this.byId.get(id)
  }

  reheat(alpha = 0.35): void {
    this.alpha = Math.max(this.alpha, alpha)
  }

  get settled(): boolean {
    return this.alpha < 0.004
  }

  tick(): void {
    const { nodes, alpha } = this
    // Push apart.
    for (let i = 0; i < nodes.length; i++) {
      const a = nodes[i]!
      for (let j = i + 1; j < nodes.length; j++) {
        const b = nodes[j]!
        let dx = b.x - a.x
        let dy = b.y - a.y
        let d2 = dx * dx + dy * dy
        if (d2 === 0) {
          dx = (i - j) * 0.01
          dy = 0.01
          d2 = dx * dx + dy * dy
        }
        const d = Math.sqrt(d2)
        const force = (alpha * Math.sqrt(a.charge * b.charge)) / Math.max(d, 24)
        const fx = (dx / d) * force
        const fy = (dy / d) * force
        a.vx -= fx
        a.vy -= fy
        b.vx += fx
        b.vy += fy
        // Never overlap.
        const min = a.r + b.r + (a.charge > 40 && b.charge > 40 ? 46 : 14)
        if (d < min) {
          const push = ((min - d) / d) * 0.5
          a.x -= dx * push * 0.5
          a.y -= dy * push * 0.5
          b.x += dx * push * 0.5
          b.y += dy * push * 0.5
        }
      }
    }
    // Pull linked nodes to their rest length.
    for (const l of this.links) {
      const dx = l.t.x - l.s.x
      const dy = l.t.y - l.s.y
      const d = Math.sqrt(dx * dx + dy * dy) || 1
      const k = ((d - l.length) / d) * alpha * l.strength * l.bias
      l.s.vx += dx * k
      l.s.vy += dy * k
      l.t.vx -= dx * k
      l.t.vy -= dy * k
    }
    for (const n of nodes) {
      n.vx -= n.x * 0.004 * alpha
      n.vy -= n.y * 0.004 * alpha
      if (n.fx !== null && n.fy !== null) {
        n.x = n.fx
        n.y = n.fy
        n.vx = 0
        n.vy = 0
        continue
      }
      n.vx *= 0.58
      n.vy *= 0.58
      n.x += n.vx
      n.y += n.vy
    }
    this.alpha *= 0.982
  }

  run(ticks: number): void {
    for (let i = 0; i < ticks && !this.settled; i++) this.tick()
  }
}

export interface FanPlace {
  x: number
  y: number
  /** Which side of the centre it sits on, so its label can face outward. */
  side: 'left' | 'right'
}

/**
 * Places items on two arcs either side of a centre, leaving the top and bottom clear for the
 * centre's own label. The first item goes top right, then they alternate sides.
 */
export function fanAround(center: { x: number; y: number }, ids: string[], gap = 46): Map<string, FanPlace> {
  const out = new Map<string, FanPlace>()
  const right = ids.filter((_, i) => i % 2 === 0)
  const left = ids.filter((_, i) => i % 2 === 1)
  const perSide = Math.max(right.length, left.length)
  // Big enough that neighbours on an arc are `gap` apart.
  const spread = (Math.PI * 130) / 180
  const radius = Math.max(150, ((perSide - 1) * gap) / spread + 60)
  const place = (list: string[], side: 'left' | 'right'): void => {
    list.forEach((id, i) => {
      const t = list.length === 1 ? 0.5 : i / (list.length - 1)
      const angle = -spread / 2 + t * spread
      const x = Math.cos(angle) * radius * (side === 'right' ? 1 : -1)
      const y = Math.sin(angle) * radius
      out.set(id, { x: center.x + x, y: center.y + y, side })
    })
  }
  place(right, 'right')
  place(left, 'left')
  return out
}

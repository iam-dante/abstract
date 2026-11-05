import type { Rect } from '@shared/schema'

type Box = { left: number; top: number; width: number; height: number }

export function normalizeRects(clientRects: readonly Box[], page: Box): Rect[] {
  const inside = clientRects
    .filter((r) => r.width > 1 && r.height > 1)
    .filter((r) => r.left < page.left + page.width && r.left + r.width > page.left && r.top < page.top + page.height && r.top + r.height > page.top)
    .map((r) => ({
      x: (r.left - page.left) / page.width,
      y: (r.top - page.top) / page.height,
      w: r.width / page.width,
      h: r.height / page.height
    }))
  return mergeLines(inside)
}

export function mergeLines(rects: readonly Rect[]): Rect[] {
  const sorted = [...rects].sort((a, b) => a.y - b.y || a.x - b.x)
  const lines: Rect[] = []
  for (const rect of sorted) {
    const last = lines.at(-1)
    const sameLine = last !== undefined && Math.abs(last.y + last.h / 2 - (rect.y + rect.h / 2)) < Math.min(last.h, rect.h) * 0.5
    if (last !== undefined && sameLine && rect.x <= last.x + last.w + 0.02) {
      const x = Math.min(last.x, rect.x)
      const y = Math.min(last.y, rect.y)
      const right = Math.max(last.x + last.w, rect.x + rect.w)
      const bottom = Math.max(last.y + last.h, rect.y + rect.h)
      lines[lines.length - 1] = { x, y, w: right - x, h: bottom - y }
    } else lines.push(rect)
  }
  return lines
}

export function hitTest(rects: readonly Rect[], x: number, y: number): boolean {
  return rects.some((r) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h)
}

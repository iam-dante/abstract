type Caret = { node: Text; offset: number }

type CaretDocument = Document & {
  caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null
  caretRangeFromPoint?: (x: number, y: number) => Range | null
}

export function textCaretAt(x: number, y: number): Caret | null {
  const doc = document as CaretDocument
  const pos = doc.caretPositionFromPoint?.(x, y)
  const node = pos?.offsetNode ?? doc.caretRangeFromPoint?.(x, y)?.startContainer ?? null
  const offset = pos?.offset ?? doc.caretRangeFromPoint?.(x, y)?.startOffset ?? 0
  const span = node instanceof Text ? node.parentElement : null
  if (!(node instanceof Text) || span === null || span.closest('.textLayer') === null) return null
  const box = span.getBoundingClientRect()
  const slack = Math.max(2, box.height * 0.25)
  if (y < box.top - slack || y > box.bottom + slack || x < box.left - box.height * 2 || x > box.right + box.height * 2) return null
  return { node, offset: Math.min(offset, node.length) }
}

export function startTextDrag(start: Caret, onEnd: () => void): void {
  const selection = document.getSelection()
  if (selection === null) return
  selection.setBaseAndExtent(start.node, start.offset, start.node, start.offset)
  let last = start
  const move = (e: MouseEvent): void => {
    const caret = textCaretAt(e.clientX, e.clientY)
    if (caret === null) return
    last = caret
    selection.setBaseAndExtent(start.node, start.offset, last.node, last.offset)
  }
  const up = (): void => {
    window.removeEventListener('mousemove', move)
    window.removeEventListener('mouseup', up, true)
    onEnd()
  }
  window.addEventListener('mousemove', move)
  window.addEventListener('mouseup', up, true)
}

export function textRects(range: Range): DOMRect[] {
  const root = range.commonAncestorContainer
  if (root.nodeType === Node.TEXT_NODE) return [...range.getClientRects()]
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  const rects: DOMRect[] = []
  for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
    if (!range.intersectsNode(node) || (node.textContent ?? '').trim() === '') continue
    const part = document.createRange()
    part.selectNodeContents(node)
    if (node === range.startContainer) part.setStart(node, range.startOffset)
    if (node === range.endContainer) part.setEnd(node, range.endOffset)
    if (part.collapsed) continue
    rects.push(...part.getClientRects())
  }
  return rects
}

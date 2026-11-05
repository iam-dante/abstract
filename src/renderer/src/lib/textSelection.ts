const layers = new Map<HTMLElement, HTMLElement>()
let previousRange: Range | null = null
let listening = false

function reset(endDiv: HTMLElement, textLayer: HTMLElement): void {
  textLayer.append(endDiv)
  endDiv.style.width = ''
  endDiv.style.height = ''
  endDiv.style.userSelect = ''
  textLayer.classList.remove('selecting')
}

function onPointerUp(): void {
  for (const [textLayer, endDiv] of layers) reset(endDiv, textLayer)
}

function onSelectionChange(): void {
  const selection = document.getSelection()
  if (selection === null || selection.rangeCount === 0) {
    for (const [textLayer, endDiv] of layers) reset(endDiv, textLayer)
    previousRange = null
    return
  }

  const active = new Set<HTMLElement>()
  for (let i = 0; i < selection.rangeCount; i++) {
    const range = selection.getRangeAt(i)
    for (const textLayer of layers.keys()) {
      if (!active.has(textLayer) && range.intersectsNode(textLayer)) active.add(textLayer)
    }
  }
  for (const [textLayer, endDiv] of layers) {
    if (active.has(textLayer)) textLayer.classList.add('selecting')
    else reset(endDiv, textLayer)
  }

  const range = selection.getRangeAt(0)
  const modifyStart =
    previousRange !== null &&
    (range.compareBoundaryPoints(Range.END_TO_END, previousRange) === 0 || range.compareBoundaryPoints(Range.START_TO_END, previousRange) === 0)
  let anchor: Node | null = modifyStart ? range.startContainer : range.endContainer
  if (anchor?.nodeType === Node.TEXT_NODE) anchor = anchor.parentNode
  if (!modifyStart && range.endOffset === 0 && anchor !== null) {
    do {
      while (anchor !== null && anchor.previousSibling === null) anchor = anchor.parentNode
      anchor = anchor?.previousSibling ?? null
    } while (anchor !== null && anchor.childNodes.length === 0)
  }

  const anchorEl = anchor instanceof HTMLElement ? anchor : null
  const textLayer = anchorEl?.parentElement?.closest<HTMLElement>('.textLayer') ?? null
  const endDiv = textLayer === null ? undefined : layers.get(textLayer)
  if (anchorEl !== null && textLayer !== null && endDiv !== undefined) {
    endDiv.style.width = textLayer.style.width
    endDiv.style.height = textLayer.style.height
    endDiv.style.userSelect = 'text'
    anchorEl.parentElement?.insertBefore(endDiv, modifyStart ? anchorEl : anchorEl.nextSibling)
  }
  previousRange = range.cloneRange()
}

export function registerTextLayer(textLayer: HTMLElement, endDiv: HTMLElement): () => void {
  layers.set(textLayer, endDiv)
  const onDown = (): void => textLayer.classList.add('selecting')
  textLayer.addEventListener('mousedown', onDown)
  if (!listening) {
    listening = true
    document.addEventListener('pointerup', onPointerUp)
    window.addEventListener('blur', onPointerUp)
    document.addEventListener('keyup', onPointerUp)
    document.addEventListener('selectionchange', onSelectionChange)
  }
  return () => {
    textLayer.removeEventListener('mousedown', onDown)
    layers.delete(textLayer)
    if (layers.size === 0 && listening) {
      listening = false
      document.removeEventListener('pointerup', onPointerUp)
      window.removeEventListener('blur', onPointerUp)
      document.removeEventListener('keyup', onPointerUp)
      document.removeEventListener('selectionchange', onSelectionChange)
    }
  }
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

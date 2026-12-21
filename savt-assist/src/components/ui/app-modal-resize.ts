export type ResizeEdge = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw'

export interface ResizeStart {
  edge: ResizeEdge
  startX: number
  startY: number
  origX: number
  origY: number
  origW: number
  origH: number
  hasExplicitHeight: boolean
}

export interface ResizeResult {
  x: number
  y: number
  w: number
  h?: number
}

export const MODAL_VIEWPORT_MARGIN = 8
export const MODAL_MIN_WIDTH = 320
export const MODAL_MIN_HEIGHT = 200

// Невидимые зоны по периметру окна, слегка выходящие за рамку наружу — как у
// обычных окон ОС: визуально ничего не добавляют, не перекрывают скроллбар и
// крестик закрытия (top-3 right-3), но при попытке потянуть край/угол курсор
// меняется и окно плавно меняет размер.
export const RESIZE_HANDLES: { edge: ResizeEdge; className: string }[] = [
  { edge: 'n', className: '-top-1.5 left-2 right-2 h-2 z-20 cursor-ns-resize' },
  { edge: 's', className: '-bottom-1.5 left-2 right-2 h-2 z-20 cursor-ns-resize' },
  { edge: 'w', className: '-left-1.5 top-2 bottom-2 w-2 z-20 cursor-ew-resize' },
  { edge: 'e', className: '-right-1.5 top-2 bottom-2 w-2 z-20 cursor-ew-resize' },
  { edge: 'nw', className: '-top-1.5 -left-1.5 w-3.5 h-3.5 z-30 cursor-nwse-resize' },
  { edge: 'ne', className: '-top-1.5 -right-1.5 w-3.5 h-3.5 z-30 cursor-nesw-resize' },
  { edge: 'sw', className: '-bottom-1.5 -left-1.5 w-3.5 h-3.5 z-30 cursor-nesw-resize' },
  { edge: 'se', className: '-bottom-1.5 -right-1.5 w-3.5 h-3.5 z-30 cursor-nwse-resize' },
]

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max)
}

export function computeModalResize(
  start: ResizeStart,
  clientX: number,
  clientY: number,
  viewportW: number,
  viewportH: number,
): ResizeResult {
  const dx = clientX - start.startX
  const dy = clientY - start.startY

  const resizesW = start.edge.includes('w')
  const resizesE = start.edge.includes('e')
  const resizesN = start.edge.includes('n')
  const resizesS = start.edge.includes('s')

  // Не даём окну скакнуть вверх по размеру, если оно изначально меньше
  // стандартного минимума (например, компактный диалог подтверждения).
  const minW = Math.min(MODAL_MIN_WIDTH, start.origW)
  const minH = Math.min(MODAL_MIN_HEIGHT, start.origH)

  let x = start.origX
  let w = start.origW

  if (resizesE) {
    const maxW = Math.max(start.origW, viewportW - MODAL_VIEWPORT_MARGIN - start.origX)
    w = clamp(start.origW + dx, minW, maxW)
  } else if (resizesW) {
    const origRight = start.origX + start.origW
    const maxW = Math.max(start.origW, origRight - MODAL_VIEWPORT_MARGIN)
    w = clamp(start.origW - dx, minW, maxW)
    x = origRight - w
  }

  let y = start.origY
  let h: number | undefined = start.hasExplicitHeight ? start.origH : undefined

  if (resizesS) {
    const maxH = Math.max(start.origH, viewportH - MODAL_VIEWPORT_MARGIN - start.origY)
    h = clamp(start.origH + dy, minH, maxH)
  } else if (resizesN) {
    const origBottom = start.origY + start.origH
    const maxH = Math.max(start.origH, origBottom - MODAL_VIEWPORT_MARGIN)
    h = clamp(start.origH - dy, minH, maxH)
    y = origBottom - h
  }

  return { x, y, w, h }
}

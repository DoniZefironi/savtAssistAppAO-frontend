import { describe, expect, it } from 'vitest'
import {
  computeModalResize,
  MODAL_MIN_HEIGHT,
  MODAL_MIN_WIDTH,
  MODAL_VIEWPORT_MARGIN,
  type ResizeStart,
} from './app-modal-resize'

const BASE: ResizeStart = {
  edge: 'e',
  startX: 900,
  startY: 300,
  origX: 400,
  origY: 100,
  origW: 500,
  origH: 600,
  hasExplicitHeight: false,
}

describe('computeModalResize', () => {
  it('widens from east edge while keeping left anchored and height auto', () => {
    const res = computeModalResize({ ...BASE, edge: 'e' }, 1100, 350, 1440, 900)
    expect(res).toEqual({ x: 400, y: 100, w: 700, h: undefined })
  })

  it('preserves prior explicit height when resizing horizontally', () => {
    const res = computeModalResize({ ...BASE, edge: 'e', hasExplicitHeight: true }, 1050, 420, 1440, 900)
    expect(res).toEqual({ x: 400, y: 100, w: 650, h: 600 })
  })

  it('widens from west edge while keeping right edge anchored', () => {
    const res = computeModalResize({ ...BASE, edge: 'w', startX: 400 }, 250, 300, 1440, 900)
    expect(res.w).toBe(650)
    expect(res.x).toBe(250)
    expect(res.x + res.w).toBe(BASE.origX + BASE.origW)
    expect(res.h).toBeUndefined()
  })

  it('clamps shrink at min width without shifting opposite edge', () => {
    const res = computeModalResize({ ...BASE, edge: 'w', startX: 400 }, 850, 300, 1440, 900)
    expect(res.w).toBe(MODAL_MIN_WIDTH)
    expect(res.x + res.w).toBe(BASE.origX + BASE.origW)
  })

  it('clamps expansion to viewport margin on all four edges', () => {
    const east = computeModalResize({ ...BASE, edge: 'e' }, 5000, 300, 1440, 900)
    expect(east.x + east.w).toBe(1440 - MODAL_VIEWPORT_MARGIN)

    const west = computeModalResize({ ...BASE, edge: 'w', startX: 400 }, -500, 300, 1440, 900)
    expect(west.x).toBe(MODAL_VIEWPORT_MARGIN)

    const south = computeModalResize({ ...BASE, edge: 's', startY: 700 }, 500, 5000, 1440, 900)
    expect(south.y + south.h!).toBe(900 - MODAL_VIEWPORT_MARGIN)

    const north = computeModalResize({ ...BASE, edge: 'n', startY: 100 }, 500, -500, 1440, 900)
    expect(north.y).toBe(MODAL_VIEWPORT_MARGIN)
    expect(north.y + north.h!).toBe(BASE.origY + BASE.origH)
  })

  it('resizes both axes on diagonal corners', () => {
    const se = computeModalResize({ ...BASE, edge: 'se', startX: 900, startY: 700 }, 1050, 780, 1440, 900)
    expect(se).toEqual({ x: 400, y: 100, w: 650, h: 680 })

    const nw = computeModalResize({ ...BASE, edge: 'nw', startX: 400, startY: 100 }, 320, 60, 1440, 900)
    expect(nw).toEqual({ x: 320, y: 60, w: 580, h: 640 })
  })

  it('does not jump compact dialogs smaller than min height', () => {
    const compact: ResizeStart = { ...BASE, edge: 's', origH: 140, startY: 240 }
    const res = computeModalResize(compact, 500, 245, 1440, 900)
    expect(res.h).toBe(145)

    const shrunk = computeModalResize(compact, 500, 100, 1440, 900)
    expect(shrunk.h).toBe(140)
    expect(MODAL_MIN_HEIGHT).toBeGreaterThan(140)
  })
})

'use client'

import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type RefObject } from 'react'
import { ChevronDown, ChevronUp } from 'lucide-react'
import { Button } from '@/components/ui/button'

export const MAX_PROJECT_HEADER_PERCENT = 70
const MIN_HEIGHT = 120
const KEYBOARD_STEP = 32

interface Props {
  panelId: string
  panelRef: RefObject<HTMLDivElement | null>
  pageRef: RefObject<HTMLDivElement | null>
  collapsed: boolean
  onResize: (height: number) => void
  onToggle: () => void
}

function maxHeight(page: HTMLDivElement) {
  return Math.floor(page.clientHeight * MAX_PROJECT_HEADER_PERCENT / 100)
}

export function ProjectHeaderSplitter({ panelId, panelRef, pageRef, collapsed, onResize, onToggle }: Props) {
  const [dimensions, setDimensions] = useState({ height: 0, max: 0 })
  const drag = useRef<{ pointerId: number; startY: number; height: number } | null>(null)

  useEffect(() => {
    const panel = panelRef.current
    const page = pageRef.current
    if (!panel || !page) return

    const observer = new ResizeObserver(() => {
      const height = panel.offsetHeight
      const max = maxHeight(page)
      setDimensions(previous => previous.height === height && previous.max === max ? previous : { height, max })
    })
    observer.observe(panel)
    observer.observe(page)
    return () => observer.disconnect()
  }, [panelRef, pageRef])

  const resize = (height: number) => {
    const page = pageRef.current
    if (!page) return
    const max = maxHeight(page)
    onResize(Math.max(Math.min(MIN_HEIGHT, max), Math.min(max, height)))
  }

  const startDrag = (event: PointerEvent<HTMLDivElement>) => {
    const panel = panelRef.current
    if (event.button !== 0 || !event.isPrimary || !panel) return
    drag.current = { pointerId: event.pointerId, startY: event.clientY, height: panel.offsetHeight }
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  const moveDrag = (event: PointerEvent<HTMLDivElement>) => {
    const start = drag.current
    if (start?.pointerId !== event.pointerId || !event.currentTarget.hasPointerCapture(event.pointerId)) return
    resize(start.height + event.clientY - start.startY)
  }

  const resizeWithKeyboard = (event: KeyboardEvent<HTMLDivElement>) => {
    const height = panelRef.current?.offsetHeight ?? 0
    let next: number
    switch (event.key) {
      case 'ArrowUp':
        next = height - KEYBOARD_STEP
        break
      case 'ArrowDown':
        next = height + KEYBOARD_STEP
        break
      case 'Home':
        next = 0
        break
      case 'End':
        next = Infinity
        break
      default:
        return
    }
    event.preventDefault()
    resize(next)
  }

  const toggleLabel = collapsed ? 'Развернуть панель проекта' : 'Свернуть панель проекта'

  return (
    <div className="relative h-6 shrink-0 border-y border-slate-100 bg-white dark:border-slate-700/60 dark:bg-slate-900">
      {!collapsed && (
        <div
          role="separator"
          aria-label="Высота панели проекта"
          aria-orientation="horizontal"
          aria-controls={panelId}
          aria-valuemin={Math.min(dimensions.height, MIN_HEIGHT)}
          aria-valuemax={dimensions.max}
          aria-valuenow={dimensions.height}
          tabIndex={0}
          onKeyDown={resizeWithKeyboard}
          onPointerDown={startDrag}
          onPointerMove={moveDrag}
          onLostPointerCapture={() => { drag.current = null }}
          className="group flex h-full cursor-row-resize touch-none select-none items-center justify-center outline-none hover:bg-slate-50 focus-visible:bg-blue-50 dark:hover:bg-slate-800 dark:focus-visible:bg-slate-800"
        >
          <span className="h-1 w-10 rounded-full bg-slate-300 group-hover:bg-blue-400 group-focus-visible:bg-blue-500 dark:bg-slate-600 dark:group-hover:bg-blue-400 dark:group-focus-visible:bg-blue-400" />
        </div>
      )}
      <Button
        type="button"
        variant="ghost"
        size="icon-xs"
        aria-label={toggleLabel}
        title={toggleLabel}
        aria-expanded={!collapsed}
        aria-controls={panelId}
        onClick={onToggle}
        className="absolute right-3 top-1/2 -translate-y-1/2 cursor-pointer text-slate-500 sm:right-6 dark:text-slate-400"
      >
        {collapsed ? <ChevronDown /> : <ChevronUp />}
      </Button>
    </div>
  )
}

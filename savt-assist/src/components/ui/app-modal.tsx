'use client'

import { Component, useEffect, useEffectEvent, useId, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { cn } from '@/lib/utils'
import { useModalStackStore } from '@/lib/store/modal-stack'
import { computeModalResize, RESIZE_HANDLES, type ResizeEdge, type ResizeStart } from './app-modal-resize'

interface Props {
  open: boolean
  label: string
  onClose: () => void
  children: React.ReactNode
  className?: string
}

// В приложении нет ни одного error.tsx/error boundary (см. src/app) — без
// своей границы ошибка при рендере/размонтировании ЛЮБОГО содержимого модалки
// (например, у Leaflet-карты в cabinet-detail-dialog.tsx при переключении
// вкладки) сносит всё дерево React целиком: раз все AppModal рендерятся через
// портал, но остаются частью одного и того же дерева, это закрывало бы разом
// вообще все открытые окна, а не только то, где произошла ошибка.
class ModalErrorBoundary extends Component<{ onClose: () => void; children: ReactNode }, { hasError: boolean }> {
  state = { hasError: false }
  static getDerivedStateFromError() {
    return { hasError: true }
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="px-6 py-8 text-center">
          <p className="text-sm text-slate-600 dark:text-slate-300">Не удалось отобразить окно.</p>
          <button
            onClick={this.props.onClose}
            className="mt-3 text-sm text-[#1B3A72] dark:text-blue-400 hover:underline cursor-pointer"
          >
            Закрыть
          </button>
        </div>
      )
    }
    return this.props.children
  }
}

// Высота "хватательной" зоны у верха окна — под неё обычно попадает цветная
// шапка модалок (см. kb-view.tsx/service-dialog.tsx и т.д.), но она работает
// и без неё: у простых модалок-подтверждений это просто верхний отступ с
// заголовком. Единая эвристика вместо правки заголовка в каждой из ~15 модалок.
const DRAG_BAND = 64
const NO_DRAG_SELECTOR = 'button, a, input, textarea, select, [role="button"], [data-no-drag]'
const TABBABLE_SELECTOR = 'a[href], button, input, select, textarea, summary, iframe, audio[controls], video[controls], [contenteditable], [tabindex]'

function focusModal(element: HTMLElement) {
  element.querySelector<HTMLElement>('[data-modal-autofocus]:not(:disabled)')?.focus({ preventScroll: true })
  if (!element.contains(document.activeElement)) element.focus({ preventScroll: true })
}

export function useModalLayer(open: boolean, onClose: () => void, boxRef: RefObject<HTMLElement | null>) {
  const id = useId()
  const stack = useModalStackStore((s) => s.stack)
  const returnFocusRef = useRef<HTMLElement | null>(null)
  const dismiss = useEffectEvent(onClose)
  const index = Math.max(stack.findIndex((entry) => entry.id === id), 0)
  const isTop = stack.at(-1)?.id === id

  useLayoutEffect(() => {
    const element = boxRef.current
    if (!open || !element) return
    const active = document.activeElement
    if (!element.contains(active)) returnFocusRef.current = active instanceof HTMLElement ? active : null
    useModalStackStore.getState().register({ id, onClose: () => dismiss(), element, returnFocus: returnFocusRef.current })
    focusModal(element)

    return () => {
      const { stack, unregister } = useModalStackStore.getState()
      const closing = stack.at(-1)
      unregister(id)
      if (closing?.id !== id) return

      queueMicrotask(() => {
        const top = useModalStackStore.getState().stack.at(-1)?.element
        const active = document.activeElement
        if (top?.contains(active) || (!top && active !== document.body && !element.contains(active))) return
        const target = closing.returnFocus
        if (target?.isConnected && (!top || top.contains(target))) target.focus({ preventScroll: true })
        if (top && !top.contains(document.activeElement)) focusModal(top)
      })
    }
  }, [open, id, boxRef])

  return { index, isTop, bringToFront: () => useModalStackStore.getState().bringToFront(id) }
}

export function AppModal({ open, label, onClose, children, className }: Props) {
  const boxRef = useRef<HTMLDivElement>(null)
  const { index, isTop, bringToFront } = useModalLayer(open, onClose, boxRef)
  // null = ещё не двигали, окно центрируется чистым CSS (translate -50%/-50%).
  // Специально не сбрасывается при повторном открытии одного и того же
  // компонента (open={bool} без размонтирования) — окно остаётся там, куда
  // его перетащили в прошлый раз, как обычно ведут себя окна в ОС.
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null)
  const [size, setSize] = useState<{ w: number; h?: number } | null>(null)
  const dragRef = useRef<{ pointerId: number; startX: number; startY: number; origX: number; origY: number; w: number } | null>(null)
  const resizeRef = useRef<(ResizeStart & { pointerId: number; prevUserSelect: string }) | null>(null)

  const restoreUserSelect = () => {
    const r = resizeRef.current
    if (!r) return
    document.body.style.userSelect = r.prevUserSelect
    resizeRef.current = null
  }

  useEffect(() => {
    if (!open) restoreUserSelect()
    return restoreUserSelect
  }, [open])

  const activateModal = () => {
    const wasTop = useModalStackStore.getState().stack.at(-1)?.element === boxRef.current
    bringToFront()
    if (!wasTop && boxRef.current) focusModal(boxRef.current)
    return wasTop
  }

  // Pointer Capture, а не слушатели на window: без захвата pointerup,
  // "проглоченный" чужим обработчиком (например, Leaflet-карта в вкладке
  // "Информация" шкафа сама останавливает всплытие своих pointer-событий),
  // никогда не снял бы window-слушатели — движение курсора где угодно на
  // странице после этого продолжало бы двигать чужое, давно отпущенное окно.
  // С захватом события гарантированно приходят именно в box, что бы ни было
  // под курсором.
  const handlePointerDown = (e: React.PointerEvent) => {
    // Порталы React всплывают по дереву компонентов, а не по DOM: клик по
    // вложенной модалке (например, редактирование фото поверх окна шкафа)
    // иначе доходил бы и до onPointerDown внешнего окна тоже, хотя в DOM это
    // просто два независимых соседних элемента document.body — внешнее окно
    // "захватывалось" бы вместе с вложенным без прямого клика по нему.
    e.stopPropagation()
    activateModal()
    const target = e.target as HTMLElement
    if (target.closest(NO_DRAG_SELECTOR)) return
    const box = boxRef.current
    if (!box) return
    const rect = box.getBoundingClientRect()
    if (e.clientY - rect.top > DRAG_BAND) return

    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      origX: rect.left,
      origY: rect.top,
      w: box.offsetWidth,
    }
    box.setPointerCapture(e.pointerId)
  }

  const handlePointerMove = (e: React.PointerEvent) => {
    const d = dragRef.current
    if (!d || d.pointerId !== e.pointerId) return
    e.stopPropagation()
    const nx = Math.min(Math.max(d.origX + (e.clientX - d.startX), 160 - d.w), window.innerWidth - 160)
    const ny = Math.min(Math.max(d.origY + (e.clientY - d.startY), 0), window.innerHeight - 48)
    setPos({ x: nx, y: ny })
  }

  const handlePointerEnd = (e: React.PointerEvent) => {
    if (dragRef.current?.pointerId !== e.pointerId) return
    e.stopPropagation()
    dragRef.current = null
    boxRef.current?.releasePointerCapture(e.pointerId)
  }

  const handleResizeDown = (edge: ResizeEdge) => (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation()
    const box = boxRef.current
    if (!box) {
      activateModal()
      return
    }
    // Снимаем реальную геометрию ДО активации окна (bringToFront меняет cascade
    // у неактивного окна) и берём offsetWidth/offsetHeight — они не искажаются
    // CSS-трансформациями вроде zoom-in-95.
    const rect = box.getBoundingClientRect()
    const origW = box.offsetWidth
    const origH = box.offsetHeight
    const wasTop = activateModal()
    if (e.button !== 0) return
    e.preventDefault()
    if (!wasTop && !pos) setPos({ x: rect.left, y: rect.top })

    const prevUserSelect = document.body.style.userSelect
    document.body.style.userSelect = 'none'
    resizeRef.current = {
      pointerId: e.pointerId,
      edge,
      startX: e.clientX,
      startY: e.clientY,
      origX: rect.left,
      origY: rect.top,
      origW,
      origH,
      hasExplicitHeight: size?.h != null,
      prevUserSelect,
    }
    e.currentTarget.setPointerCapture(e.pointerId)
  }

  const handleResizeMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const r = resizeRef.current
    if (!r || r.pointerId !== e.pointerId) return
    e.stopPropagation()
    // setPointerCapture в Chromium на Windows может сразу прислать синтетический
    // pointermove с нулевым сдвигом (или координатами 0,0) в момент нажатия —
    // не трогаем геометрию окна, пока указатель реально не сдвинулся.
    if (e.clientX === r.startX && e.clientY === r.startY) return
    if (e.clientX === 0 && e.clientY === 0 && (Math.abs(r.startX) > 20 || Math.abs(r.startY) > 20)) return
    const next = computeModalResize(r, e.clientX, e.clientY, window.innerWidth, window.innerHeight)
    setPos({ x: next.x, y: next.y })
    setSize({ w: next.w, h: next.h })
  }

  const handleResizeEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (resizeRef.current?.pointerId !== e.pointerId) return
    e.stopPropagation()
    restoreUserSelect()
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId)
    }
  }

  const handleResizeReset = (e: React.MouseEvent<HTMLDivElement>) => {
    e.stopPropagation()
    setSize(null)
    setPos(null)
  }

  if (!open || typeof document === 'undefined') return null

  const zIndex = 1200 + index * 10
  // Каскад для ещё не двинутых окон: без него все свежеоткрытые модалки садятся
  // ровно друг на друга (совпадающие крестики закрытия и т.д.) — по клику
  // непонятно, какое окно реально под курсором.
  const cascade = index * 24
  const hasExplicitHeight = size?.h != null

  return createPortal(
    <div
      ref={boxRef}
      role="dialog"
      aria-label={label}
      aria-modal={isTop || undefined}
      tabIndex={-1}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerEnd}
      onPointerCancel={handlePointerEnd}
      style={{
        position: 'fixed',
        zIndex,
        ...(pos
          ? { top: pos.y, left: pos.x, transform: 'none' }
          : { top: `calc(50% + ${cascade}px)`, left: `calc(50% + ${cascade}px)`, transform: 'translate(-50%, -50%)' }),
        ...(size
          ? {
              width: size.w,
              maxWidth: 'calc(100vw - 16px)',
              ...(size.h != null ? { height: size.h, maxHeight: 'calc(100vh - 16px)' } : {}),
            }
          : {}),
      }}
      className={cn(
        // grid — как у прежнего Popup из base-ui: без него дочерний контент
        // (напр. min-w-0 в cabinet-detail-dialog.tsx) не сжимался бы ниже
        // ширины своего содержимого и вылезал бы за рамки окна.
        // overflow-hidden перенесён на внутреннюю обёртку, чтобы невидимые
        // зоны ресайза могли слегка выходить наружу за границу рамки (как в ОС)
        // и не перекрывать скроллбар внутри окна.
        'grid w-full max-w-[calc(100%-2rem)] sm:max-w-lg rounded-xl bg-white dark:bg-slate-800 shadow-2xl border border-slate-200 dark:border-slate-700 outline-none',
        !pos && !size && 'animate-in fade-in-0 zoom-in-95 duration-100',
        hasExplicitHeight && 'grid-rows-[minmax(0,1fr)]',
        className
      )}
    >
      <div
        data-modal-resized-h={hasExplicitHeight ? '' : undefined}
        className={cn(
          'grid min-w-0 min-h-0 rounded-[calc(0.75rem-1px)]',
          hasExplicitHeight ? 'grid-rows-[minmax(0,1fr)] overflow-x-hidden overflow-y-auto' : 'overflow-hidden'
        )}
      >
        <ModalErrorBoundary onClose={onClose}>{children}</ModalErrorBoundary>
      </div>
      {RESIZE_HANDLES.map(({ edge, className: handleClassName }) => (
        <div
          key={edge}
          aria-hidden="true"
          data-no-drag
          onPointerDown={handleResizeDown(edge)}
          onPointerMove={handleResizeMove}
          onPointerUp={handleResizeEnd}
          onPointerCancel={handleResizeEnd}
          onLostPointerCapture={handleResizeEnd}
          onDoubleClick={handleResizeReset}
          className={cn(
            'absolute hidden [@media(pointer:fine)]:block touch-none',
            handleClassName
          )}
        />
      ))}
      {/* stopPropagation — та же причина, что у onPointerDown выше: клик по
          крестику вложенной модалки иначе всплыл бы по дереву React и до
          крестика модалки-предка, хотя в DOM это просто соседние элементы.
          Закрытие родителя закрывает и вложенное окно вместе с собой —
          так и задумано (стандартное поведение), см. modal-stack.ts. */}
      <button
        type="button"
        aria-label="Закрыть окно"
        onClick={(e) => { e.stopPropagation(); onClose() }}
        data-no-drag
        className="absolute top-3 right-3 z-10 w-7 h-7 rounded-lg bg-slate-800/55 hover:bg-slate-800/80 flex items-center justify-center transition-colors text-white cursor-pointer"
      >
        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
        </svg>
      </button>
    </div>,
    document.body
  )
}

// Один общий затемняющий фон на весь стек модалок — монтируется один раз в
// Providers, а не в каждой AppModal, иначе при нескольких открытых окнах
// они бы взаимно перекрывали друг друга своими собственными оверлеями.
export function ModalBackdrop() {
  const active = useModalStackStore((s) => s.stack.length > 0)
  const closeTop = useModalStackStore((s) => s.closeTop)

  useEffect(() => {
    if (!active) return
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const handleFocus = () => {
      const modal = useModalStackStore.getState().stack.at(-1)?.element
      if (modal && !modal.contains(document.activeElement)) focusModal(modal)
    }
    const handleKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return
      const modal = useModalStackStore.getState().stack.at(-1)?.element
      if (!modal) return

      if (event.key === 'Escape') {
        event.preventDefault()
        closeTop()
      }
      if (event.key !== 'Tab') return

      const tabbable = Array.from(modal.querySelectorAll<HTMLElement>(TABBABLE_SELECTOR)).filter((element) =>
        element.tabIndex >= 0 && !element.matches(':disabled') && !element.closest('[inert]') &&
        element.getClientRects().length > 0 && getComputedStyle(element).visibility === 'visible'
      )
      const first = tabbable[0]
      const last = tabbable.at(-1)
      const current = document.activeElement
      if (!modal.contains(current) || current === modal || current === (event.shiftKey ? first : last) || !first) {
        event.preventDefault()
        const target = (event.shiftKey ? last : first) ?? modal
        target.focus()
      }
    }
    document.addEventListener('focusin', handleFocus)
    document.addEventListener('keydown', handleKey)
    return () => {
      document.body.style.overflow = prevOverflow
      document.removeEventListener('focusin', handleFocus)
      document.removeEventListener('keydown', handleKey)
    }
  }, [active, closeTop])

  if (!active || typeof document === 'undefined') return null

  return createPortal(
    <div
      className="fixed inset-0 z-[1150] bg-black/10 supports-backdrop-filter:backdrop-blur-xs animate-in fade-in-0 duration-100"
      onClick={closeTop}
    />,
    document.body
  )
}

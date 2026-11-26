'use client'

import { create } from 'zustand'

interface ModalEntry {
  id: string
  onClose: () => void
  element: HTMLElement
  returnFocus: HTMLElement | null
}

interface ModalStackStore {
  stack: ModalEntry[]
  register: (entry: ModalEntry) => void
  unregister: (id: string) => void
  bringToFront: (id: string) => void
  closeTop: () => void
}

// Общий стек открытых AppModal — держит порядок наложения (z-order) и общий
// затемняющий фон на все окна разом, а не по одному на модалку: так несколько
// окон можно двигать и видеть друг друга одновременно, как в Windows, вместо
// прежнего "одно окно — свой полноэкранный оверлей". Закрытие родителя
// закрывает и вложенные окна (стандартное поведение) — оно и так происходит
// само собой, т.к. вложенное окно физически рендерится внутри содержимого
// родителя и размонтируется вместе с ним, без какой-либо особой логики здесь.
export const useModalStackStore = create<ModalStackStore>((set, get) => ({
  stack: [],
  register: (entry) =>
    set((s) => (s.stack.some((e) => e.id === entry.id) ? s : { stack: [...s.stack, entry] })),
  unregister: (id) => set((s) => {
    const removed = s.stack.find((entry) => entry.id === id)
    if (!removed) return s
    // При размонтировании родительского окна его кнопки тоже исчезнут.
    // Вложенное окно сможет вернуть фокус тому, кто открыл родителя.
    return {
      stack: s.stack.filter((entry) => entry.id !== id).map((entry) =>
        removed.element.contains(entry.returnFocus) ? { ...entry, returnFocus: removed.returnFocus } : entry
      ),
    }
  }),
  bringToFront: (id) =>
    set((s) => {
      if (s.stack.length === 0 || s.stack[s.stack.length - 1].id === id) return s
      const entry = s.stack.find((e) => e.id === id)
      if (!entry) return s
      return { stack: [...s.stack.filter((e) => e.id !== id), entry] }
    }),
  closeTop: () => {
    const top = get().stack[get().stack.length - 1]
    top?.onClose()
  },
}))

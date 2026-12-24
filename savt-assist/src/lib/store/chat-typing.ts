'use client'

import { useSyncExternalStore } from 'react'
import { create } from 'zustand'

export type TypingSenderRole = 'user' | 'operator' | 'admin' | 'superadmin' | 'bot' | string

export interface ChatTypingEventData {
  active: boolean
  user_id: number | null
  sender_name?: string | null
  sender_role?: TypingSenderRole | null
}

export interface ActiveTyper {
  key: string
  userId: number | null
  name: string
  role: TypingSenderRole
}

// Сервер сам шлёт active: false через 6 с и сразу при отправке сообщения.
// Локальный таймер на 8 с страхует от потери сети / обрыва SSE.
export const TYPING_FALLBACK_TTL_MS = 8_000

const timers = new Map<string, ReturnType<typeof setTimeout>>()

function typerKey(data: Pick<ChatTypingEventData, 'user_id' | 'sender_role' | 'sender_name'>): string {
  if (data.sender_role === 'bot' || data.user_id == null) {
    return `bot:${data.sender_name || 'Ася'}`
  }
  return `user:${data.user_id}`
}

function timerKey(chatId: number, key: string): string {
  return `${chatId}:${key}`
}

function clearTimer(chatId: number, key: string) {
  const tk = timerKey(chatId, key)
  const existing = timers.get(tk)
  if (existing !== undefined) {
    clearTimeout(existing)
    timers.delete(tk)
  }
}

export function formatTypingLabel(typers: readonly ActiveTyper[] | undefined): string | null {
  if (!typers || typers.length === 0) return null
  if (typers.length === 1) return `${typers[0].name} печатает`
  if (typers.length === 2) return `${typers[0].name} и ${typers[1].name} печатают`
  return `${typers[0].name} и ещё ${typers.length - 1} печатают`
}

interface ChatTypingState {
  byChat: Record<number, ActiveTyper[]>
  handleEvent: (chatId: number, data: ChatTypingEventData, currentUserId?: number | null) => void
  clearSender: (chatId: number, senderId: number | null, isBot?: boolean) => void
  clearChat: (chatId: number) => void
  clearAll: () => void
}

export const useChatTypingStore = create<ChatTypingState>((set, get) => ({
  byChat: {},

  handleEvent: (chatId, data, currentUserId) => {
    if (!Number.isFinite(chatId)) return
    // Свои события отфильтровываем (у бота user_id: null, он не отфильтруется).
    if (data.user_id != null && currentUserId != null && data.user_id === currentUserId) return

    const key = typerKey(data)
    clearTimer(chatId, key)

    if (!data.active) {
      set((state) => {
        const list = state.byChat[chatId]
        if (!list?.some((t) => t.key === key)) return state
        const nextList = list.filter((t) => t.key !== key)
        const nextByChat = { ...state.byChat }
        if (nextList.length === 0) delete nextByChat[chatId]
        else nextByChat[chatId] = nextList
        return { byChat: nextByChat }
      })
      return
    }

    const name = data.sender_name?.trim() || (data.sender_role === 'bot' ? 'Ася' : 'Собеседник')
    const entry: ActiveTyper = {
      key,
      userId: data.user_id ?? null,
      name,
      role: data.sender_role ?? (data.user_id == null ? 'bot' : 'user'),
    }

    set((state) => {
      const list = state.byChat[chatId] ?? []
      const idx = list.findIndex((t) => t.key === key)
      const nextList = idx === -1 ? [...list, entry] : list.map((t, i) => (i === idx ? entry : t))
      return { byChat: { ...state.byChat, [chatId]: nextList } }
    })

    const tk = timerKey(chatId, key)
    timers.set(
      tk,
      setTimeout(() => {
        timers.delete(tk)
        get().handleEvent(chatId, { ...data, active: false }, currentUserId)
      }, TYPING_FALLBACK_TTL_MS),
    )
  },

  clearSender: (chatId, senderId, isBot) => {
    set((state) => {
      const list = state.byChat[chatId]
      if (!list?.length) return state
      const removed = list.filter((t) =>
        isBot ? t.role === 'bot' || t.userId === null : senderId != null && t.userId === senderId,
      )
      if (removed.length === 0) return state
      removed.forEach((t) => clearTimer(chatId, t.key))
      const nextList = list.filter((t) => !removed.includes(t))
      const nextByChat = { ...state.byChat }
      if (nextList.length === 0) delete nextByChat[chatId]
      else nextByChat[chatId] = nextList
      return { byChat: nextByChat }
    })
  },

  clearChat: (chatId) => {
    const list = get().byChat[chatId]
    if (!list?.length) return
    list.forEach((t) => clearTimer(chatId, t.key))
    set((state) => {
      if (!(chatId in state.byChat)) return state
      const nextByChat = { ...state.byChat }
      delete nextByChat[chatId]
      return { byChat: nextByChat }
    })
  },

  clearAll: () => {
    timers.forEach((t) => clearTimeout(t))
    timers.clear()
    set({ byChat: {} })
  },
}))

export function useChatTypers(chatId: number): ActiveTyper[] | undefined {
  return useSyncExternalStore(
    useChatTypingStore.subscribe,
    () => useChatTypingStore.getState().byChat[chatId],
    () => useChatTypingStore.getState().byChat[chatId],
  )
}

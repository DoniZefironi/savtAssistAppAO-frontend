'use client'

import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from 'react'
import { useQuery, useQueryClient, type InfiniteData } from '@tanstack/react-query'
import { toast } from 'sonner'
import { MessageCircle } from 'lucide-react'
import { ChatListPanel } from './chat-list-panel'
import { ChatConversation } from './chat-conversation'
import { chatsApi } from '@/lib/api/chats'
import { cabinetsApi } from '@/lib/api/cabinets'
import { useChatNavStore } from '@/lib/store/chat-nav'
import { useAuthStore } from '@/lib/store/auth'
import { useChatTypingStore, type ChatTypingEventData } from '@/lib/store/chat-typing'
import { usePersistentState } from '@/lib/hooks/use-persistent-state'
import { useRealtimeEvents, type RealtimeEnvelope } from '@/lib/hooks/use-realtime-events'
import { RealtimeStatus } from '@/components/ui/realtime-status'
import { attachmentPreviewLabel } from './attachment-view'
import type { Chat, ChatMessage } from '@/types'

const CHAT_LIST_EVENT_TYPES = ['chat.created', 'chat.updated', 'chat.typing']
const EMPTY_CHATS: Chat[] = []

const DEFAULT_WIDTH = 288
const MIN_WIDTH = 56       
const MAX_WIDTH = 480
const COMPACT_SNAP = 90   

export function ChatsPage() {
  const qc = useQueryClient()
  const currentUserId = useAuthStore((s) => s.user?.id)
  const [selectedChat, setSelectedChat] = useState<Chat | null>(null)
  const [showConversation, setShowConversation] = useState(false)

  const pendingChatId = useChatNavStore((s) => s.pendingChatId)
  const setPendingChatId = useChatNavStore((s) => s.setPendingChatId)
  const [chatSearchInput, setChatSearchInput] = useState('')
  const [chatSearch, setChatSearch] = useState('')

  const [panelWidth, setPanelWidth] = usePersistentState('sidebar-width-chats', DEFAULT_WIDTH)
  const [isSnapping, setIsSnapping] = useState(false)
  const [isDesktop, setIsDesktop] = useState(false)
  const isDragging = useRef(false)
  const dragStartX = useRef(0)
  const dragStartWidth = useRef(0)

  useEffect(() => {
    const check = () => setIsDesktop(window.innerWidth >= 768)
    check()
    window.addEventListener('resize', check)
    return () => window.removeEventListener('resize', check)
  }, [])

  const handleDragStart = useCallback((e: React.MouseEvent) => {
    e.preventDefault()
    isDragging.current = true
    dragStartX.current = e.clientX
    dragStartWidth.current = panelWidth
    document.body.style.cursor = 'col-resize'
    document.body.style.userSelect = 'none'
  }, [panelWidth])

  useEffect(() => {
    const widthFor = (x: number) => Math.max(MIN_WIDTH, Math.min(MAX_WIDTH, dragStartWidth.current + x - dragStartX.current))
    const onMove = (e: MouseEvent) => {
      if (!isDragging.current) return
      setPanelWidth(widthFor(e.clientX))
    }
    const onUp = (e: MouseEvent) => {
      if (!isDragging.current) return
      isDragging.current = false
      document.body.style.cursor = ''
      document.body.style.userSelect = ''
      const width = widthFor(e.clientX)
      if (width < COMPACT_SNAP) {
        setIsSnapping(true)
        setTimeout(() => setIsSnapping(false), 200)
      }
      setPanelWidth(width < COMPACT_SNAP ? MIN_WIDTH : width)
    }
    document.addEventListener('mousemove', onMove)
    document.addEventListener('mouseup', onUp)
    return () => {
      document.removeEventListener('mousemove', onMove)
      document.removeEventListener('mouseup', onUp)
    }
  }, [setPanelWidth])

  const isCompact = panelWidth <= COMPACT_SNAP

  useEffect(() => {
    const t = setTimeout(() => setChatSearch(chatSearchInput), 300)
    return () => clearTimeout(t)
  }, [chatSearchInput])

  const [archived, setArchived] = useState(false)

  const { data: rawChats = EMPTY_CHATS, isLoading, isError, refetch } = useQuery({
    queryKey: ['operator-chats', chatSearch, archived],
    queryFn: () => chatsApi.getChats({ search: chatSearch || undefined, archived }),
  })

  const refreshChats = useCallback(() => {
    void qc.invalidateQueries({ queryKey: ['operator-chat'] })
    return qc.invalidateQueries({ queryKey: ['operator-chats'] })
  }, [qc])
  const handleChatListEvent = useCallback((envelope: RealtimeEnvelope) => {
    if (envelope.type === 'chat.typing') {
      if (envelope.chat_id != null) {
        useChatTypingStore.getState().handleEvent(
          envelope.chat_id,
          envelope.data as ChatTypingEventData,
          currentUserId,
        )
      }
      return
    }
    void refreshChats()
  }, [currentUserId, refreshChats])
  const synchronizeChats = useCallback(async () => {
    const filters = { queryKey: ['operator-chats'] }
    await qc.cancelQueries({ ...filters, predicate: (query) => query.state.data === undefined })
    void qc.invalidateQueries({ queryKey: ['operator-chat'] })
    await qc.invalidateQueries(filters, { throwOnError: true })
  }, [qc])
  const chatsConnection = useRealtimeEvents('/operator/events/chats', CHAT_LIST_EVENT_TYPES, handleChatListEvent, synchronizeChats)

  useEffect(() => () => { useChatTypingStore.getState().clearAll() }, [])

  const { data: cabinetsData } = useQuery({
    queryKey: ['cabinets-for-chat'],
    queryFn: () => cabinetsApi.getAll({ size: 100 }),
    staleTime: 60_000,
  })

  const cabinetNameMap = useMemo(() => {
    const map = new Map<number, string>()
    cabinetsData?.items.forEach((c) => map.set(c.id, c.object_number))
    return map
  }, [cabinetsData])

  const chats = useMemo<Chat[]>(() => {
    return rawChats
      .filter((c) => c.chat_type !== 'notes')
      .map((chat) => ({
        ...chat,
        cabinet_name: chat.cabinet_id ? (cabinetNameMap.get(chat.cabinet_id) ?? chat.cabinet_name) : chat.cabinet_name,
        last_message_text: chat.last_message_text ?? (() => {
          // Кэш useInfiniteQuery — это {pages, pageParams}, а не плоский массив;
          // самое новое сообщение — pages[0][0] (см. chat-conversation.tsx).
          // Работает только для чатов, которые уже открывали в этой сессии —
          // GET /operator/chats сам по себе типа вложения не отдаёт.
          const cached = qc.getQueryData<InfiniteData<ChatMessage[]>>(['messages', chat.id])
          const last = cached?.pages?.[0]?.[0]
          if (!last) return null
          if (last.text) return last.text
          const att = last.attachments?.[0]
          return att ? attachmentPreviewLabel(att) : null
        })(),
        user_name: chat.user_name ?? chat.user_full_name ?? getUserNameFromCache(qc, chat.id),
      }))
  }, [rawChats, cabinetNameMap, qc])

  const listedSelected = selectedChat ? chats.find((chat) => chat.id === selectedChat.id) : undefined
  const { data: selectedDetails } = useQuery({
    queryKey: ['operator-chat', selectedChat?.id],
    queryFn: () => chatsApi.getChat(selectedChat!.id),
    enabled: selectedChat !== null && !listedSelected,
  })
  const enrichedSelected = listedSelected ?? selectedDetails ?? selectedChat

  // Переход «открыть чат заявки» кладёт id в стор. Быстрый путь — чат уже есть
  // в загруженном списке. Если нет (список отфильтрован поиском, чат в архиве,
  // а показаны активные, или просто ещё не подгружен) — запрашиваем чат
  // напрямую по id через GET /operator/chats/{chat_id}, а не гадаем,
  // переключая архив/список туда-сюда в расчёте на удачу.
  const findPendingChat = useEffectEvent(async (id: number) => {
    const listedChat = chats.find((chat) => chat.id === id)
    if (listedChat) return { chat: listedChat, fromList: true }
    const chat = await qc.fetchQuery({ queryKey: ['operator-chat', id], queryFn: () => chatsApi.getChat(id), staleTime: 0 })
    return { chat, fromList: false }
  })

  useEffect(() => {
    if (!pendingChatId || isLoading) return
    let cancelled = false
    findPendingChat(pendingChatId)
      .then(({ chat, fromList }) => {
        if (cancelled || useChatNavStore.getState().pendingChatId !== pendingChatId) return
        // Поиск и неверная папка (архив/активные) могли бы скрыть чат в
        // списке — синхронизируем оба фильтра под найденный чат.
        if (!fromList) {
          setChatSearchInput('')
          setChatSearch('')
          setArchived(!!chat.archived_at)
        }
        setSelectedChat(chat)
        setShowConversation(true)
        setPendingChatId(null)
      })
      .catch(() => {
        if (cancelled || useChatNavStore.getState().pendingChatId !== pendingChatId) return
        setPendingChatId(null)
        toast.error('Чат заявки не найден')
      })
    return () => { cancelled = true }
  }, [pendingChatId, isLoading, setPendingChatId])

  const handleSelect = useCallback((chat: Chat) => {
    setSelectedChat(chat)
    setShowConversation(true)
  }, [])

  const handleMessagesLoaded = useCallback(() => {
    void qc.invalidateQueries({ queryKey: ['operator-chats'], refetchType: 'none' })
  }, [qc])

  return (
    <div className="flex flex-1 overflow-hidden h-full">

      <div
        className={`shrink-0 h-full overflow-hidden flex flex-col ${
          showConversation ? 'hidden md:flex' : 'flex w-full'
        } ${isSnapping ? 'transition-[width] duration-150' : ''}`}
        style={isDesktop ? { width: panelWidth } : undefined}
      >
        <RealtimeStatus
          {...chatsConnection}
          className={chatsConnection.status === 'connected' ? 'sr-only' : 'shrink-0 px-3 py-2'}
        />
        <ChatListPanel
          chats={chats}
          selectedId={enrichedSelected?.id ?? null}
          onSelect={handleSelect}
          onSelectChatId={(id) => {
            const chat = chats.find((c) => c.id === id)
            if (chat) handleSelect(chat)
            else setPendingChatId(id)
          }}
          loading={isLoading}
          onRetry={isError && rawChats.length === 0 ? () => { void refetch() } : undefined}
          compact={isCompact && isDesktop}
          searchValue={chatSearchInput}
          onSearchChange={setChatSearchInput}
          archived={archived}
          onToggleArchived={() => {
            setArchived(v => !v)
            setSelectedChat(null)
            setShowConversation(false)
          }}
        />
      </div>

      <div
        onMouseDown={handleDragStart}
        className="hidden md:flex w-1 shrink-0 cursor-col-resize items-center justify-center group relative bg-slate-200 dark:bg-slate-700 hover:bg-[#4A8FE7]/60 transition-colors duration-100 z-10"
        title="Потяните для изменения ширины"
      >
        <div className="flex flex-col gap-[3px] opacity-0 group-hover:opacity-100 transition-opacity">
          {[0,1,2,3,4].map(i => (
            <div key={i} className="w-[3px] h-[3px] rounded-full bg-[#4A8FE7]" />
          ))}
        </div>
      </div>

      <div className={`flex-1 h-full min-w-0 ${showConversation ? 'flex flex-col' : 'hidden md:flex md:flex-col'}`}>
        {enrichedSelected ? (
          <ChatConversation
            key={enrichedSelected.id}
            chat={enrichedSelected}
            onBack={() => setShowConversation(false)}
            onMessagesLoaded={handleMessagesLoaded}
            onChatDeleted={() => { setSelectedChat(null); setShowConversation(false) }}
          />
        ) : (
          <EmptyState />
        )}
      </div>
    </div>
  )
}

function getUserNameFromCache(qc: ReturnType<typeof useQueryClient>, chatId: number): string | null {
  const cached = qc.getQueryData<InfiniteData<ChatMessage[]>>(['messages', chatId])
  for (const page of cached?.pages ?? []) {
    const userMsg = page.find((message) => message.sender_name && message.sender_name.toLowerCase() !== 'bot')
    if (userMsg) return userMsg.sender_name ?? null
  }
  return null
}

function EmptyState() {
  return (
    <div className="flex-1 flex flex-col items-center justify-center text-slate-400 gap-3 bg-[linear-gradient(160deg,#f5f7fa_0%,#eaeff8_100%)] dark:[background:linear-gradient(160deg,#1a2236_0%,#1e2744_100%)]">
      <MessageCircle className="w-12 h-12 opacity-50" />
      <p className="text-sm font-medium text-slate-500 dark:text-slate-400">Выберите чат</p>
      <p className="text-xs text-slate-400 dark:text-slate-500 text-center max-w-40">Выберите чат из списка слева</p>
    </div>
  )
}

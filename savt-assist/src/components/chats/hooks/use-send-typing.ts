'use client'

import { useCallback, useEffect, useRef } from 'react'
import { chatsApi } from '@/lib/api/chats'

// Шлём active: true не чаще раза в 2.5 с, пока оператор печатает (сервер сам
// сбрасывает через 6 с, так что 2.5 с гарантирует непрерывный статус без спама).
export const TYPING_HEARTBEAT_MS = 2_500
// Если оператор перестал печатать, но не очистил поле — мягко гасим статус.
export const TYPING_IDLE_STOP_MS = 4_000

interface Options {
  chatId: number
  enabled: boolean
  send?: (chatId: number, active: boolean) => Promise<void>
}

export function createTypingSender(
  chatId: number,
  send: (chatId: number, active: boolean) => Promise<void> = chatsApi.sendTyping,
) {
  let isActive = false
  let lastSentAt = 0
  let idleTimer: ReturnType<typeof setTimeout> | undefined

  const clearIdle = () => {
    if (idleTimer !== undefined) {
      clearTimeout(idleTimer)
      idleTimer = undefined
    }
  }

  const sendSafe = (active: boolean) => {
    void send(chatId, active).catch(() => {})
  }

  return {
    notifyChange(text: string) {
      const hasText = text.trim().length > 0
      if (!hasText) {
        this.stop(true)
        return
      }

      const now = Date.now()
      if (!isActive || now - lastSentAt >= TYPING_HEARTBEAT_MS) {
        isActive = true
        lastSentAt = now
        sendSafe(true)
      }

      clearIdle()
      idleTimer = setTimeout(() => {
        idleTimer = undefined
        if (isActive) {
          isActive = false
          lastSentAt = 0
          sendSafe(false)
        }
      }, TYPING_IDLE_STOP_MS)
    },

    // sendFalse=false используется после отправки сообщения — сервер сбрасывает
    // typing сам при создании сообщения, лишний POST не нужен.
    stop(sendFalse: boolean) {
      clearIdle()
      if (!isActive) return
      isActive = false
      lastSentAt = 0
      if (sendFalse) sendSafe(false)
    },
  }
}

export function useSendTyping({ chatId, enabled, send }: Options) {
  const senderRef = useRef<ReturnType<typeof createTypingSender> | null>(null)

  useEffect(() => {
    if (!enabled) {
      senderRef.current?.stop(true)
      senderRef.current = null
      return
    }
    const sender = createTypingSender(chatId, send)
    senderRef.current = sender
    return () => {
      sender.stop(true)
      if (senderRef.current === sender) senderRef.current = null
    }
  }, [chatId, enabled, send])

  const notifyTyping = useCallback((value: string) => {
    senderRef.current?.notifyChange(value)
  }, [])

  const resetAfterSend = useCallback(() => {
    senderRef.current?.stop(false)
  }, [])

  return { notifyTyping, resetAfterSend }
}

'use client'

import { useEffect, useEffectEvent, useState } from 'react'
import { isAxiosError } from 'axios'
import { eventsApi } from '@/lib/api/events'
import { retryAfterSeconds } from '@/lib/api/retry-after'

export interface RealtimeEnvelope<T = unknown> {
  type: string
  chat_id?: number
  data: T
}

export type RealtimeStatus = 'idle' | 'connecting' | 'connected' | 'reconnecting' | 'unavailable' | 'forbidden'

const MAX_FAILURES = 5
const OPEN_TIMEOUT_MS = 30_000

export function subscribeToRealtimeEvents(
  path: string,
  eventTypes: string[],
  onEvent: (envelope: RealtimeEnvelope) => void,
  onStatus: (status: RealtimeStatus) => void,
  synchronize?: () => void | Promise<unknown>,
) {
  const abort = new AbortController()
  let source: EventSource | undefined
  let timer: ReturnType<typeof setTimeout> | undefined
  let failures = 0
  let retryWhenOnline = false

  function closeStream() {
    clearTimeout(timer)
    source?.close()
    source = undefined
  }

  function retry(error?: unknown) {
    closeStream()
    if (abort.signal.aborted) return

    const response = isAxiosError(error) ? error.response : undefined
    if (response?.status === 401 || response?.status === 403) {
      onStatus('forbidden')
      return
    }

    failures += 1
    if (response?.status !== 429 && failures >= MAX_FAILURES) {
      retryWhenOnline = true
      onStatus('unavailable')
      return
    }

    const delay = response?.status === 429
      ? retryAfterSeconds(response.headers['retry-after']) * 1000
      : 3000 * 2 ** Math.min(failures - 1, 3)
    onStatus('reconnecting')
    timer = setTimeout(connect, Math.min(delay, 2_147_483_647))
  }

  async function connect() {
    try {
      const { ticket } = await eventsApi.getTicket(abort.signal)
      if (abort.signal.aborted) return

      const separator = path.includes('?') ? '&' : '?'
      const stream = new EventSource(`/backend${path}${separator}ticket=${encodeURIComponent(ticket)}`)
      source = stream
      let queuedEvents: RealtimeEnvelope[] | null = []
      timer = setTimeout(() => retry(), OPEN_TIMEOUT_MS)

      stream.onopen = async () => {
        if (source !== stream) return
        clearTimeout(timer)
        try {
          // Сервер не повторяет пропущенные события. Применяем новые события
          // после REST-снимка, чтобы ответ не затёр обновления в кэше.
          await synchronize?.()
        } catch {
          if (source === stream) retry()
          return
        }
        if (source !== stream) return
        failures = 0
        const events = queuedEvents ?? []
        queuedEvents = null
        events.forEach(dispatchEvent)
        onStatus('connected')
      }

      function dispatchEvent(envelope: RealtimeEnvelope) {
        try {
          onEvent(envelope)
        } catch { /* Пропускаем некорректные данные события. */ }
      }

      const allowedTypes = new Set(eventTypes)
      const handleMessage = (event: MessageEvent<string>, expectedType?: string) => {
        if (source !== stream) return
        let envelope: RealtimeEnvelope
        try {
          envelope = JSON.parse(event.data)
        } catch {
          return
        }
        if (!envelope || typeof envelope !== 'object') return
        if (!envelope.type && expectedType) envelope.type = expectedType
        if (!expectedType && !allowedTypes.has(envelope.type)) return
        if (queuedEvents) queuedEvents.push(envelope)
        else dispatchEvent(envelope)
      }

      for (const type of eventTypes) {
        stream.addEventListener(type, (event: MessageEvent<string>) => handleMessage(event, type))
      }
      // Фолбэк на безымянные SSE-события (без строки `event:` — только `data: {"type":...}`):
      // по спецификации SSE onmessage не вызывается для именованных событий, так что дублей не будет.
      stream.onmessage = (event: MessageEvent<string>) => handleMessage(event)

      stream.onerror = () => { if (source === stream) retry() }
    } catch (error) {
      retry(error)
    }
  }

  function handleOnline() {
    if (!retryWhenOnline) return
    retryWhenOnline = false
    failures = 0
    onStatus('reconnecting')
    void connect()
  }

  window.addEventListener('online', handleOnline)
  void connect()
  return () => {
    abort.abort()
    closeStream()
    window.removeEventListener('online', handleOnline)
  }
}

export function useRealtimeEvents(
  path: string | null | undefined,
  eventTypes: string[],
  onEvent: (envelope: RealtimeEnvelope) => void,
  synchronize?: () => void | Promise<unknown>,
) {
  const [attempt, setAttempt] = useState(0)
  const [connection, setConnection] = useState<{ path: string; attempt: number; status: RealtimeStatus }>()
  const eventTypesKey = eventTypes.join(',')
  const dispatch = useEffectEvent(onEvent)
  const sync = useEffectEvent(() => synchronize?.())

  useEffect(() => {
    if (!path) return
    return subscribeToRealtimeEvents(
      path,
      eventTypesKey.split(',').filter(Boolean),
      (event) => dispatch(event),
      (status) => setConnection({ path, attempt, status }),
      () => sync(),
    )
  }, [path, eventTypesKey, attempt])

  const status: RealtimeStatus = !path ? 'idle'
    : connection?.path === path && connection.attempt === attempt ? connection.status
    : 'connecting'
  return { status, reconnect: () => setAttempt((current) => current + 1) }
}

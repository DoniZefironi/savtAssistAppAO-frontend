import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { formatTypingLabel, TYPING_FALLBACK_TTL_MS, useChatTypingStore } from './chat-typing'

describe('useChatTypingStore', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    useChatTypingStore.getState().clearAll()
  })

  afterEach(() => {
    useChatTypingStore.getState().clearAll()
    vi.useRealTimers()
  })

  it('отслеживает typing по chat_id и отфильтровывает собственные события', () => {
    const store = useChatTypingStore.getState()
    store.handleEvent(11, { active: true, user_id: 42, sender_name: 'Я', sender_role: 'operator' }, 42)
    expect(useChatTypingStore.getState().byChat[11]).toBeUndefined()

    store.handleEvent(11, { active: true, user_id: 7, sender_name: 'Иван Иванов', sender_role: 'user' }, 42)
    expect(formatTypingLabel(useChatTypingStore.getState().byChat[11])).toBe('Иван Иванов печатает…')

    store.handleEvent(11, { active: false, user_id: 7, sender_name: 'Иван Иванов', sender_role: 'user' }, 42)
    expect(useChatTypingStore.getState().byChat[11]).toBeUndefined()
  })

  it('поддерживает бота Асю (user_id: null) и не отфильтровывает его', () => {
    const store = useChatTypingStore.getState()
    store.handleEvent(11, { active: true, user_id: null, sender_name: 'Ася', sender_role: 'bot' }, 42)
    expect(formatTypingLabel(useChatTypingStore.getState().byChat[11])).toBe('Ася печатает…')

    // active: false без sender_name всё равно гасит бота по ключу 'bot'
    store.handleEvent(11, { active: false, user_id: null, sender_role: 'bot' }, 42)
    expect(useChatTypingStore.getState().byChat[11]).toBeUndefined()
  })

  it('гасит typing по страховочному таймеру и продлевает его при повторном active: true', () => {
    const store = useChatTypingStore.getState()
    store.handleEvent(11, { active: true, user_id: 7, sender_name: 'Иван', sender_role: 'user' }, 42)

    vi.advanceTimersByTime(TYPING_FALLBACK_TTL_MS - 1_000)
    expect(useChatTypingStore.getState().byChat[11]).toHaveLength(1)

    // Повторный heartbeat продлевает TTL
    store.handleEvent(11, { active: true, user_id: 7, sender_name: 'Иван', sender_role: 'user' }, 42)
    vi.advanceTimersByTime(TYPING_FALLBACK_TTL_MS - 1_000)
    expect(useChatTypingStore.getState().byChat[11]).toHaveLength(1)

    vi.advanceTimersByTime(1_000)
    expect(useChatTypingStore.getState().byChat[11]).toBeUndefined()
  })

  it('корректно форматирует нескольких печатающих и чистит отправителя при приходе сообщения', () => {
    const store = useChatTypingStore.getState()
    store.handleEvent(11, { active: true, user_id: 7, sender_name: 'Иван', sender_role: 'user' }, 42)
    store.handleEvent(11, { active: true, user_id: null, sender_name: 'Ася', sender_role: 'bot' }, 42)
    expect(formatTypingLabel(useChatTypingStore.getState().byChat[11])).toBe('Иван и ещё 1 печатают…')

    store.handleEvent(11, { active: true, user_id: 9, sender_name: 'Ольга', sender_role: 'operator' }, 42)
    expect(formatTypingLabel(useChatTypingStore.getState().byChat[11])).toBe('Иван и ещё 2 печатают…')

    store.clearSender(11, 7, false)
    expect(formatTypingLabel(useChatTypingStore.getState().byChat[11])).toBe('Ася и ещё 1 печатают…')
  })
})

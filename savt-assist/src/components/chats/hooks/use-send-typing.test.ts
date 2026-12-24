import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createTypingSender, TYPING_HEARTBEAT_MS, TYPING_IDLE_STOP_MS } from './use-send-typing'

describe('createTypingSender', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('шлёт active: true сразу и повторяет не чаще раза в 2.5 с, пока пользователь печатает', () => {
    const send = vi.fn().mockResolvedValue(undefined)
    const sender = createTypingSender(11, send)

    sender.notifyChange('П')
    expect(send).toHaveBeenCalledTimes(1)
    expect(send).toHaveBeenLastCalledWith(11, true)

    vi.advanceTimersByTime(1_000)
    sender.notifyChange('Пр')
    expect(send).toHaveBeenCalledTimes(1)

    vi.advanceTimersByTime(TYPING_HEARTBEAT_MS)
    sender.notifyChange('При')
    expect(send).toHaveBeenCalledTimes(2)
    expect(send).toHaveBeenLastCalledWith(11, true)
  })

  it('шлёт active: false при очистке поля и при паузе ввода', () => {
    const send = vi.fn().mockResolvedValue(undefined)
    const sender = createTypingSender(11, send)

    sender.notifyChange('Текст')
    sender.notifyChange('   ')
    expect(send).toHaveBeenNthCalledWith(1, 11, true)
    expect(send).toHaveBeenNthCalledWith(2, 11, false)

    // Повторная очистка пустого поля лишний запрос не шлёт
    sender.notifyChange('')
    expect(send).toHaveBeenCalledTimes(2)

    sender.notifyChange('Снова')
    expect(send).toHaveBeenCalledTimes(3)
    vi.advanceTimersByTime(TYPING_IDLE_STOP_MS)
    expect(send).toHaveBeenCalledTimes(4)
    expect(send).toHaveBeenLastCalledWith(11, false)
  })

  it('stop(true) шлёт active: false (закрытие чата), а stop(false) сбрасывает тихо (после отправки)', () => {
    const send = vi.fn().mockResolvedValue(undefined)
    const sender = createTypingSender(11, send)

    sender.notifyChange('Сообщение')
    sender.stop(false)
    expect(send).toHaveBeenCalledTimes(1)

    sender.notifyChange('Ещё одно')
    sender.stop(true)
    expect(send).toHaveBeenCalledTimes(3)
    expect(send).toHaveBeenLastCalledWith(11, false)
  })

  it('не роняет вызов при сетевой ошибке sendTyping', () => {
    const send = vi.fn().mockRejectedValue(new Error('network'))
    const sender = createTypingSender(11, send)
    expect(() => sender.notifyChange('Привет')).not.toThrow()
    expect(() => sender.stop(true)).not.toThrow()
  })
})

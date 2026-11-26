import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { eventsApi } from '@/lib/api/events'
import { subscribeToRealtimeEvents } from './use-realtime-events'

vi.mock('@/lib/api/events', () => ({ eventsApi: { getTicket: vi.fn() } }))

const streams: TestEventSource[] = []
const cancellations: (() => void)[] = []
const path = '/operator/events/chats/1'

class TestEventSource extends EventTarget {
  onopen?: () => Promise<void>
  onerror?: () => void
  close = vi.fn()

  constructor(readonly url: string) {
    super()
    streams.push(this)
  }

  message(id: number) {
    this.dispatchEvent(new MessageEvent('message.created', {
      data: JSON.stringify({ type: 'message.created', data: { id } }),
    }))
  }
}

function subscribe(synchronize = vi.fn<() => void | Promise<unknown>>()) {
  const onEvent = vi.fn()
  const onStatus = vi.fn()
  const stop = subscribeToRealtimeEvents(path, ['message.created'], onEvent, onStatus, synchronize)
  cancellations.push(stop)
  return { onEvent, onStatus, stop, synchronize }
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal('window', new EventTarget())
  vi.stubGlobal('EventSource', TestEventSource)
  vi.mocked(eventsApi.getTicket).mockReset().mockImplementation(async () => ({
    ticket: `ticket-${streams.length + 1}`,
    expires_in: 30,
  }))
})

afterEach(() => {
  cancellations.splice(0).forEach((cancel) => cancel())
  streams.length = 0
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('SSE connection', () => {
  it('synchronizes on the first open and delivers events received during the snapshot afterwards', async () => {
    const snapshot = Promise.withResolvers<void>()
    const { onStatus, onEvent, synchronize } = subscribe(vi.fn(() => snapshot.promise))
    await vi.advanceTimersByTimeAsync(0)

    const opening = streams[0].onopen?.()
    streams[0].message(2)
    expect(synchronize).toHaveBeenCalledOnce()
    expect(onEvent).not.toHaveBeenCalled()
    expect(onStatus).not.toHaveBeenCalledWith('connected')

    snapshot.resolve()
    await opening
    streams[0].message(3)
    expect(onEvent.mock.calls.map(([event]) => event.data.id)).toEqual([2, 3])
    expect(onStatus).toHaveBeenLastCalledWith('connected')
  })

  it('refreshes the snapshot on reconnect and ignores events from the abandoned stream', async () => {
    const { onStatus, onEvent, synchronize } = subscribe()
    await vi.advanceTimersByTimeAsync(0)
    await streams[0].onopen?.()
    streams[0].onerror?.()
    streams[0].message(2)

    expect(onStatus).toHaveBeenLastCalledWith('reconnecting')
    expect(streams[0].close).toHaveBeenCalledOnce()
    expect(onEvent).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(3000)
    expect(streams[1].url).toBe(`/backend${path}?ticket=ticket-2`)
    await streams[1].onopen?.()
    expect(synchronize).toHaveBeenCalledTimes(2)
    expect(onStatus).toHaveBeenLastCalledWith('connected')
  })

  it('reports repeated handshake failures and retries when the network returns', async () => {
    const { onStatus } = subscribe()
    await vi.advanceTimersByTimeAsync(0)
    for (const delay of [3000, 6000, 12000, 24000]) {
      streams.at(-1)?.onerror?.()
      await vi.advanceTimersByTimeAsync(delay)
    }
    streams.at(-1)?.onerror?.()
    expect(onStatus).toHaveBeenLastCalledWith('unavailable')

    window.dispatchEvent(new Event('online'))
    await vi.advanceTimersByTimeAsync(0)
    expect(streams).toHaveLength(6)
    await streams[5].onopen?.()
    expect(onStatus).toHaveBeenLastCalledWith('connected')
  })

  it('honors Retry-After and stops when the server denies the ticket', async () => {
    vi.mocked(eventsApi.getTicket)
      .mockRejectedValueOnce({ isAxiosError: true, response: { status: 429, headers: { 'retry-after': '8' } } })
      .mockRejectedValueOnce({ isAxiosError: true, response: { status: 403 } })
    const { onStatus } = subscribe()
    await vi.advanceTimersByTimeAsync(7999)
    expect(eventsApi.getTicket).toHaveBeenCalledOnce()
    expect(onStatus).toHaveBeenLastCalledWith('reconnecting')
    await vi.advanceTimersByTimeAsync(1)
    expect(onStatus).toHaveBeenLastCalledWith('forbidden')
    await vi.advanceTimersByTimeAsync(60_000)
    expect(eventsApi.getTicket).toHaveBeenCalledTimes(2)
  })

  it('discards a ticket that arrives after leaving the screen', async () => {
    const ticket = Promise.withResolvers<{ ticket: string; expires_in: number }>()
    vi.mocked(eventsApi.getTicket).mockReturnValueOnce(ticket.promise)
    const { stop } = subscribe()
    stop()
    ticket.resolve({ ticket: 'old', expires_in: 30 })
    await vi.advanceTimersByTimeAsync(0)
    expect(vi.mocked(eventsApi.getTicket).mock.calls[0][0]?.aborted).toBe(true)
    expect(streams).toHaveLength(0)
  })
})

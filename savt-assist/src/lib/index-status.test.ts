import { afterEach, describe, expect, it, vi } from 'vitest'
import { botApi, type SourceIndexStatus } from '@/lib/api/bot'
import { INDEX_POLL_MS, pollSourceIndex } from './index-status'

vi.mock('@/lib/api/bot', () => ({ botApi: { getIndexStatus: vi.fn() } }))

const getStatus = vi.mocked(botApi.getIndexStatus)
const status = (value: SourceIndexStatus['status']): SourceIndexStatus => ({
  status: value, index_model: 'test-model', chunk_count: 2,
})

afterEach(() => {
  getStatus.mockReset()
  vi.useRealTimers()
})

describe('polling source index status', () => {
  it('polls running sources at 2.5 seconds and stops on a partial result', async () => {
    vi.useFakeTimers()
    getStatus.mockResolvedValueOnce(status('running')).mockResolvedValueOnce(status('partial'))
    const signal = new AbortController().signal
    const result = pollSourceIndex('document', 72, signal)
    await vi.advanceTimersByTimeAsync(INDEX_POLL_MS - 1)
    expect(getStatus).toHaveBeenCalledExactlyOnceWith('document', 72, signal)
    await vi.advanceTimersByTimeAsync(1)
    await expect(result).resolves.toEqual(status('partial'))
    await vi.advanceTimersByTimeAsync(INDEX_POLL_MS)
    expect(getStatus).toHaveBeenCalledTimes(2)
  })

  it.each(['ready', 'failed', 'empty', 'excluded', 'unknown'] as const)('does not repoll %s', async (value) => {
    getStatus.mockResolvedValueOnce(status(value))
    await expect(pollSourceIndex('faq', 1, new AbortController().signal)).resolves.toEqual(status(value))
    expect(getStatus).toHaveBeenCalledTimes(1)
  })

  it('cancels the delay when the session query is aborted', async () => {
    vi.useFakeTimers()
    getStatus.mockResolvedValueOnce(status('running'))
    const controller = new AbortController()
    const rejected = expect(pollSourceIndex('kb_article', 4, controller.signal)).rejects.toMatchObject({ name: 'AbortError' })
    await vi.advanceTimersByTimeAsync(1)
    controller.abort()
    await rejected
    await vi.advanceTimersByTimeAsync(INDEX_POLL_MS)
    expect(getStatus).toHaveBeenCalledTimes(1)
  })
})

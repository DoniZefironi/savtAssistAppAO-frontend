import { describe, expect, it } from 'vitest'
import { retryAfterSeconds } from './retry-after'

const now = Date.UTC(2026, 10, 20, 12, 0, 0)

describe('retryAfterSeconds', () => {
  it('использует число секунд из Retry-After', () => {
    expect(retryAfterSeconds('23', now)).toBe(23)
    expect(retryAfterSeconds('0', now)).toBe(0)
  })

  it('считает оставшееся время по HTTP-дате, округляя вверх', () => {
    expect(retryAfterSeconds('Fri, 20 Nov 2026 12:00:12 GMT', now + 500)).toBe(12)
    expect(retryAfterSeconds('Fri, 20 Nov 2026 12:00:00 GMT', now + 500)).toBe(0)
  })

  it.each([undefined, 'soon', '-1', '1.5'])('использует минуту при отсутствующем или неверном заголовке %s', (header) => {
    expect(retryAfterSeconds(header, now)).toBe(60)
  })
})

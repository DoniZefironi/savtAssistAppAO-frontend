const DEFAULT_RETRY_AFTER_SECONDS = 60

export function retryAfterSeconds(header: unknown, now = Date.now()): number {
  const value = typeof header === 'string' || typeof header === 'number' ? String(header).trim() : ''
  if (/^\d+$/.test(value)) {
    const seconds = Number(value)
    if (Number.isSafeInteger(seconds)) return seconds
  } else if (/^[a-z]{3}/i.test(value)) {
    const date = Date.parse(value)
    if (Number.isFinite(date)) return Math.max(0, Math.ceil((date - now) / 1000))
  }
  return DEFAULT_RETRY_AFTER_SECONDS
}

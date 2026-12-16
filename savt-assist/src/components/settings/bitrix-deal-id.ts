const dealIdPattern = /^[1-9][0-9]{0,18}$/
const dealPathPattern = /^\/crm\/deal\/details\/([1-9][0-9]{0,18})\/?$/i

export function bitrixDealId(value: string): string | null {
  const input = value.trim()
  if (dealIdPattern.test(input)) return input
  if (!/^https?:\/\//i.test(input)) return null

  try {
    const url = new URL(input)
    return url.pathname.match(dealPathPattern)?.[1] ?? null
  } catch {
    return null
  }
}

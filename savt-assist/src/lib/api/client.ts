import axios, { CanceledError, type InternalAxiosRequestConfig } from 'axios'

// access_token живёт только в памяти вкладки (не в cookie/localStorage) — при
// перезагрузке страницы он теряется и восстанавливается через silent-refresh
// по HttpOnly refresh_token cookie (см. AuthBootstrap). Так access_token не
// достаётся XSS-инъекции через document.cookie/localStorage.
let accessToken: string | null = null
let sessionVersion = 0

export const PASSWORD_CHANGE_REQUIRED_EVENT = 'savt:password-change-required'
const PASSWORD_CHANGE_REQUIRED_DETAIL = 'Требуется смена пароля: задайте новый пароль в профиле'

function notifyPasswordChangeRequired(version: number, detail: unknown) {
  if (version === sessionVersion && detail === PASSWORD_CHANGE_REQUIRED_DETAIL && typeof window !== 'undefined') {
    window.dispatchEvent(new Event(PASSWORD_CHANGE_REQUIRED_EVENT))
  }
}

export function setAccessToken(token: string | null) {
  accessToken = token
  sessionVersion += 1
}

let sessionRequests = Promise.resolve()

export async function withSessionLock<T>(request: () => Promise<T>): Promise<T> {
  if (typeof navigator !== 'undefined' && navigator.locks) {
    return await navigator.locks.request('savt-auth-session', request)
  }

  const pending = sessionRequests.then(request)
  sessionRequests = pending.then(() => {}, () => {})
  return pending
}

export const apiClient = axios.create({
  baseURL: '/backend',
  headers: { 'Content-Type': 'application/json' },
  paramsSerializer: (params) => {
    const searchParams = new URLSearchParams()
    for (const [key, val] of Object.entries(params)) {
      if (val === undefined || val === null) continue
      if (Array.isArray(val)) {
        for (const item of val) searchParams.append(key, String(item))
      } else {
        searchParams.append(key, String(val))
      }
    }
    return searchParams.toString()
  },
})

function tokenClaims(token: string | null): { exp?: number; sub?: string } | null {
  if (!token) return null
  try {
    return JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')))
  } catch {
    return null
  }
}

// Перед долгой операцией (загрузка крупного файла идёт минутами) обновляем
// access_token заранее, если он скоро истечёт: иначе 401 придёт уже после
// отправки всего тела.
export async function ensureFreshToken(minMs = 5 * 60_000) {
  const expiresAt = tokenClaims(accessToken)?.exp
  if (!accessToken || (typeof expiresAt === 'number' && expiresAt * 1000 - Date.now() < minMs)) {
    await refreshTokens()
  }
}

type SessionRequestConfig = InternalAxiosRequestConfig & {
  sessionVersion?: number
  _retry?: boolean
}

apiClient.interceptors.request.use((config: SessionRequestConfig) => {
  config.sessionVersion ??= sessionVersion
  if (config.sessionVersion !== sessionVersion) throw new CanceledError()
  if (accessToken) config.headers.Authorization = `Bearer ${accessToken}`
  return config
}, (error: unknown) => { throw error }, { synchronous: true })

// Shared promise to prevent concurrent refresh races: all 401s (from axios or authorizedFetch) wait for a single refresh.
// Обращается к /api/auth/refresh — Next.js route handler, который читает HttpOnly
// refresh_token cookie на сервере (недоступную из браузерного JS) и обновляет её.
let refreshRequest: { version: number; promise: Promise<string> } | null = null

export async function refreshTokens(): Promise<string> {
  const version = sessionVersion
  if (refreshRequest?.version === version) return refreshRequest.promise

  const promise = withSessionLock(async () => {
    if (version !== sessionVersion) throw new CanceledError()
    try {
      const { data } = await axios.post<{ access_token: string }>('/api/auth/refresh')
      if (version !== sessionVersion) throw new CanceledError()
      const previousUser = tokenClaims(accessToken)?.sub
      const refreshedUser = tokenClaims(data.access_token)?.sub
      if (previousUser && refreshedUser && previousUser !== refreshedUser) {
        setAccessToken(null)
        if (typeof window !== 'undefined') window.location.reload()
        throw new CanceledError()
      }
      accessToken = data.access_token
      return data.access_token
    } catch (error) {
      if (version === sessionVersion && axios.isAxiosError(error) && error.response?.status === 401) {
        setAccessToken(null)
        if (typeof window !== 'undefined') window.location.replace(new URL('/login', window.location.origin))
      }
      throw error
    }
  }).finally(() => {
    if (refreshRequest?.promise === promise) refreshRequest = null
  })

  refreshRequest = { version, promise }
  return promise
}

apiClient.interceptors.response.use(
  (res) => res,
  async (error) => {
    const original: SessionRequestConfig | undefined = error.config
    if (error.response?.status === 403 && original?.sessionVersion !== undefined) {
      notifyPasswordChangeRequired(original.sessionVersion, error.response.data?.detail)
    }
    const wrongCurrentPassword = original?.url === '/auth/password-change' &&
      error.response?.data?.detail === 'Неверный текущий пароль'

    if (error.response?.status === 401 && original?.sessionVersion === sessionVersion && !original._retry && !wrongCurrentPassword) {
      original._retry = true
      if (!accessToken || original.headers.Authorization === `Bearer ${accessToken}`) await refreshTokens()
      return apiClient(original)
    }

    throw error
  }
)

// Для запросов, которым нужен сырой fetch (multipart upload, download) — та же
// логика refresh-and-retry на 401, с тем же общим запросом, что и у axios.
export async function authorizedFetch(path: string, options: RequestInit = {}): Promise<Response> {
  const version = sessionVersion
  const initialToken = accessToken
  const doFetch = () => {
    if (version !== sessionVersion) throw new CanceledError()
    const headers = new Headers(options.headers)
    if (accessToken) headers.set('Authorization', `Bearer ${accessToken}`)
    return fetch(`/backend${path}`, {
      ...options,
      headers,
    })
  }

  let res = await doFetch()
  if (res.status === 401 && version === sessionVersion) {
    if (!accessToken || accessToken === initialToken) await refreshTokens()
    res = await doFetch()
  }
  if (res.status === 403) {
    const error = await res.clone().json().catch(() => null)
    notifyPasswordChangeRequired(version, error?.detail)
  }
  return res
}

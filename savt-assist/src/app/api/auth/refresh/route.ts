import { cookies } from 'next/headers'
import { NextResponse } from 'next/server'
import axios from 'axios'
import { API_URL } from '@/lib/api/base-url'
import { refreshCookieOptions } from '../cookie-options'
import type { AuthTokens } from '@/types'

// Бэкенд ротирует refresh_token. Повторное использование вне серверного окна
// допуска может завершить все сессии пользователя.
//
// Запасная дедупликация для запросов, попавших в один процесс Next.js.
// Вкладки с Web Locks сериализуют ротацию до отправки HTTP-запроса.
const inFlight = new Map<string, Promise<AuthTokens>>()

// Результат держим ещё немного после ответа: вкладка могла отправить запрос со
// старым токеном за миг до того, как cookie обновилась, и прийти к нам уже
// после завершения первой ротации — ей нужно отдать ту же новую пару, а не идти
// на бэкенд с отозванным токеном.
const HOLD_RESULT_MS = 15_000

function refreshOnce(refreshToken: string): Promise<AuthTokens> {
  const existing = inFlight.get(refreshToken)
  if (existing) return existing

  const pending = axios
    .post<AuthTokens>(`${API_URL}/auth/refresh`, { refresh_token: refreshToken }, { timeout: 10_000 })
    .then(r => r.data)

  inFlight.set(refreshToken, pending)
  pending.then(
    () => setTimeout(() => inFlight.delete(refreshToken), HOLD_RESULT_MS),
    // После временной ошибки следующая попытка должна снова обратиться к API.
    () => inFlight.delete(refreshToken),
  )
  return pending
}

// Silent refresh: читает HttpOnly refresh_token cookie на сервере (клиентский JS
// её прочитать не может), меняет пару токенов на бэкенде, перевыставляет cookie
// и возвращает клиенту только новый access_token.
export async function POST(request: Request) {
  const cookieStore = await cookies()
  const refreshToken = cookieStore.get('refresh_token')?.value

  if (!refreshToken) {
    return NextResponse.json({ detail: 'No refresh token' }, { status: 401 })
  }

  try {
    const tokens = await refreshOnce(refreshToken)

    const res = NextResponse.json({ access_token: tokens.access_token })
    res.cookies.set('refresh_token', tokens.refresh_token, refreshCookieOptions(tokens.refresh_token, request))
    return res
  } catch (error) {
    const upstream = axios.isAxiosError(error) ? error.response : undefined
    if (upstream?.status === 401) {
      const res = NextResponse.json({ detail: 'Refresh failed' }, { status: 401 })
      res.cookies.delete('refresh_token')
      return res
    }

    if (upstream?.status === 429) {
      const detail = upstream.data?.detail
      const retryAfter = upstream.headers['retry-after']
      return NextResponse.json(
        { detail: typeof detail === 'string' && detail.trim() ? detail : 'Слишком много запросов на восстановление сессии.' },
        { status: 429, headers: typeof retryAfter === 'string' ? { 'Retry-After': retryAfter } : undefined },
      )
    }

    return NextResponse.json(
      { detail: 'Не удалось обновить сессию. Попробуйте позже.' },
      { status: 503 },
    )
  }
}

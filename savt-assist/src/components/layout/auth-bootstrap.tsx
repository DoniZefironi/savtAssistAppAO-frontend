'use client'

import { useEffect, useState } from 'react'
import { isAxiosError } from 'axios'
import { useRouter } from 'next/navigation'
import { ensureFreshToken, PASSWORD_CHANGE_REQUIRED_EVENT } from '@/lib/api/client'
import { authApi } from '@/lib/api/auth'
import { retryAfterSeconds } from '@/lib/api/retry-after'
import { useAuthStore } from '@/lib/store/auth'
import { Button } from '@/components/ui/button'
import { SessionQueryProvider } from './providers'
import { ChangePasswordDialog } from './change-password-dialog'

type RecoveryError = { message: string; retryAt: number | null }

function remainingSeconds(deadline: number) {
  return Math.max(0, Math.ceil((deadline - Date.now()) / 1000))
}

function recoveryError(error: unknown): RecoveryError {
  const response = isAxiosError(error) ? error.response : undefined
  if (response?.status !== 429) {
    return { message: 'Не удалось восстановить сессию. Попробуйте ещё раз.', retryAt: null }
  }

  const now = Date.now()
  const detail = response.data?.detail
  return {
    message: typeof detail === 'string' && detail.trim() ? detail : 'Слишком много запросов на восстановление сессии.',
    retryAt: now + retryAfterSeconds(response.headers['retry-after'], now) * 1000,
  }
}

function SessionRecovery({ error, onRetry }: { error: RecoveryError; onRetry: () => void }) {
  const { message, retryAt } = error
  const [seconds, setSeconds] = useState(() => retryAt === null ? 0 : remainingSeconds(retryAt))
  const [signIn, setSignIn] = useState<'idle' | 'pending' | 'error'>('idle')
  const logout = useAuthStore((s) => s.logout)

  useEffect(() => {
    if (retryAt === null) return
    const timer = window.setInterval(() => {
      const next = remainingSeconds(retryAt)
      setSeconds(next)
      if (next === 0) window.clearInterval(timer)
    }, 1000)
    return () => window.clearInterval(timer)
  }, [retryAt])

  const signInAgain = async () => {
    setSignIn('pending')
    if (await logout()) {
      window.location.replace(new URL('/login', window.location.origin))
    } else {
      setSignIn('error')
    }
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-slate-50 p-4 text-center dark:bg-slate-900">
      <p role="alert">{message}</p>
      <div className="flex flex-wrap justify-center gap-2">
        <Button disabled={seconds > 0 || signIn === 'pending'} onClick={onRetry}>
          {seconds > 0 ? `Повторить через ${seconds} с` : 'Повторить'}
        </Button>
        {retryAt !== null && (
          <Button variant="outline" disabled={signIn === 'pending'} onClick={signInAgain}>
            {signIn === 'pending' ? 'Открываем вход…' : 'Войти заново'}
          </Button>
        )}
      </div>
      {signIn === 'error' && <p role="alert">Не удалось завершить сессию. Нажмите «Войти заново», чтобы повторить.</p>}
    </div>
  )
}

// Восстанавливаем access_token из HttpOnly cookie и проверяем профиль до
// монтирования рабочих экранов и их запросов.
export function AuthBootstrap({ children }: { children: React.ReactNode }) {
  const [status, setStatus] = useState<'loading' | 'ready' | RecoveryError>('loading')
  const [attempt, setAttempt] = useState(0)
  const user = useAuthStore((s) => s.user)
  const setUser = useAuthStore((s) => s.setUser)
  const logout = useAuthStore((s) => s.logout)
  const router = useRouter()

  useEffect(() => {
    function requirePasswordChange() {
      const { user } = useAuthStore.getState()
      if (user && !user.must_change_password) setUser({ ...user, must_change_password: true })
    }
    window.addEventListener(PASSWORD_CHANGE_REQUIRED_EVENT, requirePasswordChange)
    return () => window.removeEventListener(PASSWORD_CHANGE_REQUIRED_EVENT, requirePasswordChange)
  }, [setUser])

  useEffect(() => {
    let cancelled = false

    async function bootstrap() {
      try {
        await ensureFreshToken(0)
      } catch (error) {
        if (!cancelled && !(isAxiosError(error) && error.response?.status === 401)) setStatus(recoveryError(error))
        return
      }

      if (cancelled) return
      try {
        const profile = await authApi.me()
        if (cancelled) return
        setUser(profile)
        setStatus('ready')
      } catch (error) {
        if (cancelled) return
        if (isAxiosError(error) && error.response?.status === 401) {
          await logout()
          if (!cancelled) window.location.replace(new URL('/login', window.location.origin))
        } else {
          setStatus(recoveryError(error))
        }
      }
    }

    bootstrap()
    return () => { cancelled = true }
  }, [attempt, logout, setUser])

  if (typeof status === 'object') {
    return <SessionRecovery error={status} onRetry={() => { setStatus('loading'); setAttempt((value) => value + 1) }} />
  }

  if (status !== 'ready' || !user) {
    return (
      <div className="flex h-screen items-center justify-center bg-slate-50 dark:bg-slate-900">
        <div className="w-8 h-8 rounded-full border-2 border-slate-300 border-t-[#1B3A72] animate-spin" />
      </div>
    )
  }

  if (user.must_change_password) {
    return <ChangePasswordDialog required onClose={async () => { await logout(); router.replace('/login') }} />
  }
  return <SessionQueryProvider key={user.id} userId={user.id}>{children}</SessionQueryProvider>
}

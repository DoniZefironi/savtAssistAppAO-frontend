'use client'

import { useEffect, useState } from 'react'
import { isAxiosError } from 'axios'
import { useRouter } from 'next/navigation'
import { ensureFreshToken, PASSWORD_CHANGE_REQUIRED_EVENT } from '@/lib/api/client'
import { authApi } from '@/lib/api/auth'
import { useAuthStore } from '@/lib/store/auth'
import { Button } from '@/components/ui/button'
import { SessionQueryProvider } from './providers'
import { ChangePasswordDialog } from './change-password-dialog'

// access_token живёт только в памяти вкладки, поэтому при каждой полной
// перезагрузке страницы его нужно восстановить: молча обмениваем HttpOnly
// refresh_token cookie на новый access_token и синхронизируем профиль,
// прежде чем показывать защищённый контент (иначе запросы уйдут без токена).
// refreshTokens() (а не прямой axios.post) — чтобы использовать общий с
// client.ts дедуп: в дев-режиме React Strict Mode монтирует эффект дважды,
// и два параллельных вызова /api/auth/refresh с одним refresh_token cookie
// гоняются за одноразовой ротацией токена на бэкенде — второй всегда 401.
export function AuthBootstrap({ children }: { children: React.ReactNode }) {
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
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
        if (!cancelled && !(isAxiosError(error) && error.response?.status === 401)) setStatus('error')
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
          setStatus('error')
        }
      }
    }

    bootstrap()
    return () => { cancelled = true }
  }, [attempt, logout, setUser])

  if (status === 'error') {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-slate-50 p-4 text-center dark:bg-slate-900">
        <p role="alert">Не удалось восстановить сессию. Попробуйте ещё раз.</p>
        <Button onClick={() => { setStatus('loading'); setAttempt((value) => value + 1) }}>
          Повторить
        </Button>
      </div>
    )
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

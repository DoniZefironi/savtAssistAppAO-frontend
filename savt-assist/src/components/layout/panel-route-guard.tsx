'use client'

import { useEffect, type ReactNode } from 'react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { useAuthStore } from '@/lib/store/auth'
import { canOpenPanelPage, panelHome } from '@/lib/panel-access'

export function PanelRouteGuard({ children }: { children: ReactNode }) {
  const role = useAuthStore((state) => state.user?.role)
  const pathname = usePathname()
  const router = useRouter()
  const home = panelHome(role)
  const allowed = canOpenPanelPage(pathname, role)
  const redirectToHome = !allowed && pathname === '/admin/dashboard' ? home : null

  useEffect(() => {
    if (redirectToHome) router.replace(redirectToHome)
  }, [redirectToHome, router])

  if (allowed) return children
  if (redirectToHome) {
    return <p role="status" className="p-6 text-center text-sm text-slate-600 dark:text-slate-300">Открываем главную…</p>
  }

  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
      <h1 className="text-lg font-semibold text-slate-800 dark:text-slate-100">Доступ ограничен</h1>
      <p className="text-sm text-slate-600 dark:text-slate-300">Этот раздел недоступен для вашей роли.</p>
      {home && <Link href={home} className="text-sm font-medium text-[#1B3A72] underline dark:text-blue-300">На главную</Link>}
    </div>
  )
}

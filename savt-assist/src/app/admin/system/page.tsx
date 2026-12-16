'use client'

import { BitrixDiagnostics } from '@/components/settings/bitrix-diagnostics'
import { SystemMonitor } from '@/components/system/system-monitor'
import { useAuthStore } from '@/lib/store/auth'
import { isSuperadminRole } from '@/lib/utils'

export default function SystemPage() {
  const user = useAuthStore((state) => state.user)

  if (!user || !isSuperadminRole(user.role)) return null

  return (
    <main className="h-full overflow-y-auto bg-slate-50 dark:bg-slate-900">
      <div className="mx-auto max-w-350 space-y-5 px-4 py-6 sm:px-6">
        <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">Мониторинг системы</h1>
        <SystemMonitor userId={user.id} />
        <section aria-labelledby="bitrix-heading" className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-800">
          <h2 id="bitrix-heading" className="mb-3 text-base font-semibold text-slate-900 dark:text-slate-100">Bitrix24</h2>
          <BitrixDiagnostics />
        </section>
      </div>
    </main>
  )
}

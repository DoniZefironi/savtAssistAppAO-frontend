'use client'

import { useQuery } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { apiClient } from '@/lib/api/client'

const serviceNames = {
  nginx: 'Nginx',
  api: 'API приложения',
  db: 'PostgreSQL',
  'index-worker': 'Индексация документов',
  'telemetry-proxy': 'Телеметрия MQTT',
  clamav: 'ClamAV',
  frontend: 'Админка',
}

const serviceStates = {
  running: 'Запущен',
  created: 'Создан',
  exited: 'Остановлен',
  dead: 'Аварийно остановлен',
  paused: 'Приостановлен',
  restarting: 'Перезапускается',
  removing: 'Удаляется',
  missing: 'Контейнер отсутствует',
  unknown: 'Нет данных',
}

const checks = {
  healthy: 'Проверка пройдена',
  unhealthy: 'Проверка не пройдена',
  starting: 'Ожидает проверки',
}

const healthLabels = {
  ok: 'Nginx → API → PostgreSQL: проверка пройдена.',
  database_error: 'API сообщил о проблеме с PostgreSQL.',
  unavailable: 'Проверка Nginx → API → PostgreSQL не пройдена.',
}

type Disk = { total_bytes: number; available_bytes: number }

interface SystemStatus {
  status: 'ok' | 'stale' | 'unavailable'
  snapshot: {
    sampled_at: string
    host: {
      memory_total_bytes: number
      memory_available_bytes: number
      load_average_1m: number
      cpu_count: number | null
      uptime_seconds: number
      disks: Partial<Record<'system' | 'docker', Disk>>
    }
    api_health: keyof typeof healthLabels
    services: {
      name: keyof typeof serviceNames
      state: keyof typeof serviceStates
      health: keyof typeof checks | null
      restart_count: number | null
      oom_killed: boolean | null
      memory_percent: number | null
    }[]
  } | null
}

const numberFormat = new Intl.NumberFormat('ru', { maximumFractionDigits: 2 })
const dateFormat = new Intl.DateTimeFormat('ru', {
  dateStyle: 'short',
  timeStyle: 'medium',
  timeZone: 'Europe/Minsk',
})

function gib(bytes: number) {
  return numberFormat.format(bytes / 1024 ** 3)
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-slate-200 px-3 py-2 dark:border-slate-700">
      <dt className="text-xs text-slate-500 dark:text-slate-400">{label}</dt>
      <dd className="mt-1 text-sm font-medium">{value}</dd>
    </div>
  )
}

export function SystemMonitor({ userId }: { userId: number }) {
  const query = useQuery({
    queryKey: ['admin-system-status', userId],
    queryFn: async ({ signal }) =>
      (await apiClient.get<SystemStatus>('/admin/system/status', { signal })).data,
    refetchInterval: 30_000,
    gcTime: 0,
    retry: false,
  })
  const snapshot = query.data?.snapshot
  const host = snapshot?.host
  const notice = query.isError
    ? 'Не удалось получить состояние системы.'
    : query.data?.status === 'stale'
      ? 'Данные устарели. Сборщик давно не обновлял показания.'
      : query.data?.status === 'unavailable'
        ? 'Сборщик ещё не передал данные о сервере.'
        : null

  return (
    <div className="space-y-4 text-slate-700 dark:text-slate-200">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-slate-500 dark:text-slate-400">
          {query.isPending ? 'Загрузка показаний…' : snapshot &&
            <>Замер {dateFormat.format(new Date(snapshot.sampled_at))} по Минску</>}
        </p>
        <Button type="button" variant="outline" size="sm" onClick={() => query.refetch()} disabled={query.isFetching}>
          Обновить
        </Button>
      </div>
      {notice && <p role="status" className="text-sm text-amber-700 dark:text-amber-400">{notice}</p>}
      {snapshot && host && !query.isError && (
        <>
          <dl className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            <Metric label="Занято оперативной памяти"
              value={`${gib(host.memory_total_bytes - host.memory_available_bytes)} из ${gib(host.memory_total_bytes)} ГиБ`} />
            <Metric label="Средняя нагрузка за минуту"
              value={`${numberFormat.format(host.load_average_1m)}${host.cpu_count ? ` · ${host.cpu_count} лог. CPU` : ''}`} />
            <Metric label="Время работы сервера"
              value={`${Math.floor(host.uptime_seconds / 86_400)} д. ${Math.floor(host.uptime_seconds / 3_600) % 24} ч.`} />
            {(['system', 'docker'] as const).map((disk) => {
              const usage = host.disks[disk]
              return <Metric key={disk} label={disk === 'system' ? 'Свободно на системном диске' : 'Свободно на диске Docker'}
                value={usage ? `${gib(usage.available_bytes)} из ${gib(usage.total_bytes)} ГиБ` : 'Нет данных'} />
            })}
          </dl>
          <p className={snapshot.api_health === 'ok' ? 'text-sm' : 'text-sm text-amber-700 dark:text-amber-400'}>
            {healthLabels[snapshot.api_health]}
          </p>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 text-xs text-slate-500 dark:border-slate-700 dark:text-slate-400">
                <tr>
                  <th scope="col" className="px-2 py-2">Сервис</th>
                  <th scope="col" className="px-2 py-2">Состояние</th>
                  <th scope="col" className="px-2 py-2">Память (% лимита Docker)</th>
                  <th scope="col" className="px-2 py-2">Перезапуски</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-700">
                {snapshot.services.map((service) => (
                  <tr key={service.name}>
                    <th scope="row" className="px-2 py-2 font-medium whitespace-nowrap">{serviceNames[service.name]}</th>
                    <td className="px-2 py-2">
                      {serviceStates[service.state]}
                      {service.health && <span className="block text-xs">{checks[service.health]}</span>}
                      {service.oom_killed && <span className="block text-xs text-amber-700 dark:text-amber-400">Остановлен из-за нехватки памяти</span>}
                    </td>
                    <td className="px-2 py-2">{service.memory_percent === null ? '—' : `${numberFormat.format(service.memory_percent)} %`}</td>
                    <td className="px-2 py-2">{service.restart_count ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  )
}

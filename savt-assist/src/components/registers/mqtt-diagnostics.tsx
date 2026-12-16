'use client'

import { useQuery } from '@tanstack/react-query'
import { integrationsApi } from '@/lib/api/integrations'
import { apiErrorMessage } from '@/lib/api/errors'

const labels = {
  not_configured: 'Настройка MQTT не завершена',
  no_data: 'Регистры ещё не поступали',
  stale: 'Данные устарели',
  recent: 'Данные поступают',
}
const fields = { host: 'адрес брокера', port: 'порт', topic: 'топик' }
const dateTime = new Intl.DateTimeFormat('ru-RU', { dateStyle: 'short', timeStyle: 'short' })

export function MqttDiagnostics({ cabinetId }: { cabinetId: number }) {
  const { data, isLoading, isError, error } = useQuery({
    queryKey: ['integration-mqtt', cabinetId],
    queryFn: () => integrationsApi.mqtt(cabinetId),
    refetchInterval: 30_000,
  })

  return (
    <section aria-label="Диагностика MQTT" className="mb-3 rounded-lg border border-slate-200 px-3 py-2.5 text-xs dark:border-slate-700/60">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h3 className="font-semibold text-slate-800 dark:text-slate-100">MQTT</h3>
        {isLoading && <p className="text-slate-500 dark:text-slate-400">Проверяем…</p>}
        {data && (
          <>
            <p className={data.status === 'recent' ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'}>
              {labels[data.status]}
            </p>
            {data.last_register_at && (
              <p className="text-slate-500 dark:text-slate-400">
                Последние регистры {dateTime.format(new Date(data.last_register_at))}
              </p>
            )}
          </>
        )}
      </div>
      {data && data.missing_fields.length > 0 && (
        <p className="mt-1 text-slate-500 dark:text-slate-400">Заполните {data.missing_fields.map(field => fields[field]).join(', ')}.</p>
      )}
      {data && data.status !== 'not_configured' && (
        <p className="mt-1 text-slate-500 dark:text-slate-400">Порог устаревания данных — {data.stale_after_seconds} с.</p>
      )}
      {isError && <p role="alert" className="mt-1 text-red-600 dark:text-red-400">{apiErrorMessage(error, 'Диагностика MQTT недоступна')}</p>}
    </section>
  )
}

'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { apiErrorMessage } from '@/lib/api/errors'
import { integrationsApi, type BitrixDealCheck } from '@/lib/api/integrations'
import { Button } from '@/components/ui/button'
import { CabinetCombobox } from '@/components/ui/cabinet-combobox'
import { Input } from '@/components/ui/input'

const syncLabels = {
  succeeded: 'Сверка завершена',
  partial: 'Часть сделок не обработана',
  failed: 'Сверка прервана',
}

const dealLabels = {
  ready: 'Сделка найдена. Можно загрузить проект.',
  linked: 'Сделка уже связана с проектом.',
  archived: 'Проект удалён в SavtAssist.',
  unavailable: 'Bitrix не вернул сделку. Проверьте ID и доступ вебхука к CRM.',
  unrecognized_number: 'Номер проекта не распознан. Проверьте поля сделки и настроенные годы.',
  imported: 'Проект загружен.',
}

const mqttLabels = {
  not_configured: 'Настройка MQTT не завершена',
  no_data: 'Регистры ещё не поступали',
  stale: 'Данные устарели',
  recent: 'Недавно поступали данные',
}

const mqttFields = { host: 'адрес брокера', port: 'порт', topic: 'топик' }
const dateTime = new Intl.DateTimeFormat('ru-RU', { dateStyle: 'short', timeStyle: 'short' })

export function IntegrationDiagnostics() {
  const [dealId, setDealId] = useState('')
  const [deal, setDeal] = useState<BitrixDealCheck | null>(null)
  const [cabinetId, setCabinetId] = useState<number | null>(null)
  const queryClient = useQueryClient()
  const bitrix = useQuery({
    queryKey: ['integration-bitrix'],
    queryFn: integrationsApi.bitrix,
    refetchInterval: 60_000,
  })
  const mqtt = useQuery({
    queryKey: ['integration-mqtt', cabinetId],
    queryFn: () => integrationsApi.mqtt(cabinetId!),
    enabled: cabinetId !== null,
    refetchInterval: 30_000,
  })
  const check = useMutation({ mutationFn: integrationsApi.checkDeal, onSuccess: setDeal })
  const load = useMutation({
    mutationFn: integrationsApi.importDeal,
    onSuccess: (result) => {
      setDeal(result)
      if (result.project_id !== null && result.status !== 'archived') {
        void queryClient.invalidateQueries({ queryKey: ['projects'] })
      }
    },
  })
  const pending = check.isPending || load.isPending
  const run = bitrix.data?.last_run
  const diagnostics = mqtt.data

  return (
    <div className="grid gap-6 text-sm text-slate-700 dark:text-slate-200 md:grid-cols-2">
      <section className="min-w-0 space-y-3">
        <h3 className="font-semibold">Bitrix24</h3>
        {bitrix.isLoading && <p>Загружаем состояние сверки…</p>}
        {bitrix.isError && <p role="alert">{apiErrorMessage(bitrix.error, 'Состояние Bitrix недоступно')}</p>}
        {bitrix.data && (
          <div className="space-y-1">
            {!bitrix.data.webhook_configured && <p>Входящий вебхук Bitrix не настроен.</p>}
            {!bitrix.data.project_key_configured && <p>Ключ формирования кодов проекта не настроен.</p>}
            {run ? (
              <>
                <p>{syncLabels[run.status]} · {dateTime.format(new Date(run.finished_at))}</p>
                <p>Проверено {run.checked} · Создано {run.created} · Ошибок по сделкам {run.failed}</p>
                {run.last_success_at && <p>Последняя успешная сверка {dateTime.format(new Date(run.last_success_at))}</p>}
              </>
            ) : <p>Результата автоматической сверки пока нет.</p>}
          </div>
        )}
        <form className="flex items-end gap-2" onSubmit={(event) => {
          event.preventDefault()
          if (!pending && /^[1-9][0-9]{0,18}$/.test(dealId)) {
            setDeal(null)
            load.reset()
            check.mutate(dealId)
          }
        }}>
          <label className="min-w-0 flex-1 space-y-1">
            <span className="block">ID сделки</span>
            <Input inputMode="numeric" value={dealId} disabled={pending}
              onChange={(event) => {
                setDealId(event.target.value.trim())
                setDeal(null)
                check.reset()
                load.reset()
              }} />
          </label>
          <Button type="submit" disabled={pending || !/^[1-9][0-9]{0,18}$/.test(dealId)}>
            {check.isPending ? 'Проверяем…' : 'Проверить'}
          </Button>
        </form>
        {(check.isError || load.isError) && (
          <p role="alert" className="text-red-600 dark:text-red-400">
            {apiErrorMessage(check.error ?? load.error, 'Не удалось обработать сделку')}
          </p>
        )}
        {deal && (
          <div className="space-y-2 break-words" aria-live="polite">
            <p>{dealLabels[deal.status]}</p>
            {deal.title && <p>{deal.title}</p>}
            {deal.production_number && <p>Номер проекта {deal.production_number}</p>}
            {deal.project_id !== null && deal.status !== 'archived' && (
              <Link className="block text-blue-600 hover:underline dark:text-blue-400"
                href={`/admin/projects/${deal.project_id}`}>Открыть проект</Link>
            )}
            {deal.status === 'ready' && (
              <Button disabled={pending || !bitrix.data?.project_key_configured}
                onClick={() => load.mutate(deal.deal_id)}>
                {load.isPending ? 'Загружаем…' : 'Загрузить проект'}
              </Button>
            )}
          </div>
        )}
      </section>
      <section className="min-w-0 space-y-3">
        <h3 className="font-semibold">Телеметрия MQTT</h3>
        <CabinetCombobox value={cabinetId} onChange={setCabinetId} placeholder="Найти шкаф по номеру или названию" />
        {mqtt.isLoading && <p>Проверяем телеметрию…</p>}
        {mqtt.isError && <p role="alert">{apiErrorMessage(mqtt.error, 'Диагностика MQTT недоступна')}</p>}
        {diagnostics && (
          <div className="space-y-1" aria-live="polite">
            <p className="font-medium">{mqttLabels[diagnostics.status]}</p>
            {diagnostics.missing_fields.length > 0 && (
              <p>Заполните {diagnostics.missing_fields.map((field) => mqttFields[field]).join(', ')}.</p>
            )}
            {diagnostics.last_register_at && (
              <p>Последние регистры получены {dateTime.format(new Date(diagnostics.last_register_at))}</p>
            )}
            {diagnostics.status !== 'not_configured' && (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Порог устаревания данных — {diagnostics.stale_after_seconds} с.
              </p>
            )}
          </div>
        )}
      </section>
    </div>
  )
}

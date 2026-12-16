'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { apiErrorMessage } from '@/lib/api/errors'
import { integrationsApi, type BitrixDealCheck } from '@/lib/api/integrations'
import { useDebounce } from '@/lib/hooks/use-debounce'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { bitrixDealId } from './bitrix-deal-id'

const syncLabels = {
  succeeded: 'Сверка завершена',
  partial: 'Часть сделок не обработана',
  failed: 'Сверка прервана',
}

const dealLabels = {
  ready: 'Сделка найдена. Можно загрузить проект.',
  linked: 'Сделка уже связана с проектом.',
  archived: 'Проект удалён в SavtAssist.',
  unavailable: 'Bitrix24 не вернул сделку. Проверьте ссылку и доступ вебхука к CRM.',
  unrecognized_number: 'Номер проекта не распознан. Проверьте поля сделки и настроенные годы.',
  imported: 'Проект загружен.',
}

const dateTime = new Intl.DateTimeFormat('ru-RU', { dateStyle: 'short', timeStyle: 'short' })

export function BitrixDiagnostics() {
  const [input, setInput] = useState('')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [deal, setDeal] = useState<BitrixDealCheck | null>(null)
  const queryClient = useQueryClient()
  const term = input.trim()
  const debouncedTerm = useDebounce(term, 350)
  const isLink = /^https?:\/\//i.test(term)
  const directId = bitrixDealId(term)
  const canSearch = selectedId === null && !isLink && term.length >= 2 && term.length <= 100 && /[\p{L}\p{N}]/u.test(term)
  const search = useQuery({
    queryKey: ['bitrix-deals', debouncedTerm],
    queryFn: ({ signal }) => integrationsApi.searchDeals(debouncedTerm, signal),
    enabled: canSearch && debouncedTerm === term,
    staleTime: 30_000,
    retry: false,
  })
  const bitrix = useQuery({
    queryKey: ['integration-bitrix'],
    queryFn: integrationsApi.bitrix,
    refetchInterval: 60_000,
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
  const checkId = check.isError ? selectedId : directId

  const checkDeal = (id: string, label?: string) => {
    if (pending) return
    setSelectedId(id)
    if (label) setInput(label)
    setDeal(null)
    load.reset()
    check.mutate(id)
  }

  return (
    <div className="space-y-4 text-sm text-slate-700 dark:text-slate-200">
      <div className="rounded-lg bg-slate-50 px-3 py-2.5 dark:bg-slate-900/50">
        {bitrix.isLoading && <p>Загружаем состояние сверки…</p>}
        {bitrix.isError && <p role="alert">{apiErrorMessage(bitrix.error, 'Состояние Bitrix24 недоступно')}</p>}
        {bitrix.data && (
          <div className="space-y-1">
            {run ? (
              <>
                <p className="font-medium">{syncLabels[run.status]} · {dateTime.format(new Date(run.finished_at))}</p>
                <p className="text-xs text-slate-500 dark:text-slate-400">Проверено {run.checked} · Создано {run.created} · Ошибок по сделкам {run.failed}</p>
                {run.last_success_at && run.status !== 'succeeded' && (
                  <p className="text-xs text-slate-500 dark:text-slate-400">Последняя успешная сверка {dateTime.format(new Date(run.last_success_at))}</p>
                )}
              </>
            ) : <p>Результата автоматической сверки пока нет.</p>}
            {!bitrix.data.webhook_configured && <p>Входящий вебхук Bitrix24 не настроен.</p>}
            {!bitrix.data.project_key_configured && <p>Ключ формирования кодов проекта не настроен.</p>}
          </div>
        )}
      </div>

      <section className="space-y-2">
        <form className="flex flex-wrap items-end gap-2" onSubmit={(event) => {
          event.preventDefault()
          if (checkId) checkDeal(checkId)
        }}>
          <label className="min-w-0 flex-1 space-y-1">
            <span className="block font-medium">Сделка в Bitrix24</span>
            <Input value={input} disabled={pending} autoComplete="off" placeholder="Название, номер в производстве или ссылка"
              onChange={(event) => {
                setInput(event.target.value)
                setSelectedId(null)
                setDeal(null)
                check.reset()
                load.reset()
              }} />
          </label>
          {(checkId || check.isPending) && (
            <Button type="submit" disabled={pending}>
              {check.isPending ? 'Проверяем…' : check.isError ? 'Повторить' : isLink ? 'Проверить сделку' : 'Проверить по ID'}
            </Button>
          )}
        </form>

        {isLink && !directId && <p className="text-xs text-slate-500 dark:text-slate-400">Вставьте ссылку на карточку сделки Bitrix24.</p>}
        {canSearch && (
          debouncedTerm !== term || search.isFetching ? <p role="status" className="text-xs text-slate-500 dark:text-slate-400">Ищем сделки…</p>
          : search.isError ? <p role="alert" className="text-red-600 dark:text-red-400">{apiErrorMessage(search.error, 'Поиск сделок недоступен')}</p>
          : search.data?.length ? (
            <ul aria-label="Найденные сделки" className="max-h-64 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200 dark:divide-slate-700/60 dark:border-slate-700">
              {search.data.map(result => (
                <li key={result.deal_id}>
                  <button type="button" className="block w-full cursor-pointer px-3 py-2 text-left hover:bg-slate-50 focus-visible:bg-blue-50 dark:hover:bg-slate-900/60 dark:focus-visible:bg-slate-900"
                    onClick={() => checkDeal(result.deal_id, result.title ?? `Сделка №${result.deal_id}`)}>
                    <span className="block break-words font-medium">{result.title ?? `Сделка №${result.deal_id}`}</span>
                    <span className="mt-0.5 block text-xs text-slate-500 dark:text-slate-400">
                      {[result.production_number, result.company_name, `№${result.deal_id}`].filter(Boolean).join(' · ')}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : <p role="status" className="text-xs text-slate-500 dark:text-slate-400">Сделки не найдены.</p>
        )}

        {(check.isError || load.isError) && (
          <p role="alert" className="text-red-600 dark:text-red-400">{apiErrorMessage(check.error ?? load.error, 'Не удалось обработать сделку')}</p>
        )}
        {deal && (
          <div className="space-y-2 break-words rounded-lg border border-slate-200 p-3 dark:border-slate-700" aria-live="polite">
            {deal.title && <p className="font-medium">{deal.title}</p>}
            <p>{dealLabels[deal.status]}</p>
            {deal.production_number && <p className="text-xs text-slate-500 dark:text-slate-400">Номер в производстве {deal.production_number}</p>}
            {deal.project_id !== null && deal.status !== 'archived' && (
              <Link className="inline-block text-blue-600 hover:underline dark:text-blue-400"
                href={`/admin/projects/${deal.project_id}`}>Открыть проект</Link>
            )}
            {deal.status === 'ready' && (
              <Button disabled={pending || !bitrix.data?.project_key_configured} onClick={() => load.mutate(deal.deal_id)}>
                {load.isPending ? 'Загружаем…' : 'Загрузить проект'}
              </Button>
            )}
          </div>
        )}
      </section>
    </div>
  )
}

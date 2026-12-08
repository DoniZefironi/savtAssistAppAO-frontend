import { isCancelledError, type QueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { botApi, type IndexSourceType } from '@/lib/api/bot'
import { apiErrorMessage } from '@/lib/api/errors'

export const INDEX_POLL_MS = 2500

const OUTCOME = {
  ready: ['success', 'Материал проиндексирован'],
  partial: ['warning', 'Материал проиндексирован частично. Извлечён не весь текст.'],
  failed: ['error', 'Не удалось проиндексировать материал'],
  empty: ['info', 'Индексация завершена без фрагментов'],
  excluded: ['info', 'Материал исключён из индекса'],
  unknown: ['info', 'Статус индексации неизвестен'],
} as const

export async function pollSourceIndex(type: IndexSourceType, id: number, signal: AbortSignal) {
  while (true) {
    const result = await botApi.getIndexStatus(type, id, signal)
    if (result.status !== 'running') return result
    await new Promise<void>((resolve, reject) => {
      signal.throwIfAborted()
      const timer = setTimeout(() => {
        signal.removeEventListener('abort', abort)
        resolve()
      }, INDEX_POLL_MS)
      function abort() {
        clearTimeout(timer)
        reject(signal.reason)
      }
      signal.addEventListener('abort', abort, { once: true })
    })
  }
}

// Запрос принадлежит кэшу сессии, поэтому продолжается после закрытия формы
// и отменяется при очистке кэша. Новое сохранение заменяет предыдущую проверку.
export async function trackIndexStatus(qc: QueryClient, type: IndexSourceType, id: number, title: string) {
  const queryKey = ['source-index-status', type, id]
  await qc.cancelQueries({ queryKey, exact: true })
  const toastId = toast.loading('Проверяем индексацию', { description: title })
  try {
    const result = await qc.fetchQuery({
      queryKey,
      staleTime: 0,
      retry: false,
      queryFn: ({ signal }) => pollSourceIndex(type, id, signal),
    })
    if (result.status === 'running') return
    const [variant, message] = OUTCOME[result.status]
    const description = result.status === 'ready' || result.status === 'partial'
      ? `${title} · фрагментов: ${result.chunk_count} · ${result.index_model}`
      : title
    toast[variant](message, { id: toastId, description })
  } catch (error) {
    if (isCancelledError(error)) toast.dismiss(toastId)
    else toast.warning(apiErrorMessage(error, 'Не удалось проверить индексацию'), { id: toastId, description: title })
  }
}

import { cn } from '@/lib/utils'
import type { RealtimeStatus as ConnectionStatus } from '@/lib/hooks/use-realtime-events'

const STATUS_LABEL = {
  connecting: 'Подключение…',
  connected: 'В реальном времени',
  reconnecting: 'Связь прервана. Переподключение…',
  unavailable: 'Обновления в реальном времени недоступны',
  forbidden: 'Доступ к обновлениям в реальном времени ограничен',
} as const

export function RealtimeStatus({ status, reconnect, className }: {
  status: ConnectionStatus
  reconnect: () => void
  className?: string
}) {
  if (status === 'idle') return null

  return (
    <div className={cn('flex flex-wrap items-center gap-x-2 text-xs', className)}>
      <span role="status" className={cn(
        'inline-flex items-center gap-1.5',
        status === 'connected' ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-800 dark:text-amber-300',
      )}>
        <span aria-hidden="true" className={cn(
          'size-1.5 shrink-0 rounded-full',
          status === 'connected' ? 'bg-emerald-500' : 'bg-amber-500',
        )} />
        {STATUS_LABEL[status]}
      </span>
      {status === 'unavailable' && (
        <button type="button" onClick={reconnect} className="cursor-pointer underline underline-offset-2">
          Подключиться снова
        </button>
      )}
    </div>
  )
}

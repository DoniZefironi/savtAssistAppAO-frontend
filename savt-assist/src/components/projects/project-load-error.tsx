import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { apiErrorMessage } from '@/lib/api/errors'

export function ProjectLoadError({ error, onRetry, backHref }: {
  error: unknown
  onRetry: () => void
  backHref?: string
}) {
  return (
    <div className="flex flex-col items-center gap-4 px-4 py-12 text-center">
      <div role="alert">
        <p className="font-semibold text-slate-800 dark:text-slate-100">Не удалось загрузить проект</p>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{apiErrorMessage(error, 'Попробуйте ещё раз.')}</p>
      </div>
      <div className="flex flex-wrap items-center justify-center gap-3">
        <Button variant="outline" onClick={onRetry} className="cursor-pointer">Повторить</Button>
        {backHref && (
          <Link href={backHref} className="text-sm text-[#1B3A72] underline-offset-4 hover:underline dark:text-blue-300">
            Все проекты
          </Link>
        )}
      </div>
    </div>
  )
}

'use client'

import { useState } from 'react'
import { cn } from '@/lib/utils'

export interface HistoryPoint {
  at: number
  cpu_percent: number | null
  memory_percent: number | null
  requests_per_minute: number | null
  connections: number | null
}

type ChartProps = {
  title: string
  metric: Exclude<keyof HistoryPoint, 'at'>
  data: HistoryPoint[]
  binSeconds: number
  unit: string
  color: string
  ceiling?: number
  detail?: string
}

const numberFormat = new Intl.NumberFormat('ru', { maximumFractionDigits: 2 })
const timeFormat = new Intl.DateTimeFormat('ru', {
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'Europe/Minsk',
})

function timeAt(seconds: number) {
  return timeFormat.format(seconds * 1000)
}

export function MetricChart({ title, metric, data, binSeconds, unit, color, ceiling, detail }: ChartProps) {
  const [selectedAt, setSelectedAt] = useState<number | null>(null)
  const last = data.reduce<HistoryPoint | undefined>((latest, point) =>
    point[metric] === null ? latest : point, undefined)
  const selected = data.find((point) => point.at === selectedAt) ?? last
  const selectedValue = selected?.[metric]
  const top = ceiling ?? Math.max(1, Math.ceil(Math.max(...data.map((point) => point[metric] ?? 0))))

  return (
    <section className="min-w-0 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-800">
      <h3 className="text-sm font-semibold">{title}</h3>
      <p className="mt-1 min-h-5 text-xs text-slate-500 dark:text-slate-400">
        {selected ? `${timeAt(selected.at)}–${timeAt(selected.at + binSeconds)} · ${selectedValue == null ? 'Нет данных' : `${numberFormat.format(selectedValue)} ${unit}`}`
          : 'Нет данных за выбранный период'}
      </p>
      {last && (
        <>
          <div className="mt-3 flex gap-2">
            <div aria-hidden className="flex flex-col justify-between text-[10px] text-slate-500 dark:text-slate-400">
              <span>{numberFormat.format(top)}</span><span>{numberFormat.format(top / 2)}</span><span>0</span>
            </div>
            <div className="relative min-w-0 flex-1">
              <div aria-hidden className="pointer-events-none absolute inset-0 flex flex-col justify-between">
                {[0, 1, 2].map((line) => <div key={line} className="border-t border-slate-200 dark:border-slate-700" />)}
              </div>
              <div role="group" aria-label={title} className="relative flex h-28 gap-px" onPointerLeave={() => setSelectedAt(null)}>
                {data.map((point) => {
                  const value = point[metric]
                  return (
                    <button key={point.at} type="button" className="flex min-w-0 flex-1 items-end focus-visible:outline focus-visible:outline-blue-400"
                      tabIndex={point.at === (selected?.at ?? last.at) ? 0 : -1}
                      aria-label={`${timeAt(point.at)}: ${value === null ? 'нет данных' : `${numberFormat.format(value)} ${unit}`}`}
                      onPointerEnter={() => setSelectedAt(point.at)} onFocus={() => setSelectedAt(point.at)}
                      onClick={() => setSelectedAt(point.at)}
                      onKeyDown={(event) => {
                        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
                        event.preventDefault()
                        const next = event.key === 'ArrowLeft'
                          ? event.currentTarget.previousElementSibling
                          : event.currentTarget.nextElementSibling
                        if (next instanceof HTMLElement) next.focus()
                      }}>
                      {value !== null && <span aria-hidden className={cn('w-full rounded-t-sm', color, point.at === selected?.at ? 'opacity-100' : 'opacity-65')}
                        style={{ height: `${Math.max(1, value / top * 100)}%` }} />}
                    </button>
                  )
                })}
              </div>
              <div aria-hidden className="mt-1 flex justify-between text-[10px] text-slate-500 dark:text-slate-400">
                <span>{timeAt(data[0].at)}</span><span>{timeAt(data[data.length - 1].at + binSeconds)}</span>
              </div>
            </div>
          </div>
          {detail && <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">{detail}</p>}
        </>
      )}
    </section>
  )
}

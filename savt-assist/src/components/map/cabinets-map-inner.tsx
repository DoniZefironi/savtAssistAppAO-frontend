'use client'

import { useState, useEffect } from 'react'
import { MapContainer, TileLayer, Marker, Popup, useMap } from 'react-leaflet'
import L from 'leaflet'
import { useQuery } from '@tanstack/react-query'
import { cabinetsApi } from '@/lib/api/cabinets'
import { cn } from '@/lib/utils'
import { CabinetDetailDialog } from '@/components/cabinets/cabinet-detail-dialog'
import type { CabinetGeoItem } from '@/lib/api/cabinets'

interface Props {
  isAdmin: boolean
}

const MARKER_COLORS = {
  openRequest: '#EF4444',
  default: '#94A3B8',
}

function createPinIcon(color: string) {
  return L.divIcon({
    html: `<svg xmlns="http://www.w3.org/2000/svg" width="28" height="38" viewBox="0 0 28 38">
      <path d="M14 0C6.268 0 0 6.268 0 14c0 9.333 14 24 14 24S28 23.333 28 14C28 6.268 21.732 0 14 0z"
            fill="${color}" stroke="white" stroke-width="2"/>
      <circle cx="14" cy="14" r="5" fill="white" opacity="0.85"/>
    </svg>`,
    className: '',
    iconSize:   [28, 38],
    iconAnchor: [14, 38],
    popupAnchor:[0, -40],
  })
}

function FitBounds({ cabinets }: { cabinets: CabinetGeoItem[] }) {
  const map = useMap()
  useEffect(() => {
    if (cabinets.length === 0) return
    if (cabinets.length === 1) {
      map.setView([cabinets[0].latitude!, cabinets[0].longitude!], 13)
      return
    }
    const bounds = L.latLngBounds(cabinets.map(c => [c.latitude!, c.longitude!]))
    map.fitBounds(bounds, { padding: [40, 40] })
  }, [cabinets, map])
  return null
}

function PopupContent({
  cabinet, onOpen,
}: {
  cabinet: CabinetGeoItem
  onOpen: (id: number) => void
}) {
  const map = useMap()
  const name = cabinet.admin_internal_name || cabinet.object_number
  const hasOpen = cabinet.has_open_requests

  const handleOpen = () => {
    map.closePopup()
    onOpen(cabinet.id)
  }

  return (
    <div style={{ minWidth: 190, fontFamily: 'inherit' }}>
      <p style={{ fontWeight: 700, fontSize: 13, marginBottom: 2, lineHeight: 1.3 }}>{name}</p>
      {cabinet.object_number !== name && (
        <p style={{ fontSize: 11, color: '#64748b', marginBottom: 6 }}>{cabinet.object_number}</p>
      )}

      {hasOpen && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 5, marginBottom: 4 }}>
          <span style={{ width: 8, height: 8, borderRadius: '50%', flexShrink: 0, backgroundColor: '#EF4444' }} />
          <span style={{ fontSize: 11, color: '#EF4444', fontWeight: 600 }}>Есть открытые заявки</span>
        </div>
      )}

      <button
        onClick={handleOpen}
        style={{
          marginTop: 8, width: '100%', fontSize: 12, padding: '6px 0',
          borderRadius: 8, backgroundColor: '#1B3A72', color: 'white',
          border: 'none', cursor: 'pointer', fontWeight: 600,
        }}
      >
        Открыть ШУ
      </button>
    </div>
  )
}

export function CabinetsMapInner({ isAdmin }: Props) {
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const [hasOpenFilter, setHasOpenFilter] = useState(false)

  const { data, isLoading } = useQuery({
    queryKey: ['cabinets-geo', hasOpenFilter],
    queryFn: () => cabinetsApi.getCabinetsGeo({
      has_open_requests: hasOpenFilter || undefined,
    }),
    refetchInterval: 30_000,
    staleTime: 20_000,
  })

  const cabinets = data ?? []
  const withGeo  = cabinets.filter(c => c.latitude != null && c.longitude != null)

  return (
    <>
      {/* isolate запирает z-index слоёв Leaflet (400–1000) внутри карты, иначе она перекрывает мобильный сайдбар (z-50) */}
      <div className="relative isolate w-full h-full">
        {isLoading && (
          <div className="absolute inset-0 z-[1001] bg-white/70 dark:bg-slate-800/70 rounded-xl flex items-center justify-center">
            <span className="text-xs text-slate-400">Загрузка...</span>
          </div>
        )}

        {withGeo.length === 0 && !isLoading && (
          <div className="absolute inset-0 z-[1001] flex flex-col items-center justify-center gap-2 text-slate-500 pointer-events-none">
            <MapPinOffIcon className="w-7 h-7" />
            <p className="text-xs bg-white/80 dark:bg-slate-800/80 px-3 py-1.5 rounded-lg shadow">
              Нет ШУ с указанным местоположением
            </p>
          </div>
        )}

        <MapContainer
          center={[53.9, 27.5]}
          zoom={7}
          // Без ограничений карту можно утащить за полюса (там тайлов физически
          // нет — пустота) или по долготе в соседнюю "копию мира" (тайлы честно
          // повторяются по кругу, а маркеры ШУ — нет, они привязаны к одной
          // точке). Границы — реальный предел проекции Меркатора по широте
          // (±85°, дальше её просто не существует) и один оборот по долготе.
          // Viscosity=1 — жёсткий предел, а не пружинка: сразу не пускает
          // утащить дальше, а не откатывает уже после того, как утащили.
          maxBounds={[[-85, -180], [85, 180]]}
          maxBoundsViscosity={1.0}
          minZoom={2}
          style={{ width: '100%', height: '100%', borderRadius: '0.75rem' }}
          scrollWheelZoom
          attributionControl={false}
        >
          <TileLayer
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
          />
          <FitBounds cabinets={withGeo} />
          {withGeo.map(cabinet => (
            <Marker
              key={cabinet.id}
              position={[cabinet.latitude!, cabinet.longitude!]}
              icon={createPinIcon(cabinet.has_open_requests ? MARKER_COLORS.openRequest : MARKER_COLORS.default)}
            >
              <Popup>
                <PopupContent cabinet={cabinet} onOpen={setSelectedId} />
              </Popup>
            </Marker>
          ))}
        </MapContainer>

        {/* Легенда — она же фильтр: клик по пункту переключает соответствующий
            параметр GET /admin/cabinets/geo. pointer-events-auto (родитель — none,
            чтобы не перехватывать клики по карте под собой). */}
        <div className="absolute bottom-2 left-2 sm:bottom-3 sm:left-3 z-[1000] bg-white/90 dark:bg-slate-800/90 rounded-lg px-2 py-1.5 sm:px-2.5 sm:py-2 shadow text-[10px] sm:text-xs space-y-0.5 sm:space-y-1 pointer-events-auto">
          <button
            onClick={() => setHasOpenFilter(v => !v)}
            className={cn(
              'flex items-center gap-1.5 w-full text-left rounded px-1 -mx-1 py-0.5 cursor-pointer transition-colors',
              hasOpenFilter ? 'bg-red-50 dark:bg-red-900/20' : 'hover:bg-slate-100 dark:hover:bg-slate-700/50'
            )}
          >
            <span
              className="w-2 h-2 sm:w-2.5 sm:h-2.5 rounded-full border border-white/50 shadow-sm shrink-0"
              style={{ backgroundColor: MARKER_COLORS.openRequest }}
            />
            <span className={cn('text-slate-600 dark:text-slate-300', hasOpenFilter && 'font-semibold text-red-600 dark:text-red-400')}>
              Открытая заявка
            </span>
          </button>
          {hasOpenFilter && (
            <button
              onClick={() => setHasOpenFilter(false)}
              className="text-[#1B3A72] dark:text-blue-400 hover:underline cursor-pointer pt-0.5"
            >
              Сбросить фильтр
            </button>
          )}
        </div>

        {cabinets.length > 0 && (
          <div className="absolute top-2 right-2 sm:top-3 sm:right-3 z-[1000] bg-white/90 dark:bg-slate-800/90 rounded-lg px-2 py-1 sm:px-2.5 sm:py-1.5 shadow text-[10px] sm:text-xs text-slate-500 dark:text-slate-400 pointer-events-none">
            {withGeo.length} из {cabinets.length} ШУ на карте
          </div>
        )}
      </div>

      <CabinetDetailDialog
        cabinetId={selectedId}
        isAdmin={isAdmin}
        onClose={() => setSelectedId(null)}
      />
    </>
  )
}

function MapPinOffIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M15 10.5a3 3 0 11-6 0 3 3 0 016 0z" />
      <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 10.5c0 7.142-7.5 11.25-7.5 11.25S4.5 17.642 4.5 10.5a7.5 7.5 0 1115 0z" />
    </svg>
  )
}

'use client'

import { useState, useEffect, useMemo } from 'react'
import { MapContainer, TileLayer, Marker, Popup, useMap } from 'react-leaflet'
import L from 'leaflet'
import { useQuery } from '@tanstack/react-query'
import { cabinetsApi } from '@/lib/api/cabinets'
import { CabinetDetailDialog } from '@/components/cabinets/cabinet-detail-dialog'
import { AppModal } from '@/components/ui/app-modal'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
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
  const [showMissing, setShowMissing] = useState(false)
  const [search, setSearch] = useState('')
  const [requests, setRequests] = useState('all')

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['cabinets-geo'],
    queryFn: () => cabinetsApi.getCabinetsGeo(),
    refetchInterval: 30_000,
    staleTime: 20_000,
  })

  const query = search.trim().toLowerCase()
  const { withGeo, withoutGeo } = useMemo(() => {
    const withGeo: CabinetGeoItem[] = []
    const withoutGeo: CabinetGeoItem[] = []
    for (const cabinet of data ?? []) {
      if (requests !== 'all' && cabinet.has_open_requests !== (requests === 'open')) continue
      if (query && !cabinet.object_number.toLowerCase().includes(query) &&
          !cabinet.admin_internal_name?.toLowerCase().includes(query)) continue
      const group = cabinet.latitude != null && cabinet.longitude != null ? withGeo : withoutGeo
      group.push(cabinet)
    }
    return { withGeo, withoutGeo }
  }, [data, query, requests])
  const total = withGeo.length + withoutGeo.length

  return (
    <>
      <div className="flex h-full min-h-0 flex-col gap-2">
        <div className="grid shrink-0 grid-cols-1 gap-2 sm:grid-cols-[minmax(0,1fr)_auto]">
          <Input
            type="search"
            aria-label="Поиск ШУ на карте"
            placeholder="Номер или название ШУ"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
          <select
            aria-label="Открытые заявки"
            value={requests}
            onChange={(event) => setRequests(event.target.value)}
            className="h-8 min-w-0 rounded-lg border border-input bg-background px-2.5 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-[#4A8FE7]"
          >
            <option value="all">Все ШУ</option>
            <option value="open">С открытыми заявками</option>
            <option value="without">Без открытых заявок</option>
          </select>
        </div>
        {/* isolate запирает z-index слоёв Leaflet (400–1000) внутри карты, иначе она перекрывает мобильный сайдбар (z-50) */}
        <div className="relative isolate min-h-0 flex-1">
          {isLoading && (
            <div className="absolute inset-0 z-[1001] bg-white/70 dark:bg-slate-800/70 rounded-xl flex items-center justify-center">
              <span className="text-xs text-slate-400">Загрузка...</span>
            </div>
          )}

          {isError && !data && (
            <div className="absolute inset-0 z-[1001] flex flex-col items-center justify-center gap-2 rounded-xl bg-background/90 text-sm text-foreground">
              <p role="alert">Не удалось загрузить ШУ</p>
              <Button variant="outline" onClick={() => void refetch()}>Повторить</Button>
            </div>
          )}

          {data && withGeo.length === 0 && (
            <div className="absolute inset-0 z-[1001] flex flex-col items-center justify-center gap-2 text-slate-500 pointer-events-none">
              <MapPinOffIcon className="w-7 h-7" />
              <p className="text-xs bg-white/80 dark:bg-slate-800/80 px-3 py-1.5 rounded-lg shadow">
                {total === 0 && (query || requests !== 'all')
                  ? 'По выбранным условиям ничего не найдено'
                  : 'Нет ШУ с указанным местоположением'}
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

          {withGeo.some((cabinet) => cabinet.has_open_requests) && (
            <div className="pointer-events-none absolute bottom-2 left-2 z-[1000] flex items-center gap-1.5 rounded-lg bg-white/90 px-2 py-1.5 text-xs text-slate-600 shadow dark:bg-slate-800/90 dark:text-slate-300">
              <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: MARKER_COLORS.openRequest }} />
              Открытая заявка
            </div>
          )}
        </div>
        <div className="flex min-h-6 shrink-0 flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs text-slate-600 dark:text-slate-300">
          {data && <span role="status">{withGeo.length} из {total} ШУ на карте</span>}
          {withoutGeo.length > 0 && (
            <button
              type="button"
              onClick={() => setShowMissing(true)}
              className="cursor-pointer rounded-sm text-[#1B3A72] underline underline-offset-2 dark:text-blue-300"
            >
              {withoutGeo.length} ШУ без координат
            </button>
          )}
        </div>
      </div>

      <AppModal open={showMissing} label="ШУ без координат" onClose={() => setShowMissing(false)}>
        <section className="flex max-h-[75vh] min-w-0 flex-col">
          <header className="shrink-0 border-b border-slate-200 px-4 py-4 pr-14 dark:border-slate-700">
            <h2 className="font-semibold text-foreground">ШУ без координат</h2>
          </header>
          {withoutGeo.length > 0 ? (
            <ul className="min-h-0 overflow-y-auto p-2">
              {withoutGeo.map((cabinet) => (
                <li key={cabinet.id}>
                  <button
                    type="button"
                    onClick={() => setSelectedId(cabinet.id)}
                    className="w-full cursor-pointer rounded-lg px-2 py-2 text-left text-sm text-foreground hover:bg-muted"
                  >
                    <span className="block break-words font-medium">{cabinet.admin_internal_name || cabinet.object_number}</span>
                    {cabinet.admin_internal_name && cabinet.admin_internal_name !== cabinet.object_number && (
                      <span className="block text-xs text-muted-foreground">{cabinet.object_number}</span>
                    )}
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="p-4 text-sm text-muted-foreground">Нет ШУ без координат</p>
          )}
        </section>
      </AppModal>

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

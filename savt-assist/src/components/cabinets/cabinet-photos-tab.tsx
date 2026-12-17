'use client'

import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { AppModal, useModalLayer } from '@/components/ui/app-modal'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'
import { mediaApi } from '@/lib/api/media'
import { apiErrorMessage } from '@/lib/api/errors'
import type { CabinetPhoto } from '@/lib/api/media'
import { fmtSize, validatePhotoFile } from './cabinet-dialog-shared'
import { ImageIcon, PencilIcon, TrashIcon, UploadIcon, XIcon, ChevronLeftIcon, ChevronRightIcon } from './cabinet-dialog-icons'

// Фото привязано либо к ШУ, либо к проекту (ровно одно из двух, см.
// README-backend.md «POST /admin/photos»). UX одинаковый, отличаются только
// ключ кэша и пара вызовов API — поэтому одна вкладка на оба случая, а не копия.
const GALLERY_BATCH_SIZE = 24

type PhotoOwner = { kind: 'cabinet' | 'project'; id: number }

export function PhotosTab({ cabinetId, isAdmin }: { cabinetId: number; isAdmin: boolean }) {
  return <PhotosTabCore owner={{ kind: 'cabinet', id: cabinetId }} isAdmin={isAdmin} />
}

export function ProjectPhotosTab({ projectId, isAdmin }: { projectId: number; isAdmin: boolean }) {
  return <PhotosTabCore owner={{ kind: 'project', id: projectId }} isAdmin={isAdmin} />
}

function PhotosTabCore({ owner, isAdmin }: { owner: PhotoOwner; isAdmin: boolean }) {
  const qc = useQueryClient()
  const fileRef = useRef<HTMLInputElement>(null)
  const [pendingFile, setPendingFile] = useState<File | null>(null)
  const [caption, setCaption] = useState('')
  const [visibleCount, setVisibleCount] = useState(GALLERY_BATCH_SIZE)
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<CabinetPhoto | null>(null)
  const [isDragOver, setIsDragOver] = useState(false)

  const isProject = owner.kind === 'project'
  const queryKey = [isProject ? 'project-photos' : 'cabinet-photos', owner.id]

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey,
    queryFn: () => isProject ? mediaApi.listProjectPhotos(owner.id) : mediaApi.listPhotos(owner.id),
  })

  const uploadMut = useMutation({
    mutationFn: () => isProject
      ? mediaApi.uploadProjectPhoto(owner.id, pendingFile!, caption || undefined)
      : mediaApi.uploadPhoto(owner.id, pendingFile!, caption || undefined),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey })
      toast.success('Фото добавлено')
      setPendingFile(null)
      setCaption('')
    },
    onError: (e) => toast.error(apiErrorMessage(e, 'Ошибка при загрузке')),
  })

  const deleteMut = useMutation({
    mutationFn: (photoId: number) => mediaApi.deletePhoto(photoId),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey })
      toast.success('Фото удалено')
      setDeleteTarget(null)
    },
    onError: () => toast.error('Ошибка при удалении'),
  })

  const updateMut = useMutation({
    mutationFn: ({ id, caption, sort_order }: { id: number; caption: string | null; sort_order: number }) =>
      mediaApi.updatePhoto(id, caption, sort_order),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey })
      toast.success('Фото обновлено')
    },
    onError: () => toast.error('Ошибка при обновлении'),
  })

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    const error = validatePhotoFile(file)
    if (error) { toast.error(error); e.target.value = ''; return }
    setPendingFile(file)
    setCaption('')
    e.target.value = ''
  }

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault()
    setIsDragOver(false)
    if (!isAdmin || pendingFile) return
    const file = e.dataTransfer.files?.[0]
    if (!file) return
    const error = validatePhotoFile(file)
    if (error) { toast.error(error); return }
    setPendingFile(file)
    setCaption('')
  }

  const cancelPending = () => { setPendingFile(null); setCaption('') }

  const photos = data?.items ?? []

  return (
    <div
      onDragOver={e => { e.preventDefault(); if (isAdmin) setIsDragOver(true) }}
      onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setIsDragOver(false) }}
      onDrop={handleDrop}
      className={cn('relative transition-colors', isDragOver && 'bg-blue-50/60 dark:bg-blue-900/10')}
    >
      {isDragOver && (
        <div className="absolute inset-0 z-10 flex items-center justify-center pointer-events-none border-2 border-dashed border-[#4A8FE7] rounded-lg m-2">
          <p className="text-sm font-medium text-[#1B3A72] dark:text-blue-400">Отпустите фото для загрузки</p>
        </div>
      )}
      {isAdmin && (
        <div className="px-6 py-3 border-b border-slate-50 dark:border-slate-700/30">
          <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={handleFileSelect} />
          {pendingFile ? (
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-sm text-slate-500 dark:text-slate-400">
                <ImageIcon className="w-4 h-4 shrink-0" />
                <span className="truncate">{pendingFile.name}</span>
                <span className="shrink-0 text-xs">{fmtSize(pendingFile.size)}</span>
              </div>
              <input
                value={caption}
                onChange={e => setCaption(e.target.value)}
                maxLength={500}
                placeholder="Подпись (необязательно)"
                className="w-full px-3 py-1.5 text-sm border border-slate-200 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 focus:outline-none focus:border-[#4A8FE7]"
              />
              <div className="flex justify-end gap-2">
                <Button variant="ghost" onClick={cancelPending} className="h-7 text-xs px-2 cursor-pointer">Отмена</Button>
                <Button
                  onClick={() => uploadMut.mutate()}
                  disabled={uploadMut.isPending}
                  className="h-7 text-xs px-3 bg-[#1B3A72] hover:bg-[#1B3A72]/90 cursor-pointer"
                >
                  {uploadMut.isPending ? 'Загрузка...' : 'Добавить'}
                </Button>
              </div>
            </div>
          ) : (
            <button
              onClick={() => fileRef.current?.click()}
              className="flex items-center gap-2 text-sm text-[#1B3A72] dark:text-blue-400 hover:underline cursor-pointer"
            >
              <UploadIcon className="w-4 h-4" />
              Добавить фото
            </button>
          )}
        </div>
      )}

      {isLoading && (
        <div className="grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-6 gap-1.5 px-6 py-4">
          {[1, 2, 3, 4, 5, 6].map(i => <Skeleton key={i} className="aspect-square rounded-xl" />)}
        </div>
      )}

      {!isLoading && !isError && photos.length === 0 && (
        <div className="flex flex-col items-center justify-center py-10 text-slate-400">
          <ImageIcon className="w-8 h-8 mb-2 opacity-40" />
          <p className="text-sm">Нет фотографий</p>
        </div>
      )}

      {isError && photos.length === 0 && (
        <div className="flex flex-col items-center gap-2 py-10 text-sm text-slate-500">
          <p>Не удалось загрузить фотографии</p>
          <Button variant="outline" size="sm" onClick={() => refetch()}>Повторить</Button>
        </div>
      )}

      {photos.length > 0 && (
        <>
        <div className="grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-6 gap-1.5 px-6 py-4">
          {photos.slice(0, visibleCount).map((photo, idx) => (
            <PhotoTile
              key={photo.id}
              photo={photo}
              onOpen={() => setLightboxIdx(idx)}
              onDelete={isAdmin ? () => setDeleteTarget(photo) : undefined}
              onUpdate={isAdmin ? (cap, order) => updateMut.mutate({ id: photo.id, caption: cap, sort_order: order }) : undefined}
              deleting={deleteMut.isPending}
              updating={updateMut.isPending}
            />
          ))}
        </div>
        {visibleCount < photos.length && (
          <div className="flex justify-center px-6 pb-4">
            <Button variant="outline" size="sm" onClick={() => setVisibleCount(count => count + GALLERY_BATCH_SIZE)}>
              Показать ещё
            </Button>
          </div>
        )}
        </>
      )}

      {lightboxIdx !== null && (
        <PhotoLightbox
          photos={photos}
          initialIdx={lightboxIdx}
          onClose={() => setLightboxIdx(null)}
        />
      )}

      {deleteTarget && (
        <AppModal open onClose={() => setDeleteTarget(null)} label="Удалить фото?">
          <div className="px-6 py-5 min-w-0">
            <h3 className="text-base font-semibold text-slate-800 dark:text-slate-100 mb-2">Удалить фото?</h3>
            <p className="text-sm text-slate-600 dark:text-slate-300 mb-1 wrap-break-word">
              {deleteTarget.caption ? <><strong>«{deleteTarget.caption}»</strong> будет удалено безвозвратно.</> : 'Фото будет удалено безвозвратно.'}
            </p>
            <div className="flex justify-end gap-2 mt-4">
              <Button variant="ghost" onClick={() => setDeleteTarget(null)} disabled={deleteMut.isPending} className="cursor-pointer">
                Отмена
              </Button>
              <Button
                onClick={() => deleteMut.mutate(deleteTarget.id)}
                disabled={deleteMut.isPending}
                className="bg-red-500 hover:bg-red-600 cursor-pointer"
              >
                {deleteMut.isPending ? 'Удаление...' : 'Удалить'}
              </Button>
            </div>
          </div>
        </AppModal>
      )}
    </div>
  )
}

function PhotoTile({ photo, onOpen, onDelete, onUpdate, deleting, updating }: {
  photo: CabinetPhoto
  onOpen: () => void
  onDelete?: () => void
  onUpdate?: (caption: string | null, sortOrder: number) => void
  deleting: boolean
  updating: boolean
}) {
  const [editing, setEditing] = useState(false)
  const [editCaption, setEditCaption] = useState(photo.caption ?? '')
  const [editOrder, setEditOrder] = useState(String(photo.sort_order))

  const handleSave = () => {
    onUpdate?.(editCaption.trim() || null, Math.max(0, parseInt(editOrder) || 0))
    setEditing(false)
  }

  const handleCancel = () => {
    setEditCaption(photo.caption ?? '')
    setEditOrder(String(photo.sort_order))
    setEditing(false)
  }

  // Редактирование — в модалке, а не поверх плитки: плитки специально сделаны
  // мелкими (до 6 в ряд), и форма с текстовым полем в них physически не помещалась.
  const editModal = editing && (
    <AppModal open onClose={handleCancel} label="Фотография">
      <div className="px-6 py-5 min-w-0 space-y-3">
        <h3 className="text-base font-semibold text-slate-800 dark:text-slate-100">Фотография</h3>
        <img
          src={mediaApi.toFullUrl(photo.url)}
          alt={photo.caption ?? ''}
          className="w-full max-h-64 object-contain rounded-lg bg-slate-100 dark:bg-slate-700"
        />
        <div>
          <label className="text-xs font-medium text-slate-500 block mb-1">Подпись</label>
          <textarea
            value={editCaption}
            onChange={e => setEditCaption(e.target.value)}
            placeholder="Необязательно"
            rows={2}
            className="w-full text-sm px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 resize-none focus:outline-none focus:border-[#4A8FE7]"
          />
        </div>
        <div>
          <label className="text-xs font-medium text-slate-500 block mb-1">Порядок</label>
          <input
            type="number"
            min={0}
            value={editOrder}
            onChange={e => setEditOrder(e.target.value)}
            className="w-24 text-sm px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 focus:outline-none focus:border-[#4A8FE7]"
          />
        </div>
        <div className="flex justify-end gap-2 pt-1">
          <Button variant="ghost" onClick={handleCancel} disabled={updating} className="cursor-pointer">Отмена</Button>
          <Button onClick={handleSave} disabled={updating} className="bg-[#1B3A72] hover:bg-[#1B3A72]/90 cursor-pointer dark:text-white">
            {updating ? 'Сохранение...' : 'Сохранить'}
          </Button>
        </div>
      </div>
    </AppModal>
  )

  return (
    <>
    {editModal}
    <div className="relative group rounded-xl overflow-hidden bg-slate-100 dark:bg-slate-700 aspect-square cursor-pointer" onClick={onOpen}>
      <PhotoThumbnail key={photo.url.split('?', 1)[0]} photo={photo} />
      {/* Кнопки уменьшены под мелкую плитку: на 6 колонках прежние 28px
          закрывали половину превью */}
      <div className="absolute top-1 right-1 flex gap-0.5 opacity-0 group-hover:opacity-100 pointer-coarse:opacity-100 transition-opacity">
        {onUpdate && (
          <button
            onClick={e => { e.stopPropagation(); setEditing(true) }}
            title="Редактировать"
            className="w-6 h-6 rounded-md bg-black/50 flex items-center justify-center text-white hover:bg-[#1B3A72]/80 cursor-pointer"
          >
            <PencilIcon className="w-3 h-3" />
          </button>
        )}
        {onDelete && (
          <button
            onClick={e => { e.stopPropagation(); onDelete() }}
            disabled={deleting}
            title="Удалить"
            className="w-6 h-6 rounded-md bg-black/50 flex items-center justify-center text-white hover:bg-red-500/80 cursor-pointer"
          >
            <TrashIcon className="w-3 h-3" />
          </button>
        )}
      </div>
      {photo.caption && (
        <div className="absolute bottom-0 left-0 right-0 px-1.5 py-1 bg-linear-to-t from-black/70 to-transparent">
          <p className="text-[10px] text-white truncate">{photo.caption}</p>
        </div>
      )}
    </div>
    </>
  )
}

function PhotoThumbnail({ photo }: { photo: CabinetPhoto }) {
  const tileRef = useRef<HTMLDivElement>(null)
  const imageRef = useRef<HTMLImageElement>(null)
  const [visible, setVisible] = useState(false)
  const source = photo.url.split('?', 1)[0]
  const { data: preview } = useQuery({
    queryKey: ['photo-thumbnail', photo.id, source],
    queryFn: ({ signal }) => mediaApi.getPhotoThumbnail(photo.id, signal),
    enabled: visible,
    retry: false,
    staleTime: 5 * 60_000,
  })

  useEffect(() => {
    const tile = tileRef.current
    if (!tile) return
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return
      setVisible(true)
      observer.disconnect()
    }, { rootMargin: '120px' })
    observer.observe(tile)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    const image = imageRef.current
    if (!preview || !image) return
    const url = URL.createObjectURL(preview)
    image.src = url
    return () => URL.revokeObjectURL(url)
  }, [preview])

  return (
    <div ref={tileRef} className="grid h-full w-full place-items-center">
      {preview ? (
        <img ref={imageRef} alt={photo.caption ?? ''} decoding="async"
          className="h-full w-full object-cover" />
      ) : <ImageIcon className="h-5 w-5 text-slate-400" />}
    </div>
  )
}

function PhotoLightbox({ photos, initialIdx, onClose }: {
  photos: CabinetPhoto[]
  initialIdx: number
  onClose: () => void
}) {
  const [idx, setIdx] = useState(initialIdx)
  const photo = photos[idx]
  const ref = useRef<HTMLDivElement>(null)
  const { index, isTop } = useModalLayer(true, onClose, ref)

  if (typeof document === 'undefined') return null

  return createPortal(
    <div
      ref={ref}
      role="dialog"
      aria-label="Просмотр фотографий"
      aria-modal={isTop || undefined}
      tabIndex={-1}
      style={{ zIndex: 1200 + index * 10 }}
      className="fixed inset-0 bg-black/10 supports-backdrop-filter:backdrop-blur-xs flex items-center justify-center outline-none animate-in fade-in-0 duration-100"
      onPointerDown={event => event.stopPropagation()}
      onClick={event => { if (event.target === event.currentTarget) onClose() }}
      onKeyDown={event => {
        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
        event.preventDefault()
        const step = event.key === 'ArrowLeft' ? -1 : 1
        setIdx(current => Math.max(0, Math.min(photos.length - 1, current + step)))
      }}
    >
      <button
        type="button"
        aria-label="Закрыть просмотр фотографий"
        data-modal-autofocus
        onClick={onClose}
        className="absolute top-4 right-4 w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white transition-colors cursor-pointer z-10"
      >
        <XIcon className="w-5 h-5" />
      </button>

      <div className="flex items-center gap-4 px-4 max-w-5xl w-full">
        <button
          type="button"
          aria-label="Предыдущая фотография"
          onClick={() => setIdx(i => Math.max(0, i - 1))}
          disabled={idx === 0}
          className="w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white shrink-0 transition-colors cursor-pointer disabled:opacity-20"
        >
          <ChevronLeftIcon className="w-5 h-5" />
        </button>

        <div className="flex-1 flex flex-col items-center gap-3 min-w-0">
          <img
            src={mediaApi.toFullUrl(photo.url)}
            alt={photo.caption ?? ''}
            className="max-h-[85vh] max-w-full object-contain rounded-xl shadow-2xl"
          />
          {photo.caption && (
            <p className="text-white/70 text-sm text-center">{photo.caption}</p>
          )}
          {photos.length > 1 && (
            <p className="text-white/40 text-xs">{idx + 1} / {photos.length}</p>
          )}
        </div>

        <button
          type="button"
          aria-label="Следующая фотография"
          onClick={() => setIdx(i => Math.min(photos.length - 1, i + 1))}
          disabled={idx === photos.length - 1}
          className="w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white shrink-0 transition-colors cursor-pointer disabled:opacity-20"
        >
          <ChevronRightIcon className="w-5 h-5" />
        </button>
      </div>
    </div>,
    document.body
  )
}

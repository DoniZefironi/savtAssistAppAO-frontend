import { apiClient, authorizedFetch, ensureFreshToken } from './client'
import { API_URL, toFullUrl } from './base-url'
import { httpErrorFromResponse } from './errors'
import type { PaginatedResponse } from '@/types'
import type { Tag } from './kb'

export interface CabinetDocument {
  id: number
  cabinet_id: number | null
  project_id: number | null
  title: string
  doc_type: string
  // null у документов с ограниченным доступом — прямой подписанной ссылки они
  // не получают вовсе, качать через GET /documents/{id}/download (см. раздел 8.1)
  file_url: string | null
  file_size_bytes: number
  mime_type: string
  // Требует согласования: пользователь видит документ, но без ссылки, и может
  // запросить доступ. Не путать с is_internal.
  requires_approval: boolean
  // Служебный (счёт, договор): пользователю не виден ни в одном ответе вообще,
  // download и запрос доступа отвечают 404. Виден только операторам и админам.
  is_internal?: boolean
  version: number
  tags: Tag[]
  created_at: string
  updated_at: string
}

// Фото привязано либо к ШУ, либо к проекту — ровно одно из двух заполнено
// (ck_photo_cabinet_or_project на уровне БД), как и у документов.
export interface CabinetPhoto {
  id: number
  cabinet_id: number | null
  project_id: number | null
  url: string
  caption: string | null
  sort_order: number
  created_at: string
}

function saveBlob(blob: Blob, filename: string) {
  const blobUrl = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = blobUrl
  a.download = filename
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(blobUrl)
}

async function uploadMultipart<T>(path: string, form: FormData): Promise<T> {
  const res = await authorizedFetch(path, { method: 'POST', body: form })
  if (!res.ok) throw await httpErrorFromResponse(res)
  return res.json()
}

export interface UploadOptions {
  signal?: AbortSignal
  onProgress?: (percent: number) => void
}

// Загрузка документа через axios (а не fetch): нужны прогресс и отмена, а
// ошибки должны оставаться AxiosError — иначе apiErrorMessage не достанет из
// них `detail` (415, 422 антивирус, 503 и т.д.). Обновление токена на 401 делает
// интерцептор клиента, FormData при повторе отправляется заново.
async function uploadDocumentForm(form: FormData, opts?: UploadOptions): Promise<CabinetDocument> {
  await ensureFreshToken()
  const res = await apiClient.post<CabinetDocument>('/admin/documents', form, {
    signal: opts?.signal,
    timeout: 0,
    headers: { 'Content-Type': undefined },
    onUploadProgress: (e) => {
      if (e.total) opts?.onProgress?.(Math.round((e.loaded / e.total) * 100))
    },
  })
  return res.data
}

export const mediaApi = {
  listDocuments: (cabinetId: number): Promise<PaginatedResponse<CabinetDocument>> =>
    apiClient.get('/admin/documents', { params: { cabinet_id: cabinetId, size: 100 } }).then(r => r.data),

  uploadDocument: (cabinetId: number, file: File, title?: string, requiresApproval = false, isInternal = false, opts?: UploadOptions): Promise<CabinetDocument> => {
    const form = new FormData()
    form.append('file', file)
    form.append('cabinet_id', String(cabinetId))
    if (title) form.append('title', title)
    form.append('requires_approval', String(requiresApproval))
    form.append('is_internal', String(isInternal))
    return uploadDocumentForm(form, opts)
  },

  // Документация проекта в целом (не привязанная к конкретному ШУ) — тот же
  // эндпоинт /admin/documents, но с project_id вместо cabinet_id (ровно одно
  // из двух, см. README-backend.md, «Рут admin: documents»)
  listProjectDocuments: (projectId: number): Promise<PaginatedResponse<CabinetDocument>> =>
    apiClient.get('/admin/documents', { params: { project_id: projectId, size: 100 } }).then(r => r.data),

  uploadProjectDocument: (projectId: number, file: File, title?: string, requiresApproval = false, isInternal = false, opts?: UploadOptions): Promise<CabinetDocument> => {
    const form = new FormData()
    form.append('file', file)
    form.append('project_id', String(projectId))
    if (title) form.append('title', title)
    form.append('requires_approval', String(requiresApproval))
    form.append('is_internal', String(isInternal))
    return uploadDocumentForm(form, opts)
  },

  deleteDocument: (docId: number) => apiClient.delete(`/admin/documents/${docId}`),

  // Единственный способ открыть документ, который синхронизация подхватила
  // прямо с NAS-папки, — такие всегда заводятся с is_internal: true (см.
  // README-backend.md, «Файл положили в папку напрямую»).
  updateDocument: (docId: number, patch: { requires_approval?: boolean; is_internal?: boolean }): Promise<CabinetDocument> =>
    apiClient.patch(`/admin/documents/${docId}`, patch).then(r => r.data),

  downloadDocument: async (fileUrl: string, filename: string) => {
    const url = toFullUrl(fileUrl)
    try {
      // Через authorizedFetch (same-origin прокси /backend), а не напрямую по
      // абсолютной ссылке: там другой origin, и обычный fetch упирается в CORS,
      // молча падая в catch — а он открывает файл вместо скачивания. Ровно
      // тот же случай был у вложений чата, см. attachment-view.tsx.
      const path = url.startsWith(API_URL) ? url.slice(API_URL.length) : url
      const res = await authorizedFetch(path)
      if (!res.ok) throw new Error(`Download failed: ${res.status}`)
      saveBlob(await res.blob(), filename)
    } catch {
      window.open(url, '_blank', 'noopener,noreferrer')
    }
  },

  // Для документов без прямой ссылки (file_url: null у требующих согласования):
  // качаем через эндпоинт с проверкой прав, а не по подписанной ссылке.
  downloadDocumentById: async (docId: number, filename: string) => {
    const res = await authorizedFetch(`/documents/${docId}/download`)
    if (!res.ok) throw new Error(`Download failed: ${res.status}`)
    saveBlob(await res.blob(), filename)
  },

  listPhotos: (cabinetId: number): Promise<PaginatedResponse<CabinetPhoto>> =>
    apiClient.get('/admin/photos', { params: { cabinet_id: cabinetId, size: 100 } }).then(r => r.data),

  uploadPhoto: (cabinetId: number, file: File, caption?: string): Promise<CabinetPhoto> => {
    const form = new FormData()
    form.append('file', file)
    form.append('cabinet_id', String(cabinetId))
    if (caption) form.append('caption', caption)
    return uploadMultipart('/admin/photos', form)
  },

  // Фото проекта в целом — тот же эндпоинт, но с project_id вместо cabinet_id
  // (ровно одно из двух, иначе 422).
  listProjectPhotos: (projectId: number): Promise<PaginatedResponse<CabinetPhoto>> =>
    apiClient.get('/admin/photos', { params: { project_id: projectId, size: 100 } }).then(r => r.data),

  uploadProjectPhoto: (projectId: number, file: File, caption?: string): Promise<CabinetPhoto> => {
    const form = new FormData()
    form.append('file', file)
    form.append('project_id', String(projectId))
    if (caption) form.append('caption', caption)
    return uploadMultipart('/admin/photos', form)
  },

  getPhotoThumbnail: (photoId: number, signal: AbortSignal): Promise<Blob> =>
    apiClient.get<Blob>(`/admin/photos/${photoId}/thumbnail`, { responseType: 'blob', signal }).then(r => r.data),

  deletePhoto: (photoId: number) => apiClient.delete(`/admin/photos/${photoId}`),

  updatePhoto: (photoId: number, caption: string | null, sort_order: number): Promise<CabinetPhoto> =>
    apiClient.patch(`/admin/photos/${photoId}`, { caption, sort_order }).then(r => r.data),

  updateDocumentTags: (docId: number, tagIds: number[]): Promise<void> =>
    apiClient.put(`/admin/documents/${docId}/tags`, { tag_ids: tagIds }).then(() => undefined),

  toFullUrl,
}

import { apiClient } from './client'
import type { Cabinet, PaginatedResponse } from '@/types'
import type { ProjectUser } from './projects'

export interface CabinetsParams {
  search?: string
  sort_by?: string
  sort_order?: 'asc' | 'desc'
  page?: number
  size?: number
  has_documents?: boolean
  has_photos?: boolean
  has_users?: boolean
  has_service_requests?: boolean
  // Все четыре состояния, а не только active/expired: иначе ШУ с истекающей
  // гарантией не попадал ни в один фильтр (см. README-backend.md, GET /admin/cabinets)
  warranty_status?: 'active' | 'expiring_soon' | 'expired' | 'none'
  tag_ids?: number[]
  // Шкафы конкретного проекта — используется страницей проекта вместо
  // усечённого cabinets[] из GET /admin/projects/{id}, чтобы переиспользовать
  // тот же полный Cabinet-объект и всю существующую фильтрацию/поиск/сортировку
  project_id?: number
}

export interface CreateCabinetDto {
  // Обязателен — ничейных ШУ больше не заводится, каждый создаётся сразу
  // внутри проекта (см. README-backend.md, POST /admin/cabinets).
  project_id: number
  type: string
  object_number: string
  admin_internal_name?: string | null
  description?: string | null
  purpose?: string | null
  admin_comment?: string | null
  warranty_starts_at?: string | null
  warranty_ends_at?: string | null
  latitude?: number | null
  longitude?: number | null
}

export interface UpdateCabinetDto {
  type?: string | null
  object_number?: string | null
  admin_internal_name?: string | null
  description?: string | null
  purpose?: string | null
  admin_comment?: string | null
  warranty_starts_at?: string | null
  warranty_ends_at?: string | null
  latitude?: number | null
  longitude?: number | null
  legacy_qr_url?: string | null
  mqtt_topic?: string | null
  mqtt_host?: string | null
  mqtt_port?: number | null
  mqtt_username?: string | null
  // Включать в тело PATCH только если админ реально ввёл новое значение —
  // GET никогда не возвращает пароль обратно, поэтому поле в форме всегда
  // пустое, и слать null/"" при каждом сохранении стёрло бы уже сохранённый
  // пароль (см. README-backend.md, «Ловушка с mqtt_password для фронта»).
  mqtt_password?: string
  // Как и с остальными полями PATCH — не передавать вообще, если не меняли;
  // null отвязывает SIM. Одну и ту же SIM можно привязать сразу к нескольким
  // ШУ — уникальности здесь нет (осознанно, в отличие от mqtt_topic).
  sim_id?: string | null
}

export const cabinetsApi = {
  getAll: async (params: CabinetsParams = {}): Promise<PaginatedResponse<Cabinet>> => {
    const { data } = await apiClient.get('/admin/cabinets', { params })
    return data
  },

  getOne: async (id: number): Promise<Cabinet> => {
    const { data } = await apiClient.get(`/admin/cabinets/${id}`)
    return data
  },

  create: async (dto: CreateCabinetDto): Promise<Cabinet> => {
    const { data } = await apiClient.post('/admin/cabinets', dto)
    return data
  },

  update: async (id: number, dto: UpdateCabinetDto): Promise<Cabinet> => {
    const { data } = await apiClient.patch(`/admin/cabinets/${id}`, dto)
    return data
  },

  delete: async (id: number): Promise<void> => {
    await apiClient.delete(`/admin/cabinets/${id}`)
  },

  // Все, у кого есть доступ к этому ШУ: участники проекта И те, кто добавил
  // именно этот шкаф напрямую по его QR. Поля те же, что у участников проекта
  // (ProjectUser), признака «откуда доступ» в ответе нет.
  getUsers: async (id: number): Promise<ProjectUser[]> => {
    const { data } = await apiClient.get(`/admin/cabinets/${id}/users`)
    return data
  },

  // Отвязать пользователя от ШУ, который он добавил напрямую по QR (только
  // админ). reason обязателен (1-1000 символов), нужен только для аудита —
  // пользователю не показывается. 404 — ШУ нет либо прямой привязки уже нет;
  // 409 — доступ идёт через проект, точечно из ШУ убрать нельзя (detail несёт
  // готовый текст). Тело в DELETE — через data, axios его отправляет.
  unlinkUser: async (cabinetId: number, userId: number, reason: string): Promise<void> => {
    await apiClient.delete(`/admin/cabinets/${cabinetId}/users/${userId}`, { data: { reason } })
  },

  // QR конкретного ШУ (PNG) — по нему пользователь добавляет именно этот шкаф
  // напрямую, не получая доступа ко всему проекту. Тот же паттерн, что у
  // projectsApi.getQr.
  getQr: async (id: number): Promise<Blob> => {
    const { data } = await apiClient.get(`/admin/cabinets/${id}/qr`, { responseType: 'blob' })
    return data
  },

  updateCabinetTags: (cabinetId: number, tagIds: number[]): Promise<void> =>
    apiClient.put(`/admin/cabinets/${cabinetId}/tags`, { tag_ids: tagIds }).then(() => undefined),

  setProject: (cabinetId: number, projectId: number | null): Promise<void> =>
    apiClient.patch(`/admin/cabinets/${cabinetId}/project`, { project_id: projectId }).then(() => undefined),

  getCabinetsGeo: async (params: CabinetsGeoParams = {}): Promise<CabinetGeoItem[]> => {
    const { data } = await apiClient.get('/admin/cabinets/geo', { params })
    return data
  },

  getDashboard: async (): Promise<DashboardData> => {
    const { data } = await apiClient.get('/admin/dashboard')
    const s = data.stats ?? {}
    const activity: ActivityItem[] = (data.recent_activity ?? []).map((item: DashboardActivityRaw) => ({
      id: item.id,
      type: item.type,
      label: ACTIVITY_LABELS[item.type] ?? item.type,
      user: item.user_full_name ?? null,
      detail: item.detail ?? '',
      status: item.status,
      created_at: item.created_at,
    }))
    return {
      stats: {
        unreadChats: s.unread_chats ?? 0,
        openServiceRequests: s.open_service_requests ?? 0,
        pendingDocumentRequests: s.pending_document_requests ?? 0,
        pendingAdditionRequests: s.pending_addition_requests ?? 0,
        pendingPhoneChangeRequests: s.pending_phone_change_requests ?? 0,
        pendingRegistrationRequests: s.pending_registration_requests ?? 0,
        pendingPasswordResetRequests: s.pending_password_reset_requests ?? 0,
        pendingReclamations: s.pending_reclamations ?? 0,
      },
      activity,
    }
  },
}

export interface ActivityItem {
  id: number
  type: 'service' | 'document' | 'addition' | 'phone_change' | 'password_reset' | 'registration' | 'reclamation'
  label: string
  user: string | null
  detail: string
  status: string
  created_at: string
}

export interface DashboardStats {
  unreadChats: number
  openServiceRequests: number
  pendingDocumentRequests: number
  pendingAdditionRequests: number
  pendingPhoneChangeRequests: number
  pendingRegistrationRequests: number
  pendingPasswordResetRequests: number
  // Рекламации в статусе review (ещё никто не начал обрабатывать) — та же
  // логика, что у openServiceRequests, in_progress/resolved/rejected в счётчик
  // не попадают (см. README-backend.md, «Рекламации в stats»).
  pendingReclamations: number
}

export interface DashboardData {
  stats: DashboardStats
  activity: ActivityItem[]
}

interface DashboardActivityRaw {
  id: number
  type: 'service' | 'document' | 'addition' | 'phone_change' | 'password_reset' | 'registration' | 'reclamation'
  // Статусы рекламации (review/in_progress/resolved/rejected) — свой набор,
  // не тот же, что у сервисных заявок (open/in_progress/postponed/closed),
  // хотя формально это одно поле status — см. README-backend.md, «Рекламации
  // в recent_activity». Рендерится по type, а не по одному status.
  status: string
  // user_id тоже приходит (int | None — для type: "registration" всегда null,
  // заявитель ещё не пользователь системы), но мы его не используем: имя уже
  // готовое в user_full_name, ссылки на карточку пользователя тут нет.
  user_full_name?: string | null
  detail?: string
  created_at: string
}

export interface CabinetsGeoParams {
  // Те же 4 состояния, что и в CabinetsParams.warranty_status
  warranty_status?: 'active' | 'expiring_soon' | 'expired' | 'none'
  has_open_requests?: boolean
}

export interface CabinetGeoItem {
  id: number
  object_number: string
  admin_internal_name: string | null
  warranty_ends_at: string | null
  warranty_status: 'active' | 'expiring_soon' | 'expired' | null
  latitude: number | null
  longitude: number | null
  has_open_requests: boolean
}

const ACTIVITY_LABELS: Record<string, string> = {
  service: 'Сервисная заявка',
  document: 'Запрос на документ',
  addition: 'Добавление ШУ',
  phone_change: 'Смена номера',
  password_reset: 'Смена пароля',
  registration: 'Регистрация',
  reclamation: 'Рекламация',
}

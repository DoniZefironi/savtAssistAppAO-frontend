'use client'

import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { isAxiosError } from 'axios'
import { CheckCircle2, XCircle, Unlink, UserMinus } from 'lucide-react'
import { usersApi } from '@/lib/api/users'
import { projectsApi } from '@/lib/api/projects'
import { cabinetsApi } from '@/lib/api/cabinets'
import { apiErrorMessage } from '@/lib/api/errors'
import { useAuthStore } from '@/lib/store/auth'
import { cn, isSuperadminRole } from '@/lib/utils'
import { AppModal } from '@/components/ui/app-modal'
import { Button } from '@/components/ui/button'
import { ProjectCombobox } from '@/components/ui/project-combobox'
import { CabinetCombobox } from '@/components/ui/cabinet-combobox'
import { Skeleton } from '@/components/ui/skeleton'
import { ProjectDetailDialog } from '@/components/projects/project-detail-dialog'
import { CabinetDetailDialog } from '@/components/cabinets/cabinet-detail-dialog'
import { roleLabel, userTypeLabel, fmtDate, DRow, UserIcon } from './user-shared'
import { RevokeAccessDialog } from './revoke-access-dialog'

type RevokeTarget =
  | { kind: 'project'; id: number; name: string; cabinetCount?: number }
  | { kind: 'cabinet'; id: number; name: string }

export function UserDialog({ userId, role, onClose }: { userId: number; role: string; onClose: () => void }) {
  const qc = useQueryClient()
  const currentUser = useAuthStore(s => s.user)
  const isReadOnly = currentUser?.role === 'operator'
  const [banStep, setBanStep] = useState(false)
  const [banReason, setBanReason] = useState('')
  const [banReasonError, setBanReasonError] = useState(false)
  const [deleteStep, setDeleteStep] = useState(false)
  const [selectedProjectId, setSelectedProjectId] = useState<number | null>(null)
  const [selectedCabinetId, setSelectedCabinetId] = useState<number | null>(null)
  const [grantKind, setGrantKind] = useState<'project' | 'cabinet' | null>(null)
  const [grantId, setGrantId] = useState<number | null>(null)
  const [grantError, setGrantError] = useState<string | null>(null)
  const [revoke, setRevoke] = useState<RevokeTarget | null>(null)
  const [revokeError, setRevokeError] = useState<string | null>(null)

  // Админ/суперадмин в списке — staff-карточка: верификация/блокировка к ним
  // не применяются. Единственное доступное действие — удаление админа, и только
  // суперадмином (DELETE /admin/admins/{id}).
  const isStaffAdmin = role === 'admin' || isSuperadminRole(role)
  // Суперадминов этим эндпоинтом удалить нельзя (их заводит только CLI), себя — тоже.
  const canDeleteAdmin = isSuperadminRole(currentUser?.role ?? '')
    && role === 'admin'
    && !isSuperadminRole(role)
    && currentUser?.id !== userId
  const canFetchDetail = role === 'user' || role === 'operator' || isStaffAdmin

  const { data: user, isLoading } = useQuery({
    queryKey: ['admin-user', userId],
    queryFn: () => isStaffAdmin ? usersApi.getAdminOne(userId) : usersApi.getOne(userId),
    enabled: canFetchDetail,
  })

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['admin-users'] })
    qc.invalidateQueries({ queryKey: ['admin-user', userId] })
    qc.invalidateQueries({ queryKey: ['dashboard'] })
    // Список админов кэшируется отдельно (фильтр «обработал» в заявках) —
    // после удаления админа он остался бы с несуществующей записью
    qc.invalidateQueries({ queryKey: ['admins-for-filter'] })
  }

  const verifyMut = useMutation({
    mutationFn: () => usersApi.verify(userId),
    onSuccess: () => { invalidate(); toast.success('Верификация выдана') },
    onError: (e) => toast.error(apiErrorMessage(e, 'Ошибка при верификации')),
  })
  const unverifyMut = useMutation({
    mutationFn: () => usersApi.unverify(userId),
    onSuccess: () => { invalidate(); toast.success('Верификация снята') },
    onError: (e) => toast.error(apiErrorMessage(e, 'Ошибка')),
  })
  const banMut = useMutation({
    mutationFn: () => usersApi.ban(userId, banReason),
    onSuccess: () => { invalidate(); toast.success('Пользователь заблокирован'); setBanStep(false); setBanReason(''); onClose() },
    onError: (e) => toast.error(apiErrorMessage(e, 'Ошибка при блокировке')),
  })
  const unbanMut = useMutation({
    mutationFn: () => usersApi.unban(userId),
    onSuccess: () => { invalidate(); toast.success('Пользователь разблокирован') },
    onError: (e) => toast.error(apiErrorMessage(e, 'Ошибка при разблокировке')),
  })
  const deleteOperatorMut = useMutation({
    mutationFn: () => usersApi.deleteOperator(userId),
    onSuccess: () => { invalidate(); toast.success('Оператор удалён'); onClose() },
    onError: (e) => toast.error(apiErrorMessage(e, 'Ошибка при удалении')),
  })

  const deleteAdminMut = useMutation({
    mutationFn: () => usersApi.deleteAdmin(userId),
    onSuccess: () => { invalidate(); toast.success('Администратор удалён'); onClose() },
    onError: (e) => toast.error(apiErrorMessage(e, 'Ошибка при удалении')),
  })

  // Отзыв доступа — только админу (оператору ручки отдают 403) и только у
  // обычного пользователя: у сотрудников проектов/ШУ нет.
  const canRevoke = !isReadOnly && !isStaffAdmin

  const canGrant = role === 'user' && (
    currentUser?.role === 'admin' || isSuperadminRole(currentUser?.role ?? '')
  )

  const selectGrant = (kind: typeof grantKind) => {
    setGrantKind(kind)
    setGrantId(null)
    setGrantError(null)
  }

  const grantMut = useMutation({
    mutationFn: ({ kind, id }: { kind: 'project' | 'cabinet'; id: number }) =>
      kind === 'project' ? projectsApi.addUser(id, userId) : cabinetsApi.linkUser(id, userId),
    onSuccess: (_, { kind }) => {
      invalidate()
      qc.invalidateQueries({ queryKey: ['project-users'] })
      qc.invalidateQueries({ queryKey: ['cabinet-users'] })
      qc.invalidateQueries({ queryKey: ['projects'] })
      qc.invalidateQueries({ queryKey: ['cabinets'] })
      toast.success(kind === 'project' ? 'Проект добавлен' : 'ШУ добавлен')
      selectGrant(null)
    },
    onError: (e) => setGrantError(apiErrorMessage(e, 'Не удалось добавить доступ')),
  })

  const openRevoke = (target: RevokeTarget) => { setRevokeError(null); setRevoke(target) }

  const revokeMut = useMutation({
    mutationFn: ({ target, reason }: { target: RevokeTarget; reason: string }) =>
      target.kind === 'project'
        ? projectsApi.removeUser(target.id, userId, reason)
        : cabinetsApi.unlinkUser(target.id, userId, reason),
    onSuccess: (_, { target }) => {
      invalidate()
      qc.invalidateQueries({ queryKey: ['project-users'] })
      qc.invalidateQueries({ queryKey: ['cabinet-users'] })
      qc.invalidateQueries({ queryKey: ['projects'] })
      toast.success(target.kind === 'project' ? 'Пользователь убран из проекта' : 'ШУ отвязан')
      setRevoke(null)
      setRevokeError(null)
    },
    onError: (e, { target }) => {
      const status = isAxiosError(e) ? e.response?.status : undefined
      const text = apiErrorMessage(e, target.kind === 'project' ? 'Не удалось убрать из проекта' : 'Не удалось отвязать ШУ')
      if (status === 404) {
        // Уже убрали (или ШУ нет) — карточка устарела, перечитываем и закрываем окно.
        invalidate()
        toast.error(text)
        setRevoke(null)
        setRevokeError(null)
      } else if (status === 409) {
        // Доступ идёт через проект — текст сервера показываем в самом окне.
        setRevokeError(text)
      } else {
        toast.error(text)
      }
    },
  })

  const isMutating = verifyMut.isPending || unverifyMut.isPending || banMut.isPending || unbanMut.isPending || deleteOperatorMut.isPending

  const handleBanClick = () => {
    if (!banReason.trim()) { setBanReasonError(true); return }
    banMut.mutate()
  }

  return (
    <AppModal open onClose={onClose} label={`${roleLabel(role)} #${userId}`}>
      {isLoading && canFetchDetail ? (
        <UserSkeleton />
      ) : !canFetchDetail ? (
        <div className="flex flex-col">
          <div className="bg-linear-to-r from-[#7C3AED] to-[#4C1D95] px-4 sm:px-6 py-4 sm:py-5 shrink-0">
            <div className="flex items-center gap-3 sm:gap-4">
              <div className="w-10 h-10 sm:w-12 sm:h-12 bg-white/15 rounded-xl flex items-center justify-center shrink-0">
                <UserIcon />
              </div>
              <div>
                <p className="font-bold text-lg text-white">{roleLabel(role)}</p>
                <p className="text-sm text-white/60 mt-0.5">ID #{userId}</p>
              </div>
            </div>
          </div>
          <div className="px-4 sm:px-6 py-8 text-center text-slate-400 text-sm">
            Детальная информация об администраторах недоступна.
          </div>
        </div>
      ) : !user ? null : (
        // min-w-0 на диве ниже — без него grid-item (Popup — display:grid) не
        // сжимается ниже ширины контента и вылезает шире модалки, см. cabinet-detail-dialog.tsx
        <div className="flex flex-col max-h-[85vh] min-w-0">
          <div className="bg-linear-to-r from-[#4A8FE7] to-[#1B3A72] px-4 sm:px-6 py-4 sm:py-5 shrink-0">
            {/* pr-8 (не pr-2) — иначе на узких экранах длинное имя пользователя
                налезает на крестик закрытия (absolute right-3, w-7 ≈ 40px) */}
            <div className="flex items-start gap-3 sm:gap-4 pr-8">
              <div className="w-10 h-10 sm:w-12 sm:h-12 bg-white/15 rounded-xl flex items-center justify-center shrink-0 mt-0.5">
                <UserIcon />
              </div>
              <div className="flex-1 min-w-0">
                <p className="font-bold text-lg text-white leading-tight truncate">
                  {user.full_name ?? user.login ?? user.phone ?? `#${user.id}`}
                </p>
                <p className="text-sm text-white/60 mt-0.5">{user.phone ?? user.login ?? '—'}</p>
                <div className="flex gap-1.5 mt-2 flex-wrap">
                  <span className="inline-block px-2 py-0.5 rounded-full text-xs font-medium bg-white/20 text-white">
                    {roleLabel(user.role)}
                  </span>
                  {user.user_type && (
                    <span className="inline-block px-2 py-0.5 rounded-full text-xs font-medium bg-white/20 text-white">
                      {userTypeLabel(user.user_type)}
                    </span>
                  )}
                  {!user.is_active && (
                    <span className="inline-block px-2 py-0.5 rounded-full text-xs font-medium bg-red-500/80 text-white">
                      Заблокирован
                    </span>
                  )}
                  {user.is_verified && (
                    <span className="inline-block px-2 py-0.5 rounded-full text-xs font-medium bg-green-400/80 text-white">
                      Верифицирован
                    </span>
                  )}
                </div>
              </div>
            </div>
          </div>

          <div className="overflow-y-auto flex-1">
            {canGrant && (
              <div className="space-y-2 border-b border-slate-100 px-4 py-3 dark:border-slate-700 sm:px-6">
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" variant="outline" aria-pressed={grantKind === 'project'}
                    disabled={grantMut.isPending}
                    onClick={() => selectGrant(grantKind === 'project' ? null : 'project')}>
                    Добавить проект
                  </Button>
                  <Button size="sm" variant="outline" aria-pressed={grantKind === 'cabinet'}
                    disabled={grantMut.isPending}
                    onClick={() => selectGrant(grantKind === 'cabinet' ? null : 'cabinet')}>
                    Добавить ШУ
                  </Button>
                </div>
                {grantKind && (
                  <div className="space-y-2">
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {grantKind === 'project' ? 'Пользователь получит доступ к проекту и его шкафам.' : 'Пользователь получит доступ к выбранному шкафу.'}
                    </p>
                    <div className="flex flex-wrap items-start gap-2">
                      <div className="min-w-0 flex-1">
                        {grantKind === 'project'
                          ? <ProjectCombobox value={grantId} onChange={(id) => { setGrantId(id); setGrantError(null) }} />
                          : <CabinetCombobox value={grantId} onChange={(id) => { setGrantId(id); setGrantError(null) }} />}
                      </div>
                      <Button disabled={grantId === null || grantMut.isPending}
                        onClick={() => { if (grantId !== null) grantMut.mutate({ kind: grantKind, id: grantId }) }}>
                        {grantMut.isPending ? 'Добавляем…' : 'Добавить'}
                      </Button>
                    </div>
                    {grantError && <p role="alert" className="text-xs text-rose-600 dark:text-rose-400">{grantError}</p>}
                  </div>
                )}
              </div>
            )}
            <div className="divide-y divide-slate-50 dark:divide-slate-700/50">
              {user.phone && <DRow label="Телефон (логин)" value={user.phone} />}
              {user.contact_phone && <DRow label="Телефон для связи" value={user.contact_phone} />}
              {user.login && <DRow label="Логин" value={user.login} />}
              {user.email && <DRow label="Email" value={user.email} />}
              {user.organization_name && <DRow label="Организация" value={user.organization_name} />}
              <DRow label="Телефон подтверждён" value={
                user.is_phone_verified
                  ? <span className="flex items-center gap-1 text-emerald-600 dark:text-emerald-400"><CheckCircle2 className="w-4 h-4" />Да</span>
                  : <span className="flex items-center gap-1 text-rose-500 dark:text-rose-400"><XCircle className="w-4 h-4" />Нет</span>
              } />
              <DRow label="Зарегистрирован" value={fmtDate(user.created_at)} />
            </div>

            {(user.projects?.length ?? 0) > 0 && (
              <div className="px-4 sm:px-6 py-3 border-t border-slate-100 dark:border-slate-700">
                <p className="text-xs text-slate-400 mb-2">
                  Проекты ({user.projects.length}) — доступ ко всем шкафам каждого проекта разом
                </p>
                <div className="space-y-1.5">
                  {user.projects.map(p => (
                    <div key={p.project_id} className="flex items-center gap-1.5">
                      <button
                        onClick={() => setSelectedProjectId(p.project_id)}
                        className="flex-1 min-w-0 flex items-center gap-3 bg-slate-50 dark:bg-slate-800/50 hover:bg-slate-100 dark:hover:bg-slate-700/70 rounded-lg px-3 py-2 transition-colors cursor-pointer text-left group"
                      >
                        <span className="text-sm font-medium text-slate-700 dark:text-slate-200 flex-1 truncate group-hover:text-[#1B3A72] dark:group-hover:text-blue-400 transition-colors">
                          {p.name}
                        </span>
                        <span className="text-xs text-slate-400 shrink-0">{p.cabinet_count} шкафов</span>
                        <svg className="w-3.5 h-3.5 text-slate-300 dark:text-slate-600 group-hover:text-[#1B3A72] dark:group-hover:text-blue-400 shrink-0 transition-colors" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M8.25 4.5l7.5 7.5-7.5 7.5" />
                        </svg>
                      </button>
                      {canRevoke && (
                        <button
                          onClick={() => openRevoke({ kind: 'project', id: p.project_id, name: p.name, cabinetCount: p.cabinet_count })}
                          title="Убрать из проекта"
                          aria-label={`Убрать из проекта «${p.name}»`}
                          className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 transition-colors cursor-pointer shrink-0"
                        >
                          <UserMinus className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {(user.cabinets?.length ?? 0) > 0 && (
              <div className="px-4 sm:px-6 py-3 border-t border-slate-100 dark:border-slate-700">
                <p className="text-xs text-slate-400 mb-2">
                  Отдельно добавленные ШУ ({user.cabinets!.length})
                </p>
                <div className="space-y-1.5">
                  {user.cabinets!.map(c => {
                    const name = c.admin_internal_name || c.object_number
                    return (
                      <div key={c.cabinet_id} className="flex items-center gap-1.5">
                        <button
                          onClick={() => setSelectedCabinetId(c.cabinet_id)}
                          className="flex-1 min-w-0 flex items-center gap-3 bg-slate-50 dark:bg-slate-800/50 hover:bg-slate-100 dark:hover:bg-slate-700/70 rounded-lg px-3 py-2 transition-colors cursor-pointer text-left group"
                        >
                          <span className="min-w-0 flex-1">
                            <span className="block text-sm font-medium text-slate-700 dark:text-slate-200 truncate group-hover:text-[#1B3A72] dark:group-hover:text-blue-400 transition-colors">
                              {name}
                            </span>
                            <span className="block text-xs text-slate-400 truncate">
                              {[c.admin_internal_name ? c.object_number : null, c.type].filter(Boolean).join(' · ') || '—'}
                            </span>
                          </span>
                          <span className="text-xs text-slate-400 shrink-0">с {fmtDate(c.added_at)}</span>
                          <svg className="w-3.5 h-3.5 text-slate-300 dark:text-slate-600 group-hover:text-[#1B3A72] dark:group-hover:text-blue-400 shrink-0 transition-colors" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                            <path strokeLinecap="round" strokeLinejoin="round" d="M8.25 4.5l7.5 7.5-7.5 7.5" />
                          </svg>
                        </button>
                        {canRevoke && (
                          <button
                            onClick={() => openRevoke({ kind: 'cabinet', id: c.cabinet_id, name })}
                            title="Отвязать ШУ"
                            aria-label={`Отвязать ШУ «${name}»`}
                            className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 transition-colors cursor-pointer shrink-0"
                          >
                            <Unlink className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    )
                  })}
                </div>
              </div>
            )}
          </div>

          {isStaffAdmin && canDeleteAdmin && (
            <div className="px-4 sm:px-6 py-4 border-t border-slate-100 dark:border-slate-700 shrink-0">
              {deleteStep ? (
                <div className="space-y-2">
                  <p className="text-sm text-slate-600 dark:text-slate-300 wrap-break-word">
                    Удалить администратора <strong>{user.full_name ?? user.login}</strong>? Все сессии
                    будут отозваны, аккаунт деактивируется и обезличится. Журнал действий и
                    обработанные им заявки сохранятся.
                  </p>
                  <div className="flex justify-end gap-2">
                    <Button variant="ghost" onClick={() => setDeleteStep(false)} disabled={deleteAdminMut.isPending} className="cursor-pointer">Отмена</Button>
                    <Button onClick={() => deleteAdminMut.mutate()} disabled={deleteAdminMut.isPending} className="bg-red-600 hover:bg-red-700 cursor-pointer">
                      {deleteAdminMut.isPending ? 'Удаление...' : 'Удалить'}
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="flex justify-end">
                  <Button
                    variant="outline"
                    onClick={() => setDeleteStep(true)}
                    disabled={deleteAdminMut.isPending}
                    className="text-red-600 border-red-200 hover:bg-red-50 dark:text-red-400 dark:border-red-800 dark:hover:bg-red-900/20 cursor-pointer"
                  >
                    Удалить администратора
                  </Button>
                </div>
              )}
            </div>
          )}

          {!isReadOnly && !isStaffAdmin && <div className="px-4 sm:px-6 py-4 border-t border-slate-100 dark:border-slate-700 shrink-0">
            {deleteStep ? (
              <div className="space-y-2">
                <p className="text-sm text-slate-600 dark:text-slate-300 wrap-break-word">
                  Удалить оператора <strong>{user.full_name ?? user.login}</strong>? Все сессии будут отозваны. Переписка сохранится.
                </p>
                <div className="flex justify-end gap-2">
                  <Button variant="ghost" onClick={() => setDeleteStep(false)} disabled={deleteOperatorMut.isPending} className="cursor-pointer">Отмена</Button>
                  <Button onClick={() => deleteOperatorMut.mutate()} disabled={deleteOperatorMut.isPending} className="bg-red-600 hover:bg-red-700 cursor-pointer">
                    {deleteOperatorMut.isPending ? 'Удаление...' : 'Удалить'}
                  </Button>
                </div>
              </div>
            ) : banStep ? (
              <div className="space-y-2">
                <label className="text-xs font-medium text-slate-500 block">
                  Причина блокировки <span className="text-red-500">*</span>
                </label>
                <textarea
                  value={banReason}
                  onChange={e => { setBanReason(e.target.value); setBanReasonError(false) }}
                  placeholder="Укажите причину блокировки"
                  rows={2}
                  className={cn(
                    'w-full px-3 py-2 rounded-lg border bg-white dark:bg-slate-800 text-sm text-slate-700 dark:text-slate-200 resize-none focus:outline-none',
                    banReasonError
                      ? 'border-red-400 focus:border-red-500 dark:border-red-500'
                      : 'border-slate-200 dark:border-slate-600 focus:border-[#4A8FE7]'
                  )}
                />
                {banReasonError && <p className="text-xs text-red-500">Обязательное поле</p>}
                <div className="flex justify-end gap-2">
                  <Button variant="ghost" onClick={() => { setBanStep(false); setBanReason(''); setBanReasonError(false) }} disabled={banMut.isPending} className="cursor-pointer">Отмена</Button>
                  <Button onClick={handleBanClick} disabled={banMut.isPending} className="bg-red-500 hover:bg-red-600 cursor-pointer">
                    {banMut.isPending ? 'Блокировка...' : 'Подтвердить'}
                  </Button>
                </div>
              </div>
            ) : (
              <div className="flex justify-end gap-2 flex-wrap">
                {user.role === 'operator' && (
                  <Button
                    variant="outline"
                    onClick={() => setDeleteStep(true)}
                    disabled={isMutating}
                    className="text-red-600 border-red-200 hover:bg-red-50 dark:text-red-400 dark:border-red-800 dark:hover:bg-red-900/20 cursor-pointer mr-auto"
                  >
                    Удалить оператора
                  </Button>
                )}
                {user.is_verified ? (
                  <Button variant="outline" onClick={() => unverifyMut.mutate()} disabled={isMutating}
                    className="text-amber-600 border-amber-200 hover:bg-amber-50 dark:text-amber-400 dark:border-amber-800 cursor-pointer">
                    Снять верификацию
                  </Button>
                ) : (
                  <Button onClick={() => verifyMut.mutate()} disabled={isMutating} className="bg-green-600 hover:bg-green-700 cursor-pointer">
                    Верифицировать
                  </Button>
                )}
                {user.is_active ? (
                  <Button onClick={() => setBanStep(true)} disabled={isMutating} className="bg-red-500 hover:bg-red-600 cursor-pointer">
                    Заблокировать
                  </Button>
                ) : (
                  <Button onClick={() => unbanMut.mutate()} disabled={isMutating} className="bg-green-600 hover:bg-green-700 cursor-pointer">
                    Разблокировать
                  </Button>
                )}
              </div>
            )}
          </div>}
        </div>
      )}
      <ProjectDetailDialog
        projectId={selectedProjectId}
        isAdmin
        onClose={() => setSelectedProjectId(null)}
      />
      {selectedCabinetId !== null && (
        <CabinetDetailDialog cabinetId={selectedCabinetId} isAdmin onClose={() => setSelectedCabinetId(null)} />
      )}
      {revoke && (
        <RevokeAccessDialog
          key={`${revoke.kind}-${revoke.id}`}
          title={revoke.kind === 'project' ? 'Убрать из проекта?' : 'Отвязать ШУ?'}
          warning={revoke.kind === 'project' ? (
            <>
              <strong>{user?.full_name ?? user?.phone ?? `#${userId}`}</strong> потеряет доступ ко{' '}
              <strong>всем шкафам</strong> проекта «{revoke.name}»
              {revoke.cabinetCount != null && <> ({revoke.cabinetCount})</>}, а не к одному.
              Его чаты по проекту и по его шкафам будут архивированы (чаты других участников не затрагиваются),
              ему придёт уведомление «Доступ к проекту отозван».
            </>
          ) : (
            <>
              <strong>{user?.full_name ?? user?.phone ?? `#${userId}`}</strong> потеряет доступ к ШУ «{revoke.name}».
              Его чаты по этому шкафу будут архивированы, ему придёт уведомление «Доступ к ШУ отозван».
            </>
          )}
          confirmLabel={revoke.kind === 'project' ? 'Убрать из проекта' : 'Отвязать'}
          pending={revokeMut.isPending}
          error={revokeError}
          extra={revokeError && revoke.kind === 'cabinet' && (user?.projects?.length ?? 0) > 0 ? (
            <p className="text-xs text-slate-400">
              Закройте окно и уберите пользователя из нужного проекта кнопкой рядом с проектом в списке выше.
            </p>
          ) : undefined}
          onConfirm={(reason) => revokeMut.mutate({ target: revoke, reason })}
          onClose={() => { setRevoke(null); setRevokeError(null) }}
        />
      )}
    </AppModal>
  )
}

function UserSkeleton() {
  return (
    <div>
      <div className="bg-linear-to-r from-[#4A8FE7] to-[#1B3A72] px-4 sm:px-6 py-4 sm:py-5">
        <div className="flex items-center gap-3 sm:gap-4">
          <Skeleton className="w-10 h-10 sm:w-12 sm:h-12 rounded-xl bg-white/20" />
          <div className="space-y-2 flex-1">
            <Skeleton className="h-5 w-40 bg-white/20" />
            <Skeleton className="h-3 w-24 bg-white/20" />
          </div>
        </div>
      </div>
      <div className="px-4 sm:px-6 py-4 space-y-4">
        {[1, 2, 3, 4].map(i => (
          <div key={i} className="flex gap-4">
            <Skeleton className="h-3 w-24 shrink-0" />
            <Skeleton className="h-3 flex-1" />
          </div>
        ))}
      </div>
    </div>
  )
}
